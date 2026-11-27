#!/bin/bash
# The film's score: render the site's own sound engine (src/scripts/audio.ts) offline from
# film/score/events.json (written by film/build.mjs), then master it for social platforms.
#
#   1. render   scripts/verify-audio.mjs --events: the same OfflineAudioContext render and the same
#               measurements as the site's audio check (bells in tune and clear of the bed, effects
#               heard but not startling). Its effect-inventory check (A7) counts the site's tour, not
#               the film's, so the script exits 1 by design; every other check is read from its log.
#               Its A1 (true peak of the raw render <= -1 dBTP) is the site's own playback limit: the film's
#               cues sit closer together, and step 2 sets the delivered peak itself, so A1 is logged, not fatal.
#   2. master   trim the pre-roll, duck the bed for the silent beat before the last flight, fade out; then a
#               gain to the target loudness and a peak limiter at 4x the sample rate (where sample peaks track
#               true peaks), delay-compensated; measure, correct the gain once, render again.
#               Target: -15 LUFS integrated, true peak <= -1.5 dBTP (the delivered file is measured, not assumed).
#   3. measure  ffmpeg ebur128 on the mastered file -> film/out/score-loudness.log; film/score-check.py checks
#               the master against the mix (no shift against the picture; how hard the limiter worked).
#
# Usage (repository root):  bash film/master.sh
# Writes film/hf/assets/score.wav (48 kHz, 24-bit) and film/out/score-*.log; tmp-then-rename.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH=$HOME/.nvm/versions/node/v24.18.0/bin:$PATH
EV=film/score/events.json
OUTD=film/out
mkdir -p "$OUTD" film/score/verify film/hf/assets
read -r PRE DUR SIL_A SIL_B SIL_DB SIL_F FADE_AT FADE_S < <(python3 -I -c "
import json, sys
d = json.load(open(sys.argv[1]))
m = d['mix']
print(d['film']['preroll_s'], d['film']['duration_s'], m['silence']['from'], m['silence']['to'], m['silence']['gainDb'], m['silence']['fadeS'], m['fadeOut']['at'], m['fadeOut']['s'])" "$EV")
echo "pre-roll ${PRE}s · film ${DUR}s · duck ${SIL_A}-${SIL_B}s ${SIL_DB} dB · fade ${FADE_AT}s +${FADE_S}s"

# 1. render (exit 1 expected: A7 counts the site's tour)
set +e
node scripts/verify-audio.mjs --events "$EV" --out film/score/verify > "$OUTD/score-render.log" 2>&1
RC=$?
set -e
echo "verify-audio exit $RC (1 is expected from A7 alone)" | tee -a "$OUTD/score-render.log"
grep -E "^(PASS|FAIL) " film/score/verify/evidence/checks.log | tee "$OUTD/score-checks.log"
if grep -E "^FAIL " film/score/verify/evidence/checks.log | grep -vE " A(1|7) " | grep -q .; then
  echo "a check other than A1 and A7 failed" >&2
  exit 1
fi
RAW=$(python3 -I -c "import json,sys; print(json.load(open(sys.argv[1]))['artifacts']['wav']['path'])" film/score/verify/results.json)
test -f "$RAW"
cp "$RAW" film/score/raw.wav.tmp && mv film/score/raw.wav.tmp film/score/raw.wav

# 2. master
TARGET_I=-15   # LUFS integrated
TP_MAX=-1.5    # dBTP, the delivered file
LIM_DB=-1.8    # limiter ceiling at 192 kHz, a little under TP_MAX for the way back to 48 kHz
END=$(python3 -I -c "print($PRE + $DUR)")
DUCK="volume='pow(10,(${SIL_DB})*min(1,max(0,min((t-${SIL_A})/${SIL_F},(${SIL_B}-t)/${SIL_F})))/20)':eval=frame"
ffmpeg -hide_banner -nostats -y -i film/score/raw.wav \
  -af "atrim=start=${PRE}:end=${END},asetpts=PTS-STARTPTS,asetnsamples=n=256,${DUCK},afade=t=out:st=${FADE_AT}:d=${FADE_S}" \
  -c:a pcm_f32le film/score/pre.wav > "$OUTD/score-master.log" 2>&1
loud() { ffmpeg -hide_banner -nostats -i "$1" -af ebur128=peak=true -f null - 2>&1 | sed -n '/Summary:/,$p'; }
field() { awk -v k="$1" '$1 == k { print $2; exit }'; }
I0=$(loud film/score/pre.wav | field I:)
TP0=$(loud film/score/pre.wav | field Peak:)
LIM=$(python3 -I -c "print(round(10 ** ($LIM_DB / 20), 6))")
G=$(python3 -I -c "print(round($TARGET_I - ($I0), 2))")
echo "mix: I ${I0} LUFS, true peak ${TP0} dBTP · target ${TARGET_I} LUFS, <= ${TP_MAX} dBTP · limiter ceiling ${LIM_DB} dBFS at 192 kHz" | tee -a "$OUTD/score-master.log"
for pass in 1 2; do
  ffmpeg -hide_banner -nostats -y -i film/score/pre.wav \
    -af "volume=${G}dB,aresample=192000:resampler=soxr:precision=28,alimiter=limit=${LIM}:attack=5:release=60:asc=1:level=0:latency=1,aresample=48000:resampler=soxr:precision=28" \
    -c:a pcm_s24le -t "$DUR" film/hf/assets/score.tmp.wav >> "$OUTD/score-master.log" 2>&1
  M=$(loud film/hf/assets/score.tmp.wav)
  I1=$(echo "$M" | field I:)
  TP1=$(echo "$M" | field Peak:)
  G_USED=$G
  echo "pass $pass: gain ${G} dB -> I ${I1} LUFS, true peak ${TP1} dBTP" | tee -a "$OUTD/score-master.log"
  G=$(python3 -I -c "print(round($G + ($TARGET_I) - ($I1), 2))")
done
if ! python3 -I -c "import sys; sys.exit(0 if abs($I1 - ($TARGET_I)) <= 0.5 and $TP1 <= $TP_MAX else 1)"; then
  echo "master out of spec: I $I1 LUFS, true peak $TP1 dBTP" >&2
  exit 1
fi
mv film/hf/assets/score.tmp.wav film/hf/assets/score.wav

# 3. measure
ffmpeg -hide_banner -nostats -i film/hf/assets/score.wav -af ebur128=peak=true -f null - 2>&1 | sed -n '/Summary:/,$p' > "$OUTD/score-loudness.log"
cat "$OUTD/score-loudness.log"
shasum -a 256 film/hf/assets/score.wav | tee -a "$OUTD/score-loudness.log"
python3 -I film/score-check.py film/score/pre.wav film/hf/assets/score.wav "$G_USED" | tee "$OUTD/score-limiter.log"
