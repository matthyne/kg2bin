# WebCPSkg

Browser CPS for Kyodo KG107 / Sawtron 999 channel EPROMs, built like WebFPP. No backend, no network
calls; everything runs in the page.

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
`eprom.ts` (2764/27128/27256/27512 images), `import.ts` (CHIRP / RepeaterBook / RadioReference / generic CSV
import, exact Hz, 99 channels per bank overflowing into the next) and `fpp.ts` (WebFPP projects and FM900 `.CHL` files).

## App shell

`src/ui/App.tsx`: top bar (New / Open / Save / Export CSV / Undo / Redo / theme), tabs, status bar. The Radio, Channels, Build and Read tabs are built; Help is a placeholder. The
project autosaves to `localStorage` (`webcpskg:project`; the theme is `webcpskg:theme`). A saved project that can't be read
is replaced by a new one with a message.

## Open, import, save, export

Open (button or drop, several files at once): `.json` is a WebCPSkg project, or a WebFPP project (goes to the Import dialog); `.bin` opens the
Read tab; `.CHL` (a `.JOB` next to it is ignored: it holds no channels) goes to the Import dialog; a `.csv` / `.txt` with `bank`, `channel`
and `rx_freq` columns is a kg2bin CSV and replaces the project directly; any other table (CHIRP, RepeaterBook, RadioReference, a
spreadsheet) goes to the Import dialog. The dialog lists every row with the reason it was flagged or skipped (off the channel grid, not
FM, unknown CTCSS code, needs the 4-zone option...), lets you map the columns, pick the zone and first channel or use the file's channel numbers, untick rows, and
Replace or Append. WebFPP / .CHL imports say that FM900 scan, power, keys and firmware settings were not imported. Importing is one Undo
step. Save writes `<job>.json`; Export writes `<job>.csv` and is greyed out (hover or click for why) while any row has an error.

## Channels tab

One row per channel: zone (shown from 1; the CSV and project file number banks from 0), channel 1-99, Rx and Tx MHz (blank Tx =
receive only), spacing (Auto shows the step it picked, greyed), Tx tone (KG107 only) and a name (not stored in the radio).
Each row shows its own problem. A row whose frequency is off the channel grid gets a Round button; nothing is rounded silently.
Row buttons: insert below, duplicate (takes the next free channel number), delete. Toolbar: add, Fill (a run of channels at a
fixed step, like UNIPROG3's Sequence), Paste (tab-separated rows from a spreadsheet; pasting into a cell works too), Sort, and a
zone filter. Typing merges into one undo step; every other edit is a separate undo step.

## Build tab

Not ready: lists each row with a problem; click one to jump to it on the Channels tab. Ready: pick the EPROM (2764, 27128, 27256,
27512; the 8 KB image is repeated to fill it), then Download .BIN (`<job>.bin`). The `minipro` part name is shown. A KG107 job
with Tx tones on zone 1 also offers Download .CBN (`<job>.cbn`) for UNIPROG3; it is experimental (checked against UNIPROG3, not
yet on a radio). The Sawtron 999 has no CTCSS, so no .CBN.

## Read tab

Open or drop a `.bin` (2, 8, 16, 32 or 64 KB). The radio is detected from the reference divider; if it can't be, choose it
from the list. The table shows every slot by zone with any problem (a corrupt record is flagged and left out). Download CSV gives
the kg2bin CSV (no names or tones: an image doesn't hold them). Load into editor replaces the project (after a confirm; Undo
brings it back), sets the radio, and turns on 4 zones, with a message, if the image uses zones 3-4.
