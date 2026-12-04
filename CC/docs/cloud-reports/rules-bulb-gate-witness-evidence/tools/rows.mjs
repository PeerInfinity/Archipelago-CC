// Prints every entrance rule (and region-local location rule) of the named levels in a rules.json, one per line,
// compact. node rows.mjs <rules.json> <level>[,<level>…] [--locations]
import { readFileSync } from 'node:fs';
const [file, lv] = process.argv.slice(2);
const levels = lv.split(',').map((l) => `level_${l}__`);
const rules = JSON.parse(readFileSync(file, 'utf8'));
const show = (r) => {
    if (r == null) return 'True';
    if (r.type === 'constant') return String(r.value);
    if (r.type === 'item_check') return `Has('${r.item?.value ?? r.item}'${r.count && (r.count.value ?? r.count) !== 1 ? `,${r.count.value ?? r.count}` : ''})`;
    if (r.type === 'count_check') return `Has('${r.item?.value ?? r.item}',${r.count?.value ?? r.count})`;
    if (r.type === 'and' || r.type === 'or') return `${r.type === 'and' ? 'And' : 'Or'}(${(r.conditions ?? []).map(show).join(', ')})`;
    if (r.type === 'not') return `Not(${show(r.condition)})`;
    return JSON.stringify(r);
};
export function rowsOf(rules, levels) {
    const out = new Map();
    const [slot] = Object.keys(rules.regions);
    for (const [rn, region] of Object.entries(rules.regions[slot])) {
        for (const e of region.exits ?? []) {
            if (!levels.some((l) => rn.startsWith(l) || (e.target_region ?? e.connected_region ?? '').startsWith(l))) continue;
            out.set(`${rn} -> ${e.name ?? ''} => ${e.target_region ?? e.connected_region}`, show(e.access_rule ?? e.rule));
        }
        if (process.argv.includes('--locations') && levels.some((l) => rn.startsWith(l))) {
            for (const loc of region.locations ?? []) out.set(`LOC ${rn} :: ${loc.name}`, show(loc.access_rule));
        }
    }
    return out;
}
if (import.meta.url === `file://${process.argv[1]}`) for (const [k, v] of rowsOf(rules, levels)) console.log(`${k}  =  ${v}`);
