#!/usr/bin/env node
/**
 * ask-seedling-recording — A SEEDLING SOLVE RECORDING IN WORDS: a one-page summary, or the answer to one question.
 * Reads a file `record-seedling-solve.mjs` wrote, through the viewer page's own model (`solveRecordingModel.js`), so
 * the two cannot disagree. Reads only; prints text, or JSON with `--json`.
 *
 * With no question: the asks, the tree of attempts with the reason each ended, the time by kind of step, the enemies
 * that ended routes, the repeated work. Step ids (`#12`) are what `--why=` and `--in=` take. The questions:
 *   --slowest[=N]        the N steps (default 15) with the most time of their own (not counting the steps inside them)
 *   --repeats            the questions asked again with the same answer, grouped by the step that asked, most time first
 *   --blocked-by[=<id>]  the enemies that ended routes; with an id (or the start of one), under which steps
 *   --why=<step>         one step: its path from the top, its data and the solver's own words
 *   --units-vs-seconds   ms per work unit, by step: what the work allowance does not see
 *   --routes             how the tested routes ended, by the step that asked, with their time and ticks
 *   --diff=<other>       this recording against another, time and units by kind of step
 * `--in=<step>` limits a question to one step. Times depend on the box; counts and work units do not.
 *
 * Run: node scripts/procgen/ask-seedling-recording.mjs --file=<recording.jsonl.gz> [--slowest=15|--repeats|--blocked-by=<id>|--why=<step>|--units-vs-seconds|--routes|--diff=<other>] [--in=<step>] [--json]
 */
import { readFileSync } from 'node:fs';

import * as M from '../../frontend/modules/seedlingDemo/solveRecordingModel.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';
import { arg, flag } from './reference/lib.mjs';

argvHelp(import.meta.url);

const read = async (file) => M.parseRecording(await M.recordingText(readFileSync(file)));
const ms = M.duration;
const id = (n) => `#${n.id}`;

export function pathOf(rec, node) {
    const out = [];
    for (let n = node; n; n = rec.byId.get(n.parent)) out.unshift(n);
    return out;
}
const under = (rec, node, top) => pathOf(rec, node).includes(top);
const inWords = (rec, n) => pathOf(rec, n).filter((x) => x.kind !== 'goal').map((x) => x.label).join(' > ');

export function slowest(rec, top = null, count = 15) {
    const own = (n) => n.self + n.previews.reduce((a, p) => a + p.d, 0);
    return rec.nodes.filter((n) => !top || under(rec, n, top)).map((n) => ({ id: n.id, step: inWords(rec, n), ms: own(n), routes: n.previews.length, units: n.w, result: n.result, why: n.whyKind }))
        .sort((a, b) => b.ms - a.ms).slice(0, count);
}

const group = (list, keyOf, start, add) => {
    const rows = new Map();
    for (const x of list) { const k = keyOf(x); if (!rows.has(k)) rows.set(k, start(x)); add(rows.get(k), x); }
    return [...rows.values()].sort((a, b) => b.ms - a.ms);
};
const stepOf = (rec, p) => rec.byId.get(p.parent);
/** A step's kind and the option it serves, without ids: `Kill an enemy > Fight with sword swings`. */
const shortStep = (rec, n) => (n ? pathOf(rec, n).filter((x) => ['option', 'work', 'dash', 'verb'].includes(x.kind)).slice(-2).map((x) => x.label.split(':')[0]).join(' > ') || n.label : 'no step');

export const repeatsByStep = (rec, previews) => group(previews, (p) => shortStep(rec, stepOf(rec, p)), (p) => ({ step: shortStep(rec, stepOf(rec, p)), asked: 0, again: 0, ms: 0, ofMs: 0 }),
    (r, p) => { r.asked += 1; r.ofMs += p.d; if (p.repeat) { r.again += 1; r.ms += p.d; } });
export const routesByStep = (rec, previews) => group(previews, (p) => `${shortStep(rec, stepOf(rec, p))} ${p.verdict}`, (p) => ({ step: shortStep(rec, stepOf(rec, p)), ended: M.VERDICTS[p.verdict], routes: 0, ms: 0, ticks: 0 }),
    (r, p) => { r.routes += 1; r.ms += p.d; r.ticks += p.ticks; });

function table(head, rows) {
    const all = [head, ...rows.map((r) => r.map((c) => String(c ?? '')))];
    const wide = head.map((_, i) => Math.max(...all.map((r) => r[i].length)));
    return all.map((r) => r.map((c, i) => (i === 0 ? c.padEnd(wide[i]) : c.padStart(wide[i]))).join('  ').trimEnd()).join('\n');
}

function treeText(rec) {
    const out = [];
    const walk = (n, d) => {
        const keep = !n.echo && n.kind !== 'goal' && (['ask', 'pass', 'walk', 'climb', 'option', 'arm', 'verb', 'segment', 'dash'].includes(n.kind) || n.d > rec.end / 100);
        if (keep) out.push(`${'  '.repeat(d)}${id(n)} ${n.label} [${n.result}] ${ms(n.d)}, ${n.w} units${n.previews.length ? `, ${n.previews.length} routes` : ''}${n.result !== 'ok' && n.whyKind ? `: ${M.WHY_WORDS[n.whyKind] ?? n.whyKind}` : ''}`);
        n.children.forEach((c) => walk(c, keep ? d + 1 : d));
    };
    rec.roots.forEach((r) => walk(r, 0));
    return out.join('\n');
}

const stepsTable = (rows) => table(['step', 'time', 'times', 'units'], rows.map((r) => [r.label, ms(r.ms), r.count || '', r.units || '']));

export function summary(rec) {
    const { header: h, footer: f } = rec;
    const rep = M.repeats(rec);
    return [`${h.name}: level ${h.level}, ${JSON.stringify(h.goal)}, entry (${h.entry?.x},${h.entry?.y}), ${h.ticksBefore} ticks before the ask. Ended: ${f.end}. ${ms(rec.end)}, ${rec.previews.length} routes tested. Commit ${String(h.commit).slice(0, 10)}.`,
        h.setUp ? `SET UP by hand (from ${h.setUp.from}, asked ${h.setUp.arrivalTicks} ticks after arriving): one value, not what every visit does.` : `From ${h.source?.file} ${h.source?.id}; the room matched the recorded moment: ${h.faithful ?? 'not checked'}.`,
        h.strip ? `WHAT-IF: every ${h.strip} was removed.` : '', '',
        table(['ask', 'budget', 'units', 'time', 'answer', 'ticks'], f.asks.map((a) => [a.name, a.budget, a.work, ms(a.ms), a.ok ? 'plan' : a.kind, a.ticks])), '',
        treeText(rec), '', stepsTable(M.timeBySteps(rec)), '',
        table(['enemy', 'routes', 'time', 'guessed'], M.blockers(rec).slice(0, 10).map((r) => [r.id, r.routes, ms(r.ms), r.unsure || ''])), '',
        `Asked again with the same answer (not proof it could be reused): ${rep.previews.count} of ${rep.previews.of} routes, ${ms(rep.previews.ms)} of ${ms(rep.previews.ofMs)}; ${rep.paths.count} of ${rep.paths.of} planned paths, ${ms(rep.paths.ms)} of ${ms(rep.paths.ofMs)}.`].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
}

async function main() {
    const file = arg('file', '');
    if (!file) throw new Error('--file=<recording> is needed (see --help)');
    const rec = await read(file);
    const step = (name) => { const v = arg(name, ''); if (!v) return null; const n = rec.byId.get(Number(v.replace('#', ''))); if (!n) throw new Error(`--${name}=${v}: no such step`); return n; };
    const top = step('in');
    const previews = top ? rec.previews.filter((p) => under(rec, stepOf(rec, p), top)) : rec.previews;
    const asks = (name) => process.argv.some((a) => a === `--${name}` || a.startsWith(`--${name}=`));
    const say = (data, text) => console.log(flag('json') ? JSON.stringify(data, null, 1) : text());
    if (asks('slowest')) {
        const rows = slowest(rec, top, Number(arg('slowest', '') || 15));
        say(rows, () => rows.map((r) => `#${r.id}  ${ms(r.ms)}  ${r.units} units  ${r.routes} routes  [${r.result}${r.why ? `: ${r.why}` : ''}]  ${r.step}`).join('\n'));
    } else if (asks('repeats')) {
        const rows = repeatsByStep(rec, previews);
        say(rows, () => table(['step', 'routes', 'again', 'time again', 'of'], rows.map((r) => [r.step, r.asked, r.again, ms(r.ms), ms(r.ofMs)])));
    } else if (asks('blocked-by')) {
        const want = arg('blocked-by', '');
        if (!want) { const rows = M.blockers({ ...rec, previews }); say(rows, () => table(['enemy', 'routes', 'time', 'guessed'], rows.map((r) => [r.id, r.routes, ms(r.ms), r.unsure || '']))); } else {
            const rows = routesByStep(rec, previews.filter((p) => p.blocker?.id.startsWith(want)));
            say(rows, () => table(['step', 'routes', 'time'], rows.map((r) => [r.step, r.routes, ms(r.ms)])));
        }
    } else if (asks('why')) {
        const n = step('why');
        const { cells, candidates, ...data } = n.data ?? {};
        say({ ...n, children: n.children.map((c) => c.id), previews: n.previews.length }, () => [inWords(rec, n), `${n.result}, ${ms(n.d)}, ${n.w} units, from ${ms(n.t)}, ${n.previews.length} routes tested here`, JSON.stringify(data), n.why ? `The solver's own words (${n.whyKind}): ${n.why}` : 'No reason was given.'].join('\n'));
    } else if (asks('units-vs-seconds')) {
        const rows = M.timeBySteps(rec, top?.t ?? 0, top?.end ?? Infinity);
        say(rows, () => table(['step', 'time', 'units', 'ms per unit'], rows.map((r) => [r.label, ms(r.ms), r.units, r.units ? (r.ms / r.units).toFixed(1) : 'no units'])));
    } else if (asks('routes')) {
        const rows = routesByStep(rec, previews);
        say(rows, () => table(['step', 'ended', 'routes', 'time', 'mean ticks'], rows.map((r) => [r.step, r.ended, r.routes, ms(r.ms), Math.round(r.ticks / r.routes)])));
    } else if (asks('diff')) {
        const other = await read(arg('diff', ''));
        const rows = M.compareRecordings(rec, other);
        say(rows, () => `A ${rec.header.name} ${ms(rec.end)}; B ${other.header.name} ${ms(other.end)}\n${table(['step', 'A', 'B', 'A times', 'B times', 'A units', 'B units'], rows.map((r) => [r.label, ms(r.a.ms), ms(r.b.ms), r.a.count, r.b.count, r.a.units, r.b.units]))}`);
    } else say({ header: rec.header, footer: rec.footer, steps: M.timeBySteps(rec), blockers: M.blockers(rec), repeats: M.repeats(rec) }, () => summary(rec));
}

if (isEntryPoint(import.meta.url)) await main();
