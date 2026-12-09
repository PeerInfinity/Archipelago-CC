// MEASURE-ONLY preload: logs every DETOUR call (uncommitted __detourCensus hook) into $DETOUR_CENSUS_FILE, interleaved
// with the host script's own stdout so each call can be attributed to the step printed after it.
import { appendFileSync } from 'node:fs';
const { summarise } = await import('/tmp/claude-0/s/906214536437/scratchpad/tools/summarise.mjs');
const F = process.env.DETOUR_CENSUS_FILE;
globalThis.__detourCensus = (c) => appendFileSync(F, `DETOUR ${JSON.stringify({ step: process.argv.find((a) => a.startsWith("--step="))?.slice(7) ?? null, ...summarise(c) })}\n`);
const w = null;

