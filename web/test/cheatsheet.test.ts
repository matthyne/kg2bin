// Channel cheat sheet PDF (ported from WebFPP): structure, entries, zones, tones, options.
import { describe, expect, it } from 'vitest';
import { analyze } from '../src/core/analyze';
import { cheatSheet, freqText, on25k, sheetEntries, sheetLayout, shiftText } from '../src/core/cheatsheet';
import { parseKgCsv } from '../src/core/csv';
import { EXAMPLES } from '../src/core/examples.gen';
import { blankRow, newProject, zonesNeeded, type Project, type Row } from '../src/core/project';
import { pdfString } from '../src/core/pdf';

const latin1 = (b: Uint8Array) => String.fromCharCode(...b);

function example(id: string): Project {
  const ex = EXAMPLES.find((e) => e.id === id)!;
  const rows = parseKgCsv(ex.csv);
  return { ...newProject(), name: ex.label.slice(0, 32), radio: ex.radio, zones: zonesNeeded(rows), rows };
}

const row = (o: Partial<Row>): Row => ({ ...blankRow(), ...o });

/** Structural check: one page, every xref offset points at its object, ASCII only. */
function checkPdf(pdf: Uint8Array): string {
  const s = latin1(pdf);
  expect(s.startsWith('%PDF-1.4\n')).toBe(true);
  expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
  expect(s.match(/\/Type \/Page\b/g)).toHaveLength(1);
  const sx = Number(/startxref\n(\d+)\n/.exec(s)![1]);
  expect(s.slice(sx, sx + 5)).toBe('xref\n');
  const entries = s.slice(sx).split('\n').slice(3).filter((l) => / 00000 n $/.test(l));
  entries.forEach((l, i) => expect(s.slice(Number(l.slice(0, 10))).startsWith(`${i + 1} 0 obj\n`)).toBe(true));
  for (let i = 0; i < pdf.length; i++) expect(pdf[i]).toBeLessThan(0x80);
  return s;
}

describe('cheat sheet PDF', () => {
  for (const ex of EXAMPLES) {
    it(`${ex.id}: one page, every channel listed in zone order`, () => {
      const p = example(ex.id);
      const a = analyze(p);
      const s = checkPdf(cheatSheet(p, a));
      const { entries, skipped } = sheetEntries(p, a);
      expect(skipped).toBe(0);
      expect(entries).toHaveLength(a.channels.length);
      const order = entries.map((e) => e.zone * 1000 + Number(e.num));
      expect(order).toEqual([...order].sort((x, y) => x - y));
      const short = entries.every((e) => [e.rx, e.tx].every((f) => f === 'Rx only' || on25k(f)));
      for (const e of entries) {
        expect(s).toContain(`(${freqText(e.rx, short)}) Tj`);
        expect(s).toContain(`(${e.num}) Tj`);
      }
      expect(s).toContain(`(${pdfString(`Job ${p.name}`)}) Tj`);
      expect(s).toContain(p.radio === 'kg107' ? '(KG107 Channel Sheet) Tj' : '(Sawtron 999 Channel Sheet) Tj');
      expect(s).toContain('(2764) Tj');
    });
  }

  it('one zone: plain badges and no zone key; two zones: a zone colour key', () => {
    const one = example('marine');
    expect(latin1(cheatSheet(one, analyze(one)))).not.toContain('(Zone colour) Tj');
    const two = example('uhfcb');
    const s = latin1(cheatSheet(two, analyze(two)));
    expect(s).toContain('(Zone colour) Tj');
    expect(s).toContain('(Zone 1) Tj');
    expect(s).toContain('(Zone 2) Tj');
    expect(s).toContain('(2 zones) Tj');
  });

  it('Rx only, duplex shift, tones, names and rows with errors', () => {
    const p: Project = {
      ...newProject(), name: 'TEST', radio: 'kg107', rows: [
        row({ bank: '0', channel: '1', rx: '146.5', tx: '146.5', name: 'Simplex VK2RXX' }),
        row({ bank: '0', channel: '2', rx: '146.7', tx: '146.1', txTone: '123.0', name: 'Repeater' }),
        row({ bank: '0', channel: '3', rx: '147.0', tx: '' }),
        row({ bank: '0', channel: '4', rx: '146.5123', tx: '' }),      // off grid: an error row
        row({}),
      ],
    };
    const a = analyze(p);
    const { entries, skipped } = sheetEntries(p, a);
    expect(skipped).toBe(1);
    expect(entries.map((e) => [e.num, e.tx, e.tone, e.duplex])).toEqual([
      ['1', '146.5000', '', false], ['2', '146.1000', '123.0', true], ['3', 'Rx only', '', false],
    ]);
    const s = checkPdf(cheatSheet(p, a));
    expect(s).toContain('(Tone) Tj');
    expect(s).toContain('(123.0) Tj');
    expect(s).toContain('(VK2RXX) Tj');                     // callsign in its own (bold) run
    expect(s).toContain('1 row with errors not shown');
    const sh = latin1(cheatSheet(p, a, 'a4', { shift: true }));
    expect(sh).toContain('(Shift) Tj');
    expect(sh).toContain(`(${pdfString('–0.6')}) Tj`);
  });

  it('no tones: no Tone column', () => {
    const p = example('vk2-2m');
    expect(latin1(cheatSheet(p, analyze(p)))).not.toContain('(Tone) Tj');
  });

  it('shift text and 25 kHz short frequencies are exact', () => {
    expect(shiftText(146_700_000, 146_100_000)).toBe('–0.6');
    expect(shiftText(476_425_000, 477_175_000)).toBe('+0.75');
    expect(shiftText(146_000_000, 146_012_500)).toBe('+0.0125');
    expect(on25k('146.0250')).toBe(true);
    expect(on25k('146.0125')).toBe(false);
    expect(freqText('146.0250', true)).toBe('146.025');
  });

  it('A5 and landscape options make valid one-page PDFs; layout fits up to 4 x 99 channels', () => {
    const p = example('uhfcb');
    const a = analyze(p);
    checkPdf(cheatSheet(p, a, 'a5'));
    checkPdf(cheatSheet(p, a, 'a4', { landscape: true, shift: true }));
    for (const n of [1, 40, 99, 198, 396]) {
      const L = sheetLayout(n, 523, 700);
      expect(L.cols * L.perCol).toBeGreaterThanOrEqual(n);
      expect(L.fontSize).toBeGreaterThan(0);
    }
  });
});
