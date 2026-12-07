// Import channels: a CSV/pasted table (column mapping) or a WebFPP project / FM900 .CHL (rows already read,
// no mapping). Every row is listed with its reason; nothing is dropped silently.
import { useEffect, useMemo, useState } from 'preact/hooks';
import { FIELDS, FIELD_LABELS, KG_FORMAT, convert, guessMapping, parseTable, type Field, type ImportRow, type Mapping } from '../core/import';
import type { FppOptions } from '../core/fpp';
import type { Row } from '../core/project';
import { RADIOS, type RadioId } from '../core/rom';
import { pickFiles } from './files';

/** A table of text, or rows already read from a WebFPP project / .CHL by `build`. */
export type ImportSource =
  | { kind: 'table'; name: string; text: string }
  | { kind: 'rows'; name: string; build: (o: FppOptions) => ImportRow[] };

export const FPP_NOTE = 'FM900 scan, power, keys and firmware settings were not imported';

export function ImportDialog({ radio, zones, existing, initial, close, apply }: {
  radio: RadioId; zones: 2 | 4; existing: number; initial: ImportSource | null;
  close: () => void; apply: (rows: Row[], mode: 'append' | 'replace', name: string, skipped: number) => void;
}) {
  const [src, setSrc] = useState<ImportSource | null>(initial);
  const [paste, setPaste] = useState('');
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [start, setStart] = useState(0);
  const [showMap, setShowMap] = useState(false);
  const [useFileNumbers, setUseFileNumbers] = useState(true);
  const [bank, setBank] = useState(0);
  const [firstChannel, setFirstChannel] = useState('1');
  const [include, setInclude] = useState<boolean[]>([]);

  const table = useMemo(() => (src?.kind === 'table' ? parseTable(src.text) : []), [src]);
  useEffect(() => {
    if (!table.length) { setMapping(null); return; }
    const g = guessMapping(table);
    setMapping(g.mapping);
    setStart(g.start);
    setUseFileNumbers(g.mapping.map.ch !== undefined);
  }, [table]);

  const rows: ImportRow[] = useMemo(() => {
    if (!src) return [];
    if (src.kind === 'rows') return src.build({ radio, zones });
    return mapping
      ? convert(table, start, mapping, { radio, zones, bank, firstChannel: parseInt(firstChannel, 10) || 1, useFileNumbers })
      : [];
  }, [src, table, start, mapping, radio, zones, bank, firstChannel, useFileNumbers]);
  useEffect(() => setInclude(rows.map((r) => r.include)), [rows]);

  const isRows = src?.kind === 'rows';
  const isKg = !isRows && mapping?.format === KG_FORMAT;   // rows verbatim: no mapping or numbering options
  // a kg2bin CSV row goes in as it is (like Open), even with a blank channel: the grid then shows its error
  const importable = (r: ImportRow) => r.ok && (isKg || r.row.channel !== '');
  const chosen = rows.filter((r, i) => importable(r) && include[i]);
  const notImportable = rows.filter((r) => !importable(r)).length;
  const skipped = rows.length - chosen.length;

  const openFile = async () => {
    const [f] = await pickFiles('.csv,.txt,.tsv,text/csv,text/plain', false);
    if (f) setSrc({ kind: 'table', name: f.name, text: await f.text() });
  };
  const setField = (f: Field, v: string) => {
    if (!mapping) return;
    const map = { ...mapping.map };
    if (v === '') delete map[f]; else map[f] = +v;
    setMapping({ ...mapping, map });
  };
  const go = (mode: 'append' | 'replace') => apply(chosen.map((r) => r.row), mode, src!.name, skipped);

  return (
    <div class="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) close(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
      onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
      onDrop={async (e) => {
        e.preventDefault(); e.stopPropagation();
        const f = e.dataTransfer?.files?.[0];
        if (f) setSrc({ kind: 'table', name: f.name, text: await f.text() });
      }}>
      <div class="modal wide" role="dialog" aria-label="Import channels">
        <h2>Import channels</h2>

        {!src ? (
          <>
            <p class="hint">Import a CSV from <b>CHIRP</b> or <b>RepeaterBook</b> (its CHIRP export), a <b>RadioReference</b> CSV
              download, or any spreadsheet with a header row. You can also paste a table copied from a web page or a
              spreadsheet. Columns are matched by name and can be changed before importing.</p>
            <div class="actions left">
              <button class="primary" onClick={openFile}>Choose CSV file…</button>
              <span class="hint">or drop it here</span>
            </div>
            <label class="field" style="margin-top:12px">
              <span class="lab">Or paste a table</span>
              <textarea class="mono" rows={8} value={paste} onInput={(e) => setPaste((e.target as HTMLTextAreaElement).value)}
                placeholder={'Frequency\tInput\tTone\tName\n146.8500\t146.2500\t100.0\tCity Rptr'} />
            </label>
            <div class="actions">
              <button onClick={close}>Cancel</button>
              <button class="primary" disabled={!paste.trim()} onClick={() => setSrc({ kind: 'table', name: 'pasted text', text: paste })}>Next</button>
            </div>
          </>
        ) : (
          <>
            <div class="importhead">
              <span><b>{src.name}</b> · {isRows ? 'WebFPP / FM900 channels' : mapping?.format ?? 'unrecognised'} · {rows.length} rows
                · for {RADIOS[radio].label}</span>
              {!isRows && <button class="link" onClick={() => setSrc(null)}>Choose another</button>}
              {!isRows && !isKg && <button class="link" onClick={() => setShowMap(!showMap)}>{showMap ? 'Hide' : 'Change'} column mapping</button>}
            </div>
            {isRows && <p class="hint">{FPP_NOTE}. Channel numbers run on from 1 (99 per zone).</p>}
            {isKg && <p class="hint">A kg2bin CSV: rows are imported exactly as in the file (bank, channel, spacing and tone),
              as Open does. Problems show here and on the Channels tab.</p>}

            {showMap && mapping && !isKg && (
              <div class="mapgrid">
                {FIELDS.map((f) => (
                  <label class="field">
                    <span class="lab">{FIELD_LABELS[f]}</span>
                    <select value={mapping.map[f] ?? ''} onChange={(e) => setField(f, (e.target as HTMLSelectElement).value)}>
                      <option value="">—</option>
                      {mapping.header.map((h, i) => <option value={i}>{h || `Column ${i + 1}`}</option>)}
                    </select>
                  </label>
                ))}
              </div>
            )}

            {!isRows && !isKg && (
              <div class="importopts">
                <label class="check">
                  <input type="checkbox" checked={useFileNumbers} disabled={mapping?.map.ch === undefined}
                    onChange={() => setUseFileNumbers(!useFileNumbers)} /> Use channel numbers from the file
                </label>
                <label class="field inline"><span class="lab">{useFileNumbers ? 'Zone when the file has none' : 'Zone'}</span>
                  <select value={bank} onChange={(e) => setBank(+(e.target as HTMLSelectElement).value)}>
                    {[0, 1, 2, 3].map((b) => <option value={b}>{b + 1}{b >= zones ? ' (needs 4 zones)' : ''}</option>)}
                  </select></label>
                {!useFileNumbers && (
                  <label class="field inline"><span class="lab">First channel</span>
                    <input value={firstChannel} size={4} inputMode="numeric" aria-label="First channel"
                      onInput={(e) => setFirstChannel((e.target as HTMLInputElement).value)} /></label>
                )}
              </div>
            )}

            <div class="gridwrap preview">
              <table class="grid readonly">
                <thead>
                  <tr>
                    <th class="sel"><input type="checkbox" aria-label="Select all importable rows"
                      checked={chosen.length > 0 && chosen.length === rows.filter(importable).length}
                      onChange={(e) => { const on = (e.target as HTMLInputElement).checked; setInclude(rows.map((r) => on && importable(r))); }} /></th>
                    <th>Zone</th><th>Ch</th><th>Name</th><th>Rx MHz</th><th>Tx MHz</th><th>Spacing</th><th>Tone</th><th>Mode</th><th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr class={!importable(r) ? 'skip' : !include[i] ? 'off' : ''}>
                      <td class="sel"><input type="checkbox" disabled={!importable(r)} checked={importable(r) && !!include[i]} aria-label={`Import row ${i + 1}`}
                        onChange={() => setInclude(include.map((v, k) => (k === i ? !v : v)))} /></td>
                      <td class="mono">{r.row.bank === '' ? '' : +r.row.bank + 1}</td>
                      <td class="mono">{r.row.channel}</td>
                      <td class="name">{r.row.name}</td>
                      <td class="mono">{r.row.rx}</td>
                      <td class="mono">{r.row.tx === '' ? 'Rx only' : r.row.tx}</td>
                      <td class="mono">{r.row.spacing}</td>
                      <td class="mono">{r.row.txTone}</td>
                      <td>{r.mode}</td>
                      <td class={!importable(r) ? 'bad' : r.reason ? 'warn' : ''}>{r.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p class="hint">
              {chosen.length} of {rows.length} rows will be imported{skipped ? `, ${skipped} skipped (reasons above)` : ''}
              {notImportable ? `; ${notImportable} can't be imported at all` : ''}.
              {' '}Names are kept in the project and CSV only; the radio does not store them.
            </p>
            {chosen.some((r) => +r.row.bank >= zones) && <p class="msg warn">Some rows are in zones 3-4: importing turns on the 4-zone option (non-standard: needs a radio modification).</p>}
            <div class="actions">
              <button onClick={close}>Cancel</button>
              <button disabled={!chosen.length} onClick={() => go('replace')}>Replace all ({existing} now)</button>
              <button class="primary" disabled={!chosen.length} onClick={() => go('append')}>Append {chosen.length}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
