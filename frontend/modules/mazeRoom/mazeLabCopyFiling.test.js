/**
 * ⛓ lab-maze-export-worker — F2's editable copy is filed through a library worker of its own (`mazeLabCopyFiling.js`,
 * lab-18 option (a)): the worker protocol, no silent in-process fallback on a page with workers, and the in-process
 * engine only where there is no `Worker` at all. The real filing (byte-identical copy, null lineage, won't-play draft,
 * two presses = two lineages, the exact status line) is the in-app copy row's (`labMazeLibraryTests.js`).
 */
import { describe, expect, it } from 'vitest';

import { serveLibraryWorker } from '../seedlingDemo/labLibraryEngine.js';
import { fileCopyAsNewLineage } from './mazeLabCopyFiling.js';

/** A fake module worker running `serveLibraryWorker` over a fake engine, answering on later tasks. */
function workerOver(engineOf, { breakOn = null } = {}) {
    const made = [];
    class W {
        constructor(url, opts) {
            this.url = String(url);
            this.opts = opts;
            this.dead = false;
            const scope = { postMessage: (m) => setTimeout(() => { if (!this.dead) this.onmessage?.({ data: m }); }, 0) };
            serveLibraryWorker(engineOf, scope);
            this.scope = scope;
            made.push(this);
        }
        postMessage(m) {
            if (breakOn && m.type === breakOn) {
                setTimeout(() => this.onerror?.({ message: 'boom', preventDefault() {} }), 0);
                return;
            }
            setTimeout(() => { if (!this.dead) this.scope.onmessage({ data: structuredClone(m) }); }, 0);
        }
        terminate() { this.dead = true; }
    }
    return { W, made };
}

const fakeEngine = (log) => (opts) => ({
    async start(m) { log.push(['start', opts.dbName, m.lineageId, m.parent]); },
    async save(m) {
        log.push(['save', m.kind, m.savedBecause, JSON.stringify(m.record)]);
        return { status: 'saved', lineage_id: 'L-new', entry_id: 'E1', draft: true, wontPlay: { why: 'interior exits' } };
    },
    close() { log.push(['close']); },
});

const base = (extra) => ({
    record: { library: { name: 'level_4 (editable copy)' }, overlay: {} }, dbName: 'db-page', schemas: {},
    source: { page: 'mazeRoom/lab.html', tab_id: 't' }, workerUrl: () => 'mazeLibraryWorker.js',
    engine: async () => { throw new Error('the in-process engine must not load on a page with workers'); }, ...extra,
});

describe('⛓ F2 copy filing (lab-maze-export-worker)', () => {
    it('files through a short-lived library worker: init, start on a NULL lineage, one version save, then terminate', async () => {
        const log = [];
        const { W, made } = workerOver(fakeEngine(log));
        const answer = await fileCopyAsNewLineage(base({ WorkerCtor: W }));
        expect(answer).toMatchObject({ status: 'saved', lineage_id: 'L-new', entry_id: 'E1', draft: true, via: 'worker' });
        expect(made).toHaveLength(1);
        expect(made[0].opts).toEqual({ type: 'module', name: 'maze-lab-copy' });
        expect(made[0].dead).toBe(true);
        expect(log.slice(0, 2)).toEqual([
            ['start', 'db-page', null, null],
            ['save', 'version', 'room-close', JSON.stringify({ library: { name: 'level_4 (editable copy)' }, overlay: {} })],
        ]);
    });

    it('⛔ a worker that fails files nothing and says so — no fallback to the in-process engine', async () => {
        const log = [];
        const { W } = workerOver(fakeEngine(log), { breakOn: 'save' });
        const answer = await fileCopyAsNewLineage(base({ WorkerCtor: W }));
        expect(answer).toEqual({ status: 'failed', why: 'the library worker failed: boom', via: 'worker' });
        expect(log.filter(([k]) => k === 'save')).toEqual([]);
    });

    it('a worker that cannot be constructed refuses by name, and the engine is not loaded', async () => {
        const W = function W() { throw new TypeError('module workers are blocked'); };
        expect(await fileCopyAsNewLineage(base({ WorkerCtor: W })))
            .toEqual({ status: 'failed', why: 'the library worker could not start: TypeError: module workers are blocked', via: 'worker' });
    });

    it('only a page WITHOUT Worker runs the engine in-process (the shared writer\'s rule)', async () => {
        const log = [];
        const answer = await fileCopyAsNewLineage(base({
            WorkerCtor: undefined, engine: async () => ({ createLibraryEngine: fakeEngine(log) }),
        }));
        expect(answer).toMatchObject({ status: 'saved', via: 'in-process' });
        expect(log.map(([k]) => k)).toEqual(['start', 'save', 'close']);
    });
});
