// buildCbn against the .CBN files UNIPROG3 V3.00 made (tests/fixtures/uniprog3, see docs/CTCSS-FORMAT.md).
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RomError, parseMHz, type Channel } from '../src/core/rom';
import { CBN_SIZE, CT107_CODE, TONES_DHZ, buildCbn, parseTone } from '../src/core/ctcss';
import { analyze } from '../src/core/analyze';
import { blankRow, newProject, type Row } from '../src/core/project';

const DIR = fileURLToPath(new URL('../../tests/fixtures/uniprog3/', import.meta.url));
const load = (name: string) => new Uint8Array(readFileSync(DIR + name));

interface FrqChannel { channel: number; tx: string; rx: string; toneTx: string; toneRx: string }

/** UNIPROG3 .FRQ: 12 header lines, then 5 lines per channel (number, TX MHz, RX MHz, CTCSS TX, CTCSS RX). */
function readFrq(name: string): FrqChannel[] {
  const lines = readFileSync(DIR + name, 'latin1').split('\r\n').map((l) => l.trim());
  const out: FrqChannel[] = [];
  for (let i = 12; i + 4 < lines.length; i += 5) {
    const [n, tx, rx, toneTx, toneRx] = lines.slice(i, i + 5);
    out.push({ channel: Number(n), tx, rx, toneTx, toneRx });
  }
  return out;
}

/** The job's channels as WebCPSkg channels (bank 0; channels > 99 are left out, as UNIPROG3 does). */
function channelsOf(name: string): Channel[] {
  return readFrq(name)
    .filter((c) => c.channel <= 99)
    .map((c) => ({
      bank: 0, channel: c.channel, rxHz: parseMHz(c.rx)!, txHz: parseMHz(c.tx), stepHz: 25_000, name: '',
      txToneDHz: parseTone(c.toneTx),
    }));
}

describe('CT107_CODE', () => {
  it('has a code for each of the 38 tones, all different, as CT107.CTC', () => {
    expect([...CT107_CODE.keys()]).toEqual([...TONES_DHZ]);
    expect(new Set(CT107_CODE.values()).size).toBe(38);
    expect(CT107_CODE.get(670)).toBe(0x3f);
    expect(CT107_CODE.get(1230)).toBe(0x14);
    expect(CT107_CODE.get(2503)).toBe(0x00);
  });
});

describe('buildCbn matches UNIPROG3', () => {
  for (const job of ['2METER', 'TONES1', 'HICH', 'ZONE2']) {
    it(`${job}.CBN`, () => {
      const cbn = buildCbn(channelsOf(`${job}.FRQ`));
      expect(cbn.length).toBe(CBN_SIZE);
      expect(cbn).toEqual(load(`${job}.CBN`));
    });
  }

  it('TXRX.CBN: odd bytes = TX code (ours), even bytes = RX code of the same table', () => {
    const want = load('TXRX.CBN');
    const got = buildCbn(channelsOf('TXRX.FRQ'));
    for (let i = 0; i < CBN_SIZE; i++) {
      if (i % 2 === 1 || i >= 2 * 38) expect(got[i], `byte ${i}`).toBe(want[i]);
    }
    for (const c of readFrq('TXRX.FRQ')) {
      expect(want[2 * (c.channel - 1)]).toBe(CT107_CODE.get(parseTone(c.toneRx)!));
    }
  });

  it('is all 0xFF with no tones, and ignores channels without one', () => {
    expect(buildCbn([])).toEqual(new Uint8Array(CBN_SIZE).fill(0xff));
    const ch: Channel = { bank: 0, channel: 5, rxHz: 146_500_000, txHz: 146_500_000, stepHz: 25_000, name: '', txToneDHz: null };
    expect(buildCbn([ch])).toEqual(new Uint8Array(CBN_SIZE).fill(0xff));
  });

  it('refuses a tone outside zone 1', () => {
    const ch: Channel = { bank: 1, channel: 5, rxHz: 146_500_000, txHz: 146_500_000, stepHz: 25_000, name: '', txToneDHz: 1230 };
    expect(() => buildCbn([ch])).toThrow(RomError);
  });
});

describe('analyze cbn', () => {
  const row = (o: Partial<Row>): Row => ({ ...blankRow(), bank: '0', rx: '146.500', tx: '146.500', spacing: '25', ...o });

  it('builds the .CBN for a kg107 job with a tone', () => {
    const a = analyze({ ...newProject(), rows: [row({ channel: '1', txTone: '123' }), row({ channel: '2' })] });
    expect(a.errorCount).toBe(0);
    const want = new Uint8Array(CBN_SIZE).fill(0xff);
    want[1] = 0x14;
    expect(a.cbn).toEqual(want);
  });

  it('no .CBN without tones', () => {
    const a = analyze({ ...newProject(), rows: [row({ channel: '1' })] });
    expect(a.image).not.toBeNull();
    expect(a.cbn).toBeNull();
  });

  it('a tone outside zone 1 is a row error that says zone 1 only', () => {
    const a = analyze({ ...newProject(), zones: 4, rows: [row({ channel: '1' }), row({ bank: '1', channel: '1', txTone: '123' }),
      row({ bank: '2', channel: '1', txTone: '123' })] });
    expect(a.rows[1].error).toBe('tones are supported in zone 1 only');
    expect(a.rows[2].error).toBe('tones are supported in zone 1 only');
    expect(a.image).toBeNull();
    expect(a.cbn).toBeNull();
  });
});
