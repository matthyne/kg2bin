// Key KM150 (2 m) / KM450 (70 cm) images: read only. Format: G6IGA's page, superiorsignals.co.uk/keyradio.htm;
// fixtures are that site's 2m80ch.bin, km150125.bin and k4508070.bin.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isKm150, km150Slots } from '../src/core/km150';
import { readImage } from '../src/core/readimg';

const img = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'km150-2m80ch.bin')));
const root = join(__dirname, '..', '..');
const fx = (f: string) => new Uint8Array(readFileSync(join(__dirname, 'fixtures', f)));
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
    expect(r.rows[0]).toMatchObject({ bank: '0', channel: '1', rx: '145.6250', tx: '145.0250', spacing: '', name: '' });
    expect(r.rows[40]).toMatchObject({ channel: '41', rx: '145.0250', tx: '145.6250', name: 'Bank 2 ch 1' });
    expect(r.problems.join()).toContain('KM150');
    expect(readImage(bin('roms/vhf-marine.bin')).model).toBe(null);
  });

  it('the site\'s 12.5 kHz KM150 image matches its listing; labels use 0xFF as a space', () => {
    const r = readImage(fx('km150-125khz.bin'));
    expect(r.model).toBe('km150');
    const ch = (n: number) => r.rows.find((x) => x.channel === String(n))!;
    expect([ch(1).rx, ch(1).tx]).toEqual(['145.6125', '145.0125']);    // CH1 - 145.6125 145.0125 RV49
    expect([ch(40).rx, ch(40).tx]).toEqual(['145.6000', '145.0000']);  // CH40 - 145.6000 145.0000 RV48(R0)
    expect([ch(41).rx, ch(41).tx]).toEqual(['145.0125', '145.6125']);  // CH1 ... REV RV49
    expect(r.labels.slice(0, 3)).toEqual(['KM150 2 METRES', '12.5KHz', 'CH 40 > 15']);
  });

  it('a KM450 (70 cm) image is named as such and loads into a Sawtron 999 (UHF) project', () => {
    const r = readImage(fx('km450-80ch.bin'));
    expect(r.model).toBe('km450');
    expect(r.radio).toBe('saw999');
    expect(r.rows).toHaveLength(80);
    const ch = (n: number) => r.rows.find((x) => x.channel === String(n))!;
    expect([ch(1).rx, ch(1).tx]).toEqual(['433.0250', '434.6250']);    // CH1 - 433.0250 434.6250 RB1
    expect([ch(41).rx, ch(41).tx]).toEqual(['434.6250', '433.0250']);  // CH1 - 434.6250 433.0250 REV RB1
    expect(r.labels.slice(0, 4)).toEqual(['Key KM450', '80 Channel', 'Bank 1', 'Ch1-15 RB1-15']);
    expect(r.problems.join()).toContain('KM450');
  });

  it('a record outside slots 1-40 / 65-104 is flagged, not loaded', () => {
    const x = new Uint8Array(img);
    x.set(img.subarray(0, 16), 50 * 16);   // slot 51
    const s = km150Slots(x).find((q) => q.address === 50 * 16)!;
    expect(s.problem).toBe('slot 51 is not a KM150 channel (1-40, 65-104)');
    expect(readImage(x).rows).toHaveLength(80);
  });
});
