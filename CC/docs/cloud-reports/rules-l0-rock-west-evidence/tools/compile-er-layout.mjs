#!/usr/bin/env node
/**
 * compile-er-layout — the `seedling_er` preset's OWN staircase layout, compiled in another tree, so two rooms can be compared
 * on ONE layout (evidence tool; writes only --out). A tree's preset is its seed's draw, and the draw moves with the pool.
 *   node compile-er-layout.mjs --root=<repo A> --placements=<out.json>                 dump A's accepted placements (doorway ids)
 *   node compile-er-layout.mjs --root=<repo B> --layout=<that file> --out=<rules.json> [--rename=<old id>=><new id>]...
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const opt = (n) => process.argv.slice(2).filter((a) => a.startsWith(`--${n}=`)).map((a) => a.slice(n.length + 3));
const root = path.resolve(opt('root')[0]);
const imp = (p) => import(pathToFileURL(path.join(root, p)));
const S = await imp('frontend/modules/procgenPipeline/entranceShuffleSteps.js');
if (opt('placements').length) {
    await (await imp('scripts/procgen/registerPipelineSubstrates.js')).loadPipelineSubstrates();
    const { seedlingErState } = await imp('scripts/procgen/make-seedling-er-preset.mjs');
    const { buildEntranceRun } = await imp('frontend/modules/procgenPipeline/presetRun.js');
    const run = buildEntranceRun(seedlingErState());
    const env = await S.runEntranceToStep(S.newEntranceEnvelope(run), 'compile', { hooks: await S.entranceShuffleHooksFor(run.atlasId).load() });
    fs.writeFileSync(opt('placements')[0], JSON.stringify(env.shuffle.placements, null, 1));
    console.log(`${env.shuffle.placements.length} placements (attempt ${env.shuffle.attempt})`);
    process.exit(0);
}
const { staircaseContext } = await imp('scripts/procgen/seedlingErStaircaseRules.js');
const ctx = await staircaseContext();
const renames = new Map(opt('rename').map((r) => r.split('=>')));
const id = (x) => renames.get(x) ?? x;
const placements = JSON.parse(fs.readFileSync(opt('layout')[0], 'utf8')).map((p) => ({ exit: id(p.exit), target: id(p.target) }));
for (const p of placements) for (const x of [p.exit, p.target]) if (!ctx.byId.has(x)) throw new Error(`no doorway ${x}`);
const { atlas, moved } = S.applyPlacements(ctx.atlas, ctx.classification, placements);
const out = ctx.P.compilePlaythroughRules(structuredClone(atlas), { rekey: { moved }, roomsAtlas: ctx.atlas });
fs.writeFileSync(opt('out')[0], JSON.stringify(out.rules));
console.log(`${placements.length} placements, moved ${moved.size}`);
