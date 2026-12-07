// Read an EPROM image (2, 4, 8, 16, 32 or 64 KB) into Slots and grid Rows.
import { EPROMS } from './eprom';
import { isKm150, keyModel, km150Labels, km150Slots } from './km150';
import { blankRow, type Row } from './project';
import {
  EMPTY, RADIOS, ROM_SIZE, RomError, detectXtl, fmtKHz, fmtMHz, readRom,
  type RadioId, type Slot,
} from './rom';

export interface ReadResult {
  radio: RadioId | null;     // for a Key KM image: the radio its channels load into (KM150 -> kg107, KM450 -> saw999)
  model: 'km150' | 'km450' | null;   // set when the image is a Key KM radio's layout (read only)
  labels: string[];          // text found in the image (KM labels)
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
    // A Key KM150 / KM450, read only: its channels load into the KG107 (VHF) or Sawtron 999 (UHF).
    const slots = km150Slots(img);
    const model = keyModel(slots);
    const into: RadioId = model === 'km450' ? 'saw999' : 'kg107';
    problems.push(`Key ${model.toUpperCase()} image (read only). Load into editor puts its channels in a ${RADIOS[into].label} `
      + 'project with spacing on Auto; its 2nd bank of 40 (reverse repeater) becomes channels 41-80');
    const rows = slots.filter((s) => !s.problem).map((s): Row => ({
      ...blankRow(), bank: '0', channel: String(s.channel), rx: fmtMHz(s.rxHz!), tx: fmtMHz(s.txHz!),
      name: s.channel > 40 ? `Bank 2 ch ${s.channel - 40}` : '',
    }));
    return { radio: into, model, labels: km150Labels(img), xtlHz: null, size: data.length, mirrored, slots, rows, problems };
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
