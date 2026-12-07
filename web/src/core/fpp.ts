// Import from WebFPP (the FM900 CPS): its .json project and the FM900 .CHL channel file.
// FM900 Tx '' means simplex (Tx = Rx); 'X...' means receive only. Flags, power and scan are dropped.
import { TONES_DHZ } from './ctcss';
import { applyGrid, applyPlacement, applyTone, type ImportRow } from './import';
import { blankRow } from './project';
import { fmtMHz, MAX_CHANNEL, parseMHz, RomError, type RadioId } from './rom';

// FM900 CTCSS letter code -> Hz (DS:0x0B8C of FM900.EXE).
const CTCSS: [string, number][] = [
  ['Q', 67.0], ['R', 71.9], ['S', 74.4], ['T', 77.0], ['U', 79.7], ['I', 82.5], ['V', 85.4], ['A', 88.5],
  ['W', 91.5], ['J', 94.8], ['B', 100.0], ['K', 103.5], ['C', 107.2], ['L', 110.9], ['D', 114.8], ['M', 118.8],
  ['E', 123.0], ['N', 127.3], ['F', 131.8], ['O', 136.5], ['G', 141.3], ['P', 146.2], ['H', 151.4], ['X', 156.7],
  ['Y', 162.2], ['0', 167.9], ['1', 173.8], ['2', 180.2], ['3', 186.2], ['4', 192.8], ['5', 203.5], ['6', 210.7],
  ['7', 218.1], ['8', 225.7], ['9', 233.6], ['*', 241.8], ['#', 250.3], ['=', 97.4],
];
const HZ_BY_LETTER = new Map(CTCSS);

/** Tenths of Hz for an FM900 CTCSS letter, or null if unknown / not a KG107 tone. */
function dHzFromLetter(code: string): number | null {
  const hz = HZ_BY_LETTER.get(code);
  if (hz === undefined) return null;
  const d = Math.round(hz * 10);
  return TONES_DHZ.includes(d) ? d : null;
}

function mhz(s: string): string {
  try {
    const hz = parseMHz(s);
    return hz === null ? s.trim() : fmtMHz(hz);
  } catch {
    return s.trim();
  }
}

export function isFppProject(obj: unknown): boolean {
  return typeof obj === 'object' && obj !== null && (obj as { format?: unknown }).format === 'fm900-web';
}

export interface FppOptions { radio: RadioId; zones: 2 | 4 }
type FppRow = { num: string; rx: string; tx: string; ctcss: string; name?: string };

export function rowsFromFppRows(rows: FppRow[], o: FppOptions): ImportRow[] {
  let prev = 0;
  return rows.map((r) => {
    const n = parseInt(r.num, 10);
    const num = Number.isNaN(n) ? prev + 1 : n;
    prev = num;
    const res: ImportRow = {
      include: true, ok: true, reason: '', mode: 'FM',
      source: [r.num, r.rx, r.tx, r.ctcss ?? '', r.name ?? ''],
      row: { ...blankRow(), name: r.name ?? '' },
    };
    const rx = mhz(r.rx);
    const t = (r.tx ?? '').trim();
    const tx = /^x/i.test(t) ? '' : t === '' ? rx : mhz(t);
    res.row.rx = rx;
    res.row.tx = tx;
    try {
      const rxHz = parseMHz(rx);
      if (rxHz === null) throw new RomError('no frequency');
      const txHz = tx === '' ? null : parseMHz(tx);
      if (tx !== '' && txHz === null) throw new RomError(`not a frequency: '${tx}'`);
      applyGrid(res, rxHz, txHz, o.radio);
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      res.reason = res.reason ? `${res.reason}; ${e.message}` : e.message;
      res.ok = false;
      res.include = false;
    }
    applyPlacement(res, Math.max(num, 1) - 1, o.zones);
    const code = (r.ctcss ?? '').trim();
    if (code) {   // after placement: applyTone drops a tone outside zone 1
      const d = dHzFromLetter(code);
      const msg = d === null ? `unknown CTCSS code ${code}: tone not imported` : '';
      if (d !== null) {
        applyTone(res, d, o.radio);
      } else res.reason = res.reason ? `${res.reason}; ${msg}` : msg;
    }
    return res;
  });
}

export function rowsFromFppProject(obj: unknown, o: FppOptions): ImportRow[] {
  const rows = (obj as { rows?: unknown }).rows;
  return rowsFromFppRows(Array.isArray(rows) ? rows : [], o);
}

function latin1(b: Uint8Array): string {
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return s;
}
function cstr(b: Uint8Array): string {
  const z = b.indexOf(0);
  return latin1(z >= 0 ? b.subarray(0, z) : b);
}

/** FM900 .CHL: 24-byte records (num u16, rx[9], tx[9], flags u16, ctcss[2]); the list ends at the first empty slot. */
export function rowsFromChl(data: Uint8Array, o: FppOptions): ImportRow[] {
  const rows: FppRow[] = [];
  for (let i = 0; i + 24 <= data.length; i += 24) {
    const r = data.subarray(i, i + 24);
    if (r[0] === 0 && r[1] === 0) break;
    // byte 23 is often junk when byte 22 is 0 (no CTCSS)
    const ctcss = !r[22] ? '' : r[23] === 0 ? cstr(r.subarray(22, 24)) : latin1(r.subarray(22, 24)) + '?';
    rows.push({ num: String(r[0] | (r[1] << 8)), rx: cstr(r.subarray(2, 11)), tx: cstr(r.subarray(11, 20)), ctcss });
  }
  return rowsFromFppRows(rows, o);
}
