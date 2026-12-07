// DOM-free helpers for Open / Import: which dropped file to use, and how an import lands in the project.
import { isBlank, zonesNeeded, type Project, type Row } from '../core/project';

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

/** True when the first line is a kg2bin CSV header (bank, channel and rx_freq columns). */
export function isKgCsv(text: string): boolean {
  const first = text.replace(/^﻿/, '').split(/\r\n|\r|\n/).find((l) => l.trim()) ?? '';
  const cols = first.split(',').map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase());
  return ['bank', 'channel', 'rx_freq'].every((c) => cols.includes(c));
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
