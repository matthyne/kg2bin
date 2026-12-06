// The WebCPSkg project: radio, zones and one text Row per grid line (what the user typed).
import { EPROMS, type EpromPart } from './eprom';
import { RADIOS, RomError, type RadioId } from './rom';

export interface Row {
  bank: string;
  channel: string;
  rx: string;
  tx: string;
  spacing: string;
  txTone: string;
  name: string;
}

export interface Project {
  format: 'webcpskg';
  version: 1;
  name: string;
  radio: RadioId;
  zones: 2 | 4;
  eprom?: EpromPart;
  rows: Row[];
}

const ROW_KEYS: (keyof Row)[] = ['bank', 'channel', 'rx', 'tx', 'spacing', 'txTone', 'name'];

export function blankRow(): Row {
  return { bank: '', channel: '', rx: '', tx: '', spacing: '', txTone: '', name: '' };
}

export function isBlank(r: Row): boolean {
  return ROW_KEYS.every((k) => r[k].trim() === '');
}

export function newProject(): Project {
  return {
    format: 'webcpskg', version: 1, name: 'NEWJOB', radio: 'kg107', zones: 2,
    rows: Array.from({ length: 20 }, blankRow),
  };
}

export function loadProjectJson(text: string): Project {
  let o: unknown;
  try {
    o = JSON.parse(text);
  } catch {
    throw new RomError('not a WebCPSkg project (invalid JSON)');
  }
  if (typeof o !== 'object' || o === null || (o as { format?: unknown }).format !== 'webcpskg') {
    throw new RomError('not a WebCPSkg project (format is not "webcpskg")');
  }
  const p = o as Record<string, unknown>;
  if (p.version !== 1) throw new RomError(`unsupported project version: ${String(p.version)}`);
  if (typeof p.name !== 'string') throw new RomError('project name must be text');
  if (typeof p.radio !== 'string' || !Object.hasOwn(RADIOS, p.radio)) {
    throw new RomError(`unknown radio: ${String(p.radio)}`);
  }
  if (p.zones !== 2 && p.zones !== 4) throw new RomError('zones must be 2 or 4');
  if (p.eprom !== undefined && !EPROMS.some((e) => e.part === p.eprom)) {
    throw new RomError(`unknown EPROM part: ${String(p.eprom)}`);
  }
  if (!Array.isArray(p.rows)) throw new RomError('project rows must be a list');
  const rows: Row[] = p.rows.map((r, i) => {
    if (typeof r !== 'object' || r === null) throw new RomError(`row ${i + 1} is not an object`);
    const out = blankRow();
    for (const k of ROW_KEYS) {
      const v = (r as Record<string, unknown>)[k];
      if (typeof v !== 'string') throw new RomError(`row ${i + 1}: ${k} must be text`);
      out[k] = v;
    }
    return out;
  });
  const proj: Project = {
    format: 'webcpskg', version: 1, name: p.name, radio: p.radio as RadioId, zones: p.zones, rows,
  };
  if (p.eprom !== undefined) proj.eprom = p.eprom as EpromPart;
  return proj;
}

/** 4 if any row uses bank 2 or 3. */
export function zonesNeeded(rows: Row[]): 2 | 4 {
  return rows.some((r) => /^[+]?0*[23]$/.test(r.bank.trim())) ? 4 : 2;
}
