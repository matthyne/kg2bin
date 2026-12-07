import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readImage } from '../src/core/readimg';
import { parseKgCsv } from '../src/core/csv';
import { analyze } from '../src/core/analyze';
import { newProject } from '../src/core/project';
import { groupByZone, offsetText, readCsv, baseName } from '../src/ui/readview';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const load = (p: string) => new Uint8Array(readFileSync(ROOT + p));

describe('groupByZone', () => {
  it('groups slots by bank in order, keeping corrupt ones', () => {
    const r = readImage(load('master-roms/master_saw999.bin'));
    const g = groupByZone(r.slots);
    expect(g.map((z) => z.bank)).toEqual([...new Set(r.slots.map((s) => s.bank))].sort((a, b) => a - b));
    expect(g.reduce((n, z) => n + z.slots.length, 0)).toBe(r.slots.length);
    expect(g.flatMap((z) => z.slots).some((s) => s.problem)).toBe(true);
  });
});

describe('readCsv', () => {
  it('re-encodes to the same image', () => {
    const rom = load('roms/uhfcb-80ch.bin');
    const r = readImage(rom);
    const p = { ...newProject(), radio: 'saw999' as const, rows: parseKgCsv(readCsv(r.slots)) };
    expect(analyze(p).image).toEqual(rom);
  });
  it('leaves out corrupt slots', () => {
    const r = readImage(load('master-roms/master_saw999.bin'));
    const good = r.slots.filter((s) => !s.problem).length;
    expect(readCsv(r.slots).trim().split('\n')).toHaveLength(good + 1);
  });
});

describe('baseName', () => {
  it('drops the extension', () => {
    expect(baseName('a/b.c.BIN')).toBe('b.c');
    expect(baseName('x')).toBe('x');
  });
});

describe('offsetText (repeater offset column)', () => {
  it('Tx minus Rx in MHz, signed with a real minus; blank on simplex and receive only', () => {
    expect(offsetText(146_700_000, 146_100_000)).toBe('−0.6');
    expect(offsetText(476_425_000, 477_175_000)).toBe('+0.75');
    expect(offsetText(433_025_000, 434_625_000)).toBe('+1.6');
    expect(offsetText(146_500_000, 146_500_000)).toBe('');
    expect(offsetText(146_500_000, null)).toBe('');
    expect(offsetText(null, 146_500_000)).toBe('');
  });
});
