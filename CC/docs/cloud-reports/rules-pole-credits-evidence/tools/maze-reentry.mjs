#!/usr/bin/env node
// What the MAZE does for the same steps, on its own engine: `node maze-reentry.mjs <maze rules.json> [<label>]`.
// For each pole: from a stance, with the Ghost Spear, strike it; read the events the step reports (what the panel collects),
// then a NEW visit (createState) holding the Spear plus those events; and the button route: a new visit holding the
// event alone. `open` = the engine lets a player beside the DarkTrap's cell walk onto it.
import { readFileSync } from 'node:fs';
const R = process.env.POLES_REPO ? `${process.env.POLES_REPO}/` : new URL('../../../../../', import.meta.url).pathname;
const E = await import(`${R}frontend/modules/mazeRoom/mazeRoomEngine.js`);
const { obstacleEventsOpened } = await import(`${R}frontend/modules/mazeRoom/mazeObstacleEvents.js`);
const doc = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const DELTA = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
const SPEAR = 'Ghost Spear';
for (const [region, sc] of Object.entries(doc.preset_sidecars['1'])) {
    if (!/^level_6[23]/.test(region)) continue;
    const poles = Object.values(sc.playable_payload?.obstacleLib ?? {}).filter((o) => o.kind === 'pole');
    if (!poles.length) continue;
    const world = E.deserializeMazeWorld(sc.playable_payload);
    for (const p of poles) {
        const cells = [...world.obstacles].filter(([, id]) => id === p.id).map(([k]) => k);
        const at = (inv, pos, facing) => ({ ...E.createState(world), player_pos: pos, facing, inventory: new Set(inv) });
        const opens = (state) => cells.map((k) => {
            const [x, y] = k.split(',').map(Number);
            for (const [d, [dx, dy]] of Object.entries(DELTA)) {
                const from = { x: x - dx, y: y - dy };
                if (!E.isFloor(world, from.x, from.y)) continue;
                if (E.step(world, { ...state, player_pos: from, facing: d }, E[`INPUT_${d}`])) return `${k} open`;
            }
            return `${k} shut`;
        }).join(', ');
        const action = Object.keys(p.struck_from).find((a) => a === 'spear') ?? p.struck_by[0];
        const [sx, sy, f] = p.struck_from[action][0].split(',');
        const before = at([SPEAR], { x: +sx, y: +sy }, f);
        const after = E.step(world, before, E.useInput(action));
        const events = after ? obstacleEventsOpened(world, before, after) : null;
        const name = p.event ?? p.opened_by;
        const row = { maze: process.argv[3] ?? '', region, pole: p.name, stance: p.struck_from[action][0], own_event: p.event ?? null, opened_by: p.opened_by ?? null,
            never_struck: opens(at([], { x: 0, y: 0 }, 'N')), struck_this_visit: after ? opens(after) : 'strike refused', events_reported: events,
            after_reentry: opens(at([SPEAR, ...(events ?? [])], { x: 0, y: 0 }, 'N')), after_button_event: opens(at([name], { x: 0, y: 0 }, 'N')) };
        console.log(JSON.stringify(row));
    }
}
