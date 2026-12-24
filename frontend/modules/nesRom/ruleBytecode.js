/**
 * nesRom/ruleBytecode — a gate's rule, compiled to the mailbox spec §9 ops and
 * interpreted the way the C engine will (README § Rule bytecode).
 *
 * The rule trees are the rules.json format (spec §3: "gate rules use the
 * rules.json rule-tree format"). A maze obstacle carries one of two shapes,
 * both read the way the engine's own `isObstacleCleared` reads them:
 *   - `clear_set_type: 'combo_list'` (the library doors): `clear_set` is an OR of
 *     ANDs of item ids, each asked as "held at all" (`inventory.has`);
 *   - `clear_set_type: 'rule'` (a per-instance `logic_gate_<n>`, a concept gate):
 *     `clear_rule` is a rule tree.
 * `clearanceRule` turns both into ONE rule tree; `compileRule` turns that into bytes.
 *
 * ⛔ Only `Has` (+ `count`), `HasAll`, `HasAny`, `And`, `Or`, `True_` and
 * `False_` compile. Every other rule kind, an AST `type` node, an unknown
 * argument or an item the manifest does not list is REFUSED BY NAME: a new rule
 * kind breaks every evaluator that does not know it, so the ROM never guesses. (`CanReachRegion` on a lock is written out as
 * an item rule before it gets here: `reachedRegions.js`.)
 *
 * ── Encoding (postfix, one byte opcode, little-endian operands) ──
 *
 *   0x00 END                     end of this gate's code
 *   0x01 HAS  item:u16 count:u8  push (inv[item] >= count)
 *   0x02 AND  n:u8               pop n, push (all true); n = 0 pushes true
 *   0x03 OR   n:u8               pop n, push (any true); n = 0 pushes false
 *   0x04 TRUE                    push true
 *   0x05 FALSE                   push false
 *
 * Postfix so the C interpreter is one loop over a small bool stack with no
 * recursion. The stack depth a gate needs is measured at compile time and
 * refused above `MAX_STACK`. A gate's code starts at its offset in the gate
 * table and runs to END; the result is the one value left on the stack.
 */
import { WorldRefusal } from './worldRefusal.js';
export const OP_END = 0x00;
export const OP_HAS = 0x01;
export const OP_AND = 0x02;
export const OP_OR = 0x03;
export const OP_TRUE = 0x04;
export const OP_FALSE = 0x05;

/** The deepest bool stack a gate may need: the C engine's stack array length. */
export const MAX_STACK = 16;

/** `itemIdOf`'s answer for an item the world does not have (S10): nobody holds it, so a `Has` of it is false. */
export const ABSENT_ITEM = 0;

/** The rule kinds that compile. Anything else is refused by name. */
export const COMPILED_RULE_KINDS = Object.freeze(['Has', 'HasAll', 'HasAny', 'And', 'Or', 'True_', 'False_']);

const HAS_ARGS = new Set(['item_name', 'count']);
const LIST_ARGS = new Set(['items', 'item_names']);
const LOGIC_ARGS = new Set(['rules']);
const REGION_ARGS = new Set(['region_name']);

/** `asks`: what of the rule does not compile, for a refusal in other words (`reachedRegions.js`). */
function refuse(who, msg, asks = undefined) {
    throw new WorldRefusal(`${who}: ${msg}`, asks === undefined ? {} : { asks });
}

/**
 * The rule tree an obstacle library entry clears by (`null` entry → refused:
 * the engine treats an unknown obstacle id as no gate at all, which a ROM must
 * not silently copy).
 */
export function clearanceRule(entry, who = 'clearanceRule') {
    if (!entry || typeof entry !== 'object') refuse(who, 'obstacle has no library entry');
    const type = entry.clear_set_type ?? 'combo_list';
    if (type === 'rule') {
        if (!entry.clear_rule) return { rule: 'False_' }; // isObstacleCleared: no rule ≡ never clearable
        return entry.clear_rule;
    }
    if (type !== 'combo_list') refuse(who, `clear_set_type "${type}" is not compiled`);
    const combos = entry.clear_set ?? [];
    if (!Array.isArray(combos)) refuse(who, 'clear_set is not a list');
    const ands = combos.map((combo) => {
        if (!Array.isArray(combo)) refuse(who, 'a clear_set combination is not a list');
        const has = combo.map((item) => ({ rule: 'Has', args: { item_name: item } }));
        return has.length === 1 ? has[0] : { rule: 'And', children: has };
    });
    if (ands.length === 0) return { rule: 'False_' };
    return ands.length === 1 ? ands[0] : { rule: 'Or', children: ands };
}

function checkArgs(node, allowed, who) {
    for (const k of Object.keys(node.args ?? {})) {
        if (!allowed.has(k)) refuse(who, `rule kind "${node.rule}" with argument "${k}" is not compiled`, `${node.rule} with ${k}`);
    }
}

/** The item names a list rule names — the shared evaluator's own accessor (ruleBuilderEvaluator HasAll/HasAny). */
function listItems(node) {
    const args = node.args ?? {};
    const children = Array.isArray(node.children) ? node.children : [];
    return args.items || args.item_names || children.map((c) => c.args?.item_name).filter(Boolean);
}

/** And/Or children — the shared evaluator's own accessor (`args.rules || children`). */
function logicChildren(node) {
    return node.args?.rules || (Array.isArray(node.children) ? node.children : []);
}

/**
 * Walk a rule tree and call `visit(kind, payload)` in postfix order. The one
 * place the accepted vocabulary lives; compile, `ruleItemCounts` and `reachedRegions.js` walk it. Only the last one takes
 * `CanReachRegion` (`reached`): it writes it out, so no bytecode ever asks for a region.
 */
export function walkRule(node, who, visit, { reached = false } = {}) {
    const walk = (child) => walkRule(child, who, visit, { reached });
    if (!node || typeof node !== 'object') refuse(who, 'rule is not an object', String(node));
    if (node.rule === undefined) {
        refuse(who, `rule node ${node.type !== undefined ? `of AST type "${node.type}"` : 'without a "rule" kind'} is not compiled`, String(node.type));
    }
    switch (node.rule) {
    case 'True_': visit('TRUE'); return;
    case 'False_': visit('FALSE'); return;
    case 'Has': {
        checkArgs(node, HAS_ARGS, who);
        const item = node.args?.item_name;
        if (typeof item !== 'string' || item === '') refuse(who, 'Has without item_name', 'Has without item_name');
        const count = node.args.count ?? 1;
        if (!Number.isInteger(count) || count < 0 || count > 255) refuse(who, `Has(${item}) count ${count} is not 0..255`, `Has(${item}) ${typeof count === 'object' ? 'with a count that is a rule' : `count ${count}`}`);
        visit('HAS', { item, count });
        return;
    }
    case 'HasAll':
    case 'HasAny': {
        checkArgs(node, LIST_ARGS, who);
        const items = listItems(node);
        if (!Array.isArray(items)) refuse(who, `${node.rule} items are not a list`, node.rule);
        for (const item of items) {
            if (typeof item !== 'string' || item === '') refuse(who, `${node.rule} names a non-string item`, node.rule);
            visit('HAS', { item, count: 1 });
        }
        visit(node.rule === 'HasAll' ? 'AND' : 'OR', { n: items.length });
        return;
    }
    case 'And':
    case 'Or': {
        checkArgs(node, LOGIC_ARGS, who);
        const kids = logicChildren(node);
        for (const k of kids) walk(k);
        visit(node.rule === 'And' ? 'AND' : 'OR', { n: kids.length });
        return;
    }
    case 'CanReachRegion':
        if (reached) {
            checkArgs(node, REGION_ARGS, who);
            const region = node.args?.region_name;
            if (typeof region !== 'string' || region === '') refuse(who, 'CanReachRegion without region_name', 'CanReachRegion without region_name');
            visit('REACHED', { region });
            return;
        }
        // falls through
    default:
        refuse(who, `the NES game can't check "${node.rule}"`, node.rule);
    }
}

/**
 * Compile one rule tree. `itemIdOf(name)` gives the manifest's dense item id
 * (undefined → refused by name; `ABSENT_ITEM` → a test nobody meets, compiled as FALSE). `altIdOf(name)` (S11) gives a
 * second id that also meets a test for one copy of the item (the token of a lock opened this visit), or undefined.
 * Returns `{ code: Uint8Array (ends with END), stack }`.
 */
export function compileRule(rule, itemIdOf, who = 'compileRule', altIdOf = () => undefined) {
    const out = [];
    let depth = 0;
    let maxDepth = 0;
    const push = () => { depth += 1; if (depth > maxDepth) maxDepth = depth; };
    walkRule(rule, who, (kind, p) => {
        if (kind === 'TRUE') { out.push(OP_TRUE); push(); return; }
        if (kind === 'FALSE') { out.push(OP_FALSE); push(); return; }
        if (kind === 'HAS') {
            const id = itemIdOf(p.item);
            if (id === ABSENT_ITEM) { out.push(p.count === 0 ? OP_TRUE : OP_FALSE); push(); return; }
            if (!Number.isInteger(id) || id < 1 || id > 0xFFFF) refuse(who, `item "${p.item}" is not in the manifest's items`);
            out.push(OP_HAS, id & 0xFF, id >> 8, p.count);
            push();
            const alt = p.count === 1 ? altIdOf(p.item) : undefined;
            if (alt !== undefined) {
                out.push(OP_HAS, alt & 0xFF, alt >> 8, 1);
                push();
                out.push(OP_OR, 2);
                depth -= 1;
            }
            return;
        }
        if (p.n > 255) refuse(who, `${kind} of ${p.n} children is over 255`);
        out.push(kind === 'AND' ? OP_AND : OP_OR, p.n);
        depth -= p.n;
        push();
    });
    out.push(OP_END);
    if (depth !== 1) throw new Error(`${who}: internal: postfix left ${depth} values`);
    if (maxDepth > MAX_STACK) refuse(who, `rule needs a stack of ${maxDepth}, over ${MAX_STACK}`);
    return { code: Uint8Array.from(out), stack: maxDepth };
}

/**
 * The items a rule names, with the largest count asked of each: `Map<name, maxCount>`.
 * The exhaustive lattice the tests walk is counts 0..maxCount per item.
 */
export function ruleItemCounts(rule, who = 'ruleItemCounts', into = new Map()) {
    walkRule(rule, who, (kind, p) => {
        if (kind === 'HAS') into.set(p.item, Math.max(into.get(p.item) ?? 0, p.count));
    });
    return into;
}

/**
 * THE INTERPRETER — C-shaped on purpose (the C engine is transcribed from it):
 * one loop, a fixed bool stack, integer reads. `counts[itemId]` is the held
 * count of each local item (index 0 unused). Returns true/false.
 */
export function evalBytecode(code, offset, counts) {
    const stack = new Uint8Array(MAX_STACK);
    let sp = 0;
    let pc = offset;
    for (;;) {
        const op = code[pc];
        if (op === OP_END) break;
        if (op === OP_HAS) {
            const item = code[pc + 1] | (code[pc + 2] << 8);
            const need = code[pc + 3];
            stack[sp] = (counts[item] | 0) >= need ? 1 : 0;
            sp += 1;
            pc += 4;
        } else if (op === OP_AND || op === OP_OR) {
            const n = code[pc + 1];
            let r = op === OP_AND ? 1 : 0;
            for (let i = 0; i < n; i++) {
                sp -= 1;
                if (op === OP_AND) r &= stack[sp]; else r |= stack[sp];
            }
            stack[sp] = r;
            sp += 1;
            pc += 2;
        } else if (op === OP_TRUE || op === OP_FALSE) {
            stack[sp] = op === OP_TRUE ? 1 : 0;
            sp += 1;
            pc += 1;
        } else {
            throw new Error(`evalBytecode: bad opcode 0x${op?.toString(16)} at ${pc}`);
        }
    }
    return stack[0] === 1;
}

/**
 * Compile a manifest's gate table: `gates` is `[{id, rule, retired?}]` with ids
 * dense from 1 (manifest.js assigns them, by name). A retired gate (a tombstone,
 * spec §3) compiles to FALSE so the offset table stays dense. Returns
 * `{ bytecode: Uint8Array, offsets: Uint16Array (index id-1), stack: max depth }`.
 */
export function compileGateTable(gates, itemIdOf, who = 'compileGateTable', altIdOf = undefined) {
    const sorted = [...gates].sort((a, b) => a.id - b.id);
    sorted.forEach((g, i) => { if (g.id !== i + 1) throw new Error(`${who}: gate ids are not dense from 1 (found ${g.id} at ${i + 1})`); });
    const chunks = [];
    const offsets = new Uint16Array(sorted.length);
    let at = 0;
    let stack = 0;
    for (const g of sorted) {
        const c = g.retired ? { code: Uint8Array.of(OP_FALSE, OP_END), stack: 1 }
            : compileRule(g.rule, itemIdOf, `${who} gate ${g.id}`.trim(), altIdOf);
        offsets[g.id - 1] = at;
        at += c.code.length;
        if (at > 0xFFFF) refuse(who || 'the locks', 'bytecode over 64 KB');
        stack = Math.max(stack, c.stack);
        chunks.push(c.code);
    }
    const bytecode = new Uint8Array(at);
    let o = 0;
    for (const c of chunks) { bytecode.set(c, o); o += c.length; }
    return { bytecode, offsets, stack };
}
