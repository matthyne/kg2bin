# Add an example's channels to a zone (WebCPSkg 1.6.0)

## Intent

The Radio tab's "Start from an example" replaces the whole project. The user also wants to put an example's
channel list into one zone of the current job, e.g. the VHF Marine channels into Zone 2, keeping the other zones.

## Behaviour (decided with the user)

- Channels tab toolbar: new **Example…** button (next to Fill… / Paste…) opens a dialog.
- The dialog asks **which example** and **which zone** to put it in.
- Examples for the other radio are listed but **greyed out** (disabled), labelled with their radio.
- If the example has **more than one zone** (UHF CB: zones 1-2), the dialog asks whether to import all of its
  zones or just selected ones (a checkbox per example zone, all ticked by default).
- Selected example zones land in consecutive target zones starting at the chosen zone, in order
  (UHF CB zones 1+2 into zone 2 -> zones 2+3; only its zone 2 into zone 1 -> zone 1).
- **Whole zones only**: if the selected zones don't fit (target + count - 1 > 4) the Add button is disabled with
  a message saying which target zones are possible. No partial imports.
- **Import as if the target zones were empty**: all existing rows in those target zones are removed and replaced
  by the example's rows. If any target zone has non-blank rows the dialog shows a warning, and the user confirms.
  Other zones are untouched.
- Target zones 3-4 turn the 4-zone option on, with the same notice Import gives.
- One undo step; toast `Added N <example> channels to zone X` (or `zones X-Y`).

## Approaches

1. **Dedicated dialog + DOM-free helper (chosen).** `exampleZones(rows)` and
   `addExampleZones(p, rows, from[], toZone)` in `web/src/ui/openfile.ts` (next to `applyImport`), tested;
   `ExampleDialog` in `ChannelsPanel.tsx`. Small and matches the Fill/Paste pattern.
2. Route through the Import dialog (pre-filled with the example CSV). Rejected: the kg2bin-CSV path there has
   no zone placement, and its Replace/Append semantics don't match "replace only these zones".
3. Radio-tab only (a zone select beside "Start from an example"). Rejected: the user asked for it on the
   Channels page.

## Details left to the builder

- Rows are copied verbatim from `parseKgCsv(example.csv)` (names, spacing, tones), only `bank` changes.
- Rows whose zone is a target zone (blank or not) are dropped; every other row keeps its order; the new rows
  are appended after them. A blank row's zone is its `bank` text, so blank rows in zone 1 count as zone 1.
- Default target zone = the Channels zone filter if set, else the first zone with no channels, else 1.
- Help text, README, CLAUDE.md updated; `web/package.json` -> 1.6.0.
