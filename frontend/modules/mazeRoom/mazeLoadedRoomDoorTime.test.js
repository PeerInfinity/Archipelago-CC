/**
 * mazeLoadedRoomDoor — which rooms' rules the door works out at a save (S5 maze-panel-edit-in-lab). A Seedling level's
 * room is view-only and saved as it was, so working its rules out only cost time (a press took up to 52 s). The bytes are
 * the same either way, so the calls are counted: `mazeRegionRoundTrip` is frozen, hence the mocked module and this file.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => ({ save: 0, savePayload: 0 }));
vi.mock('./mazeRegionRoundTrip.js', async (importOriginal) => {
    const real = await importOriginal();
    const counted = (name) => (...args) => { calls[name] += 1; return real.mazeRegionRoundTrip[name](...args); };
    const mazeRegionRoundTrip = { ...real.mazeRegionRoundTrip, save: counted('save'), savePayload: counted('savePayload') };
    return { ...real, mazeRegionRoundTrip, default: mazeRegionRoundTrip };
});
await import('./mazeRoomLibrary.js');
const { labRoundTrip, roomBaseline } = await import('./mazeLoadedRoomDoor.js');

const roomsOf = (rel) => JSON.parse(readFileSync(new URL(`../../presets/${rel}`, import.meta.url), 'utf8')).preset_sidecars['1'];
beforeEach(() => Object.assign(calls, { save: 0, savePayload: 0 }));

it.each([
    ['a Seedling level\'s room: its payload alone', 'seedling_playthrough_maze/AP_1/AP_1_rules.json', 'level_6', { save: 0, savePayload: 2 }],
    ['⛔ a room a person can edit: the full save, as before', 'procgen_maze/AP_1/AP_1_rules.json', null, { save: 2, savePayload: 0 }],
])('%s', (_what, rel, pick, want) => {
    const rooms = roomsOf(rel);
    const region = pick ?? Object.keys(rooms)[0];
    const payload = rooms[region].playable_payload;
    expect(roomBaseline(region, payload)).toEqual({ ok: true });
    expect(JSON.stringify(labRoundTrip(region, payload))).toBe(JSON.stringify(payload));
    expect(calls).toEqual(want);
});
