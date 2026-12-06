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

`src/ui/App.tsx`: top bar (New / Open / Save / Export CSV / Undo / Redo / theme), tabs, status bar. Only the Radio tab
is built so far (job name, radio, 4-zone option, example list); Channels, Build, Read and Help are placeholders. The
project autosaves to `localStorage` (`webcpskg:project`; the theme is `webcpskg:theme`). A saved project that can't be read
is replaced by a new one with a message.
