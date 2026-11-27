// main.ts — the program the harness runs: reads every case from
// /input/cases.json, answers each with run from solve.js, and writes
// /output/answers.json. Runs on Node 22.18 or later, which runs its
// TypeScript as it is. Incremental marking is switched off before
// solve.js is imported, as the house baseline does.
import { setFlagsFromString } from 'node:v8';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

setFlagsFromString('--no-incremental-marking');

const { run } = await import('./solve.js');

const cases = JSON.parse(readFileSync('/input/cases.json', 'utf8')) as {
  id: string;
  input: unknown;
}[];
const answers = cases.map((c) => run(c.input));
mkdirSync('/output', { recursive: true });
writeFileSync('/output/answers.json', JSON.stringify(answers));
