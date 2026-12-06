import { describe, expect, it } from 'vitest';
import { parseKgCsv } from '../src/core/csv';
import { analyze } from '../src/core/analyze';
import { newProject } from '../src/core/project';
import { EXAMPLES } from '../src/core/examples.gen';

describe('examples', () => {
  it('lists the three bundled examples', () => {
    expect(EXAMPLES.map((e) => [e.id, e.radio, e.label])).toEqual([
      ['uhfcb', 'saw999', 'UHF CB 80 channels'],
      ['marine', 'kg107', 'VHF Marine'],
      ['vk2-2m', 'kg107', '2 m Channelised + Repeaters (VK2)'],
    ]);
  });
  for (const e of EXAMPLES) {
    it(`${e.id} builds without errors`, () => {
      const rows = parseKgCsv(e.csv);
      const a = analyze({ ...newProject(), radio: e.radio, rows });
      expect(a.errorCount).toBe(0);
      expect(a.image).not.toBeNull();
    });
  }
  it('vk2-2m has 50 channels, channel 99 rx 148.0000', () => {
    const rows = parseKgCsv(EXAMPLES.find((e) => e.id === 'vk2-2m')!.csv);
    expect(rows.length).toBe(50);
    expect(rows.find((r) => r.channel === '99')!.rx).toBe('148.0000');
  });
});
