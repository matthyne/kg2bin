// kg2bin channel CSV (bank,channel,rx_freq,tx_freq,desc,spacing[,tx_tone]) <-> grid rows.
import { blankRow, type Row } from './project';
import { fmtTone } from './ctcss';
import { RomError, fmtKHz, fmtMHz, type Channel } from './rom';

export const CSV_FIELDS = ['bank', 'channel', 'rx_freq', 'tx_freq', 'desc', 'spacing'];

/** RFC 4180-ish: quotes, "" escapes, CRLF or LF, embedded commas/newlines in quotes. */
function splitCsv(text: string): string[][] {
  const out: string[][] = [];
  let rec: string[] = [];
  let f = '';
  let q = false;
  let any = false;
  const endField = () => { rec.push(f); f = ''; };
  const endRec = () => { endField(); out.push(rec); rec = []; any = false; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') { f += '"'; i++; } else q = false;
      } else f += c;
    } else if (c === '"') { q = true; any = true; }
    else if (c === ',') { endField(); any = true; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRec();
    } else { f += c; any = true; }
  }
  if (any || f !== '' || rec.length) endRec();
  return out;
}

export function parseKgCsv(text: string): Row[] {
  const recs = splitCsv(text.replace(/^﻿/, ''));
  const head = (recs[0] ?? []).map((h) => h.trim());
  const missing = ['bank', 'channel', 'rx_freq', 'tx_freq', 'spacing'].filter((c) => !head.includes(c));
  if (missing.length) throw new RomError(`missing column(s): ${missing.sort().join(', ')}`);
  const idx = (k: string) => head.indexOf(k);
  const rows: Row[] = [];
  for (const rec of recs.slice(1)) {
    const get = (k: string) => (idx(k) < 0 ? '' : (rec[idx(k)] ?? '').trim());
    if (rec.every((v) => v.trim() === '')) continue;
    rows.push({
      ...blankRow(), bank: get('bank'), channel: get('channel'), rx: get('rx_freq'), tx: get('tx_freq'),
      spacing: get('spacing'), txTone: get('tx_tone'), name: get('desc'),
    });
  }
  return rows;
}

const quote = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function formatKgCsv(chs: Channel[]): string {
  const tones = chs.some((c) => c.txToneDHz !== null);
  const lines = [[...CSV_FIELDS, ...(tones ? ['tx_tone'] : [])].join(',')];
  for (const c of chs) {
    const f = [
      String(c.bank), String(c.channel), fmtMHz(c.rxHz), c.txHz === null ? '' : fmtMHz(c.txHz),
      quote(c.name), fmtKHz(c.stepHz),
    ];
    if (tones) f.push(c.txToneDHz === null ? '' : fmtTone(c.txToneDHz));
    lines.push(f.join(','));
  }
  return lines.join('\n') + '\n';
}
