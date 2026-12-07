// Key (Kyodo) KM150 (2 m) and KM450 (70 cm) channel EPROMs (2732): READ ONLY. Format from G6IGA's
// "Key Radio KM Series" page (https://www.superiorsignals.co.uk/keyradio.htm), checked against that
// site's images and channel listings (test/fixtures/km150-*.bin, km450-80ch.bin):
// - every byte starts with F: only the low 4 bits are data (F2 = nibble 2)
// - 16-byte records like the KG107's (A(2) N(3) R(3), LS nibble first, D = N*64 + A), but the
//   TX half comes FIRST and the RX half second; RX = D*step + 21.6 MHz, TX = D*step
// - reference = 12 MHz TCXO / 16 = 750 kHz; step = 750 kHz / R (R = 60 -> 12.5 kHz)
// - channels 1-40 are slots 1-40; the 2nd bank of 40 (pin 19 = A10 high: the reverse-repeater bank)
//   starts at 0x400 = slot 65, shown here as channels 41-80
// - the second 2 KB holds text labels: 16-byte lines, ASCII with 0xFF as a space (not used by the radio)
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

/** The text labels in the second 2 KB: one per 16-byte line, 0xFF read as a space, other bytes dropped. */
export function km150Labels(data: Uint8Array): string[] {
  const out: string[] = [];
  for (let a = BLOCK; a + 16 <= Math.min(data.length, 2 * BLOCK); a += 16) {
    const t = Array.from(data.subarray(a, a + 16), (b) => (b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : b === 0xff ? ' ' : ''))
      .join('').replace(/\s+/g, ' ').trim();
    if (/[A-Za-z0-9]/.test(t)) out.push(t);
  }
  return out;
}

/** KM450 when the channels are on UHF (it shares the KM150's coding), else KM150. */
export function keyModel(slots: Slot[]): 'km150' | 'km450' {
  return slots.some((s) => !s.problem && s.rxHz! > 300_000_000) ? 'km450' : 'km150';
}
