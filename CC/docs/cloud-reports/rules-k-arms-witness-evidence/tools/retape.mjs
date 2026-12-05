// Re-stage a rowline tape's inputs under other holdings (the NO-WAND control): the same per-tick keys, the same boot,
// holdings HOLD[hold] (rowline.mjs), no equip; the meta goal is copied. node tools/retape.mjs <dir> <name> <hold> <outDir>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const HERE = new URL('../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { parseTape, heldKeysAt } = await M('tapeFormat.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { stagingFromTape } = await M('tapeRunner.js');
const { HOLD } = await import('./rowline.mjs');
const [dir, name, hold, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const t = parseTape(readFileSync(join(dir, `${name}.tape.json`), 'utf8'));
const perTick = []; for (let i = 0; i < t.tick_count; i++) perTick.push(new Set([...heldKeysAt(t, i)].filter((k) => k !== 'primary' || HOLD[hold].hasWand)));
const BASE = stagingFromTape(parseTape(readFileSync(join(HERE, 'staging/survey-step-195-boot.json'), 'utf8')));
const ARM_FLAGS = ['hasSword', 'hasDarkSword', 'hasGhostSword', 'hasSpear', 'hasWand', 'hasFireWand', 'hasDarkShield', 'hasFire', 'hasDarkSuit', 'hasShield'];
const items = { ...BASE.seam.items }; for (const f of ARM_FLAGS) items[f] = false; Object.assign(items, HOLD[hold]);
const out = `ctl.${hold}.${name}`;
writeFileSync(join(outDir, `${out}.tape.json`), JSON.stringify(buildStagedTape({ staging: { ...BASE, boot: t.boot, seam: { ...BASE.seam, items }, equips: [] }, perTick, name: out })));
const meta = JSON.parse(readFileSync(join(dir, `${name}.meta.json`), 'utf8'));
writeFileSync(join(outDir, `${out}.meta.json`), JSON.stringify({ ...meta, hold, controlOf: name }));
console.log('wrote', out);
