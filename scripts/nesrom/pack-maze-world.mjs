#!/usr/bin/env node
/**
 * pack-maze-world.mjs — pack a maze preset as NES ROM data and print what it measures
 * (nes-maze-rom S1; the converter's data half, `frontend/modules/nesRom/`).
 *
 *   node scripts/nesrom/pack-maze-world.mjs <preset dir> [--json]
 *   node scripts/nesrom/pack-maze-world.mjs frontend/presets/procgen_maze/AP_3
 *
 * Prints the manifest summary (game, rom_id, data_version, start, goal), the
 * ids per table, the packed data bytes per table and the mailbox bytes per
 * mailbox spec §5 on the placeholder layout. `--json` prints the same as one
 * JSON object. Writes nothing. A world the v1 engine cannot play is refused by
 * name (room + feature), exit 2.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { packWorld } from '../../frontend/modules/nesRom/packWorld.js';
import { headerCounts, mailboxLayout, PLACEHOLDER_LAYOUT } from '../../frontend/modules/nesRom/apHeader.js';
import { ID_TABLES } from '../../frontend/modules/nesRom/manifest.js';
import { nesArtSources } from './nesArt.mjs';

function usage(code) {
    console.error('usage: node scripts/nesrom/pack-maze-world.mjs <preset dir> [--json]');
    process.exit(code);
}

const args = process.argv.slice(2);
const json = args.includes('--json');
const dirs = args.filter((a) => !a.startsWith('--'));
if (args.includes('--help') || args.includes('-h')) usage(0);
if (dirs.length !== 1) usage(1);

const dir = resolve(dirs[0]);
const rulesFile = readdirSync(dir).find((f) => f.endsWith('_rules.json'));
if (!rulesFile) {
    console.error(`pack-maze-world: no *_rules.json in ${dir}`);
    process.exit(1);
}
const rules = JSON.parse(readFileSync(join(dir, rulesFile), 'utf8'));

let packed;
try {
    packed = packWorld(rules, { art: await nesArtSources(rules) });
} catch (e) {
    console.error(e.message);
    process.exit(2);
}
const { manifest: m, sizes } = packed;
const mailbox = mailboxLayout(headerCounts(m), PLACEHOLDER_LAYOUT);
const ids = Object.fromEntries(ID_TABLES.map((t) => [t, m[t].length]));
const report = {
    preset: dirs[0],
    game: m.game,
    rom_id: m.rom_id,
    data_version: m.data_version,
    start_entrance: m.entrances[m.start_entrance - 1].name,
    goal: m.goal.kind === 'item' ? `item ${m.items[m.goal.item - 1].name}` : m.goal.kind,
    ids,
    data_bytes: sizes,
    mailbox_bytes: { ...mailbox.sizes, total: mailbox.total, layout: PLACEHOLDER_LAYOUT.engine },
};

if (json) {
    console.log(JSON.stringify(report, null, 2));
} else {
    console.log(`${report.preset}: ${report.game}  rom_id ${report.rom_id}  data_version ${report.data_version}`);
    console.log(`  start ${report.start_entrance}   goal ${report.goal}`);
    console.log(`  ids:     ${ID_TABLES.map((t) => `${t} ${ids[t]}`).join(', ')}`);
    console.log(`  data:    ${Object.entries(sizes).map(([k, v]) => `${k} ${v}`).join(', ')} (bytes)`);
    console.log(`  mailbox: ${Object.entries(mailbox.sizes).map(([k, v]) => `${k} ${v}`).join(', ')}, total ${mailbox.total} (bytes, ${PLACEHOLDER_LAYOUT.engine})`);
}
