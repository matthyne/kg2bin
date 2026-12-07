// EPROM parts. The channel image is 8 KB: four 2 KB zones (banks), addr = bank·2048 + (ch−1)·16.
// A stock VHF KG107 takes a 2716 (2 KB, zone 1 only); 2732 holds zones 1-2; 2764 holds all four.
// Larger parts (27128-27512) drop into the 2764 socket with their extra address lines on pins
// the board holds at a fixed level, and a big chip in a radio built for a small one has the same
// problem with A11/A12. So the zones the job uses are repeated to fill the chip: whatever level
// the unused address lines sit at, the radio reads the job's channels.
//
// This is post-processing only: analyze() always makes the 8 KB image the Python CLI writes.
import { RomError, ROM_SIZE as IMG_SIZE } from './rom';

export type EpromPart = '2716' | '2732' | '2764' | '27128' | '27256' | '27512';

export interface EpromInfo {
  part: EpromPart;
  size: number;      // bytes
  minipro: string;   // minipro -p device name
  pins: 24 | 28;
}

export const ZONE_SIZE = 0x800;

export const EPROMS: EpromInfo[] = [
  { part: '2716', size: 0x800, minipro: '2716', pins: 24 },
  { part: '2732', size: 0x1000, minipro: '2732', pins: 24 },
  { part: '2764', size: 0x2000, minipro: '2764', pins: 28 },
  { part: '27128', size: 0x4000, minipro: '27128', pins: 28 },
  { part: '27256', size: 0x8000, minipro: '27C256', pins: 28 },
  { part: '27512', size: 0x10000, minipro: '27C512', pins: 28 },
];

export const DEFAULT_EPROM: EpromPart = '2764';

export function eprom(part: string | undefined): EpromInfo {
  return EPROMS.find((e) => e.part === part) ?? EPROMS.find((e) => e.part === DEFAULT_EPROM)!;
}

/** The highest zone (1-4) any channel uses; 1 when there are none. */
export function zonesUsed(chs: { bank: number }[]): number {
  return chs.reduce((m, c) => Math.max(m, c.bank + 1), 1);
}

function zoneText(n: number): string {
  return n === 1 ? 'zone 1 only' : `zones 1-${n}`;
}

/** Bytes of the 8 KB image that are repeated: 1, 2 or 4 zones (3 zones need the whole image). */
export function blockSize(used: number): number {
  return (used <= 1 ? 1 : used <= 2 ? 2 : 4) * ZONE_SIZE;
}

/** The chip file: the first 1, 2 or 4 zones of the image repeated to fill the part. */
export function chipImage(img: Uint8Array, part: string | undefined, used: number): Uint8Array {
  if (img.length !== IMG_SIZE) throw new RomError('image must be 8192 bytes');
  const chip = eprom(part);
  if (used * ZONE_SIZE > chip.size) {
    throw new RomError(`a ${chip.part} (${chip.size / 1024} KB) holds ${zoneText(chip.size / ZONE_SIZE)}; this job uses zone ${used}`);
  }
  const block = Math.min(blockSize(used), chip.size);
  const out = new Uint8Array(chip.size);
  for (let o = 0; o < chip.size; o += block) out.set(img.subarray(0, block), o);
  return out;
}

/** Describes what chipImage does for the hint line. */
export function chipNote(part: string | undefined, used: number): string {
  const chip = eprom(part);
  if (used * ZONE_SIZE > chip.size) return '';
  const block = Math.min(blockSize(used), chip.size);
  if (block === chip.size) return '';
  return `${zoneText(block / ZONE_SIZE).replace(' only', '')} repeated ${chip.size / block} times to fill the ${chip.part}`;
}

/** The part a project is built for. A 4-zone radio selects zones 3-4 with an address line a 2716 or 2732
 *  doesn't have, so a 4-zone project uses at least a 2764 whatever smaller part is stored. */
export function projectPart(p: { zones: number; eprom?: string }): EpromInfo {
  const chip = eprom(p.eprom);
  return p.zones === 4 && chip.size < IMG_SIZE ? eprom('2764') : chip;
}

/** Zones the chip file is built from: all 4 for a 4-zone project (zones 3-4 stay blank, never copies
 *  of zones 1-2), otherwise the zones the channels use (repeated to fill the part). */
export function chipZones(p: { zones: number }, chs: { bank: number }[]): number {
  return p.zones === 4 ? 4 : zonesUsed(chs);
}
