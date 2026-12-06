import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  RomError, bestStep, buildRom, detectXtl, encodeHalf, fmtKHz, fmtMHz, parseMHz, parseStep,
  readRom, type Channel,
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
  it('picks the largest step on grid', () => {
    expect(bestStep(146_500_000, 146_500_000, 1_500_000)).toBe(25_000);
    // 476.425 MHz is also on the 25 kHz grid (the brief's 12.5 expectation was wrong for it)
    expect(bestStep(476_425_000, 476_425_000, 6_000_000)).toBe(25_000);
    expect(bestStep(476_437_500, 476_437_500, 6_000_000)).toBe(12_500);
    expect(bestStep(146_506_000, null, 1_500_000)).toBeNull();
  });
});
