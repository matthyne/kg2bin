import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RomError } from '../src/core/rom';
import { readImage } from '../src/core/readimg';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const load = (p: string) => new Uint8Array(readFileSync(ROOT + p));

describe('readImage sizes', () => {
  it('reads the 2 KB VHF master as bank 0 of a kg107', () => {
    const r = readImage(load('master-roms/VHF_Master.bin'));
    expect(r.radio).toBe('kg107');
    expect(r.xtlHz).toBe(1_500_000);
    expect(r.size).toBe(2048);
    expect(r.rows).toHaveLength(7);
    expect(r.rows.every((x) => x.bank === '0')).toBe(true);
    expect(r.rows[0].txTone).toBe('');
  });

  it('detects a mirrored 32 KB image', () => {
    const one = load('master-roms/master_saw999.bin');
    const big = new Uint8Array(one.length * 4);
    for (let i = 0; i < 4; i++) big.set(one, i * one.length);
    const a = readImage(one);
    const r = readImage(big);
    expect(r.mirrored).toBe(true);
    expect(r.radio).toBe('saw999');
    expect(r.rows).toEqual(a.rows);
    expect(r.problems).toEqual([]);
  });

  it('warns when the 8 KB copies differ', () => {
    const one = load('master-roms/master_saw999.bin');
    const big = new Uint8Array(one.length * 2).fill(0xff);
    big.set(one, 0);
    const r = readImage(big);
    expect(r.mirrored).toBe(false);
    expect(r.problems).toContain('the 8 KB copies differ: showing the first');
  });

  it('rejects other sizes', () => {
    expect(() => readImage(new Uint8Array(1000))).toThrow(RomError);
    expect(() => readImage(new Uint8Array(1000))).toThrow(/not an EPROM image size/);
  });

  it('keeps a corrupt slot in slots but not in rows', () => {
    const one = load('master-roms/master_saw999.bin');
    const r = readImage(one);
    const bad = r.slots.filter((s) => s.problem);
    expect(bad.length).toBeGreaterThan(0);
    expect(r.rows).toHaveLength(r.slots.length - bad.length);
  });

  it('uses the given radio instead of detecting, and asks when it cannot tell', () => {
    const one = load('master-roms/master_saw999.bin');
    expect(readImage(one, 'kg107').radio).toBe('kg107');
    const blank = readImage(new Uint8Array(8192).fill(0xff));
    expect(blank.radio).toBeNull();
    expect(blank.xtlHz).toBeNull();
    expect(blank.slots).toEqual([]);
    expect(blank.problems).toContain("can't tell the radio type: choose it");
  });
});
