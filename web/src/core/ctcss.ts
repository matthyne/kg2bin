// CTCSS tones of the KG107 (the 38 entries of UNIPROG3's CT107.CTC), in tenths of Hz.
import { RomError } from './rom';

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
