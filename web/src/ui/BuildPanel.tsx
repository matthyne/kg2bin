import type { Analysis } from '../core/analyze';
import { EPROMS, chipImage, chipNote, chipZones, projectPart, zonesUsed, type EpromPart } from '../core/eprom';
import { RomError } from '../core/rom';
import type { Project } from '../core/project';
import type { Tab, Update } from './App';
import { download, outName } from './files';
import { RADIO_LABELS } from './RadioPanel';

const zoneLabel = (bank: string) => (/^\d+$/.test(bank.trim()) ? String(Number(bank) + 1) : bank.trim());

export function BuildPanel({ p, a, update, notify, goTo, goToRow }: {
  p: Project; a: Analysis; update: Update; notify: (m: string, e?: boolean) => void;
  goTo: (t: Tab) => void; goToRow: (row: number) => void;
}) {
  const chip = projectPart(p);   // 4 zones: at least a 2764
  const bad = a.rows.map((r, i) => ({ i, err: r.error })).filter((x) => x.err);
  const radioLine = <p class="radioline">Radio: <b>{RADIO_LABELS[p.radio]}</b> <button class="linkish" onClick={() => goTo('radio')}>change</button></p>;

  if (!a.image) {
    return (
      <div class="panel build">
        <section class="card wide">
          <h2>Build EPROM image</h2>
          {radioLine}
          <p class="msg bad">Not ready: {a.buildError}.</p>
          {bad.length > 0 && (
            <ul class="errlist">
              {bad.map(({ i, err }) => (
                <li><button class="linkish" onClick={() => goToRow(i)} title="Go to this row on the Channels tab">
                  Row {i + 1}</button> (zone {zoneLabel(p.rows[i].bank) || '?'}, ch {p.rows[i].channel.trim() || '?'}): {err}</li>
              ))}
            </ul>
          )}
          {bad.length === 0 && <p class="hint">Add channels on the Channels tab.</p>}
        </section>
      </div>
    );
  }

  const bin = outName(p.name, p.radio, 'bin');
  const used = chipZones(p, a.channels);
  let chipData: Uint8Array | null = null;
  let chipErr = '';
  try { chipData = chipImage(a.image, chip.part, used); } catch (e) {
    if (!(e instanceof RomError)) throw e;
    chipErr = e.message;
  }
  const blankZones = p.zones === 4 && zonesUsed(a.channels) < 4
    ? `4 zones: zone${zonesUsed(a.channels) === 3 ? ' 4' : `s ${zonesUsed(a.channels) + 1}-4`} left blank` : '';
  const note = [blankZones, chipNote(chip.part, used)].filter(Boolean).join('; ');
  const cbn = outName(p.name, p.radio, 'cbn');
  return (
    <div class="panel build">
      <section class="card wide">
        <h2>Build EPROM image</h2>
        {radioLine}
        <p class="msg info">Ready: {a.channels.length} channel{a.channels.length === 1 ? '' : 's'}.</p>
        <label class="field">
          <span class="lab">EPROM</span>
          <select value={chip.part} onChange={(e) => {
            const v = (e.target as HTMLSelectElement).value as EpromPart;
            update((q) => ({ ...q, eprom: v === '2764' ? undefined : v }));
          }}>
            {EPROMS.map((e) => {
              const small = p.zones === 4 && e.size < 0x2000;
              return <option value={e.part} disabled={small}>{e.part} ({e.size / 1024} KB, {e.pins}-pin){small ? ' - not with 4 zones' : ''}</option>;
            })}
          </select>
        </label>
        {p.zones === 4 && <p class="hint">4 zones need an 8 KB or larger EPROM (the modification uses an address line a 2716 / 2732 doesn't have).</p>}
        <div class="actions left">
          <button class="primary" disabled={!chipData} title={chipErr || undefined}
            onClick={() => { download(bin, chipData!); notify(`Saved ${bin} (${chip.part})`); }}>
            Download .BIN</button>
          {a.cbn && (
            <button onClick={() => { download(cbn, a.cbn!); notify(`Saved ${cbn}`); }}>Download .CBN</button>
          )}
        </div>
        {chipErr
          ? <p class="msg bad">{chipErr}: choose a larger EPROM.</p>
          : <p class="hint">{bin}: {chip.size} bytes{note ? ` (${note})` : ''}. minipro part: <code>{chip.minipro}</code></p>}
        {a.cbn && (
          <p class="hint">{cbn} holds the Tx tones for UNIPROG3. Experimental: checked against UNIPROG3, not yet on a radio.{' '}
            <button class="linkish" onClick={() => { goTo('help'); setTimeout(() => document.getElementById('help-ctcss')?.scrollIntoView(), 50); }}>About CTCSS</button></p>
        )}
      </section>
    </div>
  );
}
