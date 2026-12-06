// DOM-free helpers for the Channels grid (tested in test/grid.test.ts).
// Zones are 1-based on screen and in pasted text; the data (Row.bank) stays 0-based.
import { blankRow, isBlank, type Row } from '../core/project';
import { fmtMHz } from '../core/rom';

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
}

/** UNIPROG3 "Sequence": rows `at`.. get channel startCh+i, rx = tx = startHz + i*stepHz, in the bank of the row at `at`
 *  (or of the last row when `at` is past the end). Existing rows there are replaced; rows are appended as needed. */
export function fillRows(rows: Row[], at: number, f: FillSpec): Row[] {
  const out = rows.slice();
  const bank = (rows[at] ?? rows[rows.length - 1])?.bank ?? '';
  for (let i = 0; i < f.count; i++) {
    const hz = fmtMHz(f.startHz + i * f.stepHz);
    const r: Row = { ...blankRow(), bank, channel: String(f.startCh + i), rx: hz, tx: hz };
    if (at + i < out.length) out[at + i] = r;
    else out.push(r);
  }
  return out;
}

/** Paste tab-separated rows from a spreadsheet starting at row `at`. Columns in grid order: zone (1-based), ch, rx, tx,
 *  spacing, tone (only when `withTone`), name. Columns missing from a line leave that field unchanged; rows are appended
 *  as needed. With `targets` (row indices, e.g. the rows visible under a zone filter) line k goes to targets[k] and lines
 *  beyond them are appended as new rows in `newBank` (a zone column in the paste still wins), so hidden rows are never touched. A leading "Zone" header line is skipped. */
export function pasteRows(
  rows: Row[], at: number, text: string, withTone = true, targets?: number[], newBank = '',
): Row[] {
  const lines = text.split(/\r?\n/);
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (lines.length && /^zone$/i.test(lines[0].split('\t')[0].trim())) lines.shift();
  const keys: (keyof Row)[] = withTone
    ? ['bank', 'channel', 'rx', 'tx', 'spacing', 'txTone', 'name']
    : ['bank', 'channel', 'rx', 'tx', 'spacing', 'name'];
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
