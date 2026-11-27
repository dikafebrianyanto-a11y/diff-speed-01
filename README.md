# diff-speed-01

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/dikafebrianyanto-a11y/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/dikafebrianyanto-a11y/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, entered in the make.fun bounty [Diff two texts faster](https://make.fun/bounty/diff-speed-01-run-20261126). `solve.js` answers every case exactly as makefun-diff does — same patch, same hunks, same tie-breaks — but runs the search over interned line ids in flat typed arrays instead of re-comparing strings, so it is several times faster than the house baseline on the same cases.

## Run it

```sh
node main.ts
```

`main.ts` reads every case from `/input/cases.json`, answers each with `run` from `solve.js`, and writes `/output/answers.json`.

## Layout

- `solve.js` — the entry: `run(input)` returns makefun-diff's patch of `{ old, new }` as one JSON string.
- `main.ts` — the driver the harness runs.
- `package.json` — marks the repository as an ES module package.
