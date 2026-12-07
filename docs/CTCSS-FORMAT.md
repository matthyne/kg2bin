# KG107 CTCSS `.CBN` format (UNIPROG3)

How Kyodo's DOS programmer **UNIPROG3.EXE** (Uni-Lab Telecommunications,
"Uni-Prog V3.00", 9 March 1993) writes the CTCSS tone file for a KG107. The
channel EPROM itself is described in [ROM-FORMAT.md](ROM-FORMAT.md).
WebCPSkg's `buildCbn` (`web/src/core/ctcss.ts`) matches UNIPROG3 byte for byte
on every fixture in `tests/fixtures/uniprog3/`.

## How this was found

1. **Running UNIPROG3** in DOSBox 0.74 under Xvfb (keys injected with
   XTest, screenshots with Ctrl-F5): LOAD a `.FRQ` job, CREATE BINARY. First
   check: re-running the Drive sample `2METER.FRQ` reproduced the Drive
   `2METER.CBN` and `2METER.BIN` exactly. Then four test jobs were made (see
   [Fixtures](#fixtures)).
2. **Static reading** of the `.CBN` writers in `UNIPROG3.EXE` (Turbo Pascal,
   16-bit MZ; file offsets `0x4CC9` for KG105 and `0x4FEC` onwards for KG107)
   to explain the 611-byte size and the bytes no job can reach.

## Layout (KG107): 611 bytes

| Offset | Size | Content |
|---|---|---|
| `2·(c−1)` for c = 1..99 | 1 | RX (decode) tone code of channel c, `0xFF` = none |
| `2·(c−1)+1` for c = 1..99 | 1 | TX (encode) tone code of channel c, `0xFF` = none |
| 198..610 | 413 | always `0xFF` |

The writer is a loop `i = 1 .. 512`: for `i ≤ 99` it writes two bytes (RX
code, TX code of channel i), otherwise one `0xFF`. So 99·2 + 413 = 611. The
413-byte tail never holds data; the file is probably meant to be loaded at
the start of a larger CTCSS PROM (the 512-step loop hints at a 512-byte part,
but the loop writes 611 bytes, so that is a guess).

Confirmed by the jobs:

- `TONES1`: channel i has TX tone = i-th CT107 tone → byte `2i−1` = the code,
  byte `2i−2` = `0xFF`.
- `TXRX`: channel i has RX = i-th tone and TX = (39−i)-th tone → even byte =
  RX code, odd byte = TX code (RX first).
- `HICH`: channels 90–99 land at bytes 178..197.
- `2METER`: channels 50–79 TX 123.0 Hz → `FF 14` at bytes 98..157.

A blank tone field gives `0xFF`.

## Tone codes (CT107.CTC)

`CT107.CTC` has 50 CRLF lines: `Hz` (8 characters) then two 4-hex-digit
words. For the KG107 both words are equal; the `.CBN` gets the low byte.
Lines 1–10 and 49–50 are blank / `+++++++` / `---.----` placeholders.
The 38 tones (`CT107_CODE` in `ctcss.ts`):

| Hz | code | Hz | code | Hz | code | Hz | code |
|---|---|---|---|---|---|---|---|
| 67.0 | 3F | 97.4 | 17 | 131.8 | 24 | 179.9 | 0A |
| 71.9 | 3E | 100.0 | 2C | 136.5 | 06 | 186.2 | 08 |
| 74.4 | 1F | 103.5 | 0E | 141.3 | 04 | 192.8 | 32 |
| 77.0 | 3C | 107.2 | 0C | 146.2 | 3A | 203.5 | 30 |
| 79.7 | 2F | 110.9 | 36 | 151.4 | 38 | 210.7 | 12 |
| 82.5 | 1E | 114.8 | 34 | 156.7 | 1A | 218.1 | 10 |
| 85.4 | 0F | 118.8 | 16 | 162.2 | 18 | 225.7 | 22 |
| 88.5 | 1C | 123.0 | 14 | 167.9 | 2A | 233.6 | 20 |
| 91.5 | 37 | 127.3 | 26 | 173.8 | 28 | 241.8 | 02 |
| 94.8 | 2E | | | | | 250.3 | 00 |

`CT105.CTC` (KG105) has the same codes; `CTCSS.CTC` (other radios) has
different, unequal words. UNIPROG3 makes a `.CBN` only for KG105 and KG107.

## Zones

UNIPROG3 has **one zone**: channel numbers are 1–99 ("Uni-Prog allows a
maximum of ninety nine (99) channels"), all in bank 0. The `ZONE2` job lists
channels 98, 99, 100, 101: UNIPROG3 loads and shows all four, but writes only
98 and 99, to both the `.BIN` and the `.CBN`; 100 and 101 are dropped
without a message. There is no place in the `.CBN` for a second zone, so
WebCPSkg makes a tone on any bank other than 0 a row error
**"tones are supported in zone 1 only"** (`TONE_ZONE2`). The importers drop such
a tone with the reason "tone dropped: tones are supported in zone 1 only".

## UNIPROG3 `.BIN` framing (8216 bytes)

UNIPROG3's channel `.BIN` is 8216 bytes, not 8192:

- 0..8191: the EPROM image as [ROM-FORMAT.md](ROM-FORMAT.md) (bank 0 only;
  channels decode to the same frequencies as kg2bin/WebCPSkg).
- **0xC78..0xDF7** (inside bank 1, slots 72–96): the 12 job header fields
  (name, radio, customer, job no., spacing, IF injection, date, reference,
  TX time limit, IF, prescaler, programmer), 32 bytes each, space padded.
  RETRIEVE reads the job back from here. `kg2bin read` reports these slots
  as corrupt records, which is expected.
- 8192..8215: 24 bytes of `0xFF`.

UNIPROG3's AUTO spacing picks its own step per channel (e.g. 30 kHz for
146.100 MHz), so its record bytes can differ from kg2bin's for the same
frequency; the decoded frequencies are the same. That is why the fixtures
compare `.CBN` only.

## KG105 (static reading only, not run)

The KG105 writer (offset `0x4CC9`) loops `i = 1 .. 512` writing one byte
each: RX codes of channels 1–99 at bytes 0..98, TX codes of channels 1–100
at 256..355 (from `i − 256`), `0xFF` elsewhere: a 512-byte file. Not
verified by a run; WebCPSkg does not support the KG105.

## Fixtures

`tests/fixtures/uniprog3/` (`.FRQ` input, `.CBN` + `.BIN` made by UNIPROG3):

| Job | Channels | Tones |
|---|---|---|
| `2METER` | Drive sample, 78 channels in 1–97 | TX 123.0 on 50–79 (files from the Drive, reproduced exactly) |
| `TONES1` | 1–38, 146.025 + 0.025·(i−1) MHz simplex | TX = i-th CT107 tone |
| `TXRX` | 1–38, 147.025 … | RX = i-th tone, TX = (39−i)-th tone |
| `HICH` | 90–99, 147.250 … | TX = tones 29–38 |
| `ZONE2` | 98, 99, 100, 101 | TX 88.5, 91.5, 94.8, 97.4 (100/101 dropped) |

`.FRQ` format (CRLF): 12 header lines (fields as above; reference is padded
to 26 characters, the rest to 32), then 5 lines per channel, each padded to
9 characters: channel number, TX MHz, RX MHz, CTCSS TX Hz, CTCSS RX Hz.

## Regenerating the fixtures

The scripts are in `tests/fixtures/uniprog3/regen/`: `mkfrq.py` (writes the
TONES1 / TXRX / HICH / ZONE2 `.FRQ` jobs), `run.sh` (runs UNIPROG3 on one job),
`keys.py` (types keys into an X display with XTest) and `dosbox.conf.in`.

- **UNIPROG3**: Google Drive folder "Sawtron 999" → `Kyodo-Programming-Software`
  (`UNIPROG3.EXE`, `UNIPROG3.CFG`, `CTCSS.CTC`, `CT105.CTC`, `CT107.CTC`;
  `UNIPROG3.HLP` optional). Keep them outside the repo or in the git-ignored
  `.superpowers/`; **never commit the EXE or HLP**.
- **Needs**: DOSBox 0.74, Xvfb, python3, `libX11.so.6` + `libXtst.so.6` (no
  xdotool). `run.sh` starts its own Xvfb on `:99` (`REGEN_DISPLAY` to change)
  and DOSBox, and kills both when it ends.

```bash
# from the repo root; UNIPROG3_DIR = folder holding UNIPROG3.EXE etc.
python3 tests/fixtures/uniprog3/regen/mkfrq.py /tmp/jobs        # optional: rebuild the .FRQ jobs
tests/fixtures/uniprog3/regen/run.sh "$UNIPROG3_DIR" tests/fixtures/uniprog3/HICH.FRQ /tmp/up3out
cmp /tmp/up3out/HICH.CBN tests/fixtures/uniprog3/HICH.CBN
```

`run.sh` copies UNIPROG3 and the job into a temp directory (the job is the
only `.FRQ`, so it is first in LOAD's list), then types `L`, Enter (load),
`C` (CREATE BINARY), with Ctrl-F5 screenshots copied to the output directory
as PNGs to check the screens. Each job is a fresh DOSBox run, so UNIPROG3
never asks to overwrite.

## Open questions

- Which chip on the board the `.CBN` is for, its size, and where in it the
  file goes. The KG107 operator's manual, "3. Optional items", lists the
  CTCSS option as model **07-QCT(A) / 07-QCT(C)** but names no chip; the
  service manual may.
- Whether the radio uses the RX (decode) bytes; WebCPSkg writes TX tones only
  (decode is out of scope), so they stay `0xFF`.
- How a 2-zone (or 4-zone) KG107 gets tones for zone 2: not possible with
  UNIPROG3.
- The meaning of the code bits (6-bit codes, not in tone order).
