import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isFppProject, rowsFromChl, rowsFromFppProject, rowsFromFppRows } from '../src/core/fpp';

const kg = { radio: 'kg107', zones: 2 } as const;
const saw = { radio: 'saw999', zones: 2 } as const;
const fx = (n: string) => readFileSync(fileURLToPath(new URL('./fixtures/' + n, import.meta.url)));

describe('WebFPP import', () => {
  const proj = JSON.parse(fx('2m-sydney.json').toString());
  it('recognises a WebFPP project', () => {
    expect(isFppProject(proj)).toBe(true);
    expect(isFppProject({ format: 'webcpskg' })).toBe(false);
    expect(isFppProject(null)).toBe(false);
  });
  it('converts rows: blank Tx -> Rx, letter -> tone, spacing from the grid', () => {
    const rows = rowsFromFppProject(proj, kg).map((x) => x.row);
    expect(rows).toHaveLength(50);
    expect(rows[1]).toMatchObject({ bank: '0', channel: '2', rx: '146.4250', tx: '146.4250', spacing: '25', txTone: '' });
    expect(rows[9]).toMatchObject({ channel: '10', rx: '146.6250', tx: '146.0250', spacing: '25', txTone: '91.5' });
  });
  it('X means receive only; unknown letters are reported, not silently dropped', () => {
    const r = rowsFromFppRows([
      { num: '1', rx: '147.0', tx: 'XXXXXXXX', ctcss: '?', name: 'a' },
      { num: '2', rx: '147.0000', tx: '', ctcss: '1' },
    ], kg);
    expect(r[0].row).toMatchObject({ rx: '147.0000', tx: '', txTone: '', name: 'a' });
    expect(r[0]).toMatchObject({ ok: true, include: true });
    expect(r[0].reason).toBe('unknown CTCSS code ?: tone not imported');
    expect(r[1].row).toMatchObject({ tx: '147.0000', txTone: '173.8' });
    expect(r[1].reason).toBe('');
  });
  it('drops a tone outside zone 1 with a reason (tones are zone 1 only)', () => {
    const r = rowsFromFppRows([{ num: '100', rx: '147.0000', tx: '', ctcss: '1' }], kg)[0];
    expect(r.row).toMatchObject({ bank: '1', channel: '1', txTone: '' });
    expect(r).toMatchObject({ ok: true, include: true });
    expect(r.reason).toBe('tone dropped: tones are supported in zone 1 only');
  });
  it('drops tones on the Sawtron 999 with a reason', () => {
    const r = rowsFromFppRows([{ num: '1', rx: '476.4250', tx: '', ctcss: 'W' }], saw)[0];
    expect(r.row.txTone).toBe('');
    expect(r.reason).toBe('Sawtron 999 has no CTCSS');
  });
  it('flags off-grid frequencies and banks the radio cannot use', () => {
    const r = rowsFromFppRows([
      { num: '1', rx: '147.0120', tx: '', ctcss: '' },
      { num: '100', rx: '147.0000', tx: '', ctcss: '' },
      { num: '400', rx: '147.0000', tx: '', ctcss: '' },
    ], kg);
    expect(r[0]).toMatchObject({ ok: false, include: false, reason: 'not on any channel grid' });
    expect(r[1].row).toMatchObject({ bank: '1', channel: '1' });
    expect(r[1].reason).toBe('');
    const big = rowsFromFppRows([{ num: '199', rx: '147.0', tx: '', ctcss: '' }], kg)[0];
    expect(big).toMatchObject({ ok: true, include: true, reason: 'needs the 4-zone option' });
    expect(r[2]).toMatchObject({ ok: false });
    expect(r[2].reason).toBe('bank 4 out of range 0-3');
  });
  it('decodes a .CHL file', () => {
    const rows = rowsFromChl(new Uint8Array(fx('80CHCB.CHL')), saw);
    expect(rows).toHaveLength(96);
    expect(rows.every((r) => r.ok)).toBe(true);
    const b = { bank: '0', spacing: '25', txTone: '', name: '' };
    expect(rows.slice(0, 3).map((r) => r.row)).toEqual([
      { ...b, channel: '1', rx: '476.4250', tx: '476.4250' },
      { ...b, channel: '2', rx: '476.4500', tx: '476.4500' },
      { ...b, channel: '3', rx: '476.4750', tx: '476.4750' },
    ]);
  });
});
