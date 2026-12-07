// Printable one-page channel cheat sheet (PDF), ported from WebFPP's: a radio header, then zone,
// channel number, Rx, Tx (or shift), Tx tone and name for every good channel, in 1-3 columns sized
// to fit the page. Channel badges are coloured by zone when the job uses more than one zone.
import type { Analysis } from './analyze';
import { type Segment, splitCallsigns } from './callsign';
import { fmtTone } from './ctcss';
import { projectPart, zonesUsed } from './eprom';
import { ICONS, type IconName } from './icons';
import { A4, A5, type Colour, type Font, PdfPage, textWidth } from './pdf';
import type { Project } from './project';
import { fmtMHz } from './rom';
import { VERSION_LABEL } from '../version';

export interface SheetEntry {
  zone: number;      // 1-based, as in the UI
  num: string;       // channel number
  rx: string;        // MHz, 4 decimals
  tx: string;        // MHz, or 'Rx only'
  shift: string;     // '+0.6', '–5', '' on simplex / receive only
  tone: string;      // Tx tone in Hz ('123.0') or ''
  name: string;
  duplex: boolean;
}

/** Good channels in zone then channel order; rows with errors are left out (`skipped` counts them). */
export function sheetEntries(p: Project, a: Pick<Analysis, 'rows' | 'channels'>): { entries: SheetEntry[]; skipped: number } {
  const skipped = a.rows.filter((r) => r.error).length;
  const entries = [...a.channels]
    .sort((x, y) => x.bank - y.bank || x.channel - y.channel)
    .map((c): SheetEntry => {
      const duplex = c.txHz !== null && c.txHz !== c.rxHz;
      return {
        zone: c.bank + 1, num: String(c.channel), rx: fmtMHz(c.rxHz),
        tx: c.txHz === null ? 'Rx only' : fmtMHz(c.txHz),
        shift: duplex ? shiftText(c.rxHz, c.txHz!) : '',
        tone: c.txToneDHz === null ? '' : fmtTone(c.txToneDHz),
        name: c.name.trim(), duplex,
      };
    });
  return { entries, skipped };
}

/** Tx shift from Rx in MHz, exact from Hz: '+0.6', '–5', '+0.0125' (en dash: WinAnsi has no U+2212). */
export function shiftText(rxHz: number, txHz: number): string {
  const d = txHz - rxHz;
  const abs = Math.abs(d);
  const whole = Math.floor(abs / 1_000_000);
  const frac = String(abs % 1_000_000).padStart(6, '0').replace(/0+$/, '');
  return (d > 0 ? '+' : '–') + whole + (frac ? `.${frac}` : '');
}

/** True when `f` (MHz, 4 decimals) is a whole multiple of 25 kHz. */
export const on25k = (f: string) => /^\d+\.\d{4}$/.test(f) && Number(f.slice(-4)) % 250 === 0;

/** Frequencies as shown: 4 decimals, or 3 when `short` (every frequency on the sheet is on the 25 kHz raster). */
export function freqText(f: string, short: boolean): string {
  return short && on25k(f) ? f.slice(0, -1) : f;
}

// Badge colours: zone 1 black, then zones 2-4. They also differ in lightness, so they stay
// distinguishable on a greyscale printout.
const BADGE_PLAIN: Colour = 0.15;
const ZONE_COLOURS: Colour[] = [BADGE_PLAIN, [0.13, 0.42, 0.86], [0.90, 0.45, 0.02], [0.08, 0.50, 0.28]];

function badge(page: PdfPage, x: number, y: number, w: number, h: number, fill: Colour, text: string, font: Font,
  size: number, base: number): void {
  page.rect(x, y, w, h, fill);
  page.text(x + (w - textWidth(text, font, size)) / 2, base, text, font, size, 1);
}

interface InfoItem { icon?: IconName; text: string }

/** Lay header items left to right from (x0, after y), wrapping within maxW. Returns the last baseline. */
function infoLine(page: PdfPage, items: InfoItem[], x0: number, y: number, maxW: number, size = 9): number {
  const iconW = size + 2.5, GAP = size * 1.2, LH = size * 1.33;
  let cx = x0;
  y += LH;
  for (const it of items) {
    const text = fit(it.text, 'Helvetica', size, maxW - (it.icon ? iconW : 0));
    const w = (it.icon ? iconW : 0) + textWidth(text, 'Helvetica', size);
    if (cx > x0 && cx + w > x0 + maxW) { cx = x0; y += LH; }
    if (it.icon) {
      page.icon(ICONS[it.icon], cx, y - size * 0.86, size, 0.25);
      cx += iconW;
    }
    page.text(cx, y, text, 'Helvetica', size, 0);
    cx += textWidth(text, 'Helvetica', size) + GAP;
  }
  return y;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Cut `s` so it is at most `maxW` points wide, with an ellipsis if anything was dropped. */
function fit(s: string, font: Font, size: number, maxW: number): string {
  if (textWidth(s, font, size) <= maxW) return s;
  const g = [...s];
  while (g.length && textWidth(g.join('') + '…', font, size) > maxW) g.pop();
  return g.length ? g.join('').trimEnd() + '…' : '';
}

const segFont = (g: Segment): Font => (g.call ? 'Helvetica-Bold' : 'Helvetica');

/** A name as runs of regular text and bold callsigns, cut to `maxW` points with an ellipsis if needed. */
export function fitName(name: string, size: number, maxW: number): Segment[] {
  const segs = splitCallsigns(name);
  const width = (gs: Segment[]) => gs.reduce((w, g) => w + textWidth(g.text, segFont(g), size), 0);
  if (width(segs) <= maxW) return segs;
  const ell = textWidth('…', 'Helvetica', size);
  const out: Segment[] = [];
  let used = 0;
  for (const g of segs) {
    const w = textWidth(g.text, segFont(g), size);
    if (used + w + ell <= maxW) { out.push(g); used += w; continue; }
    const cs = [...g.text];
    while (cs.length && used + textWidth(cs.join(''), segFont(g), size) + ell > maxW) cs.pop();
    if (cs.length) out.push({ text: cs.join(''), call: g.call });
    break;
  }
  if (out.length) out[out.length - 1] = { ...out[out.length - 1], text: out[out.length - 1].text.trimEnd() };
  out.push({ text: '…', call: false });
  return out;
}

/** Column geometry, in points. `nameW` = room left for the name. */
export interface SheetLayout { cols: number; perCol: number; lineH: number; fontSize: number; nameW: number }

const MARGIN_A4 = 36;
const GAP = 14;              // between columns
// Column widths in em (Helvetica digits are all 0.556 em): badge = 2 digits + padding + gap;
// a frequency (4.17 em) + 1 em gap; MARK_EM = room between Tx and the next column for the duplex arrow.
const PAD = 0.3, CH_EM = 2 * 0.556 + 2 * PAD + 0.6, FREQ_EM = 5.2, MARK_EM = 1.1, MIN_NAME_EM = 7;
const NAME_CAP_EM = 14, FS_MAX = 14, LINE = 1.3;

export interface LayoutOpts {
  rxEm?: number;       // Rx column (frequency + gap)
  txEm?: number;       // Tx column (frequency, or the shift)
  toneEm?: number;     // Tone column (0 = none)
  nameEm?: number;     // longest name (measured), capped at NAME_CAP_EM
  minLineH?: number;   // shortest row, in points
}

/** For 1, 2 and 3 columns, the biggest font that fits the height and width; more columns only when the text gets
 *  clearly (3%) bigger. Rows then spread up to 1.6 x the font. */
export function sheetLayout(n: number, width: number, height: number, o: LayoutOpts = {}): SheetLayout {
  const rxEm = o.rxEm ?? FREQ_EM, txEm = o.txEm ?? FREQ_EM, toneEm = o.toneEm ?? 0, minLineH = o.minLineH ?? 10;
  const needEm = Math.min(Math.max(o.nameEm ?? MIN_NAME_EM, MIN_NAME_EM), NAME_CAP_EM);
  const fixedEm = CH_EM + rxEm + txEm + MARK_EM + toneEm;
  let best: SheetLayout | null = null;
  for (let cols = 1; cols <= 3; cols++) {
    const perCol = Math.max(1, Math.ceil(n / cols));
    const colW = (width - GAP * (cols - 1)) / cols;
    const rowH = height / (perCol + 1);                                  // +1 = column heading
    const fontSize = Math.min(FS_MAX, rowH / LINE, colW / (fixedEm + needEm));
    const L = { cols, perCol, lineH: Math.min(rowH, fontSize * 1.6), fontSize, nameW: colW - fixedEm * fontSize };
    if (rowH < minLineH && cols < 3) continue;
    if (!best || fontSize > best.fontSize * 1.03) best = L;
  }
  return best!;
}

/** 'a4' = full page; 'a5' = "Mini (A5)", to stick on the radio: narrower margins, smaller header, tighter rows. */
export type SheetSize = 'a4' | 'a5';

export interface SheetOpts {
  landscape?: boolean;   // turn the page sideways when that gives bigger text
  shift?: boolean;       // Tx column shows the shift from Rx on duplex channels, blank on simplex
}

const TITLES = { kg107: 'KG107', saw999: 'Sawtron 999' } as const;
const BANDS = { kg107: 'VHF, 1.5 MHz ref', saw999: 'UHF, 6 MHz ref' } as const;

export function cheatSheet(p: Project, a: Pick<Analysis, 'rows' | 'channels'>, size: SheetSize = 'a4',
  opts: SheetOpts = {}): Uint8Array {
  const portrait = drawSheet(p, a, size, false, opts);
  if (!opts.landscape) return portrait.bytes;
  const land = drawSheet(p, a, size, true, opts);
  return land.fontSize > portrait.fontSize * 1.03 ? land.bytes : portrait.bytes;
}

function drawSheet(p: Project, a: Pick<Analysis, 'rows' | 'channels'>, size: SheetSize, landscape: boolean,
  opts: SheetOpts): { bytes: Uint8Array; fontSize: number } {
  const half = size === 'a5';
  const [pw, ph] = half ? A5 : A4;
  const page = landscape ? new PdfPage(ph, pw) : new PdfPage(pw, ph);
  const MARGIN = half ? 20 : MARGIN_A4;
  const S = half ? 0.75 : 1;                          // header scale
  const W = page.width - 2 * MARGIN;
  const { entries: all, skipped } = sheetEntries(p, a);
  // Drop the 4th decimal (always 0 then) when every frequency is on the 25 kHz raster: more room for names.
  const short = all.length > 0 && all.every((e) => [e.rx, e.tx].every((f) => f === 'Rx only' || on25k(f)));
  const entries = all.map((e) => ({ ...e, rx: freqText(e.rx, short),
    tx: opts.shift && e.tx !== 'Rx only' ? e.shift : freqText(e.tx, short) }));
  const rxEm = short ? FREQ_EM - 0.556 : FREQ_EM;
  const txHead = opts.shift ? 'Shift' : 'Tx MHz';
  const txEm = opts.shift
    ? Math.max(textWidth(txHead, 'Helvetica-Bold', 1), ...entries.map((e) => textWidth(e.tx, 'Helvetica', 1))) + 1
    : rxEm;
  const hasTone = entries.some((e) => e.tone);
  const toneEm = hasTone ? Math.max(textWidth('Tone', 'Helvetica-Bold', 1), textWidth('250.3', 'Helvetica', 1)) + 1 : 0;
  const zones = zonesUsed(a.channels);
  const zoneSet = [...new Set(entries.map((e) => e.zone))].sort();

  // Zone colour key (top right) when more than one zone is used.
  const boxRow = 12.5 * S;
  let boxBottom = MARGIN, leftW = W;
  if (zoneSet.length > 1) {
    const title = 'Zone colour';
    const bw = Math.max(textWidth(title, 'Helvetica-Bold', 8 * S) + 14 * S,
      ...zoneSet.map((z) => 46 * S + textWidth(`Zone ${z}`, 'Helvetica', 8.5 * S) + 8 * S));
    const bx = MARGIN + W - bw;
    const h = (16 + 3) * S + zoneSet.length * boxRow;
    page.rect(bx, MARGIN, bw, h, 0.93);
    page.text(bx + 7 * S, MARGIN + 11 * S, title, 'Helvetica-Bold', 8 * S, 0.3);
    zoneSet.forEach((z, i) => {
      const ry = MARGIN + 16 * S + i * boxRow;
      badge(page, bx + 6 * S, ry + S, 34 * S, boxRow - 2 * S, ZONE_COLOURS[z - 1], `${z}`, 'Helvetica-Bold', 7.5 * S, ry + 9 * S);
      page.text(bx + 46 * S, ry + 9 * S, `Zone ${z}`, 'Helvetica', 8.5 * S);
    });
    boxBottom = MARGIN + h;
    leftW = bx - MARGIN - 6 * S;
  }

  // Header
  let y = MARGIN + 14 * S;
  page.text(MARGIN, y, fit(`${TITLES[p.radio]} Channel Sheet`, 'Helvetica-Bold', 16 * S, leftW), 'Helvetica-Bold', 16 * S);
  y += 9 * S;
  const info: InfoItem[] = [
    { text: `Job ${p.name.trim() || 'NEWJOB'}` },
    { icon: 'radio', text: BANDS[p.radio] },
    { icon: 'antenna', text: `${entries.length} ch` },
    { text: zones === 1 ? '1 zone' : `${zones} zones` },
    { icon: 'chip', text: projectPart(p).part },
    { icon: 'calendar', text: today() },
  ];
  y = infoLine(page, info, MARGIN, y, leftW, 9 * S);
  y = Math.max(y, boxBottom - 4);
  y += 8 * S;
  page.line(MARGIN, y, MARGIN + W, y, S);
  y += 6 * S;

  // Footer
  const footY = page.height - MARGIN + 10 * S;
  page.text(MARGIN, footY, `WebCPSkg ${VERSION_LABEL}, ${today()}${skipped ? `. ${skipped} row${skipped === 1 ? '' : 's'} with errors not shown.` : ''}`,
    'Helvetica', 7 * S, 0.4);

  // Table
  const nameEm = Math.max(0, ...entries.map((e) => splitCallsigns(e.name).reduce((w, g) => w + textWidth(g.text, segFont(g), 1), 0)));
  const L = sheetLayout(entries.length, W, footY - 12 * S - y, { rxEm, txEm, toneEm, nameEm, minLineH: half ? 8.8 : 10 });
  const colW = (W - GAP * (L.cols - 1)) / L.cols;
  const fs = L.fontSize;
  const base = L.lineH * 0.72;
  for (let c = 0; c < L.cols; c++) {
    const x = MARGIN + c * (colW + GAP);
    const part = entries.slice(c * L.perCol, (c + 1) * L.perCol);
    if (!part.length && c) break;
    const badgeW = (CH_EM - 0.6) * fs;
    const x2 = x + CH_EM * fs, x3 = x2 + rxEm * fs, xt = x3 + (txEm + MARK_EM) * fs, x4 = xt + toneEm * fs;
    page.rect(x, y, colW, L.lineH, 0.82);
    const hy = y + base;
    page.text(x + (badgeW - textWidth('Ch', 'Helvetica-Bold', fs)) / 2, hy, 'Ch', 'Helvetica-Bold', fs);
    page.text(x2, hy, 'Rx MHz', 'Helvetica-Bold', fs);
    page.text(x3, hy, txHead, 'Helvetica-Bold', fs);
    if (hasTone) page.text(xt, hy, 'Tone', 'Helvetica-Bold', fs);
    if (L.nameW > 0) page.text(x4, hy, 'Name', 'Helvetica-Bold', fs);
    part.forEach((e, i) => {
      const ry = y + (i + 1) * L.lineH;
      if (i % 2) page.rect(x, ry, colW, L.lineH, 0.93);
      const by = ry + base;
      const inset = L.lineH * 0.08;
      badge(page, x, ry + inset, badgeW, L.lineH - 2 * inset, ZONE_COLOURS[e.zone - 1], e.num, 'Helvetica-Bold', fs, by);
      page.text(x2, by, e.rx, 'Helvetica-Bold', fs);
      page.text(x3, by, e.tx, 'Helvetica', fs, e.tx === e.rx || e.tx === 'Rx only' ? 0.45 : 0);
      if (e.duplex) {                                  // ⇅ centred between the end of the Tx text and the next column
        const s = fs, gx = x3 + textWidth(e.tx, 'Helvetica', fs);
        page.icon(ICONS.duplex, gx + (xt - gx - s) / 2, by - s * 0.86, s, 0);
      }
      if (e.tone) page.text(xt, by, e.tone, 'Helvetica', fs);
      if (L.nameW > 0 && e.name) {
        let nx = x4;
        for (const g of fitName(e.name, fs, L.nameW)) {
          page.text(nx, by, g.text, segFont(g), fs);
          nx += textWidth(g.text, segFont(g), fs);
        }
      }
    });
    page.line(x, y + (part.length + 1) * L.lineH, x + colW, y + (part.length + 1) * L.lineH, 0.5, 0.5);
  }
  if (!entries.length) page.text(MARGIN, y + 30, 'No channels.', 'Helvetica', 12);

  return { bytes: page.toBytes(`${TITLES[p.radio]} Channel Sheet${half ? ' (Mini A5)' : ''} (${p.name.trim() || 'NEWJOB'})`), fontSize: L.fontSize };
}
