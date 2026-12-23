#!/usr/bin/env node
/**
 * Every exit's landing, for every preset with a `region_atlas`, on both runtimes: from the RAW map (the base's answer), from
 * the patched map, and from the level set the panel's OWN load delivers (`loadSeedlingRandomizer`; null = nothing delivered,
 * the game runs its built-in map).   node landings.mjs [--list]
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const imp = (p) => import(join(REPO, 'frontend/modules', p));
const json = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const { returnSpawnTable } = await imp('flashPanel/seedlingReturnSpawns.js');
const { resolveArrivalSpawn } = await imp('flashPanel/seedlingRegionBinding.js');
const { loadSeedlingRandomizer } = await imp('flashPanel/seedlingRandomizerWiring.js');
const { patchedMapDocument } = await imp('seedlingDemo/seedlingSetPatches.js');
const { mapDocumentPath } = await imp('flashPanel/mapDocumentPath.js');
const MANIFEST = json('frontend/modules/flashPanel/wasm/builds.json');
const CONFIG = json('frontend/modules/flashPanel/games/seedling.json');
const P = 'frontend/presets';
const same = (a, b) => a?.x === b?.x && a?.y === b?.y && a?.level === b?.level;
const at = (s) => (s ? `(${s.x},${s.y})` : 'none');
for (const g of readdirSync(join(REPO, P)).sort()) for (const s of existsSync(join(REPO, P, g)) && !g.includes('.') ? readdirSync(join(REPO, P, g)).sort() : []) {
    const f = `${P}/${g}/${s}/${s}_rules.json`;
    if (!existsSync(join(REPO, f))) continue;
    const text = readFileSync(join(REPO, f), 'utf8');
    if (!text.includes('"region_atlas"')) continue;
    const rules = JSON.parse(text);
    for (const slot of Object.keys(rules.region_atlas ?? {})) {
        const raw = json(`frontend/${mapDocumentPath(rules, slot).path}`);
        const locations = new Map(Object.values(rules.regions[slot]).flatMap((r) => (r.locations ?? []).map((l) => [l.name, l])));
        for (const transport of ['js', 'wasm']) {
            const flashPanel = rules.flash_panel?.[slot] ?? null;
            const r = flashPanel ? await loadSeedlingRandomizer({ flashPanel, manifest: MANIFEST, transport, rawRules: rules, locations, playerId: slot,
                gameConfig: CONFIG, baseUrl: pathToFileURL(join(REPO, 'frontend/')).href,
                fetchJson: async (u) => JSON.parse(readFileSync(fileURLToPath(u), 'utf8')), importModule: (u) => import(u) }) : { set: null, why: 'no flash_panel' };
            const played = r.set ? { tile_size: raw.tile_size, levels: r.set.rooms.map((x) => ({ ...x.source.record, level: x.id })) } : raw;
            const T = { raw: returnSpawnTable(raw), patched: returnSpawnTable(patchedMapDocument(raw)), played: returnSpawnTable(played) };
            let n = 0; const d = { patched: [], played: [] };
            for (const [region, side] of Object.entries(rules.preset_sidecars[slot])) {
                const w = side.playable_payload;
                if (side.substrate !== 'flash_seedling' && side.substrate_id !== 'flash_seedling' && !Number.isInteger(w?.level)) continue;
                for (const e of w?.exits ?? []) {
                    n += 1;
                    const a = Object.fromEntries(Object.entries(T).map(([k, t]) => [k, resolveArrivalSpawn(w, { exit_id: e.exit_id }, t)]));
                    for (const k of ['patched', 'played']) if (!same(a.raw, a[k])) d[k].push(`${region}/${e.exit_id} ${at(a.raw)}->${at(a[k])}`);
                }
            }
            console.log(`${g}/${s} slot ${slot} ${transport}: arm ${r.arm ?? r.eligibility?.arm ?? 'none'} · ${r.set ? `DELIVERS ${r.set.rooms.length} rooms` : 'delivers nothing (built-in map)'} · ${n} exits`
                + `\n    patched map: ${d.patched.length} change(s) ${d.patched.join('; ')}\n    played rooms: ${d.played.length} change(s) ${d.played.join('; ')}${r.set ? '' : `\n    why: ${String(r.why).slice(0, 200)}`}`);
        }
    }
}
