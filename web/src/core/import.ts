// Import channel lists from other tools' CSV files: CHIRP, RepeaterBook (CHIRP export),
// RadioReference (CSV download or a table copied from the web page), a kg2bin CSV,
// or any table with a header row (columns mapped by name, or by hand in the UI).
import { analyze } from './analyze';
import { TONE_ZONE2, fmtTone, parseTone as parseTableTone } from './ctcss';
import { blankRow, isBlank, newProject, type Row } from './project';
import { bestStep, fmtKHz, fmtMHz, MAX_CHANNEL, parseMHz, RADIOS, RomError, type RadioId } from './rom';

export type Field = 'bank' | 'zone' | 'ch' | 'rx' | 'tx' | 'offset' | 'duplex' | 'tone' | 'txTone' | 'rxTone' | 'toneMode' | 'mode' | 'name';

export const FIELD_LABELS: Record<Field, string> = {
  bank: 'Bank (0-3, kg2bin numbering)', zone: 'Zone (1-4)', ch: 'Channel number', rx: 'Rx / output frequency', tx: 'Tx / input frequency',
  offset: 'Offset (MHz)', duplex: 'Duplex (+ / - / split / off)', tone: 'Tone (CTCSS)', txTone: 'Tx tone',
  rxTone: 'Rx tone (CHIRP TSQL)', toneMode: 'Tone mode (CHIRP)', mode: 'Mode (FM / DMR / P25...)', name: 'Name / description',
};
export const FIELDS = Object.keys(FIELD_LABELS) as Field[];

// Header names (lower case, spaces/punctuation removed) each field is recognised by.
const SYNONYMS: Record<Field, string[]> = {
  bank: ['bank'],                 // 0-based, as in a kg2bin CSV
  zone: ['zone', 'group'],        // 1-based, as on screen
  ch: ['ch', 'chan', 'channel', 'location', 'loc', 'mem', 'memory', 'no', 'number'],
  rx: ['rx', 'frequency', 'freq', 'outputfreq', 'output', 'frequencyoutput', 'rxfreq', 'rxfrequency', 'receive', 'downlink', 'downlinkfreq'],
  tx: ['tx', 'input', 'inputfreq', 'frequencyinput', 'txfreq', 'txfrequency', 'transmit', 'uplink', 'uplinkfreq'],
  offset: ['offset', 'offsetmhz', 'shift'],
  duplex: ['duplex', 'direction', 'offsetdirection'],
  tone: ['tone', 'pltone', 'ctcss', 'pl', 'ctcssdcs', 'tonesquelch', 'accesstone', 'subtone'],
  txTone: ['rtonefreq', 'uplinktone', 'txtone', 'txctcss', 'encode', 'ctcssencode', 'txpl'],
  rxTone: ['ctonefreq', 'downlinktone', 'rxtone', 'rxctcss', 'decode', 'ctcssdecode', 'rxpl', 'tsqtone'],
  toneMode: ['tonemode'],
  mode: ['mode', 'emission', 'modulation', 'type', 'class'],
  name: ['name', 'alphatag', 'description', 'desc', 'call', 'callsign', 'fcccallsign', 'location', 'tag', 'comment', 'notes', 'label'],
};

export interface Mapping { format: string; header: string[]; map: Partial<Record<Field, number>> }

/** Mapping format of a kg2bin CSV: its rows are imported verbatim (bank, channel, spacing and tone as in the file). */
export const KG_FORMAT = 'kg2bin CSV';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Split text into a table: tab, comma or semicolon separated, double-quote aware. */
export function parseTable(text: string): string[][] {
  const lines = text.replace(/^﻿/, '').split(/\r\n|\r|\n/).filter((l) => l.trim() && !l.trim().startsWith('#'));
  const sample = lines.slice(0, 10);
  const count = (c: string) => sample.join('\n').split(c).length - 1;
  const delim = count('\t') >= sample.length ? '\t' : count(',') >= count(';') ? ',' : ';';
  return lines.map((line) => {
    if (!line.includes(delim) && delim !== '\t') return line.trim().split(/\s+/);
    const out: string[] = [];
    let cur = '', q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch;
      } else if (ch === '"' && cur.trim() === '') { q = true; cur = ''; } else if (ch === delim) { out.push(cur.trim()); cur = ''; } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  });
}

const KG_KEYS = ['bank', 'channel', 'rxfreq'];

/** The one kg2bin CSV detector (Open and the Import dialog both use it): the index of the first of the table's first
 *  5 rows that has bank, channel and rx_freq columns (any case, order or delimiter), else -1. */
export function kgHeaderRow(table: string[][]): number {
  for (let r = 0; r < Math.min(table.length, 5); r++) {
    const keys = table[r].map(norm);
    if (KG_KEYS.every((k) => keys.includes(k))) return r;
  }
  return -1;
}

/** True when the text is a kg2bin CSV (see kgHeaderRow; `#` comment lines are skipped, as parseTable does). */
export const isKgCsv = (text: string): boolean => kgHeaderRow(parseTable(text)) >= 0;

/** The rows of a kg2bin CSV table, cells verbatim by header name: the same rows as parseKgCsv for a file it reads. */
function kgRows(table: string[][], header: number): Row[] {
  const keys = table[header].map(norm);
  const get = (rec: string[], k: string) => { const i = keys.indexOf(k); return i < 0 ? '' : (rec[i] ?? '').trim(); };
  return table.slice(header + 1).filter((rec) => rec.some((c) => c.trim())).map((rec) => ({
    ...blankRow(), bank: get(rec, 'bank'), channel: get(rec, 'channel'), rx: get(rec, 'rxfreq'), tx: get(rec, 'txfreq'),
    spacing: get(rec, 'spacing'), txTone: get(rec, 'txtone'), name: get(rec, 'desc'),
  }));
}

/** Read a kg2bin CSV (Open): like parseKgCsv, but also with `#` comments, `;` or tabs, or any header case. */
export function readKgCsv(text: string): Row[] {
  const t = parseTable(text);
  const h = kgHeaderRow(t);
  if (h < 0) throw new RomError('not a kg2bin CSV (needs bank, channel and rx_freq columns)');
  return kgRows(t, h);
}

/** Find the header row (a kg2bin CSV header, else the first row with a recognised frequency column) and map the columns. */
export function guessMapping(table: string[][]): { mapping: Mapping; start: number } {
  const kg = kgHeaderRow(table);
  if (kg >= 0) {
    const header = table[kg].map((h) => h.trim());
    const keys = header.map(norm);
    const map: Partial<Record<Field, number>> = {};
    for (const [f, k] of [['bank', 'bank'], ['ch', 'channel'], ['rx', 'rxfreq'], ['tx', 'txfreq'], ['txTone', 'txtone'], ['name', 'desc']] as [Field, string][]) {
      if (keys.includes(k)) map[f] = keys.indexOf(k);
    }
    return { mapping: { format: KG_FORMAT, header, map }, start: kg + 1 };
  }
  for (let r = 0; r < Math.min(table.length, 5); r++) {
    const header = table[r].map((h) => h.trim());
    const keys = header.map(norm);
    if (!keys.some((k) => SYNONYMS.rx.includes(k))) continue;
    const map: Partial<Record<Field, number>> = {};
    const taken = new Set<number>();
    // most specific fields first so e.g. "Frequency Input" isn't taken as the Rx column
    for (const f of ['txTone', 'rxTone', 'toneMode', 'tx', 'rx', 'offset', 'duplex', 'tone', 'mode', 'bank', 'zone', 'ch', 'name'] as Field[]) {
      for (const syn of SYNONYMS[f]) {
        const i = keys.findIndex((k, j) => k === syn && !taken.has(j));
        if (i >= 0) { map[f] = i; taken.add(i); break; }
      }
    }
    let format = 'Generic table';
    if (keys.includes('rtonefreq') && keys.includes('duplex')) format = 'CHIRP / RepeaterBook';
    else if (keys.includes('alphatag') || keys.includes('fcccallsign') || keys.includes('frequencyoutput')) format = 'RadioReference';
    if (format === 'CHIRP / RepeaterBook' && map.tone !== undefined) {
      map.toneMode = map.tone;      // CHIRP's "Tone" column is the tone mode (Tone / TSQL / DTCS...)
      delete map.tone;
    }
    if (format === 'RadioReference') {
      const tag = keys.indexOf('alphatag'), desc = keys.indexOf('description');
      if (tag >= 0) map.name = tag; else if (desc >= 0) map.name = desc;
    }
    return { mapping: { format, header, map }, start: r + 1 };
  }
  // no header: positional rx tx tone
  const width = Math.max(0, ...table.map((r) => r.length));
  const pos: Field[] = ['rx', 'tx', 'tone'];
  const map: Partial<Record<Field, number>> = {};
  pos.forEach((f, i) => { if (i < width) map[f] = i; });
  return { mapping: { format: 'No header (rx tx ctcss)', header: Array.from({ length: width }, (_, i) => `Column ${i + 1}`), map }, start: 0 };
}

export interface ImportRow {
  include: boolean;     // default selection
  ok: boolean;          // false = can't be imported at all
  reason: string;       // why it's skipped / flagged
  row: Row;
  source: string[];
  mode: string;
}

export interface ImportOptions { radio: RadioId; zones: 2 | 4; bank: number; firstChannel: number; useFileNumbers: boolean }

const NON_FM = /(dmr|p25|apco|nxdn|d-?star|\bdv\b|dig|tdma|fdma|\bam\b|usb|lsb|ssb|cw|ysf|c4fm|fusion|dpmr|provoice|edacs|ltr|tetra|m17|mototrbo|trunk|data|telm|tlm)/i;

/** Move the decimal point of a plain number left by `digits` places (exact, text only). */
function shiftLeft(t: string, digits: number): string {
  const [a, b = ''] = t.split('.');
  const all = (a + b).padStart(digits + b.length + 1, '0');
  const cut = all.length - b.length - digits;
  return `${all.slice(0, cut)}.${all.slice(cut)}`;
}

/** Loose frequency text -> exact Hz. "146.940", "146.94 MHz", "146,9400", "146940 kHz", "146940000" (Hz). */
function freqHz(s: string): number {
  let t = s.trim().replace(/\s*mhz$/i, '');
  let shift = 0;
  if (/khz$/i.test(t)) { t = t.replace(/\s*khz$/i, ''); shift = 3; }
  if (/^\d+,\d+$/.test(t)) t = t.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) throw new RomError(`not a frequency: ${JSON.stringify(s)}`);
  if (shift === 0 && !t.includes('.') && t.length >= 7) shift = 6;          // plain Hz
  if (shift) t = shiftLeft(t, shift);
  const hz = parseMHz(t);
  if (hz === null) throw new RomError('no frequency');
  return hz;
}

/** Signed offset in Hz: MHz normally; values of 100 or more (like 600 or -5000) are kHz. */
function offsetHz(s: string): number {
  const t = s.trim().replace(/\s*mhz$/i, '');
  const m = /^([+-]?)(\d+(?:\.\d+)?)$/.exec(t);
  if (!m) throw new RomError(`bad offset ${JSON.stringify(s)}`);
  const big = Number(m[2]) >= 100;
  const hz = parseMHz(big ? shiftLeft(m[2], 3) : m[2]);
  return (m[1] === '-' ? -1 : 1) * (hz ?? 0);
}

/** Tone cell -> tenths of Hz; null for none. Throws for DCS or text without a tone. */
function toneCell(s: string): number | null {
  const t = s.trim();
  if (!t || /^(none|off|csq|carrier|-|0|0\.0|n\/a)$/i.test(t)) return null;
  if (/(dcs|dpl|^d\d{3}|nac|ran|cc\d|\bcc\b|\$)/i.test(t)) throw new RomError(`DCS / digital code ${t} isn't supported`);
  const m = /(\d{2,3})(?:\.(\d))?/.exec(t);
  if (!m) throw new RomError(`unknown tone ${JSON.stringify(t)}`);
  return Number(m[1]) * 10 + Number(m[2] ?? 0);
}

type Res = ImportRow;
const note = (res: Res, msg: string) => { res.reason = res.reason ? `${res.reason}; ${msg}` : msg; };
const fail = (res: Res, msg: string) => { note(res, msg); res.include = false; res.ok = false; };

/** Fill spacing from the channel grid (bestStep); not on any grid -> row fails. */
export function applyGrid(res: Res, rxHz: number, txHz: number | null, radio: RadioId): void {
  const step = bestStep(rxHz, txHz, RADIOS[radio].xtlHz);
  if (step === null) fail(res, 'not on any channel grid');
  else res.row.spacing = fmtKHz(step);
}

/** Set the Tx tone (tenths of Hz) with the radio's rules; notes when it can't be kept. Call it after applyPlacement:
 *  a tone outside bank 0 would be a row error (the .CBN has zone 1 only), so it is dropped with a note. */
export function applyTone(res: Res, dHz: number, radio: RadioId): void {
  if (!RADIOS[radio].ctcss) note(res, 'Sawtron 999 has no CTCSS');
  else if (res.row.tx === '') note(res, 'tone dropped: receive-only channel');
  else if (res.row.bank !== '0') note(res, `tone dropped: ${TONE_ZONE2}`);
  else res.row.txTone = fmtTone(parseTableTone(fmtTone(dHz))!);
}

/** A kg2bin CSV: every row as in the file (as Open / parseKgCsv reads it), its problem (from analyze) as the reason.
 *  Bank and channel come from the file, so the zone / first channel options don't apply. */
function convertKg(table: string[][], start: number, o: ImportOptions): ImportRow[] {
  return kgRows(table, start - 1).map((row, k) => {
    const a = analyze({ ...newProject(), radio: o.radio, zones: 4, rows: [row] }).rows[0];
    const reason = a.error || (a.channel === null && !isBlank(row) ? 'no Rx: placeholder, not written to the ROM' : '');
    return { include: true, ok: true, reason, row, source: table[start + k] ?? [], mode: '' };
  });
}

/** Place the row at linear index idx (99 channels per bank); flags banks the radio can't use. */
export function applyPlacement(res: Res, idx: number, zones: 2 | 4): void {
  const bank = Math.floor(idx / MAX_CHANNEL);
  res.row.bank = String(bank);
  res.row.channel = String((idx % MAX_CHANNEL) + 1);
  if (bank >= 4) fail(res, `bank ${bank} out of range 0-3`);
  else if (bank >= zones) note(res, 'needs the 4-zone option');
}

export function convert(table: string[][], start: number, mapping: Mapping, o: ImportOptions): ImportRow[] {
  if (mapping.format === KG_FORMAT) return convertKg(table, start, o);
  const get = (r: string[], f: Field) => (mapping.map[f] !== undefined ? (r[mapping.map[f]!] ?? '').trim() : '');
  let next = o.bank * MAX_CHANNEL + o.firstChannel - 1;     // linear 0-based index over banks of 99
  const out: ImportRow[] = [];
  // CHIRP numbers memories from 0 on many radios: shift so the first one is channel 1
  const fileNums = o.useFileNumbers && mapping.map.ch !== undefined
    ? table.slice(start).map((r) => parseInt(r[mapping.map.ch!] ?? '', 10)).filter((n) => !Number.isNaN(n)) : [];
  const shift = fileNums.length && Math.min(...fileNums) === 0 ? 1 : 0;
  for (const src of table.slice(start)) {
    if (!src.some((c) => c.trim())) continue;
    const mode = get(src, 'mode');
    const res: ImportRow = { include: true, ok: true, reason: '', source: src, mode, row: { ...blankRow(), name: get(src, 'name') } };
    let rxHz: number | null = null, txHz: number | null = null;
    try {
      const rxs = get(src, 'rx');
      if (!rxs) throw new RomError('no frequency');
      rxHz = freqHz(rxs);
      txHz = rxHz;
      const txs = get(src, 'tx'), dup = get(src, 'duplex').toLowerCase(), offs = get(src, 'offset');
      if (txs && !/^(0|0\.0+|-|none)$/i.test(txs)) {
        txHz = /^x/i.test(txs) ? null : freqHz(txs);
      } else if (dup === 'off') {
        txHz = null;
      } else if (dup === 'split' && offs) {
        txHz = freqHz(offs);
      } else if ((dup === '+' || dup === '-') && offs) {
        txHz = rxHz + (dup === '-' ? -1 : 1) * Math.abs(offsetHz(offs));
      } else if ((dup === '+' || dup === '-') && !offs) {
        note(res, 'no offset given: simplex');
      } else if (!dup && offs && /^[+-]/.test(offs)) {
        txHz = rxHz + offsetHz(offs);
      }
      if (txHz !== null && txHz <= 0) throw new RomError('Tx frequency is not positive');
      res.row.rx = fmtMHz(rxHz);
      res.row.tx = txHz === null ? '' : fmtMHz(txHz);
      applyGrid(res, rxHz, txHz, o.radio);
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      fail(res, e.message);
    }
    if (mode && NON_FM.test(mode) && !/^(fm|nfm|fmn|wfm)$/i.test(mode)) fail(res, `mode ${mode} isn't analogue FM`);
    let tone: number | null = null;   // applied after placement (the zone rule needs the bank)
    try {
      let d: number | null = null;
      if (mapping.map.toneMode !== undefined) {        // CHIRP: the tone frequencies only count in Tone / TSQL mode
        const tm = get(src, 'toneMode').toLowerCase();
        if (tm === 'tone') d = toneCell(get(src, 'txTone'));
        else if (tm === 'tsql') d = toneCell(get(src, 'rxTone') || get(src, 'txTone'));
        else if (tm && tm !== 'none') throw new RomError(`tone mode ${get(src, 'toneMode')} isn't supported`);
      } else {
        d = toneCell(get(src, 'txTone') || get(src, 'tone') || get(src, 'rxTone'));
      }
      tone = d;
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      note(res, `${e.message} (imported without a tone)`);
    }
    // numbering: file numbers when asked and present, else sequential
    const fileNum = parseInt(get(src, 'ch'), 10);
    let idx: number;
    // a bank column is 0-based (kg2bin numbering); a zone column is 1-based (as on screen)
    const fb = parseInt(get(src, 'bank'), 10), fz = parseInt(get(src, 'zone'), 10);
    if (o.useFileNumbers && !Number.isNaN(fileNum)) {
      const b = !Number.isNaN(fb) ? fb : !Number.isNaN(fz) ? fz - 1 : o.bank;
      const c = fileNum + shift;
      idx = c < 1 || b < 0 ? -1 : b * MAX_CHANNEL + c - 1;
    } else {
      idx = next;
    }
    if (idx < 0 && o.useFileNumbers && Number.isNaN(fb) && fz < 1) {
      fail(res, `zone ${fz} out of range 1-4`);
    } else if (idx < 0 && o.useFileNumbers && fb < 0) {
      fail(res, `bank ${fb} out of range 0-3`);
    } else if (idx < 0) {
      note(res, `channel ${fileNum + shift} is outside 1..${MAX_CHANNEL}`);
      res.include = false;
    } else {
      applyPlacement(res, idx, o.zones);
      if (o.useFileNumbers && !Number.isNaN(fileNum) && fileNum + shift > MAX_CHANNEL) {
        note(res, `channel ${fileNum + shift} placed at bank ${res.row.bank} ch ${res.row.channel}`);
      }
      if (res.ok) next = idx + 1;
      if (tone !== null) applyTone(res, tone, o.radio);
    }
    out.push(res);
  }
  return out;
}
