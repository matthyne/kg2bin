#!/bin/bash
# Run UNIPROG3 V3.00 on one .FRQ job in DOSBox under Xvfb and collect its .CBN / .BIN.
# usage: run.sh UNIPROG3_DIR JOB.FRQ OUT_DIR      (or UNIPROG3_DIR in the environment and 2 args)
# UNIPROG3_DIR holds UNIPROG3.EXE, UNIPROG3.CFG, CTCSS.CTC, CT105.CTC, CT107.CTC (from the Drive;
# never commit the EXE / HLP). Needs dosbox 0.74, Xvfb, python3, libX11 + libXtst.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ $# -eq 3 ]; then UP="$1"; shift; else UP="${UNIPROG3_DIR:?set UNIPROG3_DIR or pass it first}"; fi
FRQ="$1"; OUT="$2"
UP="$(cd "$UP" && pwd)"
JOB="$(basename "$FRQ" .FRQ)"
DISP="${REGEN_DISPLAY:-:99}"

WORK="$(mktemp -d)"
mkdir -p "$WORK/c" "$WORK/cap" "$OUT"
for f in UNIPROG3.EXE UNIPROG3.CFG CTCSS.CTC CT105.CTC CT107.CTC; do cp "$UP/$f" "$WORK/c/"; done
[ -f "$UP/UNIPROG3.HLP" ] && cp "$UP/UNIPROG3.HLP" "$WORK/c/"
cp "$FRQ" "$WORK/c/$JOB.FRQ"          # the only .FRQ, so LOAD's file list has it first
sed -e "s|@C@|$WORK/c|" -e "s|@CAP@|$WORK/cap|" "$HERE/dosbox.conf.in" > "$WORK/dosbox.conf"

XPID=""; DPID=""
cleanup() {
  [ -n "$DPID" ] && { kill "$DPID"; wait "$DPID"; } 2>/dev/null || true
  [ -n "$XPID" ] && { kill "$XPID"; wait "$XPID"; } 2>/dev/null || true
  rm -rf "$WORK"
}
trap cleanup EXIT
Xvfb "$DISP" -screen 0 1024x768x24 >/dev/null 2>&1 & XPID=$!
sleep 1
DISPLAY="$DISP" SDL_VIDEODRIVER=x11 dosbox -conf "$WORK/dosbox.conf" -noconsole >"$WORK/dosbox.log" 2>&1 & DPID=$!
sleep 4
# Menu: L = LOAD, Enter picks the first file, C = CREATE BINARY. Ctrl-F5 = screenshot (into cap/).
DISPLAY="$DISP" python3 "$HERE/keys.py" "$DISP" l '{sleep:1}' '{Return}' '{sleep:2}' '{C-F5}' c '{sleep:4}' '{C-F5}'
sleep 1
cp "$WORK/c/$JOB.CBN" "$WORK/c/$JOB.BIN" "$OUT/"
cp "$WORK"/cap/*.png "$OUT/" 2>/dev/null || true
ls -l "$OUT/$JOB.CBN" "$OUT/$JOB.BIN"
