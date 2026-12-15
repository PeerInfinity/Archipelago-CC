/**
 * The shared "names no registered substrate id" matcher: every banned USE is
 * flagged (one fixture per pattern, every quote style, whitespace variants), and
 * the plain word — in a comment, a string's prose, a template literal's prose, a
 * message — passes. ⚖ the maintainer 2026-12-14 ("Yes, please implement the
 * smarter guard.").
 */
import { describe, expect, it } from 'vitest';

import { describeSubstrateIdUses, substrateIdUses, tokenize } from './substrateIdUses.js';

const IDS = ['bounce', 'maze', 'text_adventure', 'omsi', 'jta'];
const kinds = (src) => substrateIdUses(src, IDS).map((h) => `${h.id}:${h.kind}`);

describe('a USE of a substrate id is flagged', () => {
    it.each([
        // literal — comparisons, case, lookups, keys, lists; every quote style and spacing
        ["if (e.substrate === 'bounce') go();", 'bounce:literal'],
        ['if (e.substrate === "bounce") go();', 'bounce:literal'],
        ['if (e.substrate===`bounce`) go();', 'bounce:literal'],
        ["if (id !== 'maze') go();", 'maze:literal'],
        ['if (id   !==   "maze") go();', 'maze:literal'],
        ["switch (e.substrate) { case 'bounce': break; }", 'bounce:literal'],
        ['switch (e.substrate) {\n    case "maze" :\n        break;\n}', 'maze:literal'],
        ["const s = { substrate: 'bounce' };", 'bounce:literal'],
        ['const s = {substrate:"bounce"};', 'bounce:literal'],
        ["substrateRegistry.get('bounce');", 'bounce:literal'],
        ['substrateRegistry.get( "maze" );', 'maze:literal'],
        ["substrateRegistry.has('text_adventure');", 'text_adventure:literal'],
        ['substrateRegistry.get(`omsi`);', 'omsi:literal'],
        ["const m = { 'maze': 1 };", 'maze:literal'],
        ['const m = { "maze" : 1 };', 'maze:literal'],
        ["const x = byId['bounce'];", 'bounce:literal'],
        ["const ok = ['bounce', 'maze'].includes(id);", 'bounce:literal|maze:literal'],
        // embedded — the id in its own quotes inside a string, template text or regex
        ["const sel = '.edit[data-substrate=\"maze\"]';", 'maze:embedded'],
        ['const sel = ".edit[data-substrate=\'maze\']";', 'maze:embedded'],
        ["const j = '[\"bounce\"]';", 'bounce:embedded'],
        ["const why = 'No region editor for \"jta\"';", 'jta:embedded'],
        ['const why = `${n}: no editor for \'jta\'`;', 'jta:embedded'],
        ["const why = 'use the `maze` one';", 'maze:embedded'],
        ['const why = "say \\"maze\\" here";', 'maze:embedded'],
        ["const re = /substrate === 'maze'/;", 'maze:embedded'],
        // segment — a name in the substrate's namespace
        ["bus.publish('maze:loadRegion', p);", 'maze:segment'],
        ['bus.publish("jta:loadRegion", p);', 'jta:segment'],
        ['bus.publish(`${pfx}:omsi`, p);', 'omsi:segment'],
        ["const mix = 'bounce=99';", 'bounce:segment'],
        ["const k = 'maze|bounce';", 'bounce:segment|maze:segment'],
        // key — an id as an unquoted key, plain or shorthand
        ['const LOADERS = { bounce: loadBounce };', 'bounce:key'],
        ['const LOADERS = {\n    maze  :  loadMaze,\n};', 'maze:key'],
        ['const LOADERS = { maze, bounce };', 'maze:key|bounce:key'],
        ['const { omsi } = byId;', 'omsi:key'],
        ['const { omsi = null } = byId;', 'omsi:key'],
        // member — a property read by the id
        ['const l = LOADERS.bounce;', 'bounce:member'],
        ['const l = LOADERS?.maze;', 'maze:member'],
        ['const l = LOADERS\n    .text_adventure;', 'text_adventure:member'],
        // module — importing a substrate's code
        ["import { x } from '../omsi-loops/x.js';", 'omsi:module'],
        ['import { x } from "../maze/x.js";', 'maze:module'],
        ["const m = await import('../jta-randomizer/a.js');", 'jta:module'],
        ["const m = require('../bounce/a.js');", 'bounce:module'],
        ["export { y } from './maze/y.js';", 'maze:module'],
    ])('%s', (src, want) => {
        expect(kinds(src).join('|')).toBe(want);
    });
});

describe('the plain word passes', () => {
    it.each([
        ['a line comment', "// substrate: 'bounce' — the ball's bounce\nconst a = 1;"],
        ['a block comment', "/* e.substrate === 'maze' */\nconst a = 1;"],
        ['a JSDoc comment', "/**\n * `substrateRegistry.get('bounce')` and LOADERS.maze\n */\nfunction f() {}"],
        ['a string\'s prose', "const s = 'a bounce off the wall';"],
        ['a double-quoted string\'s prose', 'const s = "every maze room";'],
        ['a template literal\'s prose', 'const s = `the ${n} maze rooms bounce`;'],
        ['a template literal with no interpolation', 'const s = `a maze of bounce pads`;'],
        ['a message', "throw new Error(`no ${kind} could bounce here: the maze is closed`);"],
        ['a console message', "console.warn('maze: nothing to do');"],
        ['a compound name', "const id = 'maze-room-panel'; const f = 'demo-bounce-pack.json';"],
        ['a non-import path', "const p = 'presets/maze/x.json';"],
        ['a variable named like the word', 'const bounce = 1; let maze = bounce + 1; f(maze, bounce);'],
        ['an identifier containing the word', 'const bounceMode = 1; const isMaze = x.mazeRoom;'],
        ['an array of variables', 'const xs = [maze, bounce];'],
        ['a ternary-free call argument', 'call(a, maze, b);'],
        ['a regex without quotes', 'const re = /bounce|maze/;'],
        ['a division, not a regex', "const r = a / b; const s = 'x' / 2; // 'maze'"],
        ['a URL in a string, not a comment', "const u = 'http://x/y'; const v = 1;"],
    ])('%s', (_label, src) => {
        expect(describeSubstrateIdUses(src, IDS)).toEqual([]);
    });
});

describe('the lexer', () => {
    it('keeps line numbers across comments, strings and templates', () => {
        const src = "/*\n\n*/\nconst a = `x\n${b}\n`;\n\nif (s === 'maze') {}";
        expect(substrateIdUses(src, IDS)).toEqual([{ id: 'maze', kind: 'literal', line: 8 }]);
    });

    it('a `//` inside a string does not start a comment', () => {
        expect(kinds("const u = 'http://x'; const k = 'bounce';")).toEqual(['bounce:literal']);
    });

    it('a quote inside a comment does not start a string', () => {
        expect(kinds("// it's\nconst k = 'bounce';")).toEqual(['bounce:literal']);
    });

    it('a nested template resumes its outer text after `}`', () => {
        expect(kinds("const s = `a ${ { x: 1 }.x } b`; const k = 'maze';")).toEqual(['maze:literal']);
    });

    it('drops comments: their text is not a token', () => {
        expect(tokenize("// 'maze'\n/* 'bounce' */").map((t) => t.value)).toEqual([]);
    });

    it('an id is matched whole, never as a prefix', () => {
        expect(kinds("const s = 'mazes'; const t = 'bounced'; const u = { omsis: 1 };")).toEqual([]);
    });
});
