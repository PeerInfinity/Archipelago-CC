#!/usr/bin/env node
/**
 * check-seedling-editor-e2 — **SEEDLING EDITOR E2, IN A REAL BROWSER**: entity links on `watch.html?source=edit`.
 *
 * Every value claim is against node's own fold of the same op through the same adapter, never the page's echo:
 *
 *   1. **THE OVERLAY** — the room's wires reach `__editorEdit.links` equal to node's `linksOf`, the overlay canvas has
 *      ink with them on and less with `#genEditShowLinks` off.
 *   2. **REWIRE** (`k`) — pick, click the partner: ONE `attrs` edit equal to node's `bindOps`; UNDO and REDO step it.
 *   3. **SHIFT** — a new group for the two is ONE edit; a refused partner (a body with no group) says why and edits
 *      nothing.
 *   4. **THE ROPE** (`n`) — pick a rope, click a column: ONE `nodes` edit equal to node's `ropeEndOp`; left of the pulley
 *      refuses by name.
 *   5. **THE ISSUES** — removing a button names the responder it orphans; a rope with no node refuses the OEL download
 *      and ▶ load by the same sentence; a cross-room button is named as something SOLVE cannot see.
 *   6. **SOLVE** — a link edit leaves the room uncertified.
 *   7. **THE GROUP PICKER** (lab slice `lab-group-picker`) — on L38, typing a button shows the group menu equal to node's
 *      `groupChoices` (new group first, the freezing groups marked); group 0 is refused at the click with the
 *      sentence naming both buttons and nothing is edited; the default (new group) places, and the MODEL with
 *      `presserRecursionHang` ON builds the edited room (its first frame runs) where it refuses the group-0 one.
 *   8. **THE SET EDITOR'S ROOMS** — a room opened from a loaded one-room set goes through the same chokepoint: a
 *      button placed in the new group is allowed, a second one in that group is refused.
 *   9. **THE OLD LINK SUBJECT IS REFUSED** — L16's LINK of rope@32,16 into the group of lock@320,112 (which holds
 *      button@272,48) freezes the game on its first frame; it is refused by name and edits nothing.
 *
 * `--shots=<dir>` writes one screenshot per tool. Brings its own server (`serveRepoRoot`) unless `--host=`.
 *
 *   node scripts/procgen/check-seedling-editor-e2.mjs [--host=http://localhost:8000] [--shots=<dir>]
 *
 * Exits 0 when every check passes, 1 otherwise. Takes the box lock (kind `browser`).
 */
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { closeServer, serveRepoRoot } from './serveRepoRoot.js';
import { takeBoxLockOrExit } from './boxLock.js';
import { argvHelp, isEntryPoint } from './argvHelp.js';

argvHelp(import.meta.url);

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');

async function main() {
    takeBoxLockOrExit({ name: 'check-seedling-editor-e2.mjs', kind: 'browser' });
    const arg = (name, fallback) => (process.argv.find((a) => a.startsWith(`--${name}=`))
        ?? `--${name}=${fallback}`).slice(`--${name}=`.length);
    const SHOTS = arg('shots', '');
    if (SHOTS) mkdirSync(SHOTS, { recursive: true });

    const M = (p) => import(join(REPO, 'frontend/modules', p));
    const { foldEdits } = await M('procgenCore/editCore.js');
    const { createSeedlingEditAdapter } = await M('seedlingDemo/seedlingEditAdapter.js');
    const { levelSourceFromAtlas } = await M('seedlingDemo/atlasSource.js');
    const { parseOelLevel } = await M('seedlingDemo/procgenLevelOel.js');
    const { bindOps, groupMembers, linksOf, ropeEndOp } = await M('seedlingDemo/entityLinks.js');
    const { freezeRefusal, freezingGroups, groupChoices } = await M('seedlingDemo/groupFreeze.js');
    const { buildLevelWorld } = await M('seedlingDemo/levelWorld.js');
    const { withContactFidelity } = await M('seedlingDemo/contactFidelity.js');
    const { buildLevelSet } = await M('seedlingDemo/levelSetExporter.js');
    const { validateLevelSet } = await M('seedlingDemo/levelSetValidator.js');
    const read = (p) => JSON.parse(readFileSync(join(REPO, 'frontend/modules', p), 'utf8'));
    const ATLAS = read('flashPanel/atlases/seedling-map.json');
    const VANILLA = read('seedlingDemo/fixtures/seedling-vanilla-set.json');
    const schema = read('seedlingDemo/fixtures/seedling-ogmo-schema.json');
    const O = { schema };
    const adapter = createSeedlingEditAdapter({
        schema, levelSource: levelSourceFromAtlas(ATLAS), vanillaSetId: VANILLA.set_id, parseOel: parseOelLevel,
    });
    const fold = (base, ops) => foldEdits(adapter, base, ops).record;
    const cellOf = (e) => ({ tx: Math.floor(e.x / 16), ty: Math.floor(e.y / 16) });
    const aloneInCell = (l, m) => l.entities.filter((e) => {
        const a = cellOf(e);
        const b = cellOf(m);
        return a.tx === b.tx && a.ty === b.ty;
    }).length === 1;

    /**
     * ⛓ Derived from the rooms: a level with a wired publisher and a responder of ANOTHER group, each alone in its cell,
     * ⚖ (Robert 2026-11-29, lab-group-picker) whose LINK does not freeze the game: the editor now refuses one that does
     * (`groupFreeze`), so a subject that froze would make claims 2 and 6 about the refusal. L16, the old pick, froze
     * (rope@32,16 into group 1 with button@272,48); its refusal is claim 9.
     */
    const linkFreezes = (l, a, b) => freezeRefusal(l, fold(l, [bindOps(l, a.index, b.index, O)]),
        { buildWorld: buildLevelWorld }) !== null;
    const pickLevel = () => {
        for (const l of ATLAS.levels) {
            const ms = groupMembers(l, O).filter((m) => m.t >= 0 && m.role !== 'cross-room' && aloneInCell(l, m));
            for (const a of ms.filter((m) => m.role === 'publisher' && linksOf(l, O).some((k) => k.from?.index === m.index))) {
                const b = ms.find((m) => m.role === 'responder' && m.t !== a.t && !linkFreezes(l, a, m));
                if (b) return { l, a, b };
            }
        }
        return null;
    };
    const { l: LINK_ROOM, a: PUB, b: OTHER } = pickLevel();
    const ROPE_ROOM = ATLAS.levels.find((l) => l.entities.some((e) => e.type === 'rope'));
    const ROPE_INDEX = ROPE_ROOM.entities.findIndex((e) => e.type === 'rope');
    const CROSS_ROOM = ATLAS.levels.find((l) => linksOf(l, O).some((k) => k.kind === 'cross-room'));

    let failed = 0;
    const check = (ok, what, detail) => {
        console.log(`${ok ? 'PASS' : 'FAIL'}: ${what}${detail ? ` — ${detail}` : ''}`);
        if (!ok) failed++;
    };
    const json = (v) => JSON.stringify(v);

    const host = arg('host', '');
    const server = host ? null : await serveRepoRoot();
    const origin = host || `http://127.0.0.1:${server.address().port}`;
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1400, height: 1700 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    const finish = async () => {
        await browser.close().catch(() => {});
        if (server) await closeServer(server);
    };
    const shot = async (name) => {
        if (!SHOTS) return;
        await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true });
    };

    const edit = () => page.evaluate(() => window.__editorEdit);
    const status = () => page.textContent('#status');
    const settled = async (n, what) => {
        await page.waitForFunction((k) => window.__editorEdit?.edits === k, n, { timeout: 60000 }).catch(() => {});
        check((await edit()).edits === n, `⛓ ${what}: the arm settled at EXACTLY ${n} edit(s)`, String((await edit()).edits));
    };
    const openLevel = async (level) => {
        await page.goto(`${origin}/frontend/modules/seedlingDemo/watch.html?source=edit&level=${level}`,
            { waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => window.__editorEdit?.status === 'ok', null, { timeout: 120000 });
    };
    const clickCell = async ({ tx, ty }, modifiers = []) => {
        const g = await page.evaluate(() => {
            document.getElementById('canvas').scrollIntoView({ block: 'center' });
            const r = document.getElementById('canvas').getBoundingClientRect();
            const lv = window.__editorEdit.level;
            return { left: r.left, top: r.top, width: r.width, height: r.height, cols: lv.width, rows: lv.height };
        });
        for (const m of modifiers) await page.keyboard.down(m);
        await page.mouse.click(g.left + ((tx + 0.5) * g.width) / g.cols, g.top + ((ty + 0.5) * g.height) / g.rows);
        for (const m of modifiers) await page.keyboard.up(m);
    };
    const key = async (k) => {
        await page.evaluate(() => document.activeElement?.blur?.());
        await page.keyboard.press(k);
    };
    const ink = () => page.evaluate(() => {
        const o = document.querySelector('canvas.editorViewOverlay');
        const d = o.getContext('2d').getImageData(0, 0, o.width, o.height).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]) n += 1;
        return n;
    });
    const armed = (id) => page.$eval(`#genEditGesture_${id}`, (b) => b.className === 'armedTool');
    const shape = (l) => l.map((k) => ({ kind: k.kind, group: k.group ?? null, from: k.from?.index ?? k.rope?.index ?? null, to: k.to?.index ?? null }));

    try {
        /* ══ 1. THE OVERLAY ══════════════════════════════════════════ */
        await openLevel(LINK_ROOM.level);
        // ⛓ A hover must not move the canvas: `genEditCellNote` once grew a line, and a click then landed a row off.
        const canvasTop = () => page.evaluate(() => document.getElementById('canvas').getBoundingClientRect().top);
        await page.evaluate(() => document.getElementById('canvas').scrollIntoView({ block: 'center' }));
        const topBefore = await canvasTop();
        const rectNow = await page.evaluate(() => {
            const r = document.getElementById('canvas').getBoundingClientRect();
            return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        await page.mouse.move(rectNow.x, rectNow.y);
        const topAfter = await canvasTop();
        check(topAfter === topBefore, '⛓ hovering a cell does not move the canvas', `${topBefore} → ${topAfter}`);
        const live = (await edit()).links;
        check(json(shape(live.links)) === json(shape(linksOf(LINK_ROOM, O))),
            `⛓ L${LINK_ROOM.level}: the page's links are node's \`linksOf\``, `${live.links.length} link(s)`);
        const inkOn = await ink();
        check(inkOn > 0, '⛓ the overlay carries ink for the wires', String(inkOn));
        await shot('1-links-overlay');
        await page.uncheck('#genEditShowLinks');
        const inkOff = await ink();
        check(inkOff < inkOn, '⛓ #genEditShowLinks off takes the wires away', `${inkOn} → ${inkOff}`);
        await page.check('#genEditShowLinks');

        /* ══ 2. REWIRE ═══════════════════════════════════════════════ */
        await key('k');
        check(await armed('link'), '⛓ `k` arms LINK');
        await clickCell(cellOf(PUB));
        check((await edit()).links.picked === PUB.index, '⛓ the first click picks the publisher', await status());
        const inkPicked = await ink();
        check(inkPicked !== inkOn, '⛓ picking changes the picture (its partners highlighted)', `${inkOn} → ${inkPicked}`);
        await shot('2-link-picked');
        await clickCell(cellOf(OTHER));
        await settled(1, 'a LINK');
        const want = bindOps(LINK_ROOM, PUB.index, OTHER.index, O);
        check(json((await edit()).level) === json(fold(LINK_ROOM, [want])), '⛓⛓ the record equals node\'s fold of `bindOps`');
        check((await edit()).editList.length === 1 && (await edit()).editList[0].op === 'attrs', '⛓ ONE `attrs` edit',
            json((await edit()).editList));
        await shot('2-link-rewired');
        await key('Control+z');
        await settled(0, 'UNDO of a LINK');
        check(json((await edit()).level) === json(LINK_ROOM), '⛓ one UNDO restores the room');
        await key('Control+Shift+Z');
        await settled(1, 'REDO of a LINK');
        check(json((await edit()).level) === json(fold(LINK_ROOM, [want])), '⛓ REDO brings it back');
        await key('Control+z');
        await settled(0, 'UNDO again');

        /* ══ 3. SHIFT, AND A REFUSAL ═════════════════════════════════ */
        await key('Escape');
        await key('k');
        await clickCell(cellOf(PUB));
        await clickCell(cellOf(OTHER), ['Shift']);
        await settled(1, 'a SHIFT LINK');
        const list = (await edit()).editList;
        const fresh = bindOps(LINK_ROOM, PUB.index, OTHER.index, { schema, fresh: true });
        check(list.length === 1 && list[0].op === 'group' && list[0].ops.length === fresh.ops.length,
            `⛓ Shift lands as a single edit, a group of ${fresh.ops.length} op(s) as node builds it`, json(list));
        check(json((await edit()).level) === json(fold(LINK_ROOM, [fresh])), '⛓⛓ …equal to node\'s fold');
        await page.click('#genEditUndo');
        await settled(0, 'UNDO of a SHIFT LINK');
        await key('Escape');
        await key('k');
        const bare = LINK_ROOM.entities.find((e) => !schema.entities[e.type]?.values?.some((v) => v.name === 'tset')
            && aloneInCell(LINK_ROOM, e));
        await clickCell(cellOf(bare));
        check(/cannot be wired/.test(await status()), `⛓ a <${bare.type}> refuses by name`, await status());
        check((await edit()).edits === 0, '⛓ …and edits nothing');
        await key('Escape');

        /* ══ 4. THE ROPE ═════════════════════════════════════════════ */
        await openLevel(ROPE_ROOM.level);
        const rope = ROPE_ROOM.entities[ROPE_INDEX];
        await key('n');
        check(await armed('node'), '⛓ `n` arms NODE');
        await clickCell(cellOf(rope));
        const end = cellOf(rope).tx + 2;
        await clickCell({ tx: end, ty: cellOf(rope).ty + 1 });
        await settled(1, 'a NODE');
        const nodeOp = ropeEndOp(ROPE_ROOM, ROPE_INDEX, end, O);
        check(json((await edit()).level) === json(fold(ROPE_ROOM, [nodeOp])),
            '⛓⛓ the rope\'s end equals node\'s fold, on its own row whatever row was clicked',
            json((await edit()).level.entities[ROPE_INDEX].nodes));
        await shot('4-rope-end');
        await key('Control+z');
        await settled(0, 'UNDO of a NODE');
        await key('Control+Shift+Z');
        await settled(1, 'REDO of a NODE');
        await key('Control+z');
        await settled(0, 'UNDO of a NODE, again');
        await clickCell({ tx: cellOf(rope).tx - 1, ty: cellOf(rope).ty });
        check(/to the RIGHT of its pulley/.test(await status()), '⛓ left of the pulley refuses by name', await status());
        check((await edit()).edits === 0, '⛓ …and edits nothing');
        await key('Escape');

        /* ══ 5. THE ISSUES ═══════════════════════════════════════════ */
        await openLevel(LINK_ROOM.level);
        await page.selectOption('#genEditTool', 'remove');
        await clickCell(cellOf(PUB));
        await settled(1, 'a REMOVE of the publisher');
        const issues = await page.$$eval('#genEditLinkIssues li', (l) => l.map((x) => x.textContent));
        check(issues.some((t) => /has no publisher in this room/.test(t)), '⛓ removing the publisher names what it orphans',
            json(issues));
        await shot('5-issues');
        await page.selectOption('#genEditTool', 'place');
        await page.fill('#genEditType', 'rope');
        await page.$eval('#genEditAttrs', (el) => { el.value = '{"tset":"0","tag":"0"}'; });
        const empty = await page.evaluate(() => {
            const r = window.__editorEdit.level;
            const has = new Set(r.entities.map((e) => `${Math.floor(e.x / 16)},${Math.floor(e.y / 16)}`));
            for (let y = 1; y < r.height - 1; y += 1) {
                for (let x = 1; x < r.width - 1; x += 1) if (!has.has(`${x},${y}`)) return { tx: x, ty: y };
            }
            return null;
        });
        await clickCell(empty);
        await settled(2, 'a PLACE of a rope with no node');
        const before = await page.evaluate(() => document.querySelectorAll('a[download]').length);
        await page.click('#editDownloadOel');
        check(/not saved.*has no <node>/.test(await status()), '⛓⛓ the OEL download refuses a rope with no node, by name',
            await status());
        check((await page.evaluate(() => document.querySelectorAll('a[download]').length)) === before, '⛓ …and writes nothing');
        const ship = await page.evaluate(() => window.__editorShipProbe?.());
        check(/has no <node>/.test(ship?.error ?? ''), '⛓⛓ ▶ load refuses it by the same sentence', json(ship?.error ?? ship));
        await shot('5-rope-no-node');
        await openLevel(CROSS_ROOM.level);
        const crossNotes = await page.$$eval('#genEditLinkIssues li', (l) => l.map((x) => x.textContent));
        check(crossNotes.some((t) => /does not see <buttonroom>.*it solves one room/.test(t)),
            `⛓ L${CROSS_ROOM.level}: a cross-room button is named as something SOLVE cannot see`, json(crossNotes));

        /* ══ 6. SOLVE ═════════════════════════════════════════════════ */
        await openLevel(LINK_ROOM.level);
        check((await edit()).certified !== true, '⛓ a fresh room is not certified');
        await key('k');
        await clickCell(cellOf(PUB));
        await clickCell(cellOf(OTHER));
        await settled(1, 'a LINK before SOLVE');
        check((await edit()).certified !== true, '⛓ a link edit leaves the room uncertified, as any edit does');

        /* ══ 7. THE GROUP PICKER (lab-group-picker) ══════════════════ */
        const PICK_LEVEL = 38;
        const PICK_ROOM = ATLAS.levels.find((l) => l.level === PICK_LEVEL);
        const W = { schema, adapter, buildWorld: buildLevelWorld };
        const menuOf = () => page.$$eval('#genEditGroup option', (os) => os.map((o) => ({
            value: o.value, label: o.textContent, freezes: o.dataset.freezes === '1',
        })));
        const nodeMenu = (record, attrs) => groupChoices(record, { ...W, type: 'button', attrs })
            .map((r) => ({ value: r.value, label: r.label, freezes: Boolean(r.refusal) }));
        const freeCell = (record) => {
            const has = new Set(record.entities.map((e) => `${Math.floor(e.x / 16)},${Math.floor(e.y / 16)}`));
            for (let y = 1; y < record.height - 1; y += 1) {
                for (let x = 1; x < record.width - 1; x += 1) if (!has.has(`${x},${y}`)) return { tx: x, ty: y };
            }
            return null;
        };
        const typeButton = async () => {
            await page.selectOption('#genEditTool', 'place');
            await page.fill('#genEditType', 'button');
            await page.$eval('#genEditType', (el) => el.dispatchEvent(new Event('change')));
        };
        const boxTset = async () => JSON.parse(await page.inputValue('#genEditAttrs')).tset;
        /** ⛓ Place a group-0 button in the room on screen: refused by name, nothing edited. */
        const refusesGroup0 = async (record, where) => {
            await page.selectOption('#genEditGroup', '0');
            check(await boxTset() === '0', `⛓ ${where}: picking group 0 writes tset=0 into the attrs box`);
            const at = freeCell(record);
            await clickCell(at);
            const said = await status();
            const id = `button@${at.tx * 16},${at.ty * 16}`;
            check((await edit()).edits === 0 && /^⛔ not applied: group 0 would freeze the game/.test(said)
                && said.includes('button@80,192') && said.includes(id),
                `⛓⛓ ${where}: a PLACE in group 0 is REFUSED, naming group 0, button@80,192 and ${id}, and edits nothing`,
                said.slice(0, 220));
            return at;
        };

        await openLevel(PICK_LEVEL);
        check(await page.$eval('#genEditGroup', (el) => el.hidden), '⛓ no group menu before a type that takes a group');
        await typeButton();
        const freshG = groupChoices(PICK_ROOM, { ...W, type: 'button' })[0];
        check(await boxTset() === String(freshG.t) && !(await page.$eval('#genEditGroup', (el) => el.hidden)),
            `⛓ typing a button shows the menu and puts the new group (${freshG.t}) in the attrs box`, await boxTset());
        const menu = await menuOf();
        check(json(menu) === json(nodeMenu(PICK_ROOM, JSON.parse(await page.inputValue('#genEditAttrs'))))
            && menu[0].value === 'new' && menu.filter((o) => o.freezes).map((o) => o.value).join() === '0,1,2',
            "⛓⛓ the menu is node's `groupChoices`: new group first, then the room's groups, 0/1/2 marked as freezing",
            json(menu.map((o) => `${o.value}${o.freezes ? '⛔' : ''}`)));
        if (SHOTS) {
            // ⛓ a <select>'s popup is native and never in a screenshot: show the list in place for the shot only.
            await page.$eval('#genEditGroup', (el) => { el.size = el.options.length; });
            await page.$eval('#genEditGroup', (el) => el.scrollIntoView({ block: 'center' }));
            await page.screenshot({ path: join(SHOTS, '7-group-menu.png'), fullPage: false });
            await page.$eval('#genEditGroup', (el) => { el.size = 0; });
        }
        const at = await refusesGroup0(PICK_ROOM, `L${PICK_LEVEL}`);
        if (SHOTS) {
            await page.$eval('#status', (el) => el.scrollIntoView({ block: 'center' }));
            await page.screenshot({ path: join(SHOTS, '7-group-refused.png'), fullPage: false });
        }
        await page.selectOption('#genEditGroup', 'new');
        await clickCell(at);
        await settled(1, 'a PLACE in the default new group');
        const placed = (await edit()).level;
        const added = placed.entities.find((e) => e.type === 'button' && e.x === at.tx * 16 && e.y === at.ty * 16);
        check(added?.attrs?.tset === String(freshG.t) && json(freezingGroups(placed, W).groups) === '[]',
            `⛓⛓ the default places the button in group ${freshG.t}, and node's census of the room finds no freezing group`,
            json(added?.attrs));
        check(json((await edit()).links.freezes) === '[]', '⛓ …and the page warns of no freeze');
        // ⛓ PLAY: the model's own hang adjudication (`presserRecursionHang` ON refuses a room whose first frame
        //   recurses). ⛔ The JS runtime is that model with the key OFF, so it cannot show the stack error itself.
        const hangOf = (record) => {
            try {
                withContactFidelity({ presserRecursionHang: true }, () => buildLevelWorld(record));
                return null;
            } catch (e) { return e.message; }
        };
        const group0 = fold(PICK_ROOM, [{ op: 'place', ...at, type: 'button', attrs: { tset: '0' } }]);
        check(hangOf(placed) === null && /PRESSER RECURSION HANG/.test(hangOf(group0) ?? ''),
            `⛓⛓ the edited L${PICK_LEVEL} runs its first frame in the model with the hang key ON, where the refused `
            + 'group-0 room does not',
            `${hangOf(placed)} · ${(hangOf(group0) ?? 'null').slice(0, 90)}`);

        /* ══ 8. A ROOM OF A LOADED SET goes through the same chokepoint ═ */
        // ⛓ A one-room set must validate on its own (an `@to` outside 0..0 refuses it), as in check-seedling-editor-arm.
        const one = (level) => buildLevelSet([{ seed: 0, record: levelSourceFromAtlas(ATLAS)(level), summary: null,
            name: `L${level}` }], { setId: 'e2-group-probe', generator: 'check-seedling-editor-e2.mjs' }).set;
        const SET_LEVEL = ATLAS.levels.map((l) => l.level).find((n) => validateLevelSet(one(n)).ok);
        await openLevel(1);
        await page.fill('#editLoad', JSON.stringify(one(SET_LEVEL)));
        await page.click('#editLoadGo');
        await page.waitForFunction(() => window.__editorEdit?.set?.rooms === 1, null, { timeout: 60000 }).catch(() => {});
        await page.selectOption('#editSetRoom', '0');
        await page.click('#editSetOpen');
        await page.waitForFunction(() => window.__editorEdit?.baseKind === 'set-room', null, { timeout: 60000 })
            .catch(() => {});
        const setRoom = (await edit()).level;
        check((await edit()).baseKind === 'set-room', `⛓ a one-room set (L${SET_LEVEL}) opens its room in the room editor`,
            json((await edit()).base));
        await typeButton();
        const firstAt = freeCell(setRoom);
        const t = await boxTset();
        await clickCell(firstAt);
        await settled(1, `set room: a button in the new group ${t}`);
        const after = (await edit()).level;
        const secondAt = freeCell(after);
        const marked = (await menuOf()).find((o) => o.value === t);
        await clickCell(secondAt);
        const said = await status();
        check(marked?.freezes === true && (await edit()).edits === 1
            && said.startsWith(`⛔ not applied: group ${t} would freeze the game`)
            && said.includes(`button@${firstAt.tx * 16},${firstAt.ty * 16}`)
            && said.includes(`button@${secondAt.tx * 16},${secondAt.ty * 16}`),
            `⛓⛓ set room: the menu marks group ${t} once it holds a button, and a second button there is REFUSED by name`,
            said.slice(0, 200));

        /* ══ 9. THE OLD LINK SUBJECT (L16) IS REFUSED ═══════════════════ */
        const L16 = ATLAS.levels.find((l) => l.level === 16);
        const at16 = (type, x, y) => L16.entities.findIndex((e) => e.type === type && e.x === x && e.y === y);
        const rope16 = at16('rope', 32, 16);
        const lock16 = at16('lock', 320, 112);
        await openLevel(16);
        await key('k');
        await clickCell(cellOf(L16.entities[rope16]));
        await clickCell(cellOf(L16.entities[lock16]));
        const said16 = await status();
        check(rope16 >= 0 && lock16 >= 0 && (await edit()).edits === 0
            && said16.startsWith('⛔ not applied: group 1 would freeze the game')
            && said16.includes('button@272,48') && said16.includes('rope@32,16'),
            '⛓⛓ L16: LINK of rope@32,16 into group 1 (button@272,48) is REFUSED by name and edits nothing',
            said16.slice(0, 200));
        await key('Escape');

        check(errors.length === 0, '⛓ the page threw nothing', errors.join(' | '));
    } finally {
        await finish();
    }
    console.log(failed === 0 ? 'ALL CHECKS PASSED' : `${failed} CHECK(S) FAILED`);
    process.exit(failed === 0 ? 0 : 1);
}

if (isEntryPoint(import.meta.url)) await main();
