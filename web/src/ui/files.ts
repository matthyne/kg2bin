// Browser file helpers: downloads, reading, and the project autosave.
import { Project, loadProjectJson, newProject } from '../core/project';
import { RomError } from '../core/rom';

export function download(name: string, data: Uint8Array | string, type = 'application/octet-stream'): void {
  const blob = new Blob([typeof data === 'string' ? data : new Uint8Array(data)], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readBytes(f: File): Promise<Uint8Array> {
  return new Uint8Array(await f.arrayBuffer());
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.multiple = multiple;
    inp.onchange = () => resolve([...(inp.files ?? [])]);
    inp.click();
  });
}

const KEY = 'webcpskg:project';

/** The autosaved project. `error` is set when something was saved but could not be read back. */
export function loadSaved(): { project: Project | null; error?: string } {
  let s: string | null = null;
  try {
    s = localStorage.getItem(KEY);
  } catch {
    return { project: null };
  }
  if (!s) return { project: null };
  try {
    return { project: loadProjectJson(s) };
  } catch (e) {
    if (e instanceof RomError) return { project: newProject(), error: `Saved project could not be read (${e.message}); started a new one` };
    throw e;
  }
}

export function save(p: Project): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage unavailable: the session still works */
  }
}

/** Longest job name. It is only used for file names, never in the image. */
export const JOB_NAME_MAX = 32;

/** The job name as a file name (letters in either case, digits, _ and -; up to JOB_NAME_MAX characters). */
export function safeName(s: string): string {
  return (s.trim() || 'NEWJOB').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, JOB_NAME_MAX);
}

/** Download name for a built file: `<job>-<radio>.<ext>`, e.g. `NEWJOB-kg107.bin`, so the radio it was built for shows. */
export function outName(job: string, radio: string, ext: string): string {
  return `${safeName(job)}-${radio}.${ext}`;
}
