/**
 * seedling-probe-batteries.json — every battery is runnable as committed:
 * every probe exists, every arg parses and is a flag the probe itself parses,
 * no duplicate job ids (slice seedling-probe-battery).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { knownFlagsOf, unknownArgsOf } from './argvStrict.js';
import { maskComments } from './maskComments.js';
import {
    JOB_FLAG_VALUES, PROBE_NAME_RE, batteryMatrix, batteryProblems, jobArgsFor, parseArgs, readBatteries,
} from './seedlingProbeBatteries.js';

const HERE = dirname(fileURLToPath(import.meta.url));

describe('the committed batteries', () => {
    const batteries = readBatteries();
    it('there is a standard battery', () => expect(Object.keys(batteries)).toContain('standard'));
    for (const name of Object.keys(batteries)) {
        it(`${name}: no refusals`, () => expect(batteryProblems(name, batteries[name])).toEqual([]));
    }
    it('standard is the brief\'s list, each probe with its own args', () => {
        expect(batteryMatrix('standard').map((e) => `${e.probe} ${e.args}`.trim())).toEqual([
            'probe-seedling-wasm-logical-links.mjs --only=B,R',
            'probe-seedling-wasm-vanilla-map.mjs',
            'probe-seedling-wasm-arrival-composites.mjs',
            'probe-seedling-wasm-midroom-replan.mjs --only=D',
            'probe-seedling-restart-route.mjs --only=W,J',
            'probe-seedling-restart-warp.mjs --only=W,J',
            'probe-seedling-wasm-adopt.mjs',
            'probe-seedling-obstacle-events.mjs --only=W,J',
            'probe-seedling-wasm-generated-playback.mjs',
            'probe-seedling-loop-restart.mjs',
            'probe-seedling-seal-delivery.mjs',
            'probe-seedling-r5-spinner.mjs --check',
        ]);
    });
    it('long is logical-links B alone, on a budget past standard\'s 900 s (§5.128)', () => {
        expect(batteryMatrix('long').map((e) => `${e.probe} ${e.args}`.trim())).toEqual([
            'probe-seedling-wasm-logical-links.mjs --only=B --budget-s=1200',
        ]);
    });
});

describe('the validator refuses', () => {
    const p = (entries) => batteryProblems('t', entries);
    it('a probe that does not exist', () => expect(p([{ probe: 'probe-seedling-nope.mjs', args: '' }])[0]).toMatch(/does not exist/));
    it('a name that is not a probe', () => expect(p([{ probe: '../x.mjs' }])[0]).toMatch(/not a probe-seedling/));
    it('a flag the probe does not parse', () => expect(p([{ probe: 'probe-seedling-restart-warp.mjs', args: '--onyl=W' }])[0])
        .toMatch(/--onyl is not a flag the probe parses/));
    it('--host (the job sets it)', () => expect(p([{ probe: 'probe-seedling-restart-warp.mjs', args: '--host=http://x' }])[0])
        .toMatch(/--host is set by the job/));
    it('shell metacharacters', () => expect(parseArgs('--only=W;rm').problems).toHaveLength(1));
    it('a duplicate id', () => expect(p([{ probe: 'probe-seedling-restart-warp.mjs' }, { probe: 'probe-seedling-restart-warp.mjs', args: '--only=J' }])[0])
        .toMatch(/duplicate id/));
    it('…unless the duplicate names itself', () => expect(p([{ probe: 'probe-seedling-restart-warp.mjs' },
        { probe: 'probe-seedling-restart-warp.mjs', args: '--only=J', id: 'restart-warp-J' }])).toEqual([]));
    it('an unknown key', () => expect(p([{ probe: 'probe-seedling-restart-warp.mjs', arg: '--only=J' }])[0]).toMatch(/unknown key/));
    it('an unknown battery, by name', () => expect(() => batteryMatrix('nope')).toThrow(/no battery "nope"/));
});

describe('the flags the job adds, for every probe on disk', () => {
    const probes = readdirSync(HERE).filter((f) => PROBE_NAME_RE.test(f)).map((name) => {
        const text = readFileSync(join(HERE, name), 'utf8');
        return { name, text, added: jobArgsFor(name) };
    });
    it('no probe is given a flag it would refuse (the refuser\'s own rule, argvStrict)', () => {
        expect(probes.length).toBeGreaterThan(0);
        expect(probes.filter((p) => p.added.length && unknownArgsOf(p.added, knownFlagsOf(join(HERE, p.name), p.text)).length)
            .map((p) => `${p.name} ${p.added.join(' ')}`)).toEqual([]);
    });
    it('a probe whose code names the host flag is given it, with the job\'s server', () => {
        /* Not the scanner `jobArgsFor` asks: the flag spelled as a literal, in code. */
        const names = probes.filter((p) => /['"`](?:--host(?:=|['"`])|host['"`]\s*[,)])/.test(maskComments(p.text)));
        expect(names.length).toBeGreaterThan(0);
        expect(names.filter((p) => !p.added.includes(`--host=${JOB_FLAG_VALUES.host}`)).map((p) => p.name)).toEqual([]);
    });
    it('both kinds exist: some probes get a flag and some get none', () => {
        expect(new Set(probes.map((p) => p.added.length > 0)).size).toBe(2);
    });
    it('refuses a name that is not a probe, and a probe that is not there', () => {
        expect(() => jobArgsFor('../x.mjs')).toThrow(/not a probe-seedling/);
        expect(() => jobArgsFor('probe-seedling-nope.mjs')).toThrow(/does not exist/);
        expect(() => jobArgsFor(undefined)).toThrow(/not a probe-seedling/);
    });
});
