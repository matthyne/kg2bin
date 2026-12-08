# WebCPSkg

Browser CPS for Kyodo KG107 / Sawtron 999 channel EPROMs, built like WebFPP. No backend, no network
calls; everything runs in the page. Live at <https://matthyne.github.io/kg2bin/> (deployed from
`master` by `.github/workflows/pages.yml`).

```bash
cd web
npm install
npm run dev      # open http://localhost:5173/kg2bin/
npm test         # vitest
npm run build    # type-check + production build into dist/
```

`WEBCPSKG_BASE` overrides the Vite base path (default `/kg2bin/`).

`src/core/rom.ts` is a TypeScript port of `kg2bin-v2/rom.py` using integer Hz instead of Fraction
kHz. The tests check it byte for byte against the committed ROMs in `roms/` and `master-roms/`, and
against `python3 -m kg2bin read` (skipped if `python3` is missing).

Other core modules: `project.ts` (project model, JSON load), `analyze.ts` (row checks and ROM build),
`csv.ts` (kg2bin CSV import/export, optional `tx_tone` column), `ctcss.ts` (KG107 tone table, UNIPROG3 tone codes and the `.CBN` builder `buildCbn`, checked
byte for byte against UNIPROG3's output in `tests/fixtures/uniprog3/`; see `docs/CTCSS-FORMAT.md`) and
`eprom.ts` (2716-27512 parts, zones repeated to fill), `import.ts` (CHIRP / RepeaterBook / RadioReference / generic CSV
import, exact Hz, 99 channels per bank overflowing into the next) and `fpp.ts` (WebFPP projects and FM900 `.CHL` files).

## App shell

`src/ui/App.tsx`: top bar (New / Open / Save / Export CSV / Undo / Redo / theme), tabs, status bar. The Radio, Channels, Build, Read and Help tabs are all built. The
project autosaves to `localStorage` (`webcpskg:project`; the theme is `webcpskg:theme`). A saved project that can't be read
is replaced by a new one with a message.

## Open, import, save, export

Open (button or drop, several files at once): `.json` is a WebCPSkg project, or a WebFPP project (goes to the Import dialog); `.bin` opens the
Read tab; `.CHL` (a `.JOB` next to it is ignored: it holds no channels) goes to the Import dialog; a `.csv` / `.txt` with `bank`, `channel`
and `rx_freq` columns (any case, `;` or tab separated, `#` comment lines allowed) is a kg2bin CSV and replaces the project directly; any other table (CHIRP, RepeaterBook, RadioReference, a
spreadsheet) goes to the Import dialog. The dialog lists every row with the reason it was flagged or skipped (off the channel grid, not
FM, unknown CTCSS code, needs the 4-zone option...), lets you map the columns, pick the zone and first channel or use the file's channel numbers, untick rows, and
Replace or Append. A kg2bin CSV chosen, dropped or pasted in the dialog is taken verbatim, as Open does (bank, channel, spacing
and tone from the file; no mapping or numbering options; each row's problem is shown as its reason), so its ROM is the same as
`kg2bin write`'s. In other tables a `Zone` (or `Group`) column counts from 1, like the grid; a `bank` column counts from 0, like the
kg2bin CSV. A tone in a zone other than 1, or on the Sawtron 999, is dropped with the reason. WebFPP / .CHL imports say that FM900 scan, power, keys and firmware settings were not imported. Importing is one Undo
step. Save writes `<job>.json`; Export writes `<job>.csv` and is greyed out (hover or click for why) while any row has an error.

The PDF button makes a one-page channel cheat sheet (ported from WebFPP): full A4 or Mini (A5), `<job>-<radio>-CH.pdf` /
`-CH-A5.pdf`. Good channels in zone order with channel, Rx, Tx (or the shift), Tx tone (only if any channel has one) and name
(callsigns bold); channel numbers coloured by zone, with a key, when more than one zone is used. Options (remembered in this
browser): landscape when it gives bigger text, and the Tx shift instead of the Tx frequency. Rows with errors are left out and
counted in the footer.

## Channels tab

One row per channel: zone (shown from 1; the CSV and project file number banks from 0), channel 1-99, Rx and Tx MHz (blank Tx =
receive only), Offset MHz (Tx minus Rx, display only, blank on simplex / receive only; also on the Read tab), spacing (Auto shows the step it picked, greyed), Tx tone (KG107 only) and a name (not stored in the radio).
Each row shows its own problem. A row whose frequency is off the channel grid gets a Round button; nothing is rounded silently
(with Auto spacing an Rx that is on a grid keeps its place and Tx is rounded to that step). On the Sawtron 999 the tone column
is hidden, so a row with a tone gets a Clear tone button (the Radio tab also offers to clear all tones).
Row buttons: insert below, duplicate (takes the next free channel number), delete. Toolbar: add, Fill (a run of channels at a
fixed step, like UNIPROG3's Sequence), Paste (tab-separated rows from a spreadsheet, starting at the Zone column; pasting into a
cell works too and starts at that cell's column, so a column of Rx values pasted into Rx fills Rx), Example (put an example
channel list into a zone: examples for the other radio are greyed out; a 2-zone example asks which of its zones to take, all by
default, and they go into consecutive zones from the one chosen; whole zones only, so UHF CB's 2 zones can start at zone 1-3;
the target zones are replaced as if empty, with a warning if they have channels; zones 3-4 turn on 4 zones), Sort, and a zone filter. With
the filter on, Paste and Fill change only the rows shown; extra rows are added at the end. Typing merges into one undo step; every other edit is a separate undo step.

## Build tab

The tab shows the radio the image is for (e.g. "Radio: Sawtron 999 / Kyodo KG109 (UHF, 6 MHz ref)"). Not ready: lists each row
with a problem; click one to jump to it on the Channels tab. Ready: pick the EPROM (2716, 2732, 2764, 27128, 27256, 27512). Each zone
is 2 KB; the zones the job uses are repeated to fill the chip (zone 1 in every 2 KB block, zones 1-2 in every 4 KB block, or the
8 KB image), so a bigger chip works whatever its extra address lines are set to. With 4 zones ticked the part is at least a 2764 (2716 /
2732 greyed out, a stored one is built as a 2764) and the whole 8 KB is written, unused zones blank, never zones 1-2 repeated. A chip too small for the job is refused, then Download .BIN (`<job>-kg107.bin` or `<job>-saw999.bin`). The `minipro` part name is shown. A KG107 job
with Tx tones on zone 1 also offers Download .CBN (`<job>-kg107.cbn`) for UNIPROG3; it is experimental (checked against UNIPROG3, not
yet on a radio). The Sawtron 999 has no CTCSS, so no .CBN.

## Read tab

Open or drop a `.bin` (2, 4, 8, 16, 32 or 64 KB; repeated copies are read once). The radio is detected from the reference divider; if it can't be, choose it
from the list. The table shows every slot by zone with any problem (a corrupt record is flagged and left out). Download CSV gives
the kg2bin CSV (no names or tones: an image doesn't hold them). Load into editor replaces the project (after a confirm; Undo
brings it back), sets the radio, and turns on 4 zones, with a message, if the image uses zones 3-4.

Key (Kyodo) KM150 (2 m) and KM450 (70 cm) images are read only (`core/km150.ts`, used by `readImage` when no radio is chosen),
following G6IGA's [Key Radio KM Series page](https://www.superiorsignals.co.uk/keyradio.htm): every byte F0-FF (low nibble =
data), Tx half first then Rx (+21.6 MHz), reference 12 MHz / 16 = 750 kHz (12.5 kHz at R = 60), channels 1-40 = slots 1-40
and the 2nd bank of 40 (reverse repeater, 2732 pin 19 = A10) at 0x400 = slots 65-104, shown as channels 41-80 named
"Bank 2 ch N"; 16-byte text label lines (0xFF = space) in the second 2 KB are shown. KM150 loads into a KG107 project, KM450
(channels above 300 MHz) into a Sawtron 999 project, spacing on Auto. Checked against three of that site's images and their
channel listings (`test/fixtures/km150-*.bin`, `km450-80ch.bin`).
