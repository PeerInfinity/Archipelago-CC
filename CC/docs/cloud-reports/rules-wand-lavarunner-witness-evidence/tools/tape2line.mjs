// Turn a tape's per-tick keys into a wl.mjs line under other holdings: node tape2line.mjs <tape> <hold> <name> <lines.json> [equip]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = new URL('../../../../../', import.meta.url).pathname;
const { parseTape, heldKeysAt } = await import(join(R, 'frontend/modules/seedlingDemo/tapeFormat.js'));
const [file, hold, name, out, equip = 'wand'] = process.argv.slice(2);
const t = parseTape(readFileSync(file, 'utf8'));
const segs = [];
let last = -99; // presses inside the wand's 8-tick cadence are dropped (the game swallows them, `useItem`'s `if (!wanding)`)
for (let i = 0; i < t.tick_count; i++) { let k = [...heldKeysAt(t, i)].sort(); if (k.includes('primary')) { if (i - last < 9) k = k.filter((x) => x !== 'primary'); else last = i; } if (segs.length && JSON.stringify(segs.at(-1)[0]) === JSON.stringify(k)) segs.at(-1)[1]++; else segs.push([k, 1]); }
const lines = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {};
lines[name] = { hold, boot: t.boot, base: null, equip: equip === 'none' ? undefined : equip, segs, from: file.split('/').slice(-3).join('/'), equipsInSource: t.staging?.equips ?? t.equips ?? null };
writeFileSync(out, JSON.stringify(lines));
console.log(name, t.tick_count, 'ticks; primaries', segs.filter(([k]) => k.includes('primary')).reduce((a, [, n]) => a + n, 0), 'boot', JSON.stringify(t.boot));
