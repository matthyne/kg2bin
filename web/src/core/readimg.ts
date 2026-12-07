// Read an EPROM image (2, 4, 8, 16, 32 or 64 KB) into Slots and grid Rows.
import { EPROMS } from './eprom';
import { isKm150, km150Labels, km150Slots } from './km150';
import { blankRow, type Row } from './project';
import {
  EMPTY, RADIOS, ROM_SIZE, RomError, detectXtl, fmtKHz, fmtMHz, readRom,
  type RadioId, type Slot,
} from './rom';

export interface ReadResult {
  radio: RadioId | null;     // for a KM150 image: kg107, the radio its channels load into
  model: 'km150' | null;     // set when the image is another radio's layout (read only)
  labels: string[];          // text found in the image (KM150 labels)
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
  const none = { model: null, labels: [] as string[] };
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

  if (!radio && isKm150(img)) {
    // Another Kyodo model, read only: its channels load into a KG107 project (also 2 m VHF).
    const slots = km150Slots(img);
    problems.push('Kyodo KM150 image (read only; layout worked out from one image, not checked on a radio). '
      + 'Load into editor puts its channels in a KG107 project, with spacing on Auto');
    const rows = slots.filter((s) => !s.problem).map((s): Row => ({
      ...blankRow(), bank: '0', channel: String(s.channel), rx: fmtMHz(s.rxHz!), tx: fmtMHz(s.txHz!),
    }));
    return { radio: 'kg107', model: 'km150', labels: km150Labels(img), xtlHz: null, size: data.length, mirrored, slots, rows, problems };
  }

  const xtlHz = radio ? RADIOS[radio].xtlHz : detectXtl(img);
  const id: RadioId | null = radio ?? (Object.values(RADIOS).find((r) => r.xtlHz === xtlHz)?.id ?? null);
  if (xtlHz === null || id === null) {
    problems.push("can't tell the radio type: choose it");
    return { radio: null, ...none, xtlHz: null, size: data.length, mirrored, slots: [], rows: [], problems };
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
  return { radio: id, ...none, xtlHz, size: data.length, mirrored, slots, rows, problems };
}
