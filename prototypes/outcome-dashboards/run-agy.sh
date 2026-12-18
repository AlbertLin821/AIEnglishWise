#!/usr/bin/env bash
# Builds the agy-owned versions in parallel; logs to vNN/agy.log
cd "$(dirname "$0")"
P='You are building one standalone prototype page. First read BRIEF.md in this folder and ../shared/SPEC.md (the shared spec: required metrics, calculation rules, data schema, tech limits). Then create index.html (plus optional css/js files) in THIS folder only. Do not modify anything outside this folder. Load data with <script src="../shared/data.js"></script>. All UI text in Traditional Chinese (Taiwan). Make it visually stunning and distinctive per BRIEF.md, and make every number correct per the calculation rules. Drill-down across all levels (all schools > school > teacher > class > practice) with a breadcrumb must really work, and the AI insight text must change with the level. Before finishing, re-read your JS for runtime errors (undefined fields, wrong nesting) since nobody will fix them for you. When done, reply with a short summary of what you built.'
for v in v02 v04 v06 v07 v10; do
  ( cd "$v" && agy -p "$P" --add-dir ../shared --model gemini-4-hydrogen-high --dangerously-skip-permissions --sandbox --print-timeout 45m > agy.log 2>&1; echo "EXIT $?" >> agy.log ) &
done
wait
for v in v02 v04 v06 v07 v10; do echo "== $v"; tail -3 "$v/agy.log"; ls "$v"; done
