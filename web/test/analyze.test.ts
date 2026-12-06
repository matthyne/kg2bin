import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RomError } from '../src/core/rom';
import { parseKgCsv } from '../src/core/csv';
import { analyze } from '../src/core/analyze';
import { blankRow, isBlank, loadProjectJson, newProject, zonesNeeded, type Project, type Row } from '../src/core/project';
import { TONES_DHZ, fmtTone, parseTone } from '../src/core/ctcss';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const row = (o: Partial<Row>): Row => ({ ...blankRow(), ...o });
const proj = (rows: Row[], extra: Partial<Project> = {}): Project => ({ ...newProject(), rows, ...extra });

describe('analyze', () => {
  it('builds data/uhfcb-80ch.csv identically to roms/uhfcb-80ch.bin', () => {
    const rows = parseKgCsv(readFileSync(ROOT + 'data/uhfcb-80ch.csv', 'utf8'));
    const a = analyze(proj(rows, { radio: 'saw999' }));
    expect(a.errorCount).toBe(0);
    expect(a.image).toEqual(new Uint8Array(readFileSync(ROOT + 'roms/uhfcb-80ch.bin')));
    expect(a.cbn).toBeNull();
  });

  it('flags tone errors and builds no image', () => {
    const base = { bank: '0', rx: '146.500', tx: '146.500', spacing: '25' };
    const a = analyze(proj([
      row({ ...base, channel: '1', txTone: '123' }),
      row({ ...base, channel: '2', tx: '', txTone: '123' }),
      row({ ...base, channel: '3', txTone: '124' }),
    ], { radio: 'saw999' }));
    expect(a.rows[0].error).toBe('the Sawtron 999 has no CTCSS');
    expect(a.errorCount).toBe(3);
    expect(a.image).toBeNull();
    expect(a.buildError).toBe('3 rows have errors');
    const b = analyze(proj([
      row({ ...base, channel: '1', txTone: '123' }),
      row({ ...base, channel: '2', tx: '', txTone: '123' }),
      row({ ...base, channel: '3', txTone: '124' }),
    ]));
    expect(b.rows[0].error).toBe('');
    expect(b.rows[0].channel!.txToneDHz).toBe(1230);
    expect(b.rows[1].error).toBe('Tx tone on a receive-only channel');
    expect(b.rows[2].error).toMatch(/tone/);
    expect(b.image).toBeNull();
  });

  it('applies the zone rule', () => {
    const r = row({ bank: '2', channel: '1', rx: '146.500', tx: '146.500', spacing: '25' });
    const two = analyze(proj([r], { zones: 2 }));
    expect(two.rows[0].error).toBe('bank 2 needs the 4-zone option (radio modification)');
    expect(two.image).toBeNull();
    const four = analyze(proj([r], { zones: 4 }));
    expect(four.errorCount).toBe(0);
    expect(four.image).not.toBeNull();
  });

  it('flags duplicates, bad numbers and ranges', () => {
    const base = { rx: '146.500', tx: '146.500', spacing: '25' };
    const a = analyze(proj([
      row({ ...base, bank: '0', channel: '1' }),
      row({ ...base, bank: '0', channel: '1' }),
      row({ ...base, bank: 'x', channel: '1' }),
      row({ ...base, bank: '4', channel: '1' }),
      row({ ...base, bank: '0', channel: '100' }),
      row({ bank: '0', channel: '5', rx: '', tx: '146.5', spacing: '25' }),
      blankRow(),
    ]));
    expect(a.rows.map((r) => r.error)).toEqual([
      '',
      'bank 0 ch 1 already used on row 1',
      'bank and channel must be whole numbers',
      'bank 4 out of range 0-3',
      'channel 100 out of range 1-99',
      'TX without RX is not supported',
      '',
    ]);
    expect(a.errorCount).toBe(5);
    expect(a.channels).toHaveLength(1);
  });

  it('picks a step for blank spacing', () => {
    const a = analyze(proj([row({ bank: '0', channel: '1', rx: '146.500', tx: '146.500' })]));
    expect(a.rows[0].autoStepHz).toBe(25000);
    expect(a.rows[0].channel!.stepHz).toBe(25000);
    expect(a.image).not.toBeNull();
    const n = analyze(proj([row({ bank: '0', channel: '1', rx: '146.50001', tx: '', })]));
    expect(n.rows[0].error).toBe('not on any channel grid');
  });

  it('reports parse and grid errors for given spacing', () => {
    const a = analyze(proj([
      row({ bank: '0', channel: '1', rx: '146.5', tx: '', spacing: '7' }),
      row({ bank: '0', channel: '2', rx: '146.501', tx: '', spacing: '25' }),
    ]));
    expect(a.rows[0].error).toMatch(/spacing 7 kHz not supported/);
    expect(a.rows[1].error).toMatch(/not on the 25 kHz channel grid/);
  });

  it('says no channels for an empty project', () => {
    const a = analyze(newProject());
    expect(a.image).toBeNull();
    expect(a.buildError).toBe('no channels');
    expect(a.errorCount).toBe(0);
  });
});

describe('project', () => {
  it('newProject defaults', () => {
    const p = newProject();
    expect(p).toMatchObject({ format: 'webcpskg', version: 1, name: 'NEWJOB', radio: 'kg107', zones: 2 });
    expect(p.rows).toHaveLength(20);
    expect(p.rows.every(isBlank)).toBe(true);
  });
  it('round-trips JSON', () => {
    const p = newProject();
    expect(loadProjectJson(JSON.stringify(p))).toEqual(p);
  });
  it('rejects bad input', () => {
    expect(() => loadProjectJson('{')).toThrow(RomError);
    expect(() => loadProjectJson('{"format":"fm900-web"}')).toThrow(RomError);
    expect(() => loadProjectJson(JSON.stringify({ ...newProject(), radio: 'kg109' }))).toThrow(RomError);
    expect(() => loadProjectJson(JSON.stringify({ ...newProject(), zones: 3 }))).toThrow(RomError);
    expect(() => loadProjectJson(JSON.stringify({ ...newProject(), rows: [{ bank: 1 }] }))).toThrow(RomError);
  });
  it('zonesNeeded', () => {
    expect(zonesNeeded([row({ bank: '1' })])).toBe(2);
    expect(zonesNeeded([row({ bank: '3' })])).toBe(4);
  });
});

describe('ctcss', () => {
  it('has the 38 tones', () => {
    expect(TONES_DHZ).toHaveLength(38);
    expect(TONES_DHZ[0]).toBe(670);
    expect(TONES_DHZ[37]).toBe(2503);
  });
  it('parses and formats', () => {
    for (const t of ['123', '123.0', '123.0 Hz', ' 123 hz ']) expect(parseTone(t)).toBe(1230);
    for (const t of ['', 'none', 'off', 'None']) expect(parseTone(t)).toBeNull();
    expect(() => parseTone('abc')).toThrow(RomError);
    expect(() => parseTone('123.45')).toThrow(RomError);
    expect(fmtTone(1230)).toBe('123.0');
    expect(fmtTone(670)).toBe('67.0');
  });
});
