import type { Analysis } from '../core/analyze';
import { EXAMPLES } from '../core/examples.gen';
import { parseKgCsv } from '../core/csv';
import { Project, isBlank, zonesNeeded } from '../core/project';
import { RADIOS, type RadioId } from '../core/rom';
import type { Update } from './App';
import { JOB_NAME_MAX } from './files';
import { clearTones, countTones } from './grid';

export const RADIO_LABELS: Record<RadioId, string> = {
  kg107: 'Kyodo KG107 (VHF, 1.5 MHz ref)',
  saw999: 'Sawtron 999 / Kyodo KG109 (UHF, 6 MHz ref)',
};

export function RadioPanel({ p, a, update }: { p: Project; a: Analysis; update: Update }) {
  const set = (patch: Partial<Project>, coalesce = false) => update((q) => ({ ...q, ...patch }), { coalesce });
  const radio = RADIOS[p.radio];
  const tones = radio.ctcss ? 0 : countTones(p.rows);

  const loadExample = (i: number) => {
    const ex = EXAMPLES[i];
    if (!ex) return;
    if (p.rows.some((r) => !isBlank(r)) && !window.confirm('Replace the current project with this example? (Undo is available.)')) return;
    const rows = parseKgCsv(ex.csv);
    update((q) => ({ ...q, radio: ex.radio, rows, zones: zonesNeeded(rows), name: ex.label.slice(0, JOB_NAME_MAX) }));
  };

  return (
    <div class="panel radio">
      <section class="card">
        <h2>Job</h2>
        <label class="field">
          <span class="lab">Job name <small>(file name, up to {JOB_NAME_MAX} chars)</small></span>
          <input value={p.name} maxLength={JOB_NAME_MAX} onInput={(e) => set({ name: (e.target as HTMLInputElement).value }, true)} />
        </label>
        <label class="field">
          <span class="lab">Start from an example</span>
          <select value="" onChange={(e) => {
            const sel = e.target as HTMLSelectElement;
            loadExample(+sel.value);
            sel.value = '';
          }}>
            <option value="">Choose…</option>
            {EXAMPLES.map((ex, i) => <option value={i}>{ex.label} ({RADIOS[ex.radio].label})</option>)}
          </select>
        </label>
      </section>

      <section class="card">
        <h2>Radio</h2>
        <label class="field">
          <span class="lab">Radio</span>
          <select value={p.radio} onChange={(e) => set({ radio: (e.target as HTMLSelectElement).value as RadioId })}>
            {(Object.keys(RADIOS) as RadioId[]).map((id) => <option value={id}>{RADIO_LABELS[id]}</option>)}
          </select>
        </label>
        {radio.note && <p class="hint">{radio.note}.</p>}
        {!radio.ctcss && <p class="hint">This radio has no CTCSS: Tx tones are not available.</p>}
        {tones > 0 && (
          <p class="msg bad">{tones} row{tones === 1 ? ' has' : 's have'} a Tx tone, which this radio can't use (the tone column is hidden).{' '}
            <button onClick={() => update((q) => ({ ...q, rows: clearTones(q.rows) }))}>Clear {tones === 1 ? 'the tone' : `all ${tones} tones`}</button></p>
        )}
        <label class="field">
          <span class="lab"><input type="checkbox" checked={p.zones === 4}
            onChange={(e) => set({ zones: (e.target as HTMLInputElement).checked ? 4 : 2 })} />
            {' '}4 zones (non-standard: needs a radio modification)</span>
        </label>
        <p class="hint">A stock radio has 2 zones (banks 0 and 1). The modification drives an extra EPROM address line from other radio options; only tick this if your radio has it.</p>
        {a.errorCount > 0 && <p class="msg bad">{a.errorCount} channel row{a.errorCount === 1 ? ' has' : 's have'} errors.</p>}
      </section>
    </div>
  );
}
