import { gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { SAMPLE_ENEMY, sampleRecording } from '../../../scripts/procgen/seedlingSolveRecordingSample.js';
import { NotARecording, blockers, compareRecordings, parseRecording, recordingText, repeats, timeBySteps, unpackTrack } from './solveRecordingModel.js';

const rec = parseRecording(sampleRecording());
const node = (id) => rec.byId.get(id);

describe('reading a solve recording', () => {
    it('reads gzip and plain text alike, and says so when a gzip file is cut short', async () => {
        const gz = gzipSync(sampleRecording());
        expect(await recordingText(gz)).toBe(sampleRecording());
        expect(await recordingText(Buffer.from(sampleRecording()))).toBe(sampleRecording());
        await expect(recordingText(gz.subarray(0, 60))).rejects.toThrow(NotARecording);
    });
    it('refuses a file that is not a recording, another version, and an incomplete one, each in plain words', () => {
        expect(() => parseRecording('{"name":"x"}')).toThrow(/not a Seedling solve recording/);
        expect(() => parseRecording('')).toThrow(/not a Seedling solve recording/);
        expect(() => parseRecording(sampleRecording({ v: 99 }))).toThrow(/format 99/);
        expect(() => parseRecording(sampleRecording().split('\n').slice(0, -2).join('\n'))).toThrow(/incomplete/);
        expect(() => parseRecording(sampleRecording().replace('{"k":"path","id":0', '{"k":'))).toThrow(/damaged at line 2/);
    });
    it('builds the tree, and takes an option named twice by its climb as one attempt', () => {
        expect(rec.roots.map((r) => r.label)).toEqual(['First ask']);
        expect(node(9).label).toBe('Kill an enemy: bob@1,1');
        expect(node(10).depth).toBe(node(9).depth + 1);
        expect(node(8)).toMatchObject({ why: 'too far', whyKind: 'bound' });
        expect(node(11).echo).toBe(true);
    });
    it('unpacks positions, and repeats the one position of a body that never moved', () => {
        expect(unpackTrack([80, 80, 20, 0], 2)).toEqual([8, 8, 10, 8]);
        expect(unpackTrack([80, 80], 3)).toEqual([8, 8, 8, 8, 8, 8]);
    });
    it('counts every ms once', () => {
        expect(timeBySteps(rec).reduce((a, r) => a + r.ms, 0)).toBeCloseTo(rec.roots[0].d, 6);
        expect(timeBySteps(rec)[0]).toMatchObject({ label: 'Search every movement', ms: 100, units: 3 });
        expect(timeBySteps(rec).reduce((a, r) => a + r.units, 0)).toBe(rec.roots[0].w);
    });
    it('finds the repeated route, and not one asked at another tick', () => {
        expect(rec.previews.map((p) => p.repeat)).toEqual([false, true, false, false, false]);
        expect(repeats(rec).previews).toMatchObject({ count: 1, of: 5, ms: 20 });
    });
    it('names the enemy that ended a route, and how each dash ended', () => {
        expect(blockers(rec)[0]).toMatchObject({ id: SAMPLE_ENEMY, routes: 3, unsure: 1 });
        expect(rec.previews.map((p) => p.verdict)).toEqual(['danger', 'danger', 'arrive', 'ok', 'danger']);
        expect(rec.previews[4].endIndex).toBe(1);
    });
    it('gives a try that names its preview that one\'s ending, whatever its place in the list', () => {
        const text = sampleRecording().replace(`[0,"D","accepted",3,null],[1,"D","danger",null,"hit at tick 8"]`,
            `[0,"D","late-at-corner",null,"late",2],[1,"D","accepted",3,null,1]`);
        expect(text).not.toBe(sampleRecording());
        expect(parseRecording(text).previews.map((p) => p.verdict).slice(-2)).toEqual(['ok', 'slow']);
    });
    it('compares two recordings step by step', () => {
        expect(compareRecordings(rec, rec).every((r) => r.a.ms === r.b.ms)).toBe(true);
    });
});

describe('the viewer page', () => {
    const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    const viewer = read('./solveRecordingViewer.js'); const html = read('./solveRecording.html');
    it('never turns file text into markup', () => {
        expect(viewer).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|DOMParser|createContextualFragment|\beval\b|new Function/);
    });
    it('has every element its script asks for', () => {
        const ids = [...viewer.matchAll(/\$\('([\w-]+)'\)/g)].map((m) => m[1]);
        expect(ids.length).toBeGreaterThan(20);
        expect(ids.filter((id) => !html.includes(`id="${id}"`))).toEqual([]);
    });
});
