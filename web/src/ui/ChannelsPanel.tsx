import { useEffect, useState } from 'preact/hooks';
import type { Analysis } from '../core/analyze';
import { TONES_DHZ, fmtTone, parseTone } from '../core/ctcss';
import { blankRow, isBlank, type Project, type Row } from '../core/project';
import {
  MAX_CHANNEL, RADIOS, RX_OFFSET_HZ, STEPS_HZ, fmtKHz, fmtMHz, nearestOnGrid, parseMHz, parseStep,
} from '../core/rom';
import type { Update } from './App';
import { fillRows, pasteRows, sortRows } from './grid';

// Zones are 1-based on screen (and in pasted text); the data, `Row.bank` and the CSV, stays 0-based.
const zoneLabel = (bank: string) => (/^\d+$/.test(bank.trim()) ? String(Number(bank) + 1) : bank.trim());

function focusCell(row: number, col: string) {
  const el = document.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`);
  el?.focus();
  if (el instanceof HTMLInputElement) el.select();
}

/** Round Rx and Tx to the channel grid: the row's spacing, or (Auto, where no step fits) 25 kHz on the KG107 and
 *  12.5 kHz on the Sawtron 999. Rx is on the grid offset by 21.6 MHz, Tx on the plain grid. */
function roundRow(r: Row, radio: Project['radio']): Row {
  let step = radio === 'kg107' ? 25_000 : 12_500;
  if (r.spacing.trim() !== '') step = parseStep(r.spacing);
  const out = { ...r };
  const rx = parseMHz(r.rx);
  if (rx !== null) out.rx = fmtMHz(nearestOnGrid(rx, step, RX_OFFSET_HZ));
  const tx = parseMHz(r.tx);
  if (tx !== null) out.tx = fmtMHz(nearestOnGrid(tx, step, 0));
  return out;
}

const offGrid = (err: string) => /channel grid/.test(err);

function nextFree(rows: Row[], bank: string): string {
  const used = rows.filter((r) => r.bank.trim() === bank.trim()).map((r) => Number(r.channel)).filter((n) => Number.isInteger(n));
  const n = used.length ? Math.max(...used) + 1 : 1;
  return n <= MAX_CHANNEL ? String(n) : '';
}

export function ChannelsPanel({ p, a, update, notify, focus }: {
  p: Project; a: Analysis; update: Update; notify: (m: string, e?: boolean) => void;
  /** Scroll to and focus this row (a new `n` repeats the request), e.g. from an error on the Build tab. */
  focus?: { row: number; n: number } | null;
}) {
  const [zoneSel, setZone] = useState<number | null>(null);   // 0-based bank filter, null = all
  const [dialog, setDialog] = useState<'none' | 'fill' | 'paste'>('none');
  const radio = RADIOS[p.radio];
  const withTone = radio.ctcss;
  const nz = p.zones;
  const zone = zoneSel !== null && zoneSel < nz ? zoneSel : null;   // 4 -> 2 zones resets the filter to All

  useEffect(() => {
    if (!focus) return;
    setZone(null);   // the row may be hidden by the zone filter
    const t = setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-row="${focus.row}"][data-col="rx"]`);
      el?.scrollIntoView({ block: 'center' });
      el?.focus();
    }, 0);
    return () => clearTimeout(t);
  }, [focus?.n]);

  const setRows = (fn: (rows: Row[]) => Row[]) => update((q) => ({ ...q, rows: fn(q.rows) }));
  const setRow = (i: number, patch: Partial<Row>, coalesce = false) =>
    update((q) => ({ ...q, rows: q.rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) }), { coalesce });

  const visible = p.rows.map((_, i) => i).filter((i) => {
    if (zone === null) return true;
    const b = p.rows[i].bank.trim();
    return b === '' || b === String(zone);
  });

  const addRow = () => {
    const last = [...p.rows].reverse().find((r) => r.bank.trim() !== '');
    const bank = zone !== null ? String(zone) : last?.bank.trim() ?? '0';
    setRows((rows) => [...rows, { ...blankRow(), bank, channel: nextFree(rows, bank) }]);
    setTimeout(() => focusCell(p.rows.length, 'rx'), 0);
  };
  const insertAfter = (i: number) =>
    setRows((rows) => [...rows.slice(0, i + 1), { ...blankRow(), bank: rows[i].bank }, ...rows.slice(i + 1)]);
  const duplicate = (i: number) =>
    setRows((rows) => [...rows.slice(0, i + 1), { ...rows[i], channel: nextFree(rows, rows[i].bank) }, ...rows.slice(i + 1)]);
  const remove = (i: number) => setRows((rows) => rows.filter((_, k) => k !== i));
  const round = (i: number) => {
    try {
      setRows((rows) => rows.map((r, k) => (k === i ? roundRow(r, p.radio) : r)));
    } catch (e) {
      notify(e instanceof Error ? e.message : String(e), true);
    }
  };
  const sort = () => setRows(sortRows);

  const onKey = (i: number, col: string) => (e: KeyboardEvent) => {
    const at = visible.indexOf(i);
    if (e.key === 'ArrowDown' || (e.key === 'Enter' && !e.shiftKey)) {
      e.preventDefault();
      if (at + 1 < visible.length) focusCell(visible[at + 1], col);
      else if (e.key === 'Enter') addRow();
    } else if (e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey)) {
      e.preventDefault();
      if (at > 0) focusCell(visible[at - 1], col);
    }
  };
  // A paste from a spreadsheet (tabs or several lines) fills consecutive rows from this one; plain text edits the cell.
  const onPaste = (i: number) => (e: ClipboardEvent) => {
    const text = e.clipboardData?.getData('text') ?? '';
    if (!/[\t\n]/.test(text.replace(/\r?\n$/, ''))) return;
    e.preventDefault();
    const targets = zone !== null ? visible.slice(visible.indexOf(i)) : undefined;
    setRows((rows) => pasteRows(rows, i, text, withTone, targets, zone !== null ? String(zone) : ''));
  };

  const zones = Array.from({ length: nz }, (_, k) => k);
  const firstBlank = p.rows.findIndex(isBlank);

  const text = (i: number, col: 'channel' | 'rx' | 'tx' | 'name', r: Row, cls: string, placeholder = '') => (
    <input class={cls} data-row={i} data-col={col} value={r[col]} placeholder={placeholder}
      inputMode={col === 'channel' ? 'numeric' : col === 'name' ? undefined : 'decimal'}
      aria-label={`${col === 'channel' ? 'Channel' : col === 'rx' ? 'Rx MHz' : col === 'tx' ? 'Tx MHz' : 'Name'}, row ${i + 1}`}
      onInput={(e) => setRow(i, { [col]: (e.target as HTMLInputElement).value }, true)}
      onKeyDown={onKey(i, col)} onPaste={onPaste(i)} />
  );

  return (
    <div class="panel channels">
      <div class="toolbar">
        <button class="primary" onClick={addRow}>+ Channel</button>
        <button onClick={() => setDialog('fill')} title="UNIPROG3's Sequence: a run of channels at a fixed step">Fill…</button>
        <button onClick={() => setDialog('paste')} title="Paste tab-separated rows from a spreadsheet">Paste…</button>
        <button onClick={sort} title="Sort by zone, then channel; blank rows last">Sort</button>
        <span class="zonefilter" role="group" aria-label="Zone filter">
          <button class={zone === null ? 'active' : ''} onClick={() => setZone(null)}>All</button>
          {zones.map((z) => <button class={zone === z ? 'active' : ''} onClick={() => setZone(z)}>Zone {z + 1}</button>)}
        </span>
        <span class="count">{a.channels.length} channels{a.errorCount ? `, ${a.errorCount} with errors` : ''}</span>
      </div>

      {p.rows.length === 0 ? (
        <div class="empty">
          <p>No channels yet.</p>
          <p><button class="primary" onClick={addRow}>+ Add a channel</button> <button onClick={() => setDialog('fill')}>Fill a range</button> <button onClick={() => setDialog('paste')}>Paste rows</button></p>
        </div>
      ) : (
        <div class="gridwrap">
          <table class="grid chgrid">
            <thead>
              <tr>
                <th>#</th><th>Zone</th><th>Ch</th><th>Rx MHz</th><th>Tx MHz</th><th>Spacing kHz</th>
                {withTone && <th>Tx tone Hz</th>}
                <th>Name</th><th>Problem</th><th />
              </tr>
            </thead>
            <tbody>
              {visible.map((i) => {
                const r = p.rows[i];
                const res = a.rows[i];
                const err = res?.error ?? '';
                const auto = res?.autoStepHz ?? null;
                // The stored text may be unusual ('25.0', '88.5 Hz'): match it to an option by value, else show it as-is.
                let stepVal = r.spacing.trim();
                try { if (stepVal) stepVal = fmtKHz(parseStep(stepVal)); } catch { /* shown as invalid */ }
                const stepKnown = stepVal === '' || STEPS_HZ.some((s) => fmtKHz(s) === stepVal);
                let toneVal = r.txTone.trim();
                try { const d = parseTone(toneVal); toneVal = d === null ? '' : fmtTone(d); } catch { /* shown as invalid */ }
                const toneKnown = toneVal === '' || TONES_DHZ.some((d) => fmtTone(d) === toneVal);
                const zoneVal = zoneLabel(r.bank);
                const zoneKnown = zoneVal === '' || zones.some((z) => String(z + 1) === zoneVal);
                return (
                  <tr key={i} class={err ? 'err' : ''}>
                    <td class="rn">{i + 1}</td>
                    <td><select data-row={i} data-col="bank" value={zoneVal} aria-label={`Zone, row ${i + 1}`}
                      onChange={(e) => { const v = (e.target as HTMLSelectElement).value; setRow(i, { bank: v === '' ? '' : String(Number(v) - 1) }); }}>
                      <option value="">—</option>
                      {!zoneKnown && <option value={zoneVal}>{zoneVal}</option>}
                      {zones.map((z) => <option value={String(z + 1)}>{z + 1}</option>)}
                    </select></td>
                    <td>{text(i, 'channel', r, 'num mono')}</td>
                    <td>{text(i, 'rx', r, 'freq mono', '146.5000')}</td>
                    <td>{text(i, 'tx', r, 'freq mono', 'Rx only')}</td>
                    <td><select class={stepVal === '' ? 'auto' : ''} data-row={i} data-col="spacing" value={stepVal} aria-label={`Spacing, row ${i + 1}`}
                      onChange={(e) => setRow(i, { spacing: (e.target as HTMLSelectElement).value })}>
                      <option value="">{auto !== null ? `Auto (${fmtKHz(auto)})` : 'Auto'}</option>
                      {!stepKnown && <option value={stepVal}>{stepVal} (invalid)</option>}
                      {STEPS_HZ.map((s) => <option value={fmtKHz(s)}>{fmtKHz(s)}</option>)}
                    </select></td>
                    {withTone && <td><select data-row={i} data-col="tone" value={toneVal} aria-label={`Tx tone, row ${i + 1}`}
                      onChange={(e) => setRow(i, { txTone: (e.target as HTMLSelectElement).value })}>
                      <option value="">—</option>
                      {!toneKnown && <option value={toneVal}>{toneVal} (invalid)</option>}
                      {TONES_DHZ.map((d) => <option value={fmtTone(d)}>{fmtTone(d)}</option>)}
                    </select></td>}
                    <td>{text(i, 'name', r, 'name')}</td>
                    <td class="rowerr bad">{err}</td>
                    <td class="rowact">
                      {offGrid(err) && <button class="round" onClick={() => round(i)} title="Snap Rx and Tx to the nearest channel on the grid">Round</button>}
                      <button class="icon tip" onClick={() => insertAfter(i)} data-tip="Insert a blank row below" aria-label={`Insert row below row ${i + 1}`}>+</button>
                      <button class="icon tip" onClick={() => duplicate(i)} data-tip="Duplicate (next free channel number)" aria-label={`Duplicate row ${i + 1}`}>Dup</button>
                      <button class="icon tip danger" onClick={() => remove(i)} data-tip="Delete this row" aria-label={`Delete row ${i + 1}`}>×</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p class="hint">Zones are shown from 1; the CSV and project file number them from 0 (zone 1 = bank 0). A blank Tx means receive only.
        Spacing Auto picks the first step that fits; the value it chose is shown in grey.</p>

      {dialog === 'fill' && <FillDialog zones={zones} start={firstBlank < 0 ? p.rows.length : firstBlank} defaultZone={zone ?? 0}
        close={() => setDialog('none')}
        apply={(at, bank, f) => {
          setRows((rows) => {
            const base = rows.slice();
            if (at >= base.length) base.push(blankRow());
            base[at] = { ...base[at], bank: String(bank) };
            return fillRows(base, at, f);
          });
          notify(`Filled ${f.count} channels`);
          setDialog('none');
        }} />}
      {dialog === 'paste' && <PasteDialog withTone={withTone} start={firstBlank < 0 ? p.rows.length : firstBlank} close={() => setDialog('none')}
        apply={(at, txt) => {
          const targets = zone !== null ? visible.filter((k) => k >= at) : undefined;
          setRows((rows) => pasteRows(rows, at, txt, withTone, targets, zone !== null ? String(zone) : ''));
          setDialog('none');
        }} />}
    </div>
  );
}

function Modal({ title, close, children }: { title: string; close: () => void; children: preact.ComponentChildren }) {
  return (
    <div class="modal-bg" onClick={(e) => { if (e.target === e.currentTarget) close(); }} onKeyDown={(e) => { if (e.key === 'Escape') close(); }}>
      <div class="modal" role="dialog" aria-label={title}>
        <h2>{title}</h2>
        {children}
      </div>
    </div>
  );
}

function FillDialog({ zones, start, defaultZone, close, apply }: {
  zones: number[]; start: number; defaultZone: number; close: () => void;
  apply: (at: number, bank: number, f: { startCh: number; startHz: number; stepHz: number; count: number }) => void;
}) {
  const [f, setF] = useState({ at: String(start + 1), zone: String(defaultZone + 1), ch: '1', mhz: '', step: '25', count: '10' });
  const upd = (k: keyof typeof f) => (e: Event) => setF({ ...f, [k]: (e.target as HTMLInputElement).value });
  let spec: { startCh: number; startHz: number; stepHz: number; count: number } | null = null;
  let err = '';
  if (f.mhz.trim()) {
    try {
      const startHz = parseMHz(f.mhz);
      const stepHz = parseStep(f.step);
      const startCh = Number(f.ch), count = Number(f.count), at = Number(f.at);
      if (startHz === null) err = 'enter the first frequency';
      else if (!Number.isInteger(startCh) || startCh < 1) err = 'start channel must be a whole number from 1';
      else if (!Number.isInteger(count) || count < 1 || count > MAX_CHANNEL) err = `count must be 1-${MAX_CHANNEL}`;
      else if (!Number.isInteger(at) || at < 1) err = 'start row must be 1 or more';
      else spec = { startCh, startHz, stepHz, count };
    } catch (e) { err = e instanceof Error ? e.message : String(e); }
  }
  return (
    <Modal title="Fill a run of channels" close={close}>
      <div class="grid2">
        <label class="field"><span class="lab">Zone</span>
          <select value={f.zone} onChange={upd('zone')}>{zones.map((z) => <option value={String(z + 1)}>{z + 1}</option>)}</select></label>
        <label class="field"><span class="lab">Start at row</span><input value={f.at} onInput={upd('at')} inputMode="numeric" /></label>
        <label class="field"><span class="lab">Start channel</span><input value={f.ch} onInput={upd('ch')} inputMode="numeric" /></label>
        <label class="field"><span class="lab">Count</span><input value={f.count} onInput={upd('count')} inputMode="numeric" /></label>
        <label class="field"><span class="lab">Start MHz</span><input class="mono" autoFocus value={f.mhz} onInput={upd('mhz')} placeholder="476.4250" inputMode="decimal" /></label>
        <label class="field"><span class="lab">Step kHz</span><input value={f.step} onInput={upd('step')} inputMode="decimal" /></label>
      </div>
      <p class={err ? 'msg bad' : 'hint'}>{err || 'Rx = Tx (simplex). Rows from the start row on are replaced; rows are added at the end if needed.'}</p>
      <div class="actions">
        <button onClick={close}>Cancel</button>
        <button class="primary" disabled={!spec} onClick={() => spec && apply(Number(f.at) - 1, Number(f.zone) - 1, spec)}>Fill</button>
      </div>
    </Modal>
  );
}

function PasteDialog({ withTone, start, close, apply }: {
  withTone: boolean; start: number; close: () => void; apply: (at: number, text: string) => void;
}) {
  const [txt, setTxt] = useState('');
  const [at, setAt] = useState(String(start + 1));
  const n = Number(at);
  const ok = txt.trim() !== '' && Number.isInteger(n) && n >= 1;
  return (
    <Modal title="Paste rows from a spreadsheet" close={close}>
      <p class="hint">Tab-separated, one channel per line, columns in grid order: Zone (from 1), Ch, Rx MHz, Tx MHz, Spacing kHz,
        {withTone ? ' Tx tone Hz,' : ''} Name. Missing columns on the right leave those fields unchanged. You can also paste
        straight into a grid cell.</p>
      <label class="field"><span class="lab">Start at row</span><input value={at} onInput={(e) => setAt((e.target as HTMLInputElement).value)} inputMode="numeric" /></label>
      <textarea rows={8} autoFocus value={txt} aria-label="Pasted rows" onInput={(e) => setTxt((e.target as HTMLTextAreaElement).value)} />
      <div class="actions">
        <button onClick={close}>Cancel</button>
        <button class="primary" disabled={!ok} onClick={() => apply(n - 1, txt)}>Paste</button>
      </div>
    </Modal>
  );
}
