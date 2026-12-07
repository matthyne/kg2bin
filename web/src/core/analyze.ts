// Check every grid row and, when all is well, build the ROM image.
import { TONE_ZONE2, buildCbn, parseTone } from './ctcss';
import { isBlank, type Project } from './project';
import {
  MAX_CHANNEL, BANKS, RADIOS, RomError, bestStep, buildRom, encodeChannel, parseMHz, parseStep,
  type Channel,
} from './rom';

export interface RowResult {
  error: string;
  channel: Channel | null;
  autoStepHz: number | null;
}

export interface Analysis {
  rows: RowResult[];
  channels: Channel[];
  errorCount: number;
  image: Uint8Array | null;
  cbn: Uint8Array | null;
  buildError: string;
}

/** Row error for a Tx tone on the Sawtron 999 (the grid offers "Clear tone" for it). */
export const NO_CTCSS = 'the Sawtron 999 has no CTCSS';

const WHOLE = /^[+-]?\d+$/;

export function analyze(p: Project): Analysis {
  const radio = RADIOS[p.radio];
  const seen = new Map<string, number>();
  const rows: RowResult[] = [];
  const channels: Channel[] = [];
  let errorCount = 0;

  p.rows.forEach((r, i) => {
    const res: RowResult = { error: '', channel: null, autoStepHz: null };
    rows.push(res);
    if (isBlank(r)) return;
    try {
      const rx = parseMHz(r.rx);
      const tx = parseMHz(r.tx);
      if (rx === null) {
        if (tx !== null) throw new RomError('TX without RX is not supported');
        return; // placeholder row: nothing to build
      }
      const bs = r.bank.trim();
      const cs = r.channel.trim();
      if (!WHOLE.test(bs) || !WHOLE.test(cs)) throw new RomError('bank and channel must be whole numbers');
      const bank = Number(bs);
      const channel = Number(cs);
      if (bank < 0 || bank >= BANKS) throw new RomError(`bank ${bank} out of range 0-${BANKS - 1}`);
      if (bank >= 2 && p.zones === 2) {
        throw new RomError(`bank ${bank} needs the 4-zone option (radio modification)`);
      }
      if (channel < 1 || channel > MAX_CHANNEL) {
        throw new RomError(`channel ${channel} out of range 1-${MAX_CHANNEL}`);
      }
      const key = `${bank}/${channel}`;
      const first = seen.get(key);
      if (first !== undefined) throw new RomError(`bank ${bank} ch ${channel} already used on row ${first}`);
      seen.set(key, i + 1);

      let stepHz: number;
      if (r.spacing.trim() === '') {
        const s = bestStep(rx, tx, radio.xtlHz);
        if (s === null) throw new RomError('not on any channel grid');
        stepHz = s;
        res.autoStepHz = s;
      } else {
        stepHz = parseStep(r.spacing);
      }
      const toneText = r.txTone.trim();
      let tone: number | null = null;
      const ch: Channel = { bank, channel, rxHz: rx, txHz: tx, stepHz, name: r.name.trim(), txToneDHz: null };
      encodeChannel(ch, radio.xtlHz);
      if (toneText !== '' && !/^(none|off)$/i.test(toneText)) {
        if (!radio.ctcss) throw new RomError(NO_CTCSS);
        if (tx === null) throw new RomError('Tx tone on a receive-only channel');
        tone = parseTone(toneText);
        if (bank !== 0) throw new RomError(TONE_ZONE2);
      }
      ch.txToneDHz = tone;
      res.channel = ch;
      channels.push(ch);
    } catch (e) {
      if (!(e instanceof RomError)) throw e;
      res.error = e.message;
      res.channel = null;
      errorCount++;
    }
  });

  let image: Uint8Array | null = null;
  let buildError = '';
  if (errorCount > 0) buildError = `${errorCount} rows have errors`;
  else if (channels.length === 0) buildError = 'no channels';
  else image = buildRom(channels, radio.xtlHz);
  const cbn = image && radio.ctcss && channels.some((c) => c.txToneDHz !== null) ? buildCbn(channels) : null;
  return { rows, channels, errorCount, image, cbn, buildError };
}
