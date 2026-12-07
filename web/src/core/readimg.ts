// Read an EPROM image (2, 4, 8, 16, 32 or 64 KB) into Slots and grid Rows.
import { EPROMS } from './eprom';
import { blankRow, type Row } from './project';
import {
  EMPTY, RADIOS, ROM_SIZE, RomError, detectXtl, fmtKHz, fmtMHz, readRom,
  type RadioId, type Slot,
} from './rom';

export interface ReadResult {
  radio: RadioId | null;
  xtlHz: number | null;
  size: number;
  mirrored: boolean;
  slots: Slot[];
  rows: Row[];
  problems: string[];
}

/** True if data is copies of its first `period` bytes. */
function repeats(data: Uint8Array, period: number): boolean {
  if (data.length % period) return false;
  for (let i = period; i < data.length; i++) if (data[i] !== data[i - period]) return false;
  return true;
}

export function readImage(data: Uint8Array, radio?: RadioId): ReadResult {
  const problems: string[] = [];
  if (!EPROMS.some((e) => e.size === data.length)) {
    throw new RomError(`${data.length} bytes is not an EPROM image size (2, 4, 8, 16, 32 or 64 KB)`);
  }
  // A chip built for a job with fewer zones holds those zones repeated (see eprom.ts chipImage):
  // read the smallest repeating block (2 KB = zone 1, 4 KB = zones 1-2, 8 KB = all four).
  const period = [0x800, 0x1000, ROM_SIZE].find((p) => p <= data.length && repeats(data, p));
  const img = new Uint8Array(ROM_SIZE).fill(EMPTY);
  img.set(data.subarray(0, period ?? ROM_SIZE), 0);
  const mirrored = period !== undefined && period < data.length;
  if (period === undefined) problems.push('the 8 KB copies differ: showing the first');

  const xtlHz = radio ? RADIOS[radio].xtlHz : detectXtl(img);
  const id: RadioId | null = radio ?? (Object.values(RADIOS).find((r) => r.xtlHz === xtlHz)?.id ?? null);
  if (xtlHz === null || id === null) {
    problems.push("can't tell the radio type: choose it");
    return { radio: null, xtlHz: null, size: data.length, mirrored, slots: [], rows: [], problems };
  }

  const slots = readRom(img, xtlHz);
  const rows = slots.filter((s) => !s.problem).map((s): Row => ({
    ...blankRow(),
    bank: String(s.bank),
    channel: String(s.channel),
    rx: fmtMHz(s.rxHz!),
    tx: s.txHz === null ? '' : fmtMHz(s.txHz),
    spacing: fmtKHz(s.stepHz!),
  }));
  return { radio: id, xtlHz, size: data.length, mirrored, slots, rows, problems };
}
