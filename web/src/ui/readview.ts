// DOM-free helpers for the Read tab.
import { formatKgCsv } from '../core/csv';
import type { Channel, Slot } from '../core/rom';

export interface Zone {
  bank: number;   // 0-based, as in the data
  slots: Slot[];
}

/** Slots grouped by bank, in bank order (the order readRom gives them). */
export function groupByZone(slots: Slot[]): Zone[] {
  const out: Zone[] = [];
  for (const s of slots) {
    let z = out.find((x) => x.bank === s.bank);
    if (!z) out.push((z = { bank: s.bank, slots: [] }));
    z.slots.push(s);
  }
  return out.sort((a, b) => a.bank - b.bank);
}

/** kg2bin CSV of the good slots (corrupt ones left out; names and tones are not stored in an image). */
export function readCsv(slots: Slot[]): string {
  const chs: Channel[] = slots.filter((s) => !s.problem).map((s) => ({
    bank: s.bank, channel: s.channel, rxHz: s.rxHz!, txHz: s.txHz, stepHz: s.stepHz!, name: '', txToneDHz: null,
  }));
  return formatKgCsv(chs);
}

/** File name without its last extension. */
export function baseName(name: string): string {
  const f = name.split(/[\\/]/).pop() ?? name;
  return f.replace(/\.[^.]*$/, '') || f;
}
