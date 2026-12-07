// Kyodo KM150 (2 m) images: read only. Layout inferred from one image (test/fixtures/km150-2m80ch.bin).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isKm150, km150Slots } from '../src/core/km150';
import { readImage } from '../src/core/readimg';

const img = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'km150-2m80ch.bin')));
const root = join(__dirname, '..', '..');
const bin = (p: string) => new Uint8Array(readFileSync(join(root, p)));

describe('KM150', () => {
  it('is recognised; KG107 / Sawtron images are not', () => {
    expect(isKm150(img)).toBe(true);
    for (const p of ['roms/vhf-marine.bin', 'roms/uhfcb-80ch.bin', 'master-roms/master_saw999.bin', 'master-roms/VHF_Master.bin']) {
      expect(isKm150(bin(p))).toBe(false);
    }
  });

  it('decodes 80 channels: Tx half first, 12.5 kHz step, Rx = second half + 21.6 MHz; slots 65-104 are ch 41-80', () => {
    const slots = km150Slots(img);
    expect(slots).toHaveLength(80);
    expect(slots.every((s) => !s.problem && s.bank === 0 && s.stepHz === 12_500)).toBe(true);
    const ch = (n: number) => slots.find((s) => s.channel === n)!;
    expect([ch(1).rxHz, ch(1).txHz]).toEqual([145_625_000, 145_025_000]);     // repeater, -600 kHz
    expect([ch(8).rxHz, ch(8).txHz]).toEqual([145_200_000, 145_200_000]);     // simplex
    expect([ch(31).rxHz, ch(31).txHz]).toEqual([144_862_500, 144_862_500]);   // 12.5 kHz channel
    expect([ch(41).rxHz, ch(41).txHz]).toEqual([145_025_000, 145_625_000]);   // ch 1 reversed
    expect(ch(41).address).toBe(64 * 16);
    expect(ch(80).address).toBe(103 * 16);
  });

  it('readImage: model KM150, labels from the second 2 KB, rows ready for a KG107 project', () => {
    const r = readImage(img);
    expect(r.model).toBe('km150');
    expect(r.radio).toBe('kg107');
    expect(r.labels).toEqual(['KEY KM150', "2m 80CH'S", "1st 40CH'S", 'Normal + Packet', "2nd 40CH'S", 'Reverse+ Packet']);
    expect(r.rows).toHaveLength(80);
    expect(r.rows[0]).toMatchObject({ bank: '0', channel: '1', rx: '145.6250', tx: '145.0250', spacing: '' });
    expect(r.problems.join()).toContain('KM150');
    expect(readImage(bin('roms/vhf-marine.bin')).model).toBe(null);
  });

  it('a record outside slots 1-40 / 65-104 is flagged, not loaded', () => {
    const x = new Uint8Array(img);
    x.set(img.subarray(0, 16), 50 * 16);   // slot 51
    const s = km150Slots(x).find((q) => q.address === 50 * 16)!;
    expect(s.problem).toBe('slot 51 is not a KM150 channel (1-40, 65-104)');
    expect(readImage(x).rows).toHaveLength(80);
  });
});
