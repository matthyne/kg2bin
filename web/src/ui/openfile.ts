// DOM-free helpers for Open / Import: which dropped file to use, and how an import lands in the project.
import { isBlank, zonesNeeded, type Project, type Row } from '../core/project';
import { RomError } from '../core/rom';

export type OpenKind = 'bin' | 'chl' | 'json' | 'table' | 'job' | 'unknown';

const KINDS: [OpenKind, RegExp][] = [
  ['bin', /\.(bin|rom|eprom)$/i], ['chl', /\.chl$/i], ['json', /\.json$/i], ['table', /\.(csv|txt|tsv)$/i], ['job', /\.job$/i],
];

/** Which of the opened files to act on (an image, then a .CHL, a project, a table; a .JOB alone has no channels). */
export function pickOpen(files: { name: string }[]): { kind: OpenKind; index: number } | null {
  if (!files.length) return null;
  for (const [kind, re] of KINDS) {
    const index = files.findIndex((f) => re.test(f.name));
    if (index >= 0) return { kind, index };
  }
  return { kind: 'unknown', index: 0 };
}

/** The project after an import. Replace swaps the rows (zones follow the rows, as Read's Load does; the name
 *  changes only if given); append puts the new rows after the non-blank ones (4 zones stay on). */
export function applyImport(p: Project, rows: Row[], mode: 'replace' | 'append', name?: string): { project: Project; zonesTurnedOn: boolean } {
  const all = mode === 'replace' ? rows : [...p.rows.filter((r) => !isBlank(r)), ...rows];
  const zones = mode === 'append' && p.zones === 4 ? 4 : zonesNeeded(all);
  return {
    project: { ...p, name: mode === 'replace' && name ? name : p.name, zones, rows: all.map((r) => ({ ...r })) },
    zonesTurnedOn: zones === 4 && p.zones === 2,
  };
}

const zoneOf = (r: Row): number | null => (/^\d+$/.test(r.bank.trim()) ? Number(r.bank.trim()) : null);

/** The zones (0-based banks) an example's rows use, ascending. */
export function exampleZones(rows: Row[]): number[] {
  return [...new Set(rows.filter((r) => !isBlank(r)).map(zoneOf).filter((z): z is number => z !== null))].sort((a, b) => a - b);
}

/** Target zones (0-based) for `count` example zones starting at `to`, or null if they don't all fit in zones 1-4. */
export function targetZones(count: number, to: number): number[] | null {
  if (count < 1 || to < 0 || to + count > 4) return null;
  return Array.from({ length: count }, (_, k) => to + k);
}

/** Target zones that already hold channels (non-blank rows). */
export function zonesWithChannels(p: Project, targets: number[]): number[] {
  return targets.filter((z) => p.rows.some((r) => !isBlank(r) && zoneOf(r) === z));
}

/** Put the example's zones `from` (0-based, in order) into consecutive zones from `to`, as if those zones were empty:
 *  every row already in a target zone goes; other rows keep their order, the new rows follow, blank rows last.
 *  Whole zones only: RomError if they don't fit. Zones 3-4 turn the 4-zone option on. */
export function addExampleZones(p: Project, rows: Row[], from: number[], to: number):
  { project: Project; zonesTurnedOn: boolean; added: number; targets: number[] } {
  const targets = targetZones(from.length, to);
  if (!targets) throw new RomError(`${from.length} zone${from.length === 1 ? '' : 's'} won't fit from zone ${to + 1}: pick zone 1-${5 - from.length}`);
  const added = from.flatMap((z, k) => rows.filter((r) => !isBlank(r) && zoneOf(r) === z).map((r) => ({ ...r, bank: String(targets[k]) })));
  const kept = p.rows.filter((r) => !isBlank(r) && !targets.includes(zoneOf(r) ?? -1));
  const blanks = p.rows.filter(isBlank);
  const zones: 2 | 4 = p.zones === 4 || targets.some((z) => z >= 2) ? 4 : 2;
  return {
    project: { ...p, zones, rows: [...kept, ...added, ...blanks].map((r) => ({ ...r })) },
    zonesTurnedOn: zones === 4 && p.zones === 2, added: added.length, targets,
  };
}
