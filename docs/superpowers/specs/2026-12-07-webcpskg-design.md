# WebCPSkg — design

Date: 2026-12-07. Status: draft for approval.

## Intent

A browser "CPS" (customer programming software) for the channel EPROMs of
Kyodo KG107 / KG109 (VHF) and Sawtron 999 (UHF) radios, built the way
WebFPP (`~/FPP/web`, the FM900 web CPS) was built. A user picks the radio
type, enters or imports their channel list, and downloads a `.BIN` ready to
burn into the EPROM with a programmer (how is up to the user). It also reads an existing `.BIN` back into an editable
channel list.

Why: the kg2bin Python CLI works, but most people re-purposing these radios
won't install Python or use a terminal. WebFPP showed a static web page is
the easiest way to hand people a correct ROM.

## Goals

1. **Radio type**: two choices: **Kyodo KG107 (VHF)** (PLL reference
   `xtl` 1500 kHz) and **Sawtron 999 (UHF)** (`xtl` 6000 kHz; UNIPROG3
   calls this type "KG109"). The KG109 is the 6 MHz UHF type: UNIPROG3's
   default reference for KG109 is 6.0, and the user's own `UHF.FRQ` for
   their Sawtron 999 uses radio type KG109 at 6.0. kg2bin's `RADIOS`
   wrongly maps `kg109` to 1500: fix it to 6000 in the Python CLI (and
   its docs/tests) as part of this work (my call, from that evidence). Shown everywhere the result depends
   on it (status bar, Build tab, filename).
2. **Channel grid**: one row per channel: bank (0–3), channel (1–99),
   Rx MHz, Tx MHz (blank = receive only), spacing (5 / 10 / 12.5 / 25 /
   30 kHz), name (kept in the project and CSV, never in the ROM). Bank
   selector above the grid (All / 0 / 1 / 2 / 3), like OpenGD77 CPS zones.
   Add, delete, duplicate, sort, paste rows from a spreadsheet.
   Per-row problems shown inline (off-grid frequency, duplicate bank/
   channel, bad bank/channel/spacing). One spacing per channel, as in the
   CLI and its CSV (my call): a ROM record whose Rx and Tx dividers differ
   is a read-back error (flagged on the Read tab, not loaded), as in
   `kg2bin read`.
3. **Spacing helper**: when a row has no spacing (e.g. after import), pick
   the preferred allowed step that puts both Rx and Tx on-grid for the chosen
   radio (ruling during implementation: order 25, 12.5, 10, 5, then 30 kHz,
   not simply the largest). Off-grid stays an error. A per-row "round to nearest step" action
   (the CLI's `--round`), never applied silently.
4. **Build tab**: ✓ READY / ✕ NOT READY badge (as WebFPP), EPROM part
   picker, **Download .BIN**. EPROM options exactly as WebFPP's
   `eprom.ts`: 2764 (default), 27128, 27256, 27512; the 8 KB image is
   repeated to fill larger parts. A one-line hint shows the `minipro`
   part name, as WebFPP does; how to program the chip is left to the
   user (no further programmer guidance).
4a. **Zones (banks)**: a stock radio has **2 zones** (banks 0 and 1; the
   service manual: "2 zones selectable, maximum 99 programmed
   channels/zone"). A Radio-tab option **"4 zones (non-standard: needs a
   radio modification)"**, off by default, with a short note that the
   modification drives an extra EPROM address line from other radio
   options. Off = banks 2–3 are hidden from the zone selector and rows
   in them are errors; loading a CSV/BIN that uses banks 2–3 turns the
   option on and says so. The image is always the same 8 KB layout as
   the Python tool (unused banks 0xFF), so it stays byte-identical to the
   CLI.
4b. **CTCSS transmit tone (KG107 only)**: a **Tx tone** column (blank =
   none; the 38 standard tones 67.0–250.3 Hz from UNIPROG3's
   `CT107.CTC`). No receive tone (the user only needs Tx). Tones are not
   in the channel EPROM: they go in a second image, the **`.CBN`** that
   Kyodo's DOS programmer UNIPROG3 makes for the CTCSS option board.
   Build tab gets a second **Download .CBN** button when any channel has
   a tone. Hidden for the Sawtron 999 (UNIPROG3 makes no `.CBN` for it).
   Marked experimental until verified (see "CTCSS format" below). Tones
   are kept in the project `.json` and in the CSV as an optional
   `tx_tone` column (the Python CLI ignores unknown columns — check, and
   if it doesn't, make it).
5. **Read tab**: open a `.BIN` (2/8/16/32/64 KB), auto-detect the radio
   (Python `detect_xtl` logic; the user can override). The 2 KB
   `VHF_Master.bin` is read as bank 0 only, list channels per
   bank, flag corrupt records (as `read` does), "Load into editor".
6. **Open / import** (button + drag and drop):
   - kg2bin CSV (header-matched; VHF files have tx before rx — order
     doesn't matter).
   - WebCPSkg `.json` project (Save).
   - WebFPP `.json` project (`format: "fm900-web"`), WebFPP CSV export,
     FM900 `.JOB` + `.CHL`: take channel number, Rx, Tx, name. Tx blank =
     simplex (Tx = Rx); `X` = receive only. FM900 flags, CTCSS, keys,
     firmware are dropped, with a one-line note saying so.
   - Foreign CSV (CHIRP, RepeaterBook, RadioReference, generic): port
     WebFPP's `import.ts` header guessing and `ImportDialog` (column
     mapping, per-row include / reason).
   - Import options: target bank, starting channel (for lists without
     numbers), replace vs append.
7. **Save / Export**: Save = `.json` project. Export = kg2bin CSV
   (`bank,channel,rx_freq,tx_freq,desc,spacing`) that the Python tool
   reads unchanged.
8. **Examples** ("Start from an example"):
   - UHF CB 80 channels — Sawtron 999, from `data/uhfcb-80ch.csv`.
   - VHF Marine — KG107/109, from `data/vhfmarine.csv`.
   - 2 m Channelised + Repeaters (VK2) — KG107/109, the channel list
     from WebFPP's `src/core/examples/2m-sydney.json` (50 channels, all on
     the 25 kHz raster, bank 0, same numbers and names; blank Tx = simplex).
   The CSV examples are generated from `data/` at build time (like
   WebFPP's `gen-masters.mjs`) so there's one copy. The 2 m list is
   converted once into `data/vhf2m-vk2.csv` and committed (it then also
   works with the CLI). `data/vhf2m.csv` (a copy of marine) is left alone.
9. **WebFPP look and feel**: top bar with icon buttons (New, Open, Save,
   Export, Undo, Redo) and tooltips, tabs (Radio, Channels, Build, Read,
   Help), status bar (radio, channel count, EPROM, version + commit),
   themes (same token set and theme list), autosave to `localStorage`,
   undo/redo.
10. **Deployed** to GitHub Pages at `/kg2bin/` by a workflow that runs the
    web tests first.

## CTCSS format (what is known)

From UNIPROG3.EXE (1993), its help file, the `.CTC` tables and the
`2METER` job (`.FRQ` + `.CBN`) in the user's Google Drive (folder
"Sawtron 999" → `Kyodo-Programming-Software`):

- `.CBN` = 611 bytes, 0xFF when blank. Per channel 2 bytes at
  `2·(ch−1)`: RX (decode) tone code, then TX (encode) tone code; 0xFF =
  no tone. Confirmed by `2METER`: ch 50–79 TX 123.0 Hz → `FF 14`, and
  `CT107.CTC` gives 123.0 → `0014`.
- Tone code = from `CT107.CTC` (KG107), `CT105.CTC` (KG105),
  `CTCSS.CTC` (others; UNIPROG3 makes `.CBN` for KG105/KG107 only).
- **Unknown**: the rest of the 611 bytes, where zone 2 tones go, and
  which chip / size the CTCSS board takes. The first implementation step
  for CTCSS is to settle these by running UNIPROG3 in DOSBox (installed)
  on test jobs covering every tone and both zones, save the outputs as
  test fixtures, and write `docs/CTCSS-FORMAT.md`. The `.CBN` builder
  must then match UNIPROG3 byte for byte.

## Non-goals

- Programming the EPROM from the browser (WebUSB to a T48/TL866). Could
  come later; nothing in this design blocks it.
- Talking to the radio. These radios have no programming port.
- Channel names, power, scan in the ROM: the format has none.
- CTCSS receive (decode) tones: not needed (user).
- PDF cheat sheet (WebFPP has one). Can be ported later.
- Band/VCO-range warnings (as WebFPP: radios get re-tuned to other bands).

## Anti-goals

- **A ROM that differs from the Python tool's** for the same input. The
  Python tool and `docs/ROM-FORMAT.md` stay the reference.
- Silent rounding, silently skipped rows, or writing a ROM with any error.
- Sending user data anywhere: everything runs in the browser.

## Constraints

- Encode/decode must follow `docs/ROM-FORMAT.md` exactly (read it first).
  Exact maths: work in integer Hz (×2 to keep 12.5 kHz steps integral if
  needed); no floating point in encode or decode.
- Must reproduce `roms/uhfcb-80ch.bin` and `roms/vhf-marine.bin` byte for
  byte from their CSVs, and round-trip every committed ROM, with the known
  corrupt record (`master_saw999.bin` bank 2 ch 76) excluded and flagged.
- Same validation rules as the Python tool (CLAUDE.md "Differences").
- Static site, no backend; works offline once loaded.

## Approaches considered

1. **TypeScript port in `web/` of this repo, WebFPP's stack** (Vite +
   TypeScript + Preact + Vitest), DOM-free core tested against the Python
   tool. **Chosen** (user: "just like WebFPP", "use option 1"): proven,
   small download, WebFPP's importer/UI/themes carry over.
2. Run the Python package in the browser with Pyodide: one source of
   truth, but ~10 MB download and a slow start; the whole UI must still
   be written.
3. Add the Kyodo radios to WebFPP itself: reuses the UI, but tangles a
   4-bank, no-scan format into FM900-specific screens.

## Decided

- Name **WebCPSkg**. Lives in `web/` of this repo; Pages base `/kg2bin/`.
- Burning = download `.BIN`; programming the chip is up to the user. No
  WebUSB.
- EPROM choices = WebFPP's (2764/27128/27256/27512), for every radio.
- Zones: 2 standard; 4 = opt-in, labelled non-standard (needs a radio
  modification).
- CTCSS: Tx tone only, KG107 only, as a separate `.CBN` image.
- Examples from `data/` plus the WebFPP 2 m VK2 list.
- Imports include WebFPP files, CSV and the other CSV sources above.

## Structure (builder's starting point)

```
web/
  src/core/   rom.ts (port of kg2bin-v2/rom.py), project.ts, analyze.ts,
              csv.ts (kg2bin CSV), import.ts (from WebFPP), fpp.ts
              (WebFPP json / .JOB+.CHL / CSV readers), eprom.ts,
              examples.gen.ts (generated from data/)
  src/ui/     App, RadioPanel, ChannelsPanel, BuildPanel, ReadPanel,
              HelpPanel, ImportDialog, icons, theme
  scripts/gen-examples.mjs
  test/       golden (roms/*.bin), roundtrip, vectors vs `python3 -m
              kg2bin` (skipped without python3), import tests
.github/workflows/pages.yml
```

Copy from WebFPP rather than share code (separate repos); note in both
CLAUDE.md files which files were copied.

## Left to the builder (my calls, marked)

- Spacing helper prefers a step in the order 25, 12.5, 10, 5, then 30 kHz
  (ruling made during implementation; it replaced "largest step that fits").
- Unused banks stay 0xFF, as the Python tool writes them, rather than
  mirroring bank 0 (my call: proven in real radios and
  byte-identical to the CLI).
- GitHub Pages: the deploy step assumes `matthyne/kg2bin` has Pages set
  to "GitHub Actions"; if not, that's a repo setting for the user.
- `localStorage` keys use their own `webcpskg:` prefix, separate from
  WebFPP's `fm900-web:` (my call), even though both share the
  `matthyne.github.io` origin.
- Version numbering from 0.1.0, bumped per commit (as WebFPP).
- Exact layout, wording, icons.
