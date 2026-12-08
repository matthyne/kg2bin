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
from `web/`. `package.json` version starts 0.1.0 (now 1.6.0) and is bumped with every commit that changes `web/`.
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
  saw999 (`NO_CTCSS` = `the Sawtron 999 has no CTCSS`; the grid offers Clear tone for it) / receive-only rows, and tone
  outside bank 0 -> `tones are supported in zone 1 only` (`TONE_ZONE2`, in ctcss.ts).
  `cbn` = `buildCbn(channels)` when the image built, radio has CTCSS (kg107) and any channel has a tone; else null.
- `web/src/core/ctcss.ts` — the 38 CT107.CTC tones (`TONES_DHZ`, tenths of Hz), `parseTone` (rejects
  non-listed tones), `fmtTone`; `CBN_SIZE` (611), `CT107_CODE` (tone -> code byte), `buildCbn` (RomError on a
  tone outside bank 0).
- `web/test/ctcss.test.ts` — `buildCbn` == UNIPROG3's `.CBN` for every job in `tests/fixtures/uniprog3/`.
- `web/src/core/csv.ts` — `parseKgCsv` (header-matched, any column order, optional `tx_tone`) and
  `formatKgCsv` (byte-identical to `kg2bin read --csv`; `tx_tone` column only if a tone is set).
- `web/src/core/readimg.ts` — `readImage(data, radio?)`: any `EPROMS` size (2/4/8/16/32/64 KB). Reads the smallest repeating
  block (2 KB = zone 1, 4 KB = zones 1-2, else 8 KB; padded to 8 KB with 0xFF); `mirrored` if that block repeats; a >8 KB
  image that doesn't repeat -> first 8 KB + problem "the 8 KB copies differ: showing the first". Radio from `detectXtl`
  unless given (`model`/`labels` = KM150 detection, below); undetectable -> radio null, no slots, problem "can't tell the radio type: choose it".
  `rows` = good slots only (txTone/name ''); corrupt slots stay in `slots` with `problem`. Bad size -> `RomError`.
- `web/src/core/km150.ts` — Key (Kyodo) KM150 (2 m) / KM450 (70 cm) 2732 images, READ ONLY (user's choice, Dec 2026). Format from
  G6IGA's page https://www.superiorsignals.co.uk/keyradio.htm, verified on that site's `2m80ch.bin`, `km150125.bin`, `k4508070.bin`
  (fixtures `web/test/fixtures/km150-2m80ch.bin`, `km150-125khz.bin`, `km450-80ch.bin`) against their .txt listings: bytes F0-FF
  (low nibble = data), TX half first then RX (+21.6 MHz), 750 kHz ref (12 MHz/16), channels 1-40 = slots 1-40, 2nd bank (reverse
  repeater, pin 19 = A10) at 0x400 = slots 65-104 -> channels 41-80 named `Bank 2 ch N`; 16-byte label lines (0xFF = space) in
  the 2nd 2 KB. `isKm150`, `km150Slots`, `km150Labels`, `keyModel` (any Rx > 300 MHz -> km450). `readImage` (auto-detect only)
  returns `model: 'km150'|'km450'`, `labels`, `radio` = load target (kg107 / saw999), rows with spacing '' (Auto). Not in the Python CLI.
- `web/src/core/import.ts` — adapted from WebFPP: `parseTable`, `guessMapping` (CHIRP / RepeaterBook, RadioReference,
  kg2bin CSV, generic, headerless rx tx tone), `convert(table, start, mapping, {radio, zones, bank, firstChannel,
  useFileNumbers})` -> `ImportRow[]` (never throws; bad rows get `ok:false` + `reason`). **The one kg2bin CSV detector** is
  `kgHeaderRow(table)` (first of 5 rows whose `norm`'d cells include bank, channel, rxfreq; any case / delimiter / `#` comments);
  `isKgCsv(text)` and `guessMapping` (format `KG_FORMAT` = 'kg2bin CSV') both use it; `readKgCsv(text)` (App's Open) and
  `convert` of a `KG_FORMAT` mapping both use `kgRows` = cells verbatim by header name, so a kg2bin CSV gives the same rows as
  `parseKgCsv` by every route (spacing kept; test: dialog route -> `roms/uhfcb-80ch.bin`). In the dialog a kg2bin CSV's rows are
  all `ok/include`, reason = that row's `analyze` error (zones 4), or `no Rx: placeholder...`; no mapping / numbering options.
  Other tables: frequencies are exact Hz (`parseMHz` after decimal-comma / MHz / kHz / plain-Hz cleanup); blank Tx = Rx
  (simplex); spacing = `bestStep`, none -> `not on any channel grid`. Fields `bank` (header `bank`, 0-based) and `zone`
  (headers `zone` / `group`, 1-based, -1 on import; zone < 1 -> `zone N out of range 1-4`). Tones are applied after placement
  (`applyTone`): saw999 drops them with `Sawtron 999 has no CTCSS`, receive-only and outside bank 0 drop them with a
  `tone dropped: ...` note. Numbering is linear over banks of 99 channels (ch 99 -> ch 1 of bank+1); banks >= zones
  stay `ok/include` with reason `needs the 4-zone option`; file numbers > 99 and +/- duplex without offset get notes; bank >= 4 is an error. `Field` also has `rxTone`
  (CHIRP TSQL tone) beyond the brief.
- `web/src/core/fpp.ts` — `isFppProject` (`format === 'fm900-web'`), `rowsFromFppProject`, `rowsFromFppRows`,
  `rowsFromChl` (24-byte records); all take `{radio, zones}` and return `ImportRow[]` like `convert`, reusing
  its `applyGrid`/`applyPlacement`/`applyTone` (tone after placement; unknown CTCSS letter -> row kept, reason `unknown CTCSS code X: tone not
  imported`; same saw999 / zone / bank / grid rules). Tx '' -> Tx = Rx, 'X..' -> receive only; FM900 CTCSS letter -> tone text
  (dropped if not in the KG107 table); flags/power/scan dropped; spacing from `bestStep`; bank/channel from num (99 per bank).
- `web/test/fixtures/` — `2m-sydney.json` (WebFPP project), `80CHCB.CHL`/`.JOB` (FM900 files).
- `web/src/core/cheatsheet.ts` — channel cheat sheet PDF, ported from WebFPP's (`pdf.ts` and `callsign.ts` copied unchanged):
  `sheetEntries(p, analysis)` = good channels sorted by zone/channel (`skipped` = rows with errors), `cheatSheet(p, a, 'a4'|'a5',
  {landscape, shift})`. Badges coloured by zone (zone 1 black, 2 blue, 3 orange, 4 green) with a "Zone colour" key when >1 zone;
  Tone column only if a channel has a tone; `shiftText` is exact from Hz. App top bar PDF button -> dialog; options in
  localStorage `webcpskg:sheet`; file `<job>-<radio>-CH[-A5].pdf`. Tests: `web/test/cheatsheet.test.ts`.
- `web/src/core/eprom.ts` — EPROM parts (from WebFPP's table, plus 24-pin 2716/2732): 2716 2 KB, 2732 4 KB, 2764 8 KB (default),
  27128/27256/27512. `zonesUsed(channels)` = highest zone (1-4); `chipImage(img, part, used)` repeats the first 1, 2 or 4 zones
  (2/4/8 KB) to fill the part (so unknown A11/A12/extra pins don't matter, e.g. a 2764 in a radio built for a 2716; user request
  Dec 2026), RomError if the part is too small ("a 2716 (2 KB) holds zone 1 only; this job uses zone 2"). `chipNote` = hint text. 4-zone projects (user, Dec 2026): `projectPart(p)` = at least a
  2764 (a stored 2716/2732 is kept but built as 2764; Build greys them out; status bar and cheat sheet use it too), `chipZones(p, chs)`
  = 4 so the full 8 KB is the block (zones 3-4 blank, never copies of 1-2).
  Chip files therefore differ from the CLI's 8 KB file when a job uses 1-2 zones; `analyze().image` is still the CLI's 8 KB.
- `web/src/ui/` — app shell + all tabs + Open/Import: `App.tsx` (top bar, tabs Radio/Channels/Build/Read/Help, status bar,
  undo/redo, autosave, drag-drop / Open of every file kind (see below); Build tab
  button shows READY/NOT READY with hover = `analysis.buildError`), `RadioPanel.tsx` (job name <= 32, radio, 4-zone checkbox,
  example loader that confirms before replacing a non-blank project), `history.ts` (DOM-free `History<T>` undo stack, limit 100;
  `App.update(fn, {coalesce: true})` merges typing within 800 ms into one undo step; every other update, including selects, structural edits and example load, is its own step and resets the timer), `files.ts` (download/pick, `loadSaved` -> `{project, error?}` falls back to `newProject()`
  on a `RomError`, `save`, `safeName`), `theme.ts`, `icons.tsx` + `core/icons.ts` (MDI paths). localStorage keys:
  `webcpskg:project` (autosave), `webcpskg:sheet` (cheat sheet options) and `webcpskg:theme` (index.html pre-paint script must list the same theme ids as `THEMES`).
  `style.css` is WebFPP's plus `channels grid` and `build / read tabs` blocks at the end.
  `BuildPanel.tsx` (NOT READY: list of row errors, each a button -> `App.goToRow` -> Channels tab, `ChannelsPanel` `focus={row,n}` prop clears the
  zone filter, scrolls to and focuses the row's Rx cell; both states show `Radio: <RADIO_LABELS>` (spec Goal 1); READY: EPROM select,
  Download `<job>-<radio>.bin` (`files.outName(name, radio, ext)`, e.g. `NEWJOB-kg107.bin` / `-saw999.bin`; `chipImage`; a too-small part disables the download with its message), `minipro part:` hint, and
  `<job>-kg107.cbn` only when `analysis.cbn` (experimental note + "About CTCSS" link to Help)). `ReadPanel.tsx` (image held in `App` state so a
  dropped `.bin`/`.rom`/`.eprom` opens the Read tab; radio auto-detected with an override select; table grouped by zone (1-based) with problems;
  Download CSV = `readCsv` (good slots, no names/tones, byte-identical to `kg2bin read --csv`); Load into editor confirms, sets radio, `zones =
  zonesNeeded`, name from the file, and toasts when 4 zones got turned on / slots were left out) and `readview.ts` (DOM-free `groupByZone`,
  `readCsv`, `baseName`; `test/readview.test.ts`). Both tabs were checked in Playwright Chromium: examples' downloads `cmp`-identical to
  `python3 -m kg2bin write`, 27256 = 4 copies, `.cbn` == `buildCbn`. Fix wave (v1.0.1) re-checked in Playwright: Build radio line and
  `-kg107`/`-saw999` names, uhfcb pasted into the Import dialog == `roms/uhfcb-80ch.bin`, Rx-column paste, Clear tone, Fill under a filter.
  `ChannelsPanel.tsx` (grid: zone select shown 1-based over 0-based `Row.bank`, ch, Rx, Tx placeholder "Rx only", spacing select
  with the Auto step greyed, tone select hidden on saw999, per-row error, per-row Round (only when the error says "channel grid";
  `grid.roundRow`) / Clear tone (only when the error is `NO_CTCSS`) / insert / duplicate (next free channel) / delete; zone filter;
  Fill and Paste dialogs; a spreadsheet paste into a text cell fills rows from there starting at that cell's column) and
  `grid.ts` (DOM-free `sortRows`; `fillRows(rows, at, {..., bank?}, targets?)` and `pasteRows(rows, at, text, withTone, targets?,
  newBank, from = 'bank')`: optional `targets` = visible row indices so Fill / Paste under a zone filter never touch hidden rows,
  `from` = start column (the Paste dialog uses 'bank'); `roundRow` (row spacing, else with Auto the `bestStep(rx, null)` so a valid
  Rx never moves, else 25 kHz kg107 / 12.5 kHz saw999; Rx on the 21.6 MHz-offset grid, Tx on the plain grid); `rowOffset(row)` (Offset MHz column, display only, from typed Rx/Tx via `readview.offsetText`, which reuses
  `cheatsheet.shiftText` with a real minus; also the Read tab's column); `countTones` /
  `clearTones` (RadioPanel shows "N rows have a Tx tone... Clear all N tones" on saw999); `test/grid.test.ts`).
- Open / Import / Save / Export: `ui/openfile.ts` (DOM-free: `pickOpen` chooses .bin > .chl > .json > .csv/.txt/.tsv > .job,
  `applyImport(p, rows, 'replace'|'append', name?)` -> `{project, zonesTurnedOn}`; `test/openfile.test.ts`). `App.openFiles`: `.bin` -> Read tab;
  `.json` -> WebFPP project (`isFppProject`) goes to the Import dialog, else `loadProjectJson` (confirm if there is work); `.chl` (a `.job` is ignored)
  -> Import dialog; `.csv`/`.txt` where `isKgCsv` -> `readKgCsv` straight in (replace, confirm), else Import dialog (`parseKgCsv` is
  used for the examples). `ImportDialog.tsx`
  (source `table` = column mapping, bank/zone, first channel, use file numbers; source `rows` = WebFPP/CHL, no mapping, with the FM900 note `FPP_NOTE`;
  every row listed with its reason, per-row include, rows with `!ok` or no channel can't be ticked; Replace all / Append N; one undo step; 4 zones
  turned on + notice if banks 2-3 used; toast `Imported N rows (M skipped)`). Save = `<job>.json`; Export = `<job>.csv` (`formatKgCsv(analysis.channels)`),
  the button is `aria-disabled` (not `disabled`, so the reason shows in its tip and as a toast on click) while any row has an error or there are no channels.
  Checked in Playwright: 2m-sydney.json -> 50 rows, no errors; UHF CB example export through `kg2bin write` is `cmp`-identical to `data/uhfcb-80ch.csv` through `kg2bin write`, and the export re-opens to the same 144 rows.
- Example into a zone (v1.6.0, spec `docs/superpowers/specs/2026-12-08-example-into-zone-design.md`): Channels toolbar **Example…** ->
  `ExampleDialog` in `ChannelsPanel.tsx` (other radio's examples `disabled`; checkboxes per example zone when it has >1, all by
  default; target zone select 1-4; warning + `Replace` button when a target zone has channels). DOM-free in `ui/openfile.ts`:
  `exampleZones(rows)`, `targetZones(count, to)` (null if past zone 4: whole zones only), `zonesWithChannels(p, targets)`,
  `addExampleZones(p, rows, from, to)` -> `{project, zonesTurnedOn, added, targets}` (drops every row in the target zones, keeps
  other rows in order, appends the example rows with `bank` remapped, blank rows last; RomError if it doesn't fit). Tests in
  `test/openfile.test.ts`. Checked in Playwright (Marine -> zone 2; UHF CB zone 2 only -> zone 4).
- `HelpPanel.tsx` — static Help text (radios, zones 1-based, spacing/Auto/Round, Tx blank = receive only, CTCSS, EPROM parts, import, read, saving).
  The CTCSS section has `id="help-ctcss"`; Build's "About CTCSS" button switches tab then scrolls to it (50 ms timeout). Keep the text in step with behaviour.
- `.github/workflows/pages.yml` — on push to `master` (paths web/, data/, roms/, master-roms/, kg2bin-v2/, tests/, the workflow) or manual: Python 3.12
  `python3 -m unittest -v` at the root, then in `web/` `npm ci`, `npm test`, `npm run build`, upload `web/dist`, deploy with `actions/deploy-pages`.
  Pages is on (Source: GitHub Actions, since 2026-12-07). Site: https://matthyne.github.io/kg2bin/.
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
