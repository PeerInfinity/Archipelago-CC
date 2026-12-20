#!/usr/bin/env node
/**
 * rules-checker-fixes: the WALK-IN witness of one certifier row (F3) — from a sibling root's arrival, the minimal inventories
 * with which the maze world reaches a target of another member, and for each the cell the witness ends on, its owner, and
 * the cells the plan walks through, by owner. Also the AP side: the member's own rule and the in-world AP exits between them.
 * Run: node CC/docs/cloud-reports/rules-checker-fixes-evidence/tools/walkinwitness.mjs --rules=<whole-game-rules.json>
 *        --member=level_25__r7c6 --via=level_25__r2c7 --target='L25 flag 0: chest@96,96 cleared'
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const T = (p) => pathToFileURL(resolve(REPO, p)).href;
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const { deserializeMazeWorld, sharedWorldOwnerAt, createState, step } = await import(T('frontend/modules/mazeRoom/mazeRoomEngine.js'));
const { deriveEntryLogic, enteredAt } = await import(T('frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.js'));
const { ruleFromMinimalSets, inventoryOf } = await import(T('frontend/modules/mazeRoom/tileSpike/deriveTileLogic.js'));
const HELPERS = JSON.parse(readFileSync(resolve(REPO, 'frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const RULES = JSON.parse(readFileSync(arg('rules'), 'utf8'));
const member = arg('member');
const via = arg('via');
const target = arg('target');
const SC = RULES.preset_sidecars['1'];
const own = SC[member];
const carrier = own.playable_payload ? own : Object.values(SC).find((s) => s.playable_payload && s.shared_world === own.shared_world);
const world = deserializeMazeWorld(carrier.playable_payload);
const R = RULES.regions['1'];
const fmt = (r) => JSON.stringify(r);
console.log(`WORLD ${carrier.playable_payload.atlas_region}: members ${world.sharedWorld.regions.join(' ')}`);
console.log(`  entrances ${fmt(world.sharedWorld.entrances)}`);
const loc = (R[member].locations ?? []).find((l) => l.name === target);
const ex = R[member].exits.filter((e) => e.connected_region === target);
console.log(`AP ${member} ${loc ? `@ ${target}: ${fmt(loc.access_rule ?? { rule: 'True_' })}` : `→ ${target}: ${ex.map((e) => fmt(e.access_rule)).join(' | ')}`}`);
for (const m of world.sharedWorld.regions) {
    for (const e of R[m].exits.filter((x) => world.sharedWorld.regions.includes(x.connected_region))) console.log(`  AP in-world ${m} → ${e.connected_region}: ${fmt(e.access_rule ?? { rule: 'True_' })}`);
}
const out = deriveEntryLogic(world, member, HELPERS, { native: true, arriveFrom: via });
const t = out.targets.find((x) => x.locationName === target || x.exitName === target
    || (R[member].exits.find((e) => e.name === x.exitName)?.connected_region === target));
if (!t) { console.log('no such target'); process.exit(1); }
console.log(`MAZE from ${via}'s arrival ${fmt(world.sharedWorld.entrances[via])} to ${t.kind} at (${t.x},${t.y}) owned by ${sharedWorldOwnerAt(world, t.x, t.y) ?? '-'}${t.side ? ` side ${t.side}` : ''}: ${fmt(ruleFromMinimalSets(t.minimal))}`);
const entered = enteredAt(world, via);
for (const w of t.witnesses) {
    let s = createState({ ...entered, items: new Map() });
    s.inventory = inventoryOf(w.inventory);
    const walked = [];
    for (const input of w.plan) {
        s = step({ ...entered, items: new Map() }, s, input);
        const c = `${s.player_pos.x},${s.player_pos.y}`;
        if (walked.at(-1)?.cell !== c) walked.push({ cell: c, owner: sharedWorldOwnerAt(world, s.player_pos.x, s.player_pos.y) });
    }
    const owners = [...new Set(walked.map((x) => x.owner))];
    console.log(`  witness [${w.inventory.join(', ')}] ends ${w.cell} (owner ${w.cell ? sharedWorldOwnerAt(world, ...w.cell.split(',').map(Number)) : '-'}); ${w.plan.length} inputs; owners walked: ${owners.join(' > ')}`);
    console.log(`    last cells: ${walked.slice(-6).map((x) => `${x.cell}[${(x.owner ?? '-').split('__')[1] ?? '-'}]`).join(' ')}; plan tail: ${w.plan.slice(-4).join(',')}`);
}
