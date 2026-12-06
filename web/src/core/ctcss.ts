// CTCSS tones of the KG107 (the 38 entries of UNIPROG3's CT107.CTC), in tenths of Hz.
import { RomError, type Channel } from './rom';

export const TONES_DHZ: readonly number[] = [
  670, 719, 744, 770, 797, 825, 854, 885, 915, 948, 974, 1000, 1035, 1072, 1109, 1148, 1188, 1230, 1273,
  1318, 1365, 1413, 1462, 1514, 1567, 1622, 1679, 1738, 1799, 1862, 1928, 2035, 2107, 2181, 2257, 2336,
  2418, 2503,
];

/** 1230 -> '123.0'. */
export function fmtTone(dHz: number): string {
  return `${Math.floor(dHz / 10)}.${dHz % 10}`;
}

/** '123', '123.0', '123.0 Hz' -> 1230; '', 'none', 'off' -> null; anything else is a RomError. */
export function parseTone(text: string): number | null {
  const t = (text ?? '').trim().replace(/\s*hz$/i, '').trim();
  if (t === '' || /^(none|off)$/i.test(t)) return null;
  const m = /^(\d+)(?:\.(\d))?$/.exec(t);
  if (!m) throw new RomError(`not a CTCSS tone: '${(text ?? '').trim()}'`);
  const d = Number(m[1]) * 10 + Number(m[2] ?? 0);
  if (!TONES_DHZ.includes(d)) {
    throw new RomError(`${t} Hz is not a CTCSS tone the KG107 supports (${TONES_DHZ.map(fmtTone).join(', ')})`);
  }
  return d;
}

// ---------- UNIPROG3 .CBN (see docs/CTCSS-FORMAT.md) ----------

/** Size of the .CBN UNIPROG3 V3.00 writes for a KG107: 99 × 2 code bytes + 413 bytes of 0xFF. */
export const CBN_SIZE = 611;

/** CT107.CTC tone (tenths of Hz) -> code byte (the low byte of the table's code word). */
export const CT107_CODE: ReadonlyMap<number, number> = new Map(
  [
    0x3f, 0x3e, 0x1f, 0x3c, 0x2f, 0x1e, 0x0f, 0x1c, 0x37, 0x2e, 0x17, 0x2c, 0x0e, 0x0c, 0x36, 0x34, 0x16, 0x14, 0x26,
    0x24, 0x06, 0x04, 0x3a, 0x38, 0x1a, 0x18, 0x2a, 0x28, 0x0a, 0x08, 0x32, 0x30, 0x12, 0x10, 0x22, 0x20, 0x02, 0x00,
  ].map((code, i) => [TONES_DHZ[i], code]),
);

/** Row error for a tone outside bank 0: UNIPROG3 (and so the .CBN) has one zone only. */
export const TONE_ZONE2 = "tones in zone 2 aren't supported yet";

/**
 * The KG107 CTCSS .CBN as UNIPROG3 makes it: channel c (bank 0) -> byte 2(c-1) = RX (decode) code,
 * 2(c-1)+1 = TX (encode) code; 0xFF = no tone. WebCPSkg has TX tones only, so RX bytes stay 0xFF.
 * UNIPROG3 has one zone only: a tone outside bank 0 is a RomError.
 */
export function buildCbn(chs: Channel[]): Uint8Array {
  const out = new Uint8Array(CBN_SIZE).fill(0xff);
  for (const ch of chs) {
    if (ch.txToneDHz === null) continue;
    if (ch.bank !== 0) throw new RomError(TONE_ZONE2);
    const code = CT107_CODE.get(ch.txToneDHz);
    if (code === undefined) throw new RomError(`${fmtTone(ch.txToneDHz)} Hz is not a CTCSS tone the KG107 supports`);
    if (ch.channel < 1 || ch.channel > 99) throw new RomError(`channel ${ch.channel} out of range 1-99`);
    out[2 * (ch.channel - 1) + 1] = code;
  }
  return out;
}
