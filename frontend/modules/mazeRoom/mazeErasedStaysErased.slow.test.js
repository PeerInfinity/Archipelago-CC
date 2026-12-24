/**
 * ERASED STAYS ERASED, over every committed maze room (⚖ the maintainer 2026-12-24): an unedited visit loses nothing, by
 * either way into the lab. ⛔ Red when a field is handed to the lab and its close doesn't write it: `restamp` would then
 * take it for erased. The answer names the room and the field.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { EDIT_DOORS, lostUnedited } from './mazeEditDoors.fixture.js';

const PRESETS = fileURLToPath(new URL('../../presets/', import.meta.url));
const rooms = readdirSync(PRESETS, { recursive: true }).filter((f) => f.endsWith('_rules.json')).sort().flatMap((f) => {
    const text = readFileSync(`${PRESETS}${f}`, 'utf8');
    if (!text.includes('"maze"')) return [];
    return Object.entries(JSON.parse(text).preset_sidecars ?? {}).flatMap(([player, side]) => Object.entries(side ?? {})
        .filter(([, e]) => e?.substrate === 'maze' && e.playable_payload)
        .map(([id, e]) => [`${basename(f)} p${player} ${id}`, id, e.playable_payload]));
});

describe('every committed maze room, opened and closed without an edit', () => {
    it.each(Object.keys(EDIT_DOORS))('%s', { timeout: 300_000 }, (door) => {
        expect(rooms.length).toBeGreaterThan(0);
        expect(rooms.flatMap(([name, id, payload]) => lostUnedited(id, payload, door).map((lost) => `${name}: ${lost}`))).toEqual([]);
    });
});
