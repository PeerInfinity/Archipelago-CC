#!/usr/bin/env node
/**
 * MEASURE-ONLY (slice `seedling-fidelity-l54axe`): the spinning axe `spinningaxe@128,432` (rate −2)'s sweep, per tile
 * of L54 rows 22–29: the first update u (1..180) at which `spinningAxe.axeHitsPlayer` hits a player STANDING on the
 * tile (the box of a `new Game` boot there: spawn = tile + (8, 8)), and the blade line per update. The model's own
 * geometry, written for the PNG (`zz-l54axe-draw.py`) next to the GAME's measured ticks (`game-nb-*.json`).
 * Writes `fixtures/l54axe-evidence/sweep-grid.json`. Nothing else.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);
/** ⛔ NOTHING RUNS ON IMPORT (`check-procgen-help.mjs`'s import door). */
if (isEntryPoint(import.meta.url)) await main();

async function main() {
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const { axeHitsPlayer, axeLine, axeCanReach } = await import(join(REPO, 'frontend/modules/seedlingDemo/spinningAxe.js'));
const { playerBoxAt } = await import(join(REPO, 'frontend/modules/seedlingDemo/playerPhysicsV2.js'));
const SEM = await import(join(REPO, 'frontend/modules/flashPanel/seedlingSemantics.js'));
const MAP = JSON.parse(readFileSync(join(REPO, 'frontend/modules/flashPanel/atlases/seedling-map.json'), 'utf8'));
const L = MAP.levels.find((l) => l.level === 54);
const e = L.entities.find((x) => x.type === 'spinningaxe');
const axe = { cx: e.x + 8, cy: e.y + 8, rate: Number(e.attrs.rate) };
const grid = {};
for (const la of L.layers) { if (la.name === 'cliffsides') continue; for (const t of la.tiles ?? []) grid[`${t[0]},${t[1]}`] = t; }
const tiles = [];
for (let ty = 18; ty < 30; ty += 1) for (let tx = 0; tx < 20; tx += 1) {
    const t = grid[`${tx},${ty}`];
    const sem = t ? SEM.tileSemantics(SEM.tileTypeForPlacement(t)) : null;
    const label = sem ? String(sem.label ?? sem.kind ?? 'other').toLowerCase() : 'none';
    const box = playerBoxAt(tx * 16 + 8, ty * 16 + 8);
    let first = null;
    if (axeCanReach(axe, box)) for (let u = 1; u <= 180; u += 1) if (axeHitsPlayer(axe, u, box)) { first = u; break; }
    tiles.push({ tx, ty, label, firstHitUpdate: first });
}
const blades = [];
for (let u = 0; u < 180; u += 1) { const l = axeLine(axe, u); blades.push({ u, x1: l.x1, y1: l.y1 }); }
writeFileSync(join(REPO, 'frontend/modules/seedlingDemo/fixtures/l54axe-evidence/sweep-grid.json'),
    `${JSON.stringify({ axe, src: 'spinningAxe.js axeHitsPlayer / axeLine (the model\'s transcription of SpinningAxe.as:49-76)', tiles, blades })}\n`);
console.log(tiles.filter((t) => t.firstHitUpdate !== null && t.ty >= 25).map((t) => `(${t.tx},${t.ty}) ${t.label} u${t.firstHitUpdate}`).join('\n'));
}
