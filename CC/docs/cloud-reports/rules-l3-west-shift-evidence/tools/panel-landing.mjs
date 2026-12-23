#!/usr/bin/env node
/**
 * Where the flash panel puts the player when the APP moves them into L3's west exit (a region move, a replayed queue, a
 * restart: not the game's own door). The panel builds `returnSpawnTable` from the map document the preset names, which is the
 * map WITHOUT the delivered patches (`flashPanelUI._loadReturnSpawns`), and `resolveArrivalSpawn` takes that spot before
 * the payload's own `entrance_spawn`.   node panel-landing.mjs
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', '..');
const imp = (p) => import(join(REPO, 'frontend/modules', p));
const { returnSpawnTable } = await imp('flashPanel/seedlingReturnSpawns.js');
const { resolveArrivalSpawn } = await imp('flashPanel/seedlingRegionBinding.js');
const { mapDocumentPath } = await imp('flashPanel/mapDocumentPath.js');
const { patchedMapDocument } = await imp('seedlingDemo/seedlingSetPatches.js');
const { arrivalStandRefusal } = await imp('seedlingDemo/seedlingModelOracles.js');
const json = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'));
const RAW = json('frontend/modules/flashPanel/atlases/seedling-map.json');
const DELIVERED = patchedMapDocument(RAW);
for (const id of ['seedling_playthrough/AP_1/AP_1', 'seedling_er/AP_1/AP_1', 'seedling_playthrough/AP_14089154938208861744/AP_14089154938208861744']) {
    const rules = json(`frontend/presets/${id}_rules.json`);
    const doc = mapDocumentPath(rules, '1').path;
    for (const [table, map] of [['as the panel builds it', RAW], ['from the delivered rooms', DELIVERED]]) {
        const returns = returnSpawnTable(map);
        const bad = [];
        for (const [region, s] of Object.entries(rules.preset_sidecars['1'])) {
            const world = s.playable_payload;
            for (const e of world.exits ?? []) {
                const at = resolveArrivalSpawn(world, { exit_id: e.exit_id }, returns);
                const room = DELIVERED.levels.find((l) => l.level === world.level);
                const why = at && room ? arrivalStandRefusal(room, at.x, at.y) : null;
                if (region === 'level_3__r4c0') console.log(`${id.split('/')[0]} (${doc}) | ${table} | ${region} by ${e.exit_id} -> (${at.x},${at.y}) ${why ?? 'free'}`);
                if (why) bad.push(`${region}/${e.exit_id} (${at.x},${at.y}) ${why}`);
            }
        }
        console.log(`   ${table}: ${bad.length} arrival(s) of the preset stand in a solid or over a pit: ${bad.join('; ')}`);
    }
}
