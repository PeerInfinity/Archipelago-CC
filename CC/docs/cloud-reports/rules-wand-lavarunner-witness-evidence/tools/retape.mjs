// Re-stage a tape's inputs under other holdings (a control): node retape.mjs <tape> <hold> <outName> <outDir>
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const M = (p) => import(join(R, 'frontend/modules/seedlingDemo', p));
const { parseTape, heldKeysAt } = await M('tapeFormat.js');
const { buildStagedTape } = await M('botDriverV1.js');
const { stagingFor } = await import('./wl.mjs');
const [file, hold, name, dir] = process.argv.slice(2);
const t = parseTape(readFileSync(file, 'utf8'));
const perTick = []; for (let i = 0; i < t.tick_count; i++) perTick.push(new Set(heldKeysAt(t, i)));
const st = stagingFor({ hold, boot: t.boot });
writeFileSync(join(dir, `${name}.tape.json`), JSON.stringify(buildStagedTape({ staging: { ...st, equips: [] }, perTick, name })));
console.log('wrote', name, t.tick_count, 'ticks, boot', JSON.stringify(t.boot), 'hold', hold);
