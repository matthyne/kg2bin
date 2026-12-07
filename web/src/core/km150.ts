// Kyodo KM150 (2 m) channel EPROM: READ ONLY. The layout is inferred from a single image
// (test/fixtures/km150-2m80ch.bin, a 2732) and has not been checked against a radio:
// - only the low 4 data bits are used; the top 4 are left at F (unprogrammed): F2 = nibble 2
// - 16-byte records like the KG107's (A(2) N(3) R(3), LS nibble first, D = N*64 + A), but the
//   TX half comes FIRST and the RX half second; RX = D*step + 21.6 MHz, TX = D*step
// - step = 750 kHz / R (R = 60 -> 12.5 kHz; the KG107 with the same R gives 25 kHz)
// - channels 1-40 are slots 1-40, channels 41-80 are slots 65-104 (one address line picks the half)
// - the second 2 KB holds the text labels (ASCII, 0xFF-padded), e.g. "KEY KM150", "2m 80CH'S"
import { decodeHalf, EMPTY, RECORD, RomError, RX_OFFSET_HZ, STEPS_HZ, type Slot } from './rom';

export const KM150_XTL_HZ = 750_000;
const BLOCK = 0x800;

/** Channel number for a 1-based slot, or null if the KM150 has no channel there. */
function channelOf(slot: number): number | null {
  if (slot >= 1 && slot <= 40) return slot;
  if (slot >= 65 && slot <= 104) return slot - 24;
  return null;
}

/** True when the first 2 KB holds records whose bytes are all F0-FF (low nibble = data) and at least
 *  one of them decodes as a KM150 channel. KG107 / Sawtron images use 00-0F, so they never match. */
export function isKm150(data: Uint8Array): boolean {
  if (data.length < BLOCK) return false;
  let records = 0;
  for (let a = 0; a < BLOCK; a += RECORD) {
    const rec = data.subarray(a, a + RECORD);
    if (rec.every((b) => b === EMPTY)) continue;
    if (rec.some((b) => b < 0xf0)) return false;
    records++;
  }
  return records > 0 && km150Slots(data).some((s) => !s.problem);
}

/** A Slot (bank 0, KM150 channel number) for every non-empty record in the first 2 KB. */
export function km150Slots(data: Uint8Array): Slot[] {
  const slots: Slot[] = [];
  for (let addr = 0; addr < BLOCK; addr += RECORD) {
    const rec = data.subarray(addr, addr + RECORD);
    if (rec.every((b) => b === EMPTY)) continue;
    const slot = addr / RECORD + 1;
    const s: Slot = { bank: 0, channel: channelOf(slot) ?? slot, address: addr, rxHz: null, txHz: null, stepHz: null, problem: '' };
    try {
      if (rec.some((b) => b < 0xf0)) throw new RomError('bytes are not F0-FF');
      const low = Array.from(rec, (b) => b & 0x0f);
      const tx = decodeHalf(low.slice(0, 8), KM150_XTL_HZ, 0);
      const rx = decodeHalf(low.slice(8), KM150_XTL_HZ, RX_OFFSET_HZ);
      if (!STEPS_HZ.includes(tx.stepHz)) throw new RomError(`step ${tx.stepHz / 1000} kHz is not valid`);
      if (rx.stepHz !== tx.stepHz) throw new RomError('RX/TX steps differ');
      Object.assign(s, { rxHz: rx.freqHz, txHz: tx.freqHz, stepHz: tx.stepHz });
      if (channelOf(slot) === null) s.problem = `slot ${slot} is not a KM150 channel (1-40, 65-104)`;
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      s.problem = `corrupt record: ${e.message}`;
    }
    slots.push(s);
  }
  return slots.sort((x, y) => x.channel - y.channel);
}

/** The ASCII labels in the second 2 KB (runs of printable text), in order. */
export function km150Labels(data: Uint8Array): string[] {
  const out: string[] = [];
  let cur = '';
  for (const b of data.subarray(BLOCK, 2 * BLOCK)) {
    if (b >= 0x20 && b < 0x7f) { cur += String.fromCharCode(b); continue; }
    if (cur.trim()) out.push(cur.trim());
    cur = '';
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
