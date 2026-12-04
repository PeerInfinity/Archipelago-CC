// Probe: run survey step 195's solve from its boot view, with the solver log on.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const REPO = '/home/user/Archipelago-CC';
const M = join(REPO, 'frontend/modules/seedlingDemo');
const { patchedMapDocument } = await import(join(M, 'seedlingSetPatches.js'));
const { levelSourceFromAtlas } = await import(join(M, 'atlasSource.js'));
const { deliveredMapDocument, presetRulesPath, DEFAULT_SURVEY_PRESET } = await import(join(REPO, 'scripts/procgen/surveyPreset.js'));
const apRules = JSON.parse(readFileSync(presetRulesPath(REPO, DEFAULT_SURVEY_PRESET), 'utf8'));
const { doc: atlas } = deliveredMapDocument(patchedMapDocument(JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'))), apRules);
const F = await import(join(M, 'contactFidelity.js'));
const MODEL_ATLAS = F.CONTACT_FIDELITY.apChestItem ? (await import(join(M, 'apChestDelivery.js'))).deliveredChestDocument(atlas) : atlas;
const { parseTape } = await import(join(M, 'tapeFormat.js'));
const { twoPassSolve } = await import(join(M, 'twoPassSolve.js'));
const { createRunForStaging, stagingFromTape } = await import(join(M, 'tapeRunner.js'));
const route = JSON.parse(readFileSync(join(REPO, '.cache/seedling-survey/through-end/route.json'), 'utf8'));
const STEP = Number(process.env.STEP ?? 195);
const step = route.steps.find((s) => s.step === STEP);
const tape = parseTape(readFileSync(join(REPO, `.cache/seedling-survey/through-end/views/step-${STEP}-boot.json`), 'utf8'));
const staging = stagingFromTape(tape);
const levelSource = levelSourceFromAtlas(MODEL_ATLAS);
export const ctx = { staging, levelSource, step, createRunForStaging };
let LAST=null; const makeRun = (persistence) => (LAST = createRunForStaging({ ...staging, persistence }, levelSource));
const goals = step.goals;
const verbose = process.env.V === '1';
try {
  const s = await twoPassSolve({ makeRun, goals, name: `probe-${STEP}`, boot: staging.boot, persistence: staging.persistence,
    log: verbose ? (m) => console.log('LOG', typeof m === 'string' ? m : JSON.stringify(m).slice(0, 400)) : () => {} });
  const run = makeRun(s.persistence);
  const eq = new Map((s.out.equips ?? []).map((e) => [e.t, e.slot]));
  s.out.perTick.forEach((h, t) => { if (eq.has(t)) run.select?.(eq.get(t)); run.step(h); });
  console.log('SOLVED ticks', s.out.perTick.length, 'passes', s.passes.length, 'hits', run.playerHits ?? run.hits, 'level', run.level);
  if (process.env.DUMP) (await import('node:fs')).writeFileSync(process.env.DUMP, JSON.stringify(s.out.perTick));
} catch (e) {
  console.log('REFUSED', e.message);
  globalThis.__pm?.(LAST);
  if (e.considered) console.log(JSON.stringify(e.considered, null, 1).slice(0, 4000));
}
// --- post-mortem: the last fresh run
