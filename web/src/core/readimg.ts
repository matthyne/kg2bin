// Read an EPROM image (2, 8, 16, 32 or 64 KB) into Slots and grid Rows.
import { splitBanks } from './eprom';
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

export function readImage(data: Uint8Array, radio?: RadioId): ReadResult {
  const problems: string[] = [];
  let img: Uint8Array;
  let mirrored = false;
  if (data.length === 2048) {
    img = new Uint8Array(ROM_SIZE).fill(EMPTY);   // bank 0 only
    img.set(data, 0);
  } else if (data.length === ROM_SIZE) {
    img = data;
  } else {
    const sp = splitBanks(data);
    if (!sp) throw new RomError(`${data.length} bytes is not an EPROM image size (2, 8, 16, 32 or 64 KB)`);
    img = sp.banks[0];
    mirrored = sp.mirrored;
    if (!mirrored) problems.push('the 8 KB copies differ: showing the first');
  }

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
