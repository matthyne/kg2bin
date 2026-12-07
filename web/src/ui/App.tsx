import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { analyze } from '../core/analyze';
import { formatKgCsv } from '../core/csv';
import { isKgCsv, readKgCsv } from '../core/import';
import { isFppProject, rowsFromChl, rowsFromFppProject } from '../core/fpp';
import { eprom } from '../core/eprom';
import { Project, Row, isBlank, loadProjectJson, newProject } from '../core/project';
import { VERSION_LABEL } from '../version';
import { History } from './history';
import { BuildPanel } from './BuildPanel';
import { HelpPanel } from './HelpPanel';
import { ReadPanel, type ReadFile } from './ReadPanel';
import { ImportDialog, type ImportSource } from './ImportDialog';
import { applyImport, pickOpen } from './openfile';
import { baseName } from './readview';
import { ChannelsPanel } from './ChannelsPanel';
import { RADIO_LABELS, RadioPanel } from './RadioPanel';
import { download, loadSaved, pickFiles, readBytes, safeName, save } from './files';
import { Icon } from './icons';
import { THEMES, Theme, applyTheme, loadTheme } from './theme';

export type Tab = 'radio' | 'channels' | 'build' | 'read' | 'help';
const TABS: [Tab, string][] = [
  ['radio', 'Radio'], ['channels', 'Channels'], ['build', 'Build'], ['read', 'Read'], ['help', 'Help'],
];

/** `coalesce: true` only for typing into a text input: consecutive typing within 800 ms is one undo step.
 *  Every other update (selects, structural edits, example load, ...) is its own undo step. */
export type Update = (fn: (p: Project) => Project, opts?: { coalesce?: boolean }) => void;

const initial = loadSaved();

export function App() {
  const hist = useRef<History<Project>>(null as unknown as History<Project>);
  if (!hist.current) hist.current = new History(initial.project ?? newProject());
  const [project, setProject] = useState<Project>(hist.current.current);
  const [tab, setTab] = useState<Tab>('radio');
  const [toast, setToast] = useState<{ msg: string; err?: boolean } | null>(
    initial.error ? { msg: initial.error, err: true } : null);
  const [drag, setDrag] = useState(false);
  const [img, setImg] = useState<ReadFile | null>(null);   // the image on the Read tab
  const [focus, setFocus] = useState<{ row: number; n: number } | null>(null);   // Channels row to scroll to
  const [importSrc, setImportSrc] = useState<ImportSource | null>(null);   // the Import dialog, when open
  const [theme, setTheme] = useState<Theme>(loadTheme);
  const lastPush = useRef(0);

  const update: Update = (fn, opts) => {
    const h = hist.current;
    const n = fn(h.current);
    const now = Date.now();
    // lastPush is only set by coalescing updates, so a structural edit is never merged into (or by) typing.
    if (opts?.coalesce && now - lastPush.current <= 800 && h.canUndo()) h.undo();
    h.push(n);
    lastPush.current = opts?.coalesce ? now : 0;
    setProject(n);
  };
  const replace = (p: Project) => update(() => p);
  const doUndo = () => {
    const v = hist.current.undo();
    if (!v) return;
    lastPush.current = 0;
    setProject(v);
  };
  const doRedo = () => {
    const v = hist.current.redo();
    if (!v) return;
    lastPush.current = 0;
    setProject(v);
  };

  useEffect(() => save(project), [project]);
  useEffect(() => applyTheme(theme), [theme]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.err ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField = (e.target as HTMLElement)?.closest?.('input, textarea, select');
      if (!(e.ctrlKey || e.metaKey) || inField) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); doUndo(); }
      if ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y') { e.preventDefault(); doRedo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const a = useMemo(() => analyze(project), [project]);
  const notify = (msg: string, err = false) => setToast({ msg, err });
  const fail = (e: unknown) => notify(e instanceof Error ? e.message : String(e), true);
  const nch = a.channels.length;
  const hasWork = project.rows.some((r) => !isBlank(r));

  const confirmReplace = () => !hasWork || window.confirm('Replace the current project? (Undo is available.)');

  async function openFiles(files: File[]) {
    try {
      const pick = pickOpen(files);
      if (!pick) return;
      const f = files[pick.index];
      if (pick.kind === 'bin') {
        setImg({ name: f.name, data: await readBytes(f) });
        setTab('read');
      } else if (pick.kind === 'chl') {
        const data = await readBytes(f);   // a .JOB dropped with it holds no channels and is ignored
        setImportSrc({ kind: 'rows', name: f.name, build: (o) => rowsFromChl(data, o) });
      } else if (pick.kind === 'json') {
        const text = await f.text();
        let obj: unknown = null;
        try { obj = JSON.parse(text); } catch { /* loadProjectJson reports it */ }
        if (isFppProject(obj)) {
          setImportSrc({ kind: 'rows', name: f.name, build: (o) => rowsFromFppProject(obj, o) });
        } else {
          if (!confirmReplace()) return;
          replace(loadProjectJson(text));
          notify(`Opened ${f.name}`);
        }
      } else if (pick.kind === 'table') {
        const text = await f.text();
        if (isKgCsv(text)) {
          const rows = readKgCsv(text);   // same rows as the Import dialog gives a kg2bin CSV
          if (!confirmReplace()) return;
          const r = applyImport(hist.current.current, rows, 'replace', safeName(baseName(f.name)));
          replace(r.project);
          notify(`Opened ${f.name}: ${rows.length} rows` + (r.zonesTurnedOn ? '. Turned on 4 zones (non-standard: needs a radio modification) because the file uses zones 3-4' : ''));
          setTab('channels');
        } else {
          setImportSrc({ kind: 'table', name: f.name, text });
        }
      } else if (pick.kind === 'job') {
        notify('A .JOB file has no channels: open the .CHL file too (or instead)', true);
      } else {
        notify('Unrecognised file type: use a .json project, a .csv list, a .CHL file or a .bin image', true);
      }
    } catch (e) {
      fail(e);
    }
  }
  const finishImport = (rows: Row[], mode: 'append' | 'replace', name: string, skipped: number) => {
    if (mode === 'replace' && !confirmReplace()) return;
    const r = applyImport(hist.current.current, rows, mode, name === 'pasted text' ? undefined : safeName(baseName(name)));
    update(() => r.project);   // never coalesced: one undo step
    setImportSrc(null);
    setTab('channels');
    notify(`Imported ${rows.length} rows (${skipped} skipped)` +
      (r.zonesTurnedOn ? '. Turned on 4 zones (non-standard: needs a radio modification) because rows use zones 3-4' : ''));
  };
  const saveJson = () => download(`${safeName(project.name)}.json`, JSON.stringify(project, null, 1), 'application/json');
  const exportBlock = a.errorCount > 0
    ? `Export is off: ${a.errorCount} row${a.errorCount === 1 ? ' has' : 's have'} an error. Fix ${a.errorCount === 1 ? 'it' : 'them'} on the Channels tab first.`
    : nch === 0 ? 'Export is off: there are no channels yet.' : '';
  const exportCsv = () => {
    if (exportBlock) { notify(exportBlock, true); return; }
    download(`${safeName(project.name)}.csv`, formatKgCsv(a.channels), 'text/csv');
    notify(`Saved ${safeName(project.name)}.csv`);
  };
  const newProj = () => {
    if (!hasWork || window.confirm('Start a new project? (Undo is available.)')) {
      replace(newProject());
      setTab('radio');
    }
  };

  const goToRow = (row: number) => {
    setFocus({ row, n: (focus?.n ?? 0) + 1 });
    setTab('channels');
  };

  const ready = a.image !== null;

  return (
    <div
      class={`app${drag ? ' dragging' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={(e) => { if (!(e.relatedTarget as Node | null)) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); openFiles([...(e.dataTransfer?.files ?? [])]); }}
    >
      <header class="topbar">
        <div class="brand">
          <span class="brand-text">WebCPSkg <small>Kyodo KG107 / Sawtron 999 EPROM builder</small></span>
        </div>
        <div class="file-actions">
          <button class="icon tip" onClick={newProj} data-tip="New project" aria-label="New project">
            <Icon name="new" /></button>
          <button class="icon tip" onClick={async () => openFiles(await pickFiles('.json,.csv,.txt,.bin,.chl,.job,.JSON,.CSV,.BIN,.CHL,.JOB', true))}
            data-tip="Open a project (.json), a channel list (.csv), a WebFPP project (.json), an FM900 .CHL file or an EPROM image (.bin). You can also drop files on the page." aria-label="Open"><Icon name="open" /></button>
          <button class="icon tip" onClick={saveJson} data-tip="Save the whole project as a .json file" aria-label="Save project">
            <Icon name="save" /></button>
          <button class="icon tip" onClick={exportCsv} aria-disabled={exportBlock ? 'true' : undefined}
            data-tip={exportBlock || 'Export the channels as a kg2bin CSV'} aria-label={exportBlock ? `Export CSV (${exportBlock})` : 'Export CSV'}>
            <Icon name="export" /></button>
          <span class="sep" />
          <button class="icon tip" onClick={doUndo} disabled={!hist.current.canUndo()} data-tip="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
          <button class="icon tip" onClick={doRedo} disabled={!hist.current.canRedo()} data-tip="Redo (Ctrl+Y or Ctrl+Shift+Z)" aria-label="Redo"><Icon name="redo" /></button>
          <span class="sep" />
          <select class="theme" value={theme} aria-label="Colour theme" title="Colour theme"
            onChange={(e) => setTheme((e.target as HTMLSelectElement).value as Theme)}>
            {THEMES.map(([id, label]) => <option value={id}>Theme: {label}</option>)}
          </select>
        </div>
      </header>

      <nav class="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button role="tab" aria-selected={tab === id} class={`${tab === id ? 'active' : ''}${id === 'build' ? ' tab-build' : ''}`} onClick={() => setTab(id)}>
            {label}
            {id === 'channels' && <span class="pill">{nch}</span>}
            {id === 'build' && <span class={`bstate ${ready ? 'is-ok' : 'is-bad'}`} title={ready ? 'Ready: the EPROM image builds' : a.buildError}>
              <Icon name={ready ? 'ok' : 'notOk'} size={12} />{ready ? 'READY' : 'NOT READY'}</span>}
          </button>
        ))}
      </nav>

      <main class="main">
        {tab === 'radio' && <RadioPanel p={project} a={a} update={update} />}
        {tab === 'channels' && <ChannelsPanel p={project} a={a} update={update} notify={notify} focus={focus} />}
        {tab === 'build' && <BuildPanel p={project} a={a} update={update} notify={notify} goTo={setTab} goToRow={goToRow} />}
        {tab === 'read' && <ReadPanel p={project} img={img} setImg={setImg} update={update} notify={notify} goTo={setTab} />}
        {tab === 'help' && <HelpPanel />}
      </main>

      <footer class="statusbar">
        <span class="sbi" title="Radio"><Icon name="radio" size={14} />{RADIO_LABELS[project.radio]}</span>
        <span class="sbi" title="Channels programmed"><Icon name="antenna" size={14} />{nch} ch</span>
        <span class="sbi" title="Zones (banks)">
          {project.zones === 4 ? '4 zones (modified)' : '2 zones'}</span>
        <span class="sbi" title={`EPROM: ${eprom(project.eprom).size / 1024} KB`}><Icon name="chip" size={14} />{eprom(project.eprom).part}</span>
        <span class={`grow ${ready ? 'ok' : 'bad'}`}>{ready ? '✓ ready to build' : `⚠ ${a.buildError}`}</span>
        <span class="ver" title="WebCPSkg version (quote this when reporting a problem)">WebCPSkg {VERSION_LABEL}</span>
      </footer>

      {toast && <div class={`toast ${toast.err ? 'err' : ''}`} role="status" onClick={() => setToast(null)}>{toast.msg}</div>}
      {drag && <div class="dropzone">Drop a project (.json), channel list (.csv), .CHL file or .bin image</div>}
      {importSrc && (
        <ImportDialog radio={project.radio} zones={project.zones} existing={project.rows.filter((r) => !isBlank(r)).length}
          initial={importSrc} close={() => setImportSrc(null)} apply={finishImport} />
      )}
    </div>
  );
}
