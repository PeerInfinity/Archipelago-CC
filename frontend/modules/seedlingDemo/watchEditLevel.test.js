/**
 * ⛓ lab-edit-level-picker (⚖ the maintainer 2026-12-10, f9883018) — the EDIT arm's level box, and the boot panel's walk it
 * shares. The browser half is the in-app row `seedling-js-runtime-lab-edit-level-picker` (`labEditLevelPickerTests.js`).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import {
    atlasBaseTag, discardPrompt, edgeSentence, neighbourLevel, pickLevel, roomDirtyOf, searchWithLevel,
} from './watchEditLevel.js';

const VIEWER = readFileSync(fileURLToPath(new URL('./watchViewer.js', import.meta.url)), 'utf8');
const LEVELS = [0, 1, 2, 5, 10, 116];

/** The arm's live predicate, as a vitest can hold it: the room's edit list. */
const sessionOf = (ops) => ({ ops: () => ops });

describe('the walk SOLVE/MANUAL already had (moved verbatim, behaviour unchanged)', () => {
    it('steps to the neighbour inside the atlas', () => {
        expect(neighbourLevel(LEVELS, 2, 1)).toBe(5);
        expect(neighbourLevel(LEVELS, 5, -1)).toBe(2);
    });
    it('past either end is undefined', () => {
        expect(neighbourLevel(LEVELS, 116, 1)).toBeUndefined();
        expect(neighbourLevel(LEVELS, 0, -1)).toBeUndefined();
    });
    it('a level off the atlas (generated 900) steps to the first (▶) or the last (◀)', () => {
        expect(neighbourLevel(LEVELS, 900, 1)).toBe(0);
        expect(neighbourLevel(LEVELS, 900, -1)).toBe(116);
    });
    it('the edge sentence, byte-exact', () => {
        expect(edgeSentence(LEVELS, 116, 1)).toBe(
            'level 116 is the last level this atlas holds (6 of them), so there is no next one');
        expect(edgeSentence(LEVELS, 0, -1)).toBe(
            'level 0 is the first level this atlas holds (6 of them), so there is no previous one');
    });
    it('stepLevel calls the shared walk and sentence, and no copy of the old body remains', () => {
        const body = VIEWER.slice(VIEWER.indexOf('const stepLevel = async (dir) => {'),
            VIEWER.indexOf('async function setLevel('));
        expect(body).toContain('neighbourLevel(atlasLevels, here, dir)');
        expect(body).toContain("$('bootNote').textContent = edgeSentence(atlasLevels, here, dir)");
        expect(body).not.toContain('atlasLevels[at + dir]');
        expect(VIEWER).toContain("$('bootPrev').onclick = () => stepLevel(-1);");
        expect(VIEWER).toContain("$('bootNext').onclick = () => stepLevel(1);");
    });
});

describe('the EDIT arm opens a level through the same base ?level= uses', () => {
    it('the base is the committed atlas room', () => {
        expect(atlasBaseTag('seedling-vanilla', 7)).toEqual({ kind: 'atlas', set_id: 'seedling-vanilla', level: 7 });
    });
    it('the launch line and the picker both build it with atlasBaseTag', () => {
        expect(VIEWER).toContain(': openBase(atlasBaseTag(vanillaSetId, wantLevel));');
        expect(VIEWER).toContain('if (!openBase(atlasBaseTag(vanillaSetId, level))) return false;');
    });
    it('the URL gets level=M, every other key kept', () => {
        expect(searchWithLevel('?source=edit&level=3&iframeId=f1&hostOrigin=x', 4))
            .toBe('source=edit&level=4&iframeId=f1&hostOrigin=x');
        expect(searchWithLevel('source=edit', 9)).toBe('source=edit&level=9');
    });
});

describe('pickLevel — ⚖ Q2 "Ask first"', () => {
    const run = (over) => {
        const calls = { confirm: vi.fn(() => true), open: vi.fn(() => true), writeUrl: vi.fn() };
        Object.assign(calls, over.calls ?? {});
        const outcome = pickLevel({ here: 3, wanted: 4, dirty: false, ...over, ...calls });
        return { outcome, ...calls };
    };
    it('the confirm text is the maintainer\'s, exactly', () => {
        expect(discardPrompt(3, 4)).toBe('Level 3 has unsaved edits. Discard them and open level 4?');
    });
    it('clean: no confirm, opens M, writes the URL', () => {
        const r = run({ dirty: sessionOf([]).ops().length > 0 });
        expect(r.outcome).toBe('opened');
        expect(r.confirm).not.toHaveBeenCalled();
        expect(r.open).toHaveBeenCalledWith(4);
        expect(r.writeUrl).toHaveBeenCalledWith(4);
    });
    it('dirty + Cancel: keeps N — nothing opens, the URL is not written', () => {
        const r = run({ dirty: sessionOf([{ op: 'paint' }]).ops().length > 0, calls: { confirm: vi.fn(() => false) } });
        expect(r.outcome).toBe('kept');
        expect(r.confirm).toHaveBeenCalledWith('Level 3 has unsaved edits. Discard them and open level 4?');
        expect(r.open).not.toHaveBeenCalled();
        expect(r.writeUrl).not.toHaveBeenCalled();
    });
    it('dirty + OK: opens M and writes the URL', () => {
        const r = run({ dirty: true });
        expect(r.outcome).toBe('opened');
        expect(r.confirm).toHaveBeenCalledTimes(1);
        expect(r.open).toHaveBeenCalledWith(4);
        expect(r.writeUrl).toHaveBeenCalledWith(4);
    });
    it('a refused open writes no URL', () => {
        const r = run({ calls: { open: vi.fn(() => false) } });
        expect(r.outcome).toBe('refused');
        expect(r.writeUrl).not.toHaveBeenCalled();
    });
    it('the level already open is not a change (no confirm even when dirty)', () => {
        const r = run({ wanted: 3, dirty: true });
        expect(r.outcome).toBe('same');
        expect(r.confirm).not.toHaveBeenCalled();
        expect(r.open).not.toHaveBeenCalled();
    });
});

describe('roomDirtyOf — ⚖ 594d8e4c "No, unless edited since"', () => {
    const a = { op: 'paint', x: 1, y: 2, tile: 3 };
    const b = { op: 'paint', x: 4, y: 5, tile: 6 };
    it('a room opened and not changed is clean', () => {
        expect(roomDirtyOf([], [])).toBe(false);
    });
    it('an edit since the open is dirty', () => {
        expect(roomDirtyOf([a], [])).toBe(true);
    });
    it('download → switch: the list at the download is clean', () => {
        expect(roomDirtyOf([a], [a])).toBe(false);
    });
    it('download → edit → switch: dirty', () => {
        expect(roomDirtyOf([a, b], [a])).toBe(true);
    });
    it('download → edit → undo back to the downloaded list: clean (compared by value, so a re-made op counts)', () => {
        expect(roomDirtyOf([a], [a])).toBe(false);
        expect(roomDirtyOf([{ ...a }], [a])).toBe(false);
    });
    it('undo BELOW the downloaded list is dirty (the room differs from what was downloaded)', () => {
        expect(roomDirtyOf([], [a])).toBe(true);
    });
    it('both room downloads mark the list, the open resets it, and the box asks through roomDirty', () => {
        expect(VIEWER.match(/markRoomKept\(\);/g)?.length).toBe(2);
        // ⛓ a level from GENERATE: its payload keeps nothing (EDIT refuses it), and the edits it came with count until the OEL holds them
        expect(VIEWER.match(/if \(baseTag\?\.kind !== 'generate'\) markRoomKept\(\);/g)?.length).toBe(1);
        expect(VIEWER).toContain('const roomDirty = () => (session ? unkeptBase || roomDirtyOf(session.ops(), keptOps) : false);');
        expect(VIEWER).toContain('        keptOps = [];\n        unkeptBase = false;\n        syncLevelBox();');
        expect(VIEWER).toContain('            dirty: roomDirty(),');
    });
});
