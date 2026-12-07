import { useMemo, useState } from 'preact/hooks';
import { RomError, RADIOS, fmtKHz, fmtMHz, type RadioId } from '../core/rom';
import { isBlank, zonesNeeded, type Project } from '../core/project';
import { readImage } from '../core/readimg';
import type { Update } from './App';
import { download, pickFiles, readBytes, safeName } from './files';
import { baseName, groupByZone, offsetText, readCsv } from './readview';

export interface ReadFile { name: string; data: Uint8Array }

export function ReadPanel({ p, img, setImg, update, notify, goTo }: {
  p: Project; img: ReadFile | null; setImg: (f: ReadFile | null) => void; update: Update;
  notify: (m: string, e?: boolean) => void; goTo: (t: 'channels') => void;
}) {
  const [radioSel, setRadioSel] = useState<RadioId | ''>('');

  const open = async () => {
    const [f] = await pickFiles('.bin,.BIN,.rom,.eprom', false);
    if (f) { setRadioSel(''); setImg({ name: f.name, data: await readBytes(f) }); }
  };

  const res = useMemo(() => {
    if (!img) return null;
    try {
      return { ok: readImage(img.data, radioSel || undefined) };
    } catch (e) {
      if (e instanceof RomError) return { err: e.message };
      throw e;
    }
  }, [img, radioSel]);

  if (!img) {
    return (
      <div class="panel read">
        <section class="card wide empty">
          <h2>Read an EPROM image</h2>
          <p>Open a <code>.bin</code> read from a radio's EPROM to decode it into a channel list. 2, 4, 8, 16, 32 and 64 KB images
            are accepted. A chip holding repeated copies (zone 1 in every 2 KB, or zones 1-2 in every 4 KB) is read once.</p>
          <p><button class="primary" onClick={open}>Open .bin…</button></p>
          <p class="hint">You can also drop the file anywhere on the page.</p>
        </section>
      </div>
    );
  }

  const r = res && 'ok' in res ? res.ok : null;
  const zones = r ? groupByZone(r.slots) : [];
  const good = r ? r.slots.filter((s) => !s.problem).length : 0;
  const bad = r ? r.slots.length - good : 0;
  const base = baseName(img.name);

  const load = () => {
    if (!r || !r.radio || !r.rows.length) return;
    if (p.rows.some((x) => !isBlank(x)) && !window.confirm('Replace the current project with this image? (Undo is available.)')) return;
    const z = zonesNeeded(r.rows);
    const radio = r.radio;
    const from = r.model ? ` (${r.model.toUpperCase()} image, now a ${RADIOS[radio].label} project: check before building)` : '';
    update((q) => ({ ...q, radio, zones: z, rows: r.rows, name: safeName(base) }));
    let msg = `Loaded ${r.rows.length} channels from ${img.name}${from}`;
    if (z === 4) msg += '. Turned on 4 zones (non-standard: needs a radio modification) because the image uses zones 3-4';
    if (bad) msg += `. ${bad} unreadable slot${bad === 1 ? ' was' : 's were'} left out`;
    notify(msg);
    goTo('channels');
  };

  return (
    <div class="panel read">
      <section class="card wide">
        <div class="readhead">
          <div>
            <h2>{img.name}</h2>
            {res && 'err' in res && <p class="msg bad">{res.err}</p>}
            {r && (
              <dl>
                <dt>Size</dt><dd>{r.size} bytes{r.mirrored ? ', all copies identical' : ''}</dd>
                <dt>Radio</dt><dd>{r.model ? `Key ${r.model.toUpperCase()} (${r.model === 'km450' ? '70 cm' : '2 m'}, read only, detected)`
                  : r.radio ? `${RADIOS[r.radio].label}${radioSel ? '' : ' (detected)'}` : 'unknown'}</dd>
                {r.labels.length > 0 && <><dt>Labels</dt><dd>{r.labels.join(' · ')}</dd></>}
                <dt>Channels</dt><dd>{good}{bad ? `, ${bad} with problems` : ''}</dd>
              </dl>
            )}
          </div>
          <div class="readctl">
            <label class="field">
              <span class="lab">Radio <small>(override)</small></span>
              <select value={radioSel} onChange={(e) => setRadioSel((e.target as HTMLSelectElement).value as RadioId | '')}>
                <option value="">Auto-detect</option>
                {(Object.keys(RADIOS) as RadioId[]).map((id) => <option value={id}>{RADIOS[id].label}</option>)}
              </select>
            </label>
            <div class="actions">
              <button onClick={open}>Open another…</button>
              <button disabled={!r || !r.radio || good === 0}
                onClick={() => { download(`${base}.csv`, readCsv(r!.slots), 'text/csv'); notify(`Saved ${base}.csv`); }}>Download CSV</button>
              <button class="primary" disabled={!r || !r.radio || good === 0} onClick={load}>Load into editor</button>
            </div>
          </div>
        </div>
        {r?.problems.map((m) => <p class="msg warn">{m[0].toUpperCase() + m.slice(1)}.</p>)}
        {bad > 0 && <p class="msg warn">{bad} slot{bad === 1 ? ' has' : 's have'} a problem and {bad === 1 ? 'is' : 'are'} left out of Load and CSV.</p>}
        <p class="hint">Names and Tx tones are not stored in an image, so they come back blank.</p>
      </section>

      {zones.length > 0 && (
        <section class="card wide">
          <div class="gridwrap">
            <table class="grid readonly">
              <thead><tr><th>Zone</th><th>Ch</th><th>Rx MHz</th><th>Tx MHz</th><th>Offset MHz</th><th>Spacing kHz</th><th>Problem</th></tr></thead>
              <tbody>
                {zones.flatMap((z) => z.slots.map((s, k) => (
                  <tr class={s.problem ? 'err' : ''}>
                    <td>{k === 0 ? `Zone ${z.bank + 1}` : ''}</td>
                    <td class="mono">{s.channel}</td>
                    <td class="mono">{s.rxHz === null ? '' : fmtMHz(s.rxHz)}</td>
                    <td class="mono">{s.problem ? '' : s.txHz === null ? 'Rx only' : fmtMHz(s.txHz)}</td>
                    <td class="mono">{s.problem ? '' : offsetText(s.rxHz, s.txHz)}</td>
                    <td class="mono">{s.stepHz === null ? '' : fmtKHz(s.stepHz)}</td>
                    <td>{s.problem}</td>
                  </tr>
                )))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
