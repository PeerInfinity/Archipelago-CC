#!/usr/bin/env node
/**
 * check-solve-recording-page — THE SOLVE RECORDING VIEWER, DRIVEN IN A BROWSER with the small made-up recording
 * (`seedlingSolveRecordingSample.js`): it loads, a step zooms the timeline and limits the room, every room view draws,
 * the keys move through the routes, two recordings compare, a wrong file gets a plain message, file text stays text,
 * and nothing is wider than a phone's screen.
 *
 * @ci-box run by hand when the viewer changes; it needs a repo-root dev server (`--host=`, default `localhost:8000`).
 *
 * Run: node scripts/procgen/check-solve-recording-page.mjs --host=http://localhost:8000 [--wait-for-box=<sec>]
 */
import { chromium } from 'playwright';

import { argvHelp, isEntryPoint } from './argvHelp.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { failOnCrash, totalLine } from './gateTotal.js';
import { arg } from './reference/lib.mjs';
import { SAMPLE_ENEMY, sampleRecording } from './seedlingSolveRecordingSample.js';

argvHelp(import.meta.url);
async function main() {
    takeBoxLockOrExit({ name: 'check-solve-recording-page.mjs', kind: 'browser' });

    const HOST = arg('host', 'http://localhost:8000').replace(/\/+$/, '');
    let failures = 0;
    failOnCrash(() => failures);
    const ok = (cond, label) => { console.log(`${cond ? 'PASS' : 'FAIL'}: ${label}`); if (!cond) failures += 1; };

    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const load = async (input, text, name = 'sample.jsonl') => { await page.setInputFiles(input, { name, mimeType: 'text/plain', buffer: Buffer.from(text) }); await page.waitForTimeout(200); };
        const shot = () => page.locator('#room').screenshot();

        await page.goto(`${HOST}/frontend/modules/seedlingDemo/solveRecording.html`);
        await page.waitForSelector('html[data-ready]');
        await load('#file', '{"name":"not one"}', 'other.json');
        ok(/not a Seedling solve recording/.test(await page.textContent('#message')), 'a wrong file gets a plain message');
        await load('#file', sampleRecording());
        ok(await page.isVisible('#main') && (await page.textContent('#title')).startsWith('Level 1'), 'the recording opens');
        const steps = await page.locator('.step .name').allTextContents();
        ok(steps.filter((s) => s === 'Slip through the gap').length === 1 && steps.includes('Kill an enemy: bob@1,1'), 'the tree lists each attempt once');

        await page.locator('.step', { hasText: 'Wait first, then walk' }).last().click();
        ok(/Showing 0\.00 s to 0\.0\d s/.test(await page.textContent('#range')), 'selecting a step zooms the timeline');
        ok(/every wait is dangerous/.test(await page.textContent('#words')), 'a selected step shows the solver\'s own words');
        const pictures = new Set();
        for (const [mode, note] of [['one', /ring|No route/], ['routes', /2 routes/], ['positions', /2 routes/], ['actions', /2 routes/], ['search', /No movement search/]]) {
            await page.selectOption('#mode', mode);
            ok(note.test(await page.textContent('#room-note')), `the room view "${mode}" follows the selected step`);
            pictures.add((await shot()).toString('base64'));
        }
        // This step ran no movement search and its first route has not begun, so "one" and "search" both show the bare room.
        ok(pictures.size === 4, 'the room views differ');
        await page.click('#whole');
        ok(!pictures.has((await shot()).toString('base64')), 'the movement search is drawn as a heat map');
        ok(/1 movement searches/.test(await page.textContent('#room-note')), 'the whole solve has its movement search back');

        await page.selectOption('#mode', 'one');
        await page.focus('#timeline');
        await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
        ok(/Route 2 of 5.*exact repeat/s.test(await page.textContent('#moment')), 'the arrow keys step through the routes');
        ok((await page.textContent('#blockers')).includes(SAMPLE_ENEMY) && await page.evaluate(() => window.__ran === undefined && !document.querySelector('#main img')), 'markup in the file is shown as text and never runs');
        await load('#compare-file', sampleRecording());
        ok(await page.isVisible('#compare') && /Search every movement/.test(await page.textContent('#compare-steps')), 'two recordings compare');
        await page.setViewportSize({ width: 390, height: 800 }); await page.waitForTimeout(200);
        ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page fits a phone');
        ok(errors.length === 0, `no page errors ${errors[0] ?? ''}`);
    } finally { await browser.close(); }
    console.log(totalLine(failures));
    process.exit(failures ? 1 : 0);
}

if (isEntryPoint(import.meta.url)) await main();
