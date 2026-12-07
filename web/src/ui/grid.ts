// DOM-free helpers for the Channels grid (tested in test/grid.test.ts).
// Zones are 1-based on screen and in pasted text; the data (Row.bank) stays 0-based.
import { blankRow, isBlank, type Project, type Row } from '../core/project';
import { offsetText } from './readview';
import { RADIOS, RX_OFFSET_HZ, bestStep, fmtMHz, nearestOnGrid, parseMHz, parseStep } from '../core/rom';

const num = (s: string): number => (/^[+-]?\d+$/.test(s.trim()) ? Number(s.trim()) : Infinity);

/** Sort by bank then channel (numeric). Rows with a bad/blank number follow; fully blank rows are last. Stable. */
export function sortRows(rows: Row[]): Row[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((x, y) => {
      const bx = isBlank(x.r), by = isBlank(y.r);
      if (bx !== by) return bx ? 1 : -1;
      const a = num(x.r.bank), b = num(y.r.bank);
      if (a !== b) return a < b ? -1 : 1;
      const c = num(x.r.channel), d = num(y.r.channel);
      if (c !== d) return c < d ? -1 : 1;
      return x.i - y.i;
    })
    .map((e) => e.r);
}

export interface FillSpec {
  startCh: number;
  startHz: number;
  stepHz: number;
  count: number;
  /** 0-based bank for the new rows; default: the bank of the row at `at` (or of the last row). */
  bank?: string;
}

/** UNIPROG3 "Sequence": rows `at`.. get channel startCh+i, rx = tx = startHz + i*stepHz, in `f.bank`. Existing rows
 *  there are replaced; rows are appended as needed. With `targets` (row indices, e.g. the rows visible under a zone
 *  filter) run k goes to targets[k] and the rest are appended, so hidden rows are never touched. */
export function fillRows(rows: Row[], at: number, f: FillSpec, targets?: number[]): Row[] {
  const out = rows.slice();
  const bank = f.bank ?? (rows[at] ?? rows[rows.length - 1])?.bank ?? '';
  for (let i = 0; i < f.count; i++) {
    const hz = fmtMHz(f.startHz + i * f.stepHz);
    const r: Row = { ...blankRow(), bank, channel: String(f.startCh + i), rx: hz, tx: hz };
    const idx = targets ? targets[i] ?? out.length : at + i;
    if (idx < out.length) out[idx] = r;
    else out.push(r);
  }
  return out;
}

const hasTone = (r: Row) => r.txTone.trim() !== '' && !/^(none|off)$/i.test(r.txTone.trim());

/** Rows with a Tx tone set (as analyze counts them). */
export const countTones = (rows: Row[]): number => rows.filter(hasTone).length;

/** Every row with its Tx tone cleared (for a radio without CTCSS). */
export const clearTones = (rows: Row[]): Row[] => rows.map((r) => (r.txTone === '' ? r : { ...r, txTone: '' }));

/** Round Rx and Tx to the channel grid. The step is the row's spacing; with Auto, the step that fits Rx (so a valid Rx
 *  never moves), else 25 kHz on the KG107 and 12.5 kHz on the Sawtron 999. Rx is on the grid offset by 21.6 MHz, Tx on
 *  the plain grid. Throws RomError for an invalid spacing. */
export function roundRow(r: Row, radio: Project['radio']): Row {
  const rx = parseMHz(r.rx);
  let step: number;
  if (r.spacing.trim() !== '') step = parseStep(r.spacing);
  else step = (rx !== null ? bestStep(rx, null, RADIOS[radio].xtlHz) : null) ?? (radio === 'kg107' ? 25_000 : 12_500);
  const out = { ...r };
  if (rx !== null) out.rx = fmtMHz(nearestOnGrid(rx, step, RX_OFFSET_HZ));
  const tx = parseMHz(r.tx);
  if (tx !== null) out.tx = fmtMHz(nearestOnGrid(tx, step, 0));
  return out;
}

/** Paste tab-separated rows from a spreadsheet starting at row `at` and column `from` (the cell pasted into; the Paste
 *  dialog uses 'bank'). Columns in grid order from there: zone (1-based), ch, rx, tx, spacing, tone (only when
 *  `withTone`), name. Columns missing from a line leave that field unchanged; rows are appended as needed. With `targets`
 *  (row indices, e.g. the rows visible under a zone filter) line k goes to targets[k] and lines beyond them are appended
 *  as new rows in `newBank` (a zone column in the paste still wins), so hidden rows are never touched. A leading "Zone"
 *  header line is skipped when the paste starts at the zone column. */
export function pasteRows(
  rows: Row[], at: number, text: string, withTone = true, targets?: number[], newBank = '', from: keyof Row = 'bank',
): Row[] {
  const lines = text.split(/\r?\n/);
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  const all: (keyof Row)[] = withTone
    ? ['bank', 'channel', 'rx', 'tx', 'spacing', 'txTone', 'name']
    : ['bank', 'channel', 'rx', 'tx', 'spacing', 'name'];
  const keys = all.slice(Math.max(0, all.indexOf(from)));
  if (keys[0] === 'bank' && lines.length && /^zone$/i.test(lines[0].split('\t')[0].trim())) lines.shift();
  const out = rows.slice();
  lines.forEach((line, i) => {
    const cells = line.split('\t');
    const idx = targets ? targets[i] ?? out.length : at + i;
    const r = { ...(out[idx] ?? { ...blankRow(), bank: targets ? newBank : '' }) };
    keys.forEach((k, c) => {
      if (c >= cells.length) return;
      const v = cells[c].trim();
      if (targets && k === 'bank' && v === '') return;   // filtered paste: an empty zone cell keeps the row's zone
      r[k] = k === 'bank' && /^\d+$/.test(v) ? String(Number(v) - 1) : v;
    });
    out[idx] = r;
  });
  return out;
}

/** The Offset column: from the row's typed Rx / Tx, '' if either is blank or not a frequency. */
export function rowOffset(r: Row): string {
  try {
    return offsetText(parseMHz(r.rx), parseMHz(r.tx));
  } catch {
    return '';
  }
}
