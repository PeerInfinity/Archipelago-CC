/** @own-argv  node er-production-draws.mjs <repo root> <from> <to>: the production entranceShuffle run per seed: draws taken, or the refusal. */
import path from 'node:path';
const [root, from, to] = process.argv.slice(2);
const at = (p) => import(path.resolve(root, p));
console.log = () => {}; 
const { loadPipelineSubstrates } = await at('scripts/procgen/registerPipelineSubstrates.js');
await loadPipelineSubstrates();
const { prepareRunFromState, runPresetHeadless } = await at('frontend/modules/procgenPipeline/presetRun.js');
const { nodePackIo } = await at('frontend/modules/contentPacks/nodePackIo.js');
const { seedlingErState } = await at('scripts/procgen/make-seedling-er-preset.mjs');
const base = seedlingErState();
for (let seed = Number(from); seed <= Number(to); seed += 1) {
    try {
        const { stats } = await runPresetHeadless(await prepareRunFromState({ ...base, params: { ...base.params, seed } }, { io: nodePackIo() }));
        process.stdout.write(`seed ${seed}: generates, draws ${stats.attempts.draws}\n`);
    } catch (e) { process.stdout.write(`seed ${seed}: REFUSED ${e.message.slice(0, 160)}\n`); }
}
