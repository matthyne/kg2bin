// Encode/decode Kyodo KG107 and Sawtron 999 channel ROMs.
//
// Port of kg2bin-v2/rom.py (format: docs/ROM-FORMAT.md). Same function names (camelCase) and the
// same RomError messages; Fraction kHz is replaced by integer Hz, so there is no floating point
// in encode/decode. Change both files together.

export class RomError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RomError';
  }
}

export type RadioId = 'kg107' | 'saw999';
export interface RadioInfo {
  id: RadioId;
  label: string;
  xtlHz: number;
  ctcss: boolean;
  note: string;
}

export const RADIOS: Record<RadioId, RadioInfo> = {
  kg107: { id: 'kg107', label: 'Kyodo KG107 (VHF)', xtlHz: 1_500_000, ctcss: true, note: '' },
  saw999: {
    id: 'saw999',
    label: 'Sawtron 999 (UHF)',
    xtlHz: 6_000_000,
    ctcss: false,
    note: 'UNIPROG3 calls this KG109',
  },
};

export const STEPS_HZ: readonly number[] = [5000, 10000, 12500, 25000, 30000];
export const RX_OFFSET_HZ = 21_600_000;
export const PRESCALE = 64;
export const BANKS = 4;
export const SLOTS_PER_BANK = 128;
export const MAX_CHANNEL = 99;
export const RECORD = 16;
export const BANK_SIZE = SLOTS_PER_BANK * RECORD; // 2048
export const ROM_SIZE = BANKS * BANK_SIZE; // 8192
export const EMPTY = 0xff;

export interface Channel {
  bank: number;
  channel: number;
  rxHz: number;
  txHz: number | null; // null = receive only
  stepHz: number;
  name: string;
  txToneDHz: number | null; // tenths of Hz, 1230 = 123.0
}

// ---------- helpers ----------


/** Exact decimal string -> integer in units of 10^-decimals; null if more precise than that. */
function parseScaled(text: string, decimals: number): number | null {
  const m = /^(\d*)(?:\.(\d*))?$/.exec(text);
  if (!m || (m[1] === '' && !m[2])) return null;
  const frac = m[2] ?? '';
  const extra = frac.slice(decimals);
  if (/[^0]/.test(extra)) return null;
  const digits = (m[1] || '0') + frac.slice(0, decimals).padEnd(decimals, '0');
  return Number(digits);
}

/** '476.4250' -> Hz; blank or zero -> null. */
export function parseMHz(text: string): number | null {
  const t = (text ?? '').trim();
  if (!t) return null;
  const hz = parseScaled(t, 6);
  if (hz === null) throw new RomError(`not a frequency: '${t}'`);
  return hz > 0 ? hz : null;
}

/** Exact minimal decimal of hz / 10^shift (shift 3 = kHz, 6 = MHz). */
function decimal(hz: number, shift: number): { whole: string; frac: string } {
  const unit = 10 ** shift;
  const whole = Math.floor(hz / unit);
  const frac = String(hz - whole * unit).padStart(shift, '0').replace(/0+$/, '');
  return { whole: String(whole), frac };
}

export function fmtMHz(hz: number): string {
  const { whole, frac } = decimal(hz, 6);
  return `${whole}.${frac.padEnd(4, '0')}`;
}

export function fmtKHz(hz: number): string {
  const { whole, frac } = decimal(hz, 3);
  return frac ? `${whole}.${frac}` : whole;
}

export function parseStep(text: string): number {
  const t = (text ?? '').trim();
  const hz = parseScaled(t, 3);
  if (hz === null) throw new RomError(`not a channel spacing: '${t}'`);
  if (!STEPS_HZ.includes(hz)) {
    throw new RomError(`spacing ${t} kHz not supported (use ${STEPS_HZ.map(fmtKHz).join(', ')})`);
  }
  return hz;
}

function toNibbles(value: number, count: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(Math.floor(value / 16 ** i) % 16);
  return out;
}

function fromNibbles(data: ArrayLike<number>): number {
  let v = 0;
  for (let i = 0; i < data.length; i++) v += data[i] * 16 ** i;
  return v;
}

export function slotAddress(bank: number, channel: number): number {
  return bank * BANK_SIZE + (channel - 1) * RECORD;
}

// ---------- encoding ----------

/** Integer division rounding toward minus infinity (exact for the small integers used here). */
function divFloor(a: number, b: number): number {
  const q = Math.trunc(a / b);
  return a % b !== 0 && a < 0 !== b < 0 ? q - 1 : q;
}

/** 8 bytes A(2) N(3) R(3) for one RX or TX frequency. */
export function encodeHalf(
  freqHz: number, stepHz: number, xtlHz: number, offsetHz: number, round = false,
): Uint8Array {
  if (xtlHz % stepHz !== 0) {
    throw new RomError(`${fmtKHz(stepHz)} kHz spacing is not possible with a ${fmtKHz(xtlHz)} kHz reference`);
  }
  const r = xtlHz / stepHz;
  const diff = freqHz - offsetHz;
  let d: number;
  if (diff % stepHz !== 0) {
    if (!round) {
      const lo = divFloor(diff, stepHz) * stepHz + offsetHz;
      throw new RomError(
        `${fmtMHz(freqHz)} MHz is not on the ${fmtKHz(stepHz)} kHz channel grid ` +
          `(nearest: ${fmtMHz(lo)} or ${fmtMHz(lo + stepHz)}); use "Round" to snap to the nearest channel`,
      );
    }
    // int(d + 1/2) with d = diff / step, exactly (truncates toward zero as rom.py does)
    d = Math.trunc((2 * diff + stepHz) / (2 * stepHz));
  } else {
    d = diff / stepHz;
  }
  const n = divFloor(d, PRESCALE);
  const a = d - n * PRESCALE;
  if (d < 0 || n > 0xfff || r > 0xfff) {
    throw new RomError(`${fmtMHz(freqHz)} MHz is out of range for this radio`);
  }
  return Uint8Array.from([...toNibbles(a, 2), ...toNibbles(n, 3), ...toNibbles(r, 3)]);
}

export function encodeChannel(ch: Channel, xtlHz: number, round = false): Uint8Array {
  const out = new Uint8Array(RECORD).fill(EMPTY);
  out.set(encodeHalf(ch.rxHz, ch.stepHz, xtlHz, RX_OFFSET_HZ, round), 0);
  if (ch.txHz !== null) out.set(encodeHalf(ch.txHz, ch.stepHz, xtlHz, 0, round), 8);
  return out;
}

export function buildRom(chs: Channel[], xtlHz: number, size = ROM_SIZE, round = false): Uint8Array {
  const rom = new Uint8Array(size).fill(EMPTY);
  for (const ch of chs) {
    const addr = slotAddress(ch.bank, ch.channel);
    if (addr + RECORD > size) throw new RomError(`bank ${ch.bank} does not fit in a ${size}-byte ROM`);
    try {
      rom.set(encodeChannel(ch, xtlHz, round), addr);
    } catch (e) {
      if (e instanceof RomError) throw new RomError(`bank ${ch.bank} ch ${ch.channel}: ${e.message}`);
      throw e;
    }
  }
  return rom;
}

// ---------- decoding ----------

export interface Slot {
  bank: number;
  channel: number;
  address: number;
  rxHz: number | null;
  txHz: number | null;
  stepHz: number | null;
  problem: string;
}

export function decodeHalf(
  data: ArrayLike<number>, xtlHz: number, offsetHz: number,
): { freqHz: number; stepHz: number } {
  for (let i = 0; i < 8; i++) if (data[i] > 0xf) throw new RomError('bytes are not nibbles (>0x0F)');
  const a = fromNibbles([data[0], data[1]]);
  const n = fromNibbles([data[2], data[3], data[4]]);
  const r = fromNibbles([data[5], data[6], data[7]]);
  if (r === 0) throw new RomError('reference divider R is 0');
  if (xtlHz % r !== 0) throw new RomError('not a valid step');
  const stepHz = xtlHz / r;
  return { freqHz: (n * PRESCALE + a) * stepHz + offsetHz, stepHz };
}

const XTLS_HZ = [1_500_000, 6_000_000];

/** Work out the PLL reference from the R values in the ROM; null if nothing matches. */
export function detectXtl(rom: Uint8Array): number | null {
  const lookup = new Map<number, number>();
  for (const xtl of XTLS_HZ) for (const step of STEPS_HZ) lookup.set(xtl / step, xtl);
  const votes = new Map<number, number>();
  for (let addr = 0; addr + RECORD <= rom.length; addr += RECORD) {
    if (rom[addr] === EMPTY) continue;
    let ok = true;
    for (let i = 0; i < 8; i++) if (rom[addr + i] > 0xf) ok = false;
    if (!ok) continue;
    const xtl = lookup.get(fromNibbles(rom.subarray(addr + 5, addr + 8)));
    if (xtl) votes.set(xtl, (votes.get(xtl) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestVotes = 0;
  for (const [xtl, v] of votes) {
    if (v > bestVotes) {
      best = xtl;
      bestVotes = v;
    }
  }
  return best;
}

/** A Slot for every non-empty record. */
export function readRom(rom: Uint8Array, xtlHz: number): Slot[] {
  const slots: Slot[] = [];
  for (let addr = 0; addr + RECORD <= rom.length; addr += RECORD) {
    const rec = rom.subarray(addr, addr + RECORD);
    if (rec.every((b) => b === EMPTY)) continue;
    const idx = addr / RECORD;
    const s: Slot = {
      bank: Math.floor(idx / SLOTS_PER_BANK), channel: (idx % SLOTS_PER_BANK) + 1, address: addr,
      rxHz: null, txHz: null, stepHz: null, problem: '',
    };
    try {
      if (rec[0] === EMPTY) throw new RomError('RX half is empty but TX is set');
      const rx = decodeHalf(rec.subarray(0, 8), xtlHz, RX_OFFSET_HZ);
      s.rxHz = rx.freqHz;
      s.stepHz = rx.stepHz;
      if (!STEPS_HZ.includes(rx.stepHz)) {
        throw new RomError(`RX step ${fmtKHz(rx.stepHz)} kHz is not valid for a ${fmtKHz(xtlHz)} kHz reference`);
      }
      if (!rec.subarray(8).every((b) => b === EMPTY)) {
        const tx = decodeHalf(rec.subarray(8), xtlHz, 0);
        s.txHz = tx.freqHz;
        if (tx.stepHz !== rx.stepHz) {
          throw new RomError(`RX/TX steps differ (${fmtKHz(rx.stepHz)} vs ${fmtKHz(tx.stepHz)} kHz)`);
        }
      }
      if (s.channel > MAX_CHANNEL) s.problem = `slot ${s.channel} is beyond channel ${MAX_CHANNEL}`;
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      s.rxHz = s.txHz = s.stepHz = null;
      s.problem = `corrupt record: ${e.message}`;
    }
    slots.push(s);
  }
  return slots;
}

// ---------- grid helpers ----------

/** First step in preference order 25, 12.5, 10, 5, 30 kHz that puts rx (minus the RX offset) and tx on grid. */
export function bestStep(rxHz: number, txHz: number | null, xtlHz: number): number | null {
  for (const step of [25000, 12500, 10000, 5000, 30000]) {
    if (xtlHz % step !== 0) continue;
    if ((rxHz - RX_OFFSET_HZ) % step !== 0) continue;
    if (txHz !== null && txHz % step !== 0) continue;
    return step;
  }
  return null;
}

/** Nearest on-grid frequency (rom.py rounding: floor(d + 1/2)). */
export function nearestOnGrid(freqHz: number, stepHz: number, offsetHz: number): number {
  const d = divFloor(2 * (freqHz - offsetHz) + stepHz, 2 * stepHz);
  return d * stepHz + offsetHz;
}
