// EPROM parts: the zones the job uses (2 KB each) are repeated to fill the chip.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EPROMS, chipImage, chipZones, eprom, projectPart, zonesUsed } from '../src/core/eprom';
import { readImage } from '../src/core/readimg';
import { RomError } from '../src/core/rom';

const root = join(__dirname, '..', '..');
const marine = new Uint8Array(readFileSync(join(root, 'roms', 'vhf-marine.bin')));  // zone 1 only
const saw = new Uint8Array(readFileSync(join(root, 'master-roms', 'master_saw999.bin')));  // all 4 zones
const Z = 0x800;
const eq = (a: Uint8Array, b: Uint8Array) => Buffer.from(a).equals(Buffer.from(b));

/** An 8 KB image whose zone z (0-3) is filled with byte z+1, the rest 0xFF. */
function zones(n: number): Uint8Array {
  const img = new Uint8Array(0x2000).fill(0xff);
  for (let z = 0; z < n; z++) img.fill(z + 1, z * Z, (z + 1) * Z);
  return img;
}

describe('EPROM parts', () => {
  it('lists 2716 and 2732 as well as the 28-pin parts; 2764 is the default', () => {
    expect(EPROMS.map((e) => [e.part, e.size])).toEqual([
      ['2716', 0x800], ['2732', 0x1000], ['2764', 0x2000], ['27128', 0x4000], ['27256', 0x8000], ['27512', 0x10000],
    ]);
    expect(eprom(undefined).part).toBe('2764');
    expect(eprom('bogus').part).toBe('2764');
  });

  it('zonesUsed is the highest zone in use (1-4)', () => {
    expect(zonesUsed([])).toBe(1);
    expect(zonesUsed([{ bank: 0 }])).toBe(1);
    expect(zonesUsed([{ bank: 0 }, { bank: 1 }])).toBe(2);
    expect(zonesUsed([{ bank: 2 }])).toBe(3);
    expect(zonesUsed([{ bank: 3 }, { bank: 0 }])).toBe(4);
  });
});

describe('chipImage', () => {
  it('one zone: zone 1 fills every 2 KB block of every part', () => {
    const img = zones(1);
    for (const e of EPROMS) {
      const out = chipImage(img, e.part, 1);
      expect(out.length).toBe(e.size);
      for (let o = 0; o < e.size; o += Z) expect(eq(out.subarray(o, o + Z), img.subarray(0, Z))).toBe(true);
    }
  });

  it('two zones: zones 1-2 repeat every 4 KB; a 2716 is too small', () => {
    const img = zones(2);
    expect(() => chipImage(img, '2716', 2)).toThrow(new RomError('a 2716 (2 KB) holds zone 1 only; this job uses zone 2'));
    for (const e of EPROMS.filter((x) => x.size >= 0x1000)) {
      const out = chipImage(img, e.part, 2);
      for (let o = 0; o < e.size; o += 0x1000) expect(eq(out.subarray(o, o + 0x1000), img.subarray(0, 0x1000))).toBe(true);
    }
  });

  it('three or four zones: the whole 8 KB image, repeated in larger parts', () => {
    const img = zones(3);
    expect(() => chipImage(img, '2732', 3)).toThrow(new RomError('a 2732 (4 KB) holds zones 1-2; this job uses zone 3'));
    expect(eq(chipImage(img, '2764', 3), img)).toBe(true);
    const big = chipImage(saw, '27512', 4);
    for (let o = 0; o < big.length; o += 0x2000) expect(eq(big.subarray(o, o + 0x2000), saw)).toBe(true);
  });

  it('rejects an image that is not 8 KB', () => {
    expect(() => chipImage(new Uint8Array(100), '2764', 1)).toThrow(RomError);
  });
});

describe('reading a chip image back', () => {
  it('every part built from a one-zone job reads back as the same channels in zone 1', () => {
    const want = readImage(marine).rows;
    for (const e of EPROMS) {
      const r = readImage(chipImage(marine, e.part, 1));
      expect(r.rows).toEqual(want);
      expect(r.rows.every((x) => x.bank === '0')).toBe(true);
      expect(r.problems).toEqual([]);
      expect(r.mirrored).toBe(e.size > Z);
    }
  });

  it('a two-zone job on a 27256 reads back as zones 1-2 only', () => {
    const img = new Uint8Array(saw);
    img.fill(0xff, 2 * Z);   // keep zones 1-2 of the Sawtron master
    const r = readImage(chipImage(img, '27256', 2));
    expect(r.rows).toEqual(readImage(img).rows);
    expect(new Set(r.rows.map((x) => x.bank))).toEqual(new Set(['0', '1']));
  });

  it('a 4 KB (2732) image reads as zones 1-2', () => {
    const r = readImage(saw.subarray(0, 0x1000));
    expect(r.radio).toBe('saw999');
    expect(new Set(r.rows.map((x) => x.bank))).toEqual(new Set(['0', '1']));
  });

  it('a four-zone 8 KB image is read whole', () => {
    const r = readImage(saw);
    expect(new Set(r.rows.map((x) => x.bank))).toEqual(new Set(['0', '1', '2', '3']));
    expect(r.mirrored).toBe(false);
  });
});

describe('4-zone projects', () => {
  it('need an 8 KB part: a 2716 / 2732 choice becomes a 2764; larger parts are kept', () => {
    expect(projectPart({ zones: 4, eprom: '2716' }).part).toBe('2764');
    expect(projectPart({ zones: 4, eprom: '2732' }).part).toBe('2764');
    expect(projectPart({ zones: 4, eprom: '27256' }).part).toBe('27256');
    expect(projectPart({ zones: 4 }).part).toBe('2764');
    expect(projectPart({ zones: 2, eprom: '2716' }).part).toBe('2716');
  });

  it('write the whole 8 KB: unused zones 3-4 stay blank, not copies of zones 1-2', () => {
    const img = zones(2);
    expect(chipZones({ zones: 4 }, [{ bank: 0 }, { bank: 1 }])).toBe(4);
    expect(chipZones({ zones: 2 }, [{ bank: 0 }, { bank: 1 }])).toBe(2);
    const out = chipImage(img, '2764', chipZones({ zones: 4 }, [{ bank: 0 }]));
    expect(eq(out, img)).toBe(true);
    expect(out.subarray(2 * Z).every((b) => b === 0xff)).toBe(true);
    const big = chipImage(img, '27256', 4);
    for (let o = 0; o < big.length; o += 0x2000) expect(eq(big.subarray(o, o + 0x2000), img)).toBe(true);
  });
});
