// MEASURE-ONLY: a corridor walked by the solver's own walker (previewWalk, stall at AT of N ticks) → a staged tape on the
// captured L101 request's staging; replayed in the model first. node mktape.mjs '<wps json>' <stall> <name>
import { writeFileSync } from 'node:fs';
import { load } from './lib.mjs';
const R = '/home/user/Archipelago-CC/frontend/modules/seedlingDemo/';
const SB = await import(R + 'solverBot.js');
const { buildStagedTape } = await import(R + 'botDriverV1.js');
const { replayTape } = await import(R + 'jsRuntimeSolver.js');
const { parseTape, gameVisibleTape } = await import(R + 'tapeFormat.js');
const { req, levelSource, make } = load();
const wps = process.env.KEYS ? [] : JSON.parse(process.argv[2]).map(([x, y]) => ({ x, y }));
const stall = Number(process.argv[3]); const name = process.argv[4];
const at = Number(process.env.AT ?? 130);
const w = process.env.KEYS ? { samples: JSON.parse((await import('node:fs')).readFileSync(process.env.KEYS, 'utf8')).map((held) => ({ held })) } : SB.previewWalk(make(), wps, 1, stall ? { stall: { at, ticks: stall } } : {});
const keys = [];
const r0 = make();
for (const sm of w.samples) { keys.push([...sm.held]); if (r0.advance(new Set(sm.held)).transition) break; }
// a few idle ticks so the page shows the far side
for (let i = 0; i < 20; i++) keys.push([]);
const perTick = keys.map((k) => new Set(k));
const run = replayTape({ staging: req.staging, perTick, levelSource, capabilities: req.capabilities ?? null });
console.log('replay', run.ticksCompleted, 'level', run.level, 'at', run.state.x.toFixed(1), run.state.y.toFixed(1), 'hits', run.playerHits.length, JSON.stringify(run.playerHits.map((h) => `${h.t}:${h.id}`)), 'deaths', run.playerDeaths.length);
const tape = buildStagedTape({ staging: req.staging, perTick, name });
parseTape(JSON.stringify(tape)); gameVisibleTape(tape);
const D = process.env.OUTDIR ?? '/tmp/claude-0/s/782921383221/scratchpad/game/';
writeFileSync(`${D}${name}.tape.json`, JSON.stringify(tape, null, 1) + '\n');
writeFileSync(`${D}${name}.keys.json`, JSON.stringify(keys));
console.log('wrote', name, tape.tick_count);
