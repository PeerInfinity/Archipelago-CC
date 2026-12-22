#!/usr/bin/env node
/** delivered-l16 — load every committed Seedling preset through the page's own loader (node) and print its arm and the L16 / L17 it delivers. */
import { readFileSync, globSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const json = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
const { loadSeedlingRandomizer } = await import(join(ROOT, 'frontend/modules/flashPanel/seedlingRandomizerWiring.js'));
for (const f of globSync('frontend/presets/seedling*/AP_*/*_rules.json', { cwd: ROOT }).sort()) {
    const rules = json(f);
    const fp = rules.flash_panel?.['1'];
    const name = f.split('/').slice(2, 4).join('/');
    if (!fp) { console.log(`${name}: no game panel (maze tiles only)`); continue; }
    const locations = new Map(Object.entries(rules.regions['1']).flatMap(([region, r]) => (r.locations ?? []).map((l) => [l.name, { ...l, region }])));
    const r = await loadSeedlingRandomizer({ flashPanel: fp, manifest: json('frontend/modules/flashPanel/wasm/builds.json'), rawRules: rules,
        locations, playerId: '1', gameConfig: json('frontend/modules/flashPanel/games/seedling.json'), baseUrl: pathToFileURL(join(ROOT, 'frontend/')).href,
        fetchJson: async (u) => JSON.parse(readFileSync(fileURLToPath(u), 'utf8')), importModule: (u) => import(u), log: () => {} });
    const ent = (lv, t) => r.set?.rooms?.find((x) => x.id === lv)?.source?.record?.entities?.filter((e) => e.type === t).map((e) => `${e.x},${e.y}->${e.attrs?.playerx},${e.attrs?.playery}`);
    console.log(`${name}: ${r.verdict}, arm ${r.arm ?? r.eligibility?.arm}, set ${r.set?.set_id ?? 'none (built-in map)'}; L16 stairsdown ${ent(16, 'stairsdown')}; L17 stairsup ${ent(17, 'stairsup')}`);
}
