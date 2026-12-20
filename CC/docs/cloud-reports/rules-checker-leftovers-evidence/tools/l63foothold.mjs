#!/usr/bin/env node
/**
 * rules-checker-leftovers Q3: the ONE problem row, level_63__r6c9 → level_63__r0c1 holding [Ghost Spear, L63 flag 7].
 * 1. Derive the L63 level world's pairs (the certifier's own `deriveLevelWorldLogic`) and print the r6c9 → r0c1 pair: its
 *    minimal sets and each witness, replayed on the real `step` from r6c9's fresh arrival — the cell it ends on, the
 *    member that owns that cell, and where the spear block stands.
 * 2. From each witness's END STATE (same inventory, block where it was left), breadth-first over the real `step`: which
 *    r0c1 cells the player can still reach, and whether r0c1's exits, its location cell or its entrance are among them.
 * 3. The same search from r6c9's fresh arrival holding [Ghost Spear, L63 flag 7, L63 flag 1] (what the AP rule asks).
 * Run: node CC/docs/cloud-reports/rules-checker-leftovers-evidence/tools/l63foothold.mjs --rules=<whole-game-rules.json>
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '../../../../..');
const T = (p) => resolve(REPO, p);
const imp = (p) => import(pathToFileURL(T(p)).href);
const arg = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d;
const E = await imp('frontend/modules/mazeRoom/mazeRoomEngine.js');
const L = await imp('frontend/modules/mazeRoom/tileSpike/deriveLevelWorldLogic.js');
const D = await imp('frontend/modules/mazeRoom/tileSpike/deriveTileLogic.js');
const RULES = JSON.parse(readFileSync(arg('rules'), 'utf8'));
const HELPERS = JSON.parse(readFileSync(T('frontend/modules/mazeRoom/tileSpike/maze_tiles.helpers.json'), 'utf8'));
const SC = RULES.preset_sidecars['1'];
const world = E.deserializeMazeWorld(SC.level_63__r0c1.playable_payload);
const owner = (x, y) => E.sharedWorldOwnerAt ? E.sharedWorldOwnerAt(world, x, y) : null;
const ownerOf = (x, y) => {
    const sw = world.sharedWorld;
    const ch = sw.rows?.[y]?.[x];
    return ch && ch !== '.' ? sw.regions['ABCDEFGHIJKLMNOPQRSTUVWXYZ'.indexOf(ch)] : null;
};
const own = (x, y) => owner(x, y) ?? ownerOf(x, y);

const out = L.deriveLevelWorldLogic(world, HELPERS, { native: true, fromOnly: 'level_63__r6c9' });
const pair = out.pairs.find((p) => p.from === 'level_63__r6c9' && p.to === 'level_63__r0c1');
console.log(`PAIR level_63__r6c9 → level_63__r0c1  minimal ${JSON.stringify(pair.minimal)}`);
const fmtBlocks = (s) => JSON.stringify(s.blocks ?? null);
const entered = L.enteredAt(world, 'level_63__r6c9');
console.log(`r6c9 fresh arrival ${JSON.stringify(entered.entrance)}; r0c1 entrance ${JSON.stringify(world.sharedWorld.entrances.level_63__r0c1)}`);

const key = (s) => `${s.player_pos.x},${s.player_pos.y}|${JSON.stringify(s.blocks)}|${JSON.stringify(s.broken ?? [])}|${s.facing ?? ''}`;
const INPUTS = ['N', 'E', 'S', 'W', 'TURN_N', 'TURN_E', 'TURN_S', 'TURN_W', ...Object.keys(world.actionLib ?? {}).map((a) => `USE:${a}`)]; // the witness plans' own vocabulary
function flood(w, s0, cap = 200000) {
    const seen = new Set([key(s0)]);
    const cells = new Map();
    const q = [s0];
    while (q.length && seen.size < cap) {
        const s = q.shift();
        cells.set(`${s.player_pos.x},${s.player_pos.y}`, true);
        for (const input of INPUTS) {
            let n;
            try { n = E.step(w, s, input); } catch { continue; }
            if (!n || n.dead) continue;
            const k = key(n);
            if (!seen.has(k)) { seen.add(k); q.push(n); }
        }
    }
    return [...cells.keys()];
}
const r0c1 = (cells) => cells.filter((c) => { const [x, y] = c.split(',').map(Number); return own(x, y) === 'level_63__r0c1'; });
const r0Exits = [...world.exits.values()].filter((e) => e.exitName?.startsWith('level_63__r0c1')).map((e) => `${e.x},${e.y}`);
const report = (label, cells) => {
    const mine = r0c1(cells);
    const ent = world.sharedWorld.entrances.level_63__r0c1;
    console.log(`  ${label}: ${mine.length} r0c1 cell(s) [${mine.sort().join(' ')}]; r0c1 entrance ${ent.x},${ent.y} ${cells.includes(`${ent.x},${ent.y}`) ? 'REACHED' : 'not reached'}; `
        + `r0c1 exit cells reached: [${r0Exits.filter((c) => cells.includes(c)).join(' ') || 'none'}]; the L62 press cell 2,4 ${cells.includes('2,4') ? 'REACHED' : 'not reached'}`);
};
const w0 = { ...entered, items: new Map() };
for (const wit of pair.witnesses) {
    let s = E.createState(w0);
    s.inventory = D.inventoryOf(wit.inventory);
    for (const input of wit.plan) s = E.step(w0, s, input);
    console.log(`WITNESS [${D.formatPoint(wit.inventory)}] plan ${wit.plan.join(',')}`);
    console.log(`  ends on ${s.player_pos.x},${s.player_pos.y} (owner ${own(s.player_pos.x, s.player_pos.y)}), blocks ${fmtBlocks(s)}, witness cell ${wit.cell}`);
    report('from that end state', flood(w0, s));
}
for (const inv of [['Ghost Spear', 'L63 flag 7: lightpole@112,272 cleared'], ['Ghost Spear', 'L63 flag 7: lightpole@112,272 cleared', 'L63 flag 1: lightpole@64,88 cleared']]) {
    const s = E.createState(w0);
    s.inventory = D.inventoryOf(inv);
    console.log(`FRESH r6c9 arrival holding [${inv.join(', ')}]`);
    report('every state', flood(w0, s));
}
