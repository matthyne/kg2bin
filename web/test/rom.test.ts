import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  RomError, bestStep, buildRom, decodeHalf, detectXtl, encodeChannel, encodeHalf, fmtKHz, fmtMHz,
  nearestOnGrid, parseMHz, parseStep, readRom, slotAddress, type Channel,
} from '../src/core/rom';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const load = (p: string) => new Uint8Array(readFileSync(ROOT + p));

function csvChannels(path: string): Channel[] {
  const [head, ...lines] = readFileSync(ROOT + path, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
  const cols = head.split(',').map((c) => c.trim());
  const out: Channel[] = [];
  for (const line of lines) {
    const f = line.split(',');
    const row = (k: string) => (f[cols.indexOf(k)] ?? '').trim();
    const rx = parseMHz(row('rx_freq'));
    if (rx === null) continue;
    out.push({
      bank: Number(row('bank')), channel: Number(row('channel')), rxHz: rx,
      txHz: parseMHz(row('tx_freq')), stepHz: parseStep(row('spacing')), name: '', txToneDHz: null,
    });
  }
  return out;
}

const roms = [
  ...readdirSync(ROOT + 'roms').map((f) => 'roms/' + f),
  ...readdirSync(ROOT + 'master-roms').map((f) => 'master-roms/' + f),
].filter((f) => f.endsWith('.bin'));
const CORRUPT = { path: 'master-roms/master_saw999.bin', addr: 0x14b0 };

describe('golden', () => {
  it('uhfcb', () => {
    expect(buildRom(csvChannels('data/uhfcb-80ch.csv'), 6_000_000)).toEqual(load('roms/uhfcb-80ch.bin'));
  });
  it('vhf marine', () => {
    expect(buildRom(csvChannels('data/vhfmarine.csv'), 1_500_000)).toEqual(load('roms/vhf-marine.bin'));
  });
});

describe('round trip', () => {
  for (const path of roms) {
    it(path, () => {
      const rom = load(path);
      const xtl = detectXtl(rom)!;
      expect(xtl).toBeTruthy();
      const slots = readRom(rom, xtl);
      const bad = slots.filter((s) => s.problem.startsWith('corrupt record'));
      const expected = path === CORRUPT.path ? [CORRUPT.addr] : [];
      expect(bad.map((s) => s.address)).toEqual(expected);
      const chs: Channel[] = slots
        .filter((s) => s.rxHz !== null)
        .map((s) => ({
          bank: s.bank, channel: s.channel, rxHz: s.rxHz!, txHz: s.txHz, stepHz: s.stepHz!,
          name: '', txToneDHz: null,
        }));
      const out = buildRom(chs, xtl, rom.length);
      const want = rom.slice();
      for (const a of expected) want.fill(0xff, a, a + 16);
      expect(out).toEqual(want);
    });
  }
});

const py = spawnSync('python3', ['--version']);
describe('matches python read', () => {
  for (const path of roms) {
    it.skipIf(py.status !== 0)(path, () => {
      const rom = load(path);
      const slots = readRom(rom, detectXtl(rom)!).filter((s) => s.rxHz !== null);
      const mine = slots.map((s) =>
        [s.bank, s.channel, fmtMHz(s.rxHz!), s.txHz === null ? '' : fmtMHz(s.txHz), '', fmtKHz(s.stepHz!)].join(','));
      const r = spawnSync('python3', ['-m', 'kg2bin', 'read', ROOT + path, '--csv', '-'], { cwd: ROOT, encoding: 'utf8' });
      expect(r.status).toBe(0);
      const theirs = r.stdout.trim().split('\n').slice(1);
      expect(mine).toEqual(theirs);
    });
  }
});

describe('parseMHz', () => {
  it('loose input', () => {
    expect(parseMHz('146.5')).toBe(146_500_000);
    expect(parseMHz('146.500000')).toBe(146_500_000);
    expect(parseMHz(' 476.4250 ')).toBe(476_425_000);
    expect(parseMHz('0.000001')).toBe(1);
    expect(() => parseMHz('146.5000001')).toThrow(RomError);
    expect(() => parseMHz('abc')).toThrow(RomError);
    expect(() => parseMHz('-1')).toThrow(RomError);
    expect(parseMHz('')).toBeNull();
    expect(parseMHz('0')).toBeNull();
  });
});

describe('format', () => {
  it('fmt', () => {
    expect(fmtMHz(476_425_000)).toBe('476.4250');
    expect(fmtMHz(160_650_000)).toBe('160.6500');
    expect(fmtMHz(146_512_500)).toBe('146.5125');
    expect(fmtKHz(12_500)).toBe('12.5');
    expect(fmtKHz(25_000)).toBe('25');
  });
});

describe('off-grid', () => {
  it('errors with nearest, rounds on request', () => {
    expect(() => encodeHalf(146_506_000, 12_500, 1_500_000, 0)).toThrow(/nearest: 146\.5000 or 146\.5125/);
    expect(encodeHalf(146_506_000, 12_500, 1_500_000, 0, true)).toEqual(encodeHalf(146_500_000, 12_500, 1_500_000, 0));
  });
});

describe('bestStep', () => {
  it('picks the preferred step on grid', () => {
    expect(bestStep(146_500_000, 146_500_000, 1_500_000)).toBe(25_000);
    // 476.425 MHz is also on the 25 kHz grid (the brief's 12.5 expectation was wrong for it)
    expect(bestStep(476_425_000, 476_425_000, 6_000_000)).toBe(25_000);
    expect(bestStep(476_437_500, 476_437_500, 6_000_000)).toBe(12_500);
    expect(bestStep(146_506_000, null, 1_500_000)).toBeNull();
    // 25 kHz raster frequencies that are also on the 30 kHz grid keep 25 kHz
    expect(bestStep(146_700_000, 146_100_000, 1_500_000)).toBe(25_000);
  });
});

const X15 = 1_500_000;
const ch = (rxHz: number, txHz: number | null, stepHz: number, bank = 0, channel = 1): Channel =>
  ({ bank, channel, rxHz, txHz, stepHz, name: '', txToneDHz: null });
const rec = (c: Channel) => encodeChannel(c, X15);
const romWith = (records: [number, Uint8Array][]) => {
  const r = new Uint8Array(8192).fill(0xff);
  for (const [addr, bytes] of records) r.set(bytes, addr);
  return r;
};
const slot0 = (bytes: Uint8Array) => readRom(romWith([[0, bytes]]), X15)[0];

describe('readRom problems', () => {
  it('valid record decodes', () => {
    const s = slot0(rec(ch(168_100_000, 146_500_000, 25_000)));
    expect(s).toMatchObject({ rxHz: 168_100_000, txHz: 146_500_000, stepHz: 25_000, problem: '' });
  });
  it('RX empty but TX set', () => {
    const b = new Uint8Array(16).fill(0xff);
    b.set(rec(ch(168_100_000, 146_500_000, 25_000)).subarray(8), 8);
    const s = slot0(b);
    expect(s.problem).toBe('corrupt record: RX half is empty but TX is set');
    expect([s.rxHz, s.txHz, s.stepHz]).toEqual([null, null, null]);
  });
  it('RX/TX steps differ', () => {
    const b = rec(ch(168_100_000, null, 25_000));
    b.set(encodeHalf(146_500_000, 12_500, X15, 0), 8);
    expect(slot0(b).problem).toBe('corrupt record: RX/TX steps differ (25 vs 12.5 kHz)');
  });
  it('slot beyond channel 99 keeps its frequencies', () => {
    const rom = romWith([[slotAddress(0, 100), rec(ch(168_100_000, 146_500_000, 25_000, 0, 100))]]);
    const s = readRom(rom, X15)[0];
    expect(s.channel).toBe(100);
    expect(s.problem).toBe('slot 100 is beyond channel 99');
    expect(s.problem.startsWith('corrupt')).toBe(false);
    expect([s.rxHz, s.txHz, s.stepHz]).toEqual([168_100_000, 146_500_000, 25_000]);
  });
  it('R = 0', () => {
    const b = rec(ch(168_100_000, null, 25_000));
    b.fill(0, 5, 8);
    expect(slot0(b).problem).toBe('corrupt record: reference divider R is 0');
  });
  it('nibble above 0xF', () => {
    const b = rec(ch(168_100_000, null, 25_000));
    b[1] = 0x1f;
    expect(slot0(b).problem).toBe('corrupt record: bytes are not nibbles (>0x0F)');
  });
  it('xtl not divisible by R', () => {
    const b = rec(ch(168_100_000, null, 25_000));
    b.set([7, 0, 0], 5);
    expect(slot0(b).problem).toBe('corrupt record: not a valid step');
    expect(() => decodeHalf(b, X15, 0)).toThrow('not a valid step');
  });
  it('step valid for the reference but not a supported step', () => {
    const b = rec(ch(168_100_000, null, 25_000));
    b.set([4, 6, 0], 5); // R = 0x064 = 100 -> 15 kHz
    expect(slot0(b).problem).toBe('corrupt record: RX step 15 kHz is not valid for a 1500 kHz reference');
  });
});

describe('encodeHalf errors', () => {
  it('out of range', () => {
    expect(() => encodeHalf(10_000_000, 25_000, X15, 21_600_000)).toThrow(
      '10.0000 MHz is out of range for this radio');
    expect(() => encodeHalf(7_000_000_000, 25_000, X15, 0)).toThrow('7000.0000 MHz is out of range for this radio');
  });
  it('spacing not possible with reference', () => {
    expect(() => encodeHalf(146_500_000, 25_000, 1_500_001, 0)).toThrow(
      '25 kHz spacing is not possible with a 1500.001 kHz reference');
  });
});

describe('detectXtl', () => {
  it('null for an empty image', () => {
    expect(detectXtl(new Uint8Array(8192).fill(0xff))).toBeNull();
  });
  it('votes across records', () => {
    const uhf = (n: number) => encodeChannel(ch(476_425_000, 476_425_000, 12_500, 0, n), 6_000_000);
    const rom = romWith([
      [0, rec(ch(168_100_000, null, 25_000))],
      [16, uhf(2)], [32, uhf(3)], [48, uhf(4)],
    ]);
    expect(detectXtl(rom)).toBe(6_000_000);
    expect(detectXtl(romWith([[0, rec(ch(168_100_000, null, 25_000))]]))).toBe(X15);
  });
});

describe('nearestOnGrid', () => {
  it('rounds half up', () => {
    expect(nearestOnGrid(146_506_000, 12_500, 0)).toBe(146_500_000);
    expect(nearestOnGrid(146_507_000, 12_500, 0)).toBe(146_512_500);
    expect(nearestOnGrid(146_506_250, 12_500, 0)).toBe(146_512_500);
    expect(nearestOnGrid(168_106_000, 12_500, 21_600_000)).toBe(168_100_000);
    expect(nearestOnGrid(146_500_000, 12_500, 0)).toBe(146_500_000);
  });
});

describe('buildRom errors', () => {
  it('prefixes bank and channel', () => {
    expect(() => buildRom([ch(146_506_000, null, 12_500, 1, 5)], X15)).toThrow(
      /^bank 1 ch 5: 146\.5060 MHz is not on the 12\.5 kHz channel grid/);
  });
  it('bank does not fit', () => {
    expect(() => buildRom([ch(168_100_000, null, 25_000, 1, 1)], X15, 2048)).toThrow(
      'bank 1 does not fit in a 2048-byte ROM');
  });
});
