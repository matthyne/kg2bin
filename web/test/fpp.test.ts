import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isFppProject, rowsFromChl, rowsFromFppProject, rowsFromFppRows } from '../src/core/fpp';

const fx = (n: string) => readFileSync(fileURLToPath(new URL('./fixtures/' + n, import.meta.url)));

describe('WebFPP import', () => {
  const proj = JSON.parse(fx('2m-sydney.json').toString());
  it('recognises a WebFPP project', () => {
    expect(isFppProject(proj)).toBe(true);
    expect(isFppProject({ format: 'webcpskg' })).toBe(false);
    expect(isFppProject(null)).toBe(false);
  });
  it('converts rows: blank Tx -> Rx, letter -> tone', () => {
    const rows = rowsFromFppProject(proj);
    expect(rows).toHaveLength(50);
    expect(rows[1]).toMatchObject({ bank: '0', channel: '2', rx: '146.4250', tx: '146.4250', txTone: '' });
    expect(rows[9]).toMatchObject({ channel: '10', rx: '146.6250', tx: '146.0250', txTone: '91.5' });
  });
  it('X means receive only, unknown letters give no tone', () => {
    const r = rowsFromFppRows([{ num: '1', rx: '147.0', tx: 'XXXXXXXX', ctcss: '?', name: 'a' }, { num: '2', rx: '147.0000', tx: '', ctcss: '1' }]);
    expect(r[0]).toMatchObject({ rx: '147.0000', tx: '', txTone: '', name: 'a' });
    expect(r[1]).toMatchObject({ tx: '147.0000', txTone: '173.8' });
  });
  it('decodes a .CHL file', () => {
    const rows = rowsFromChl(new Uint8Array(fx('80CHCB.CHL')));
    expect(rows).toHaveLength(96);
    const b = { bank: '0', spacing: '', txTone: '', name: '' };
    expect(rows.slice(0, 3)).toEqual([
      { ...b, channel: '1', rx: '476.4250', tx: '476.4250' },
      { ...b, channel: '2', rx: '476.4500', tx: '476.4500' },
      { ...b, channel: '3', rx: '476.4750', tx: '476.4750' },
    ]);
  });
});
