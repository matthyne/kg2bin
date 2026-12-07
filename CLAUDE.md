# CLAUDE.md

Guidance for Claude Code working in this repo.

## What this is

Tools to encode/decode channel EPROMs for Kyodo KG107 (VHF, PLL ref
`xtl`=1500 kHz), Kyodo KG109 and Sawtron 999 (both UHF, `xtl`=6000 kHz)
radios. KG109 is the 6 MHz UHF type (as Kyodo's UNIPROG3 uses).

- `kg2bin-v2/` — Python 3.10+ CLI, stdlib only. The primary tool. The
  package is still imported as `kg2bin`: `kg2bin` is a git-tracked symlink to
  `kg2bin-v2/` (for `python3 -m kg2bin` from the checkout and the tests), and
  pyproject maps it with `package-dir = { kg2bin = "kg2bin-v2" }` so installs
  don't depend on the symlink. Edit files under `kg2bin-v2/`.
- `kg2bin-v1/README.md`, `kg2bin-v2/README.md` — short per-tool install/usage
  guides; keep them in sync with the main README when options change.
  - `rom.py` — format constants, exact (Fraction) encode/decode, radio
    auto-detect, CSV read/write. `RomError` for every user-facing failure.
  - `cli.py` — argparse subcommands `write`, `read`, `template`; console
    script `kg2bin` (pyproject.toml), also `python3 -m kg2bin`.
- `kg2bin-v1/` — original Node tools (`writerom.js`, `readrom.js`,
  `package-lock.json`), kept as the reference. They share the top-level
  `data/`, `roms/`, `master-roms/` with the Python tool; their built-in
  default paths are `__dirname/../data|roms`. Bug-fixed in Oct 2026 (exact
  integer-Hz maths, off-grid = error and no ROM written, args work without
  the leading `2`, readrom flags corrupt records). Original code: `923339c`.

**The ROM format spec is `docs/ROM-FORMAT.md` — read it before touching any
encode/decode logic.** Short version: 8192 bytes, 4 banks × 128 slots × 16
bytes, addr = bank·2048 + (ch−1)·16; each record is RX A(2) N(3) R(3) then TX
A(2) N(3) R(3), one nibble per byte, LS nibble first; D = N·64 + A,
step = xtl/R, TX = D·step, RX = D·step + 21600 kHz. Unused = 0xFF.

## Tests

```bash
python3 -m unittest -v      # from repo root
```

- Ground truth: `roms/uhfcb-80ch.bin` = writerom.js on `data/uhfcb-80ch.csv`
  xtl 6000; `roms/vhf-marine.bin` (= `roms/rom.bin`) = `data/vhfmarine.csv`
  xtl 1500. Python must reproduce these byte for byte.
- `tests/fixtures/node/readrom_*.txt` = saved readrom.js output; the read
  tests parse these.
- Round trip bin→csv→bin over every committed ROM.
- `master-roms/master_saw999.bin` bank 2 ch 76 (offset 0x14B0) has a corrupt
  RX half — `CORRUPT` in the tests excludes it; `read` flags it.
- `tests/test_v1_node.py` runs the Node tools; skipped unless `node` and
  the npm deps resolve from `kg2bin-v1/` (node_modules or NODE_PATH).
- A one-off sweep of ~63k on-grid frequencies showed fixed Node == Python on
  every channel (the original Node got 532 channels at 512–520 MHz one step
  low via float error).

## Differences between the Python and Node tools

Both: exact maths, off-grid freq is an error, TX decoded with its own R,
corrupt records flagged, identical ROM bytes. Python only: `--round`; bad
spacing / bank / channel / duplicate rows are errors (Node skips bad
spacing, doesn't check the rest); `--radio`/`--xtl` required for `write`;
`write` refuses to overwrite without `--force` (protects radio dumps, since
CSV export is lossy); radio auto-detect; CSV export. Keep these when
changing code; README lists them for users.

## Running the Node tools (for comparison)

```bash
# from repo root; deps resolve from kg2bin-v1/node_modules (or NODE_PATH)
(cd kg2bin-v1 && npm install csv-parser@2.3.0 minimist@1.2.0)  # no package.json
node kg2bin-v1/writerom.js --csv=data/uhfcb-80ch.csv --rom=/tmp/x.bin --xtl=6000
node kg2bin-v1/readrom.js --rom=roms/uhfcb-80ch.bin --xtl=6000
```

A leading `2` (old style) is accepted but no longer needed. `writerom.js`
writes asynchronously; wait for "Saved" before reading. It exits 1 and
writes nothing if any row has an ERROR.
`node_modules/` is gitignored; or point NODE_PATH at a scratch install.

## Data files

CSV columns are matched by header name (`bank,channel,rx_freq,tx_freq,
desc,spacing`; `desc` not stored in ROM). VHF CSVs have tx before rx.
`data/vhf2m.csv` is currently a copy of `vhfmarine.csv`. `data/vhf2m-vk2.csv` = 50-channel VK2 2 m
list (bank 0, ch 1-49 + 99, 25 kHz, simplex rows tx = rx; from WebFPP's `2m-sydney.json`), KG107; a WebCPSkg example.

## WebCPSkg (`web/`)

Browser CPS (Preact + Vite + vitest, laid out like WebFPP in `~/FPP/web`). `npm test` / `npm run build`
from `web/`. `package.json` version starts 0.1.0 (now 1.0.0) and is bumped with every commit that changes `web/`.
Vite base `/kg2bin/` (env `WEBCPSKG_BASE`); localStorage keys use the `webcpskg:` prefix.

- `web/src/core/rom.ts` — **port of `kg2bin-v2/rom.py`**: same function names (camelCase), same
  `RomError` messages, integer Hz instead of Fraction kHz (no floats). Change both together. Only
  `kg107` and `saw999` radios (KG109 = saw999 in the UI). Tx blank = receive only.
- `web/src/core/project.ts` — `Project` (radio, zones 2|4, optional EPROM part, text `Row`s: bank, channel,
  rx, tx, spacing, txTone, name), `newProject` (kg107, 2 zones, `NEWJOB`, 20 blank rows),
  `loadProjectJson` (RomError on bad JSON/format/radio/zones/rows), `zonesNeeded`.
- `web/src/core/analyze.ts` — `analyze(project)`: per-row error (first problem wins, 1-based row numbers),
  `autoStepHz` for blank spacing (`bestStep`), builds `image` only with zero errors and >=1 channel
  (else `buildError`). Rules mirror `read_csv` in rom.py plus: bank 2-3 need `zones === 4`, Tx tone not on
  saw999 / receive-only rows, and tone outside bank 0 -> `tones in zone 2 aren't supported yet` (`TONE_ZONE2`).
  `cbn` = `buildCbn(channels)` when the image built, radio has CTCSS (kg107) and any channel has a tone; else null.
- `web/src/core/ctcss.ts` — the 38 CT107.CTC tones (`TONES_DHZ`, tenths of Hz), `parseTone` (rejects
  non-listed tones), `fmtTone`; `CBN_SIZE` (611), `CT107_CODE` (tone -> code byte), `buildCbn` (RomError on a
  tone outside bank 0).
- `web/test/ctcss.test.ts` — `buildCbn` == UNIPROG3's `.CBN` for every job in `tests/fixtures/uniprog3/`.
- `web/src/core/csv.ts` — `parseKgCsv` (header-matched, any column order, optional `tx_tone`) and
  `formatKgCsv` (byte-identical to `kg2bin read --csv`; `tx_tone` column only if a tone is set).
- `web/src/core/readimg.ts` — `readImage(data, radio?)`: 2 KB (bank 0, padded with 0xFF) / 8 KB / 16-64 KB
  (`splitBanks`; `mirrored` if all 8 KB copies equal, else first copy + problem). Radio from `detectXtl`
  unless given; undetectable -> radio null, no slots, problem "can't tell the radio type: choose it".
  `rows` = good slots only (txTone/name ''); corrupt slots stay in `slots` with `problem`. Bad size -> `RomError`.
- `web/src/core/import.ts` — adapted from WebFPP: `parseTable`, `guessMapping` (CHIRP / RepeaterBook, RadioReference,
  kg2bin CSV, generic, headerless rx tx tone), `convert(table, start, mapping, {radio, zones, bank, firstChannel,
  useFileNumbers})` -> `ImportRow[]` (never throws; bad rows get `ok:false` + `reason`). Frequencies are exact Hz
  (`parseMHz` after decimal-comma / MHz / kHz / plain-Hz cleanup); blank Tx = Rx (simplex) except in a kg2bin CSV
  (receive only); spacing = `bestStep`, none -> `not on any channel grid`. Tones: saw999 drops them with
  `Sawtron 999 has no CTCSS`. Numbering is linear over banks of 99 channels (ch 99 -> ch 1 of bank+1); banks >= zones
  stay `ok/include` with reason `needs the 4-zone option`; file numbers > 99 and +/- duplex without offset get notes; bank >= 4 is an error. `Field` also has `rxTone`
  (CHIRP TSQL tone) beyond the brief.
- `web/src/core/fpp.ts` — `isFppProject` (`format === 'fm900-web'`), `rowsFromFppProject`, `rowsFromFppRows`,
  `rowsFromChl` (24-byte records); all take `{radio, zones}` and return `ImportRow[]` like `convert`, reusing
  its `applyGrid`/`applyTone`/`applyPlacement` (unknown CTCSS letter -> row kept, reason `unknown CTCSS code X: tone not
  imported`; same saw999 / zone / bank / grid rules). Tx '' -> Tx = Rx, 'X..' -> receive only; FM900 CTCSS letter -> tone text
  (dropped if not in the KG107 table); flags/power/scan dropped; spacing from `bestStep`; bank/channel from num (99 per bank).
- `web/test/fixtures/` — `2m-sydney.json` (WebFPP project), `80CHCB.CHL`/`.JOB` (FM900 files).
- `web/src/core/eprom.ts` — copy of WebFPP's EPROM part table (2764/27128/27256/27512, image mirrored).
- `web/src/ui/` — app shell + all tabs + Open/Import (v1.0.0): `App.tsx` (top bar, tabs Radio/Channels/Build/Read/Help, status bar,
  undo/redo, autosave, drag-drop / Open of every file kind (see below); Build tab
  button shows READY/NOT READY with hover = `analysis.buildError`), `RadioPanel.tsx` (job name <= 32, radio, 4-zone checkbox,
  example loader that confirms before replacing a non-blank project), `history.ts` (DOM-free `History<T>` undo stack, limit 100;
  `App.update(fn, {coalesce: true})` merges typing within 800 ms into one undo step; every other update, including selects, structural edits and example load, is its own step and resets the timer), `files.ts` (download/pick, `loadSaved` -> `{project, error?}` falls back to `newProject()`
  on a `RomError`, `save`, `safeName`), `theme.ts`, `icons.tsx` + `core/icons.ts` (MDI paths). localStorage keys:
  `webcpskg:project` (autosave) and `webcpskg:theme` (index.html pre-paint script must list the same theme ids as `THEMES`).
  `style.css` is WebFPP's plus `channels grid` and `build / read tabs` blocks at the end.
  `BuildPanel.tsx` (NOT READY: list of row errors, each a button -> `App.goToRow` -> Channels tab, `ChannelsPanel` `focus={row,n}` prop clears the
  zone filter, scrolls to and focuses the row's Rx cell; READY: EPROM select, Download `<job>.bin` (`expandImage`), `minipro part:` hint, and
  `<job>.cbn` only when `analysis.cbn` (experimental note + "About CTCSS" link to Help)). `ReadPanel.tsx` (image held in `App` state so a
  dropped `.bin`/`.rom`/`.eprom` opens the Read tab; radio auto-detected with an override select; table grouped by zone (1-based) with problems;
  Download CSV = `readCsv` (good slots, no names/tones, byte-identical to `kg2bin read --csv`); Load into editor confirms, sets radio, `zones =
  zonesNeeded`, name from the file, and toasts when 4 zones got turned on / slots were left out) and `readview.ts` (DOM-free `groupByZone`,
  `readCsv`, `baseName`; `test/readview.test.ts`). Both tabs were checked in Playwright Chromium: examples' downloads `cmp`-identical to
  `python3 -m kg2bin write`, 27256 = 4 copies, `.cbn` == `buildCbn`.
  `ChannelsPanel.tsx` (grid: zone select shown 1-based over 0-based `Row.bank`, ch, Rx, Tx placeholder "Rx only", spacing select
  with the Auto step greyed, tone select hidden on saw999, per-row error, per-row Round (only when the error says "channel grid":
  row spacing, else 25 kHz on kg107 / 12.5 kHz on saw999; Rx on the 21.6 MHz-offset grid, Tx on the plain grid) / insert / duplicate
  (next free channel) / delete; zone filter; Fill and Paste dialogs; a spreadsheet paste into any cell fills rows from there) and
  `grid.ts` (DOM-free `sortRows`, `fillRows`, `pasteRows` (optional `targets` = visible row indices so a paste under a zone filter never touches hidden rows); `test/grid.test.ts`).
- Open / Import / Save / Export (v0.10.0): `ui/openfile.ts` (DOM-free: `pickOpen` chooses .bin > .chl > .json > .csv/.txt/.tsv > .job, `isKgCsv`,
  `applyImport(p, rows, 'replace'|'append', name?)` -> `{project, zonesTurnedOn}`; `test/openfile.test.ts`). `App.openFiles`: `.bin` -> Read tab;
  `.json` -> WebFPP project (`isFppProject`) goes to the Import dialog, else `loadProjectJson` (confirm if there is work); `.chl` (a `.job` is ignored)
  -> Import dialog; `.csv`/`.txt` with `bank,channel,rx_freq` header -> `parseKgCsv` straight in (replace, confirm), else Import dialog. `ImportDialog.tsx`
  (source `table` = column mapping, bank/zone, first channel, use file numbers; source `rows` = WebFPP/CHL, no mapping, with the FM900 note `FPP_NOTE`;
  every row listed with its reason, per-row include, rows with `!ok` or no channel can't be ticked; Replace all / Append N; one undo step; 4 zones
  turned on + notice if banks 2-3 used; toast `Imported N rows (M skipped)`). Save = `<job>.json`; Export = `<job>.csv` (`formatKgCsv(analysis.channels)`),
  the button is `aria-disabled` (not `disabled`, so the reason shows in its tip and as a toast on click) while any row has an error or there are no channels.
  Checked in Playwright: 2m-sydney.json -> 50 rows, no errors; UHF CB example export through `kg2bin write` is `cmp`-identical to `data/uhfcb-80ch.csv` through `kg2bin write`, and the export re-opens to the same 144 rows.
- `HelpPanel.tsx` — static Help text (radios, zones 1-based, spacing/Auto/Round, Tx blank = receive only, CTCSS, EPROM parts, import, read, saving).
  The CTCSS section has `id="help-ctcss"`; Build's "About CTCSS" button switches tab then scrolls to it (50 ms timeout). Keep the text in step with behaviour.
- `.github/workflows/pages.yml` — on push to `master` (paths web/, data/, roms/, master-roms/, kg2bin-v2/, the workflow) or manual: Python 3.12
  `python3 -m unittest -v` at the root, then in `web/` `npm ci`, `npm test`, `npm run build`, upload `web/dist`, deploy with `actions/deploy-pages`.
  Needs Settings -> Pages -> Source: GitHub Actions (the owner's setting). Site: https://matthyne.github.io/kg2bin/.
- `web/test/rom.test.ts` — golden ROMs, round trip over `roms/` and `master-roms/`, and a cross-check
  against `python3 -m kg2bin read` (cwd = repo root, via the `kg2bin` symlink).
- `web/scripts/gen-examples.mjs` — embeds the raw CSV text of `data/{uhfcb-80ch,vhfmarine,vhf2m-vk2}.csv`
  into `src/core/examples.gen.ts` (gitignored; `EXAMPLES: {id,label,radio,csv}[]`); runs as pre-dev/build/test.
  `vhf2m.csv` is not an example.

## CTCSS (`.CBN`)

Spec: **`docs/CTCSS-FORMAT.md`** (read before touching `buildCbn`). Short version: 611 bytes, 0xFF = none;
channel c (1-99, bank 0 only) -> byte 2(c-1) = RX code, 2(c-1)+1 = TX code; bytes 198-610 always 0xFF
(UNIPROG3's writer loops to 512). Codes from CT107.CTC (low byte). UNIPROG3 has one zone, channels 1-99;
it drops channel numbers > 99 silently. WebCPSkg writes TX codes only.
- `tests/fixtures/uniprog3/` — `.FRQ` jobs + `.CBN`/`.BIN` made by UNIPROG3 V3.00 in DOSBox
  (2METER from the Drive; TONES1, TXRX, HICH, ZONE2 made for this). UNIPROG3 `.BIN`s are 8216 bytes
  (24 trailing 0xFF) and hold the job header text at 0xC78-0xDF7 (bank 1 slots 72-96: `read` flags them corrupt).
  Never commit UNIPROG3.EXE/.HLP (kept git-ignored under `.superpowers/uniprog3/`).
- Re-running UNIPROG3: scripts in `tests/fixtures/uniprog3/regen/` (`run.sh UNIPROG3_DIR JOB.FRQ OUT_DIR`,
  `mkfrq.py`, `keys.py`, `dosbox.conf.in`); see "Regenerating the fixtures" in `docs/CTCSS-FORMAT.md`.
  DOSBox 0.74 + Xvfb, keys via XTest (python ctypes on libXtst); `l` Enter (load) then `c` (create binary).
