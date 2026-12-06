import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RomError, readRom, type Channel } from '../src/core/rom';
import { formatKgCsv, parseKgCsv } from '../src/core/csv';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const csvFiles = readdirSync(ROOT + 'data').filter((f) => f.endsWith('.csv'));
const py = spawnSync('python3', ['--version']);
const hasPython = !py.error && py.status === 0;

describe('parseKgCsv', () => {
  for (const f of csvFiles) {
    it(`parses data/${f}`, () => {
      const rows = parseKgCsv(readFileSync(ROOT + 'data/' + f, 'utf8'));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows[0].rx).not.toBe('');
    });
  }

  it('is independent of column order', () => {
    const a = parseKgCsv('bank,channel,rx_freq,tx_freq,desc,spacing\n0,1,160.650,156.050,Ch1,5\n');
    const b = parseKgCsv('tx_freq,rx_freq,bank,spacing,channel,desc\n156.050,160.650,0,5,1,Ch1\n');
    expect(b).toEqual(a);
    expect(a[0]).toMatchObject({ bank: '0', channel: '1', rx: '160.650', tx: '156.050', spacing: '5', name: 'Ch1', txTone: '' });
  });

  it('reads the optional tx_tone column', () => {
    const r = parseKgCsv('bank,channel,rx_freq,tx_freq,desc,spacing,tx_tone\n0,1,146.5,146.5,,25,123.0\n');
    expect(r[0].txTone).toBe('123.0');
  });

  it('reports missing columns', () => {
    expect(() => parseKgCsv('bank,channel,rx_freq,tx_freq,desc\n0,1,1,1,x\n')).toThrow(RomError);
    expect(() => parseKgCsv('bank,channel,rx_freq,tx_freq,desc\n0,1,1,1,x\n')).toThrow('missing column(s): spacing');
  });

  it('handles BOM, CRLF and quotes', () => {
    const r = parseKgCsv('﻿bank,channel,rx_freq,tx_freq,desc,spacing\r\n0,1,146.5,,"A, B",25\r\n');
    expect(r[0].name).toBe('A, B');
    expect(r[0].tx).toBe('');
  });
});

describe('formatKgCsv', () => {
  it.skipIf(!hasPython)('matches python3 -m kg2bin read --csv', () => {
    const rom = new Uint8Array(readFileSync(ROOT + 'roms/vhf-marine.bin'));
    const chs: Channel[] = readRom(rom, 1_500_000)
      .filter((s) => !s.problem)
      .map((s) => ({
        bank: s.bank, channel: s.channel, rxHz: s.rxHz!, txHz: s.txHz, stepHz: s.stepHz!, name: '', txToneDHz: null,
      }));
    const out = spawnSync('python3', ['-m', 'kg2bin', 'read', 'roms/vhf-marine.bin', '--csv', '-'], {
      cwd: ROOT, encoding: 'utf8',
    });
    expect(out.status).toBe(0);
    expect(formatKgCsv(chs)).toBe(out.stdout);
  });

  it('adds tx_tone only when a tone is set, and quotes names', () => {
    const c: Channel = { bank: 0, channel: 1, rxHz: 146_500_000, txHz: 146_500_000, stepHz: 25000, name: 'A, B', txToneDHz: null };
    expect(formatKgCsv([c]).split('\n')[0]).toBe('bank,channel,rx_freq,tx_freq,desc,spacing');
    const t = formatKgCsv([{ ...c, txToneDHz: 1230 }]);
    expect(t.split('\n')[0]).toBe('bank,channel,rx_freq,tx_freq,desc,spacing,tx_tone');
    expect(t).toContain('"A, B"');
    expect(t).toContain(',123.0\n');
  });
});
