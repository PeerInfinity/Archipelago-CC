// schemaControlHelpers.js — pure (DOM-free) logic for the Options panel's
// auto-generated "All Settings" view. Kept separate from optionsPanelUI.js so
// the control-selection / label / coercion logic is unit-testable without a
// DOM environment (the repo's vitest runs in 'node'; UI rendering is verified
// headlessly via Playwright).

/**
 * Turn a camelCase / snake_case / kebab-case key into a human label.
 * Splits camelCase and letter→digit boundaries, normalizes separators, and
 * title-cases word starts. Examples:
 *   showLabel1   -> 'Show Label 1'
 *   defaultSpeed -> 'Default Speed'
 *   commonUI     -> 'Common UI'   (acronyms kept; only word-starts upcased)
 *   max_iframes  -> 'Max Iframes'
 */
export function humanizeKey(str) {
  return String(str ?? '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')   // camelCase boundary
    .replace(/([A-Za-z])([0-9])/g, '$1 $2')    // letter→digit boundary
    .replace(/[_-]+/g, ' ')                      // separators → space
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Choose which control to render for a schema property spec.
 * @returns {'boolean'|'enum'|'number'|'string'|'json'}
 */
export function chooseControlType(spec) {
  if (!spec || typeof spec !== 'object') return 'json';
  if (Array.isArray(spec.enum) && spec.enum.length) return 'enum';
  switch (spec.type) {
    case 'boolean': return 'boolean';
    case 'number':
    case 'integer': return 'number';
    case 'string': return 'string';
    case 'array':
    case 'object': return 'json';
    default: return 'json';
  }
}

/**
 * Display label for a schema entry: explicit `label`, else humanized prop.
 * @param {{prop:string, spec?:object}} entry
 */
export function resolveLabel(entry) {
  const spec = entry && entry.spec ? entry.spec : {};
  return spec.label || humanizeKey(entry ? entry.prop : '');
}

/**
 * Coerce a raw input string to a number per the spec's type.
 * Rejects empty / NaN. Truncates for `integer`.
 * ⛓ seedling-checkpoints-leftovers (⚖ the maintainer 2026-12-13) — then CLAMPS to the spec's `minimum` / `maximum`
 * (each only when it is a finite number): an entry below the minimum is the minimum, above the maximum the maximum.
 * `clamped` says the value differs from the (truncated) entry, so the control can show what is stored.
 * @returns {{ok:true, value:number, clamped:boolean} | {ok:false}}
 */
export function coerceNumber(spec, raw) {
  const s = String(raw ?? '').trim();
  if (s === '') return { ok: false };
  let n = Number(s);
  if (Number.isNaN(n)) return { ok: false };
  if (spec && spec.type === 'integer') n = Math.trunc(n);
  const { minimum: lo, maximum: hi } = numberBounds(spec);
  let value = n;
  if (lo !== null && value < lo) value = lo;
  if (hi !== null && value > hi) value = hi;
  return { ok: true, value, clamped: value !== n };
}

/** A spec's `minimum` / `maximum` as the Options panel enforces them: each a finite number, else null (no bound). */
export function numberBounds(spec) {
  const fin = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return { minimum: fin(spec?.minimum), maximum: fin(spec?.maximum) };
}

/**
 * The schema entries whose Options control is a number box with a bound (`minimum` and/or `maximum`) — the fields
 * `coerceNumber` clamps. DERIVED from whatever is registered (`centralRegistry.getAllSettingSchemas()`), never a list.
 * @param {Array<{key:string, spec:object}>} entries
 */
export function boundedNumberEntries(entries) {
  return (entries ?? []).filter((e) => chooseControlType(e?.spec) === 'number'
    && (numberBounds(e.spec).minimum !== null || numberBounds(e.spec).maximum !== null));
}

/**
 * Map a raw (string) select value back to the original-typed enum member, so
 * a numeric/boolean enum round-trips with its real type.
 * @returns {{ok:true, value:*} | {ok:false}}
 */
export function coerceEnum(spec, raw) {
  if (!spec || !Array.isArray(spec.enum)) return { ok: false };
  const match = spec.enum.find((v) => String(v) === String(raw));
  return match === undefined ? { ok: false } : { ok: true, value: match };
}

/**
 * Lower-cased haystack for the filter box: module, prop, label, key, desc.
 */
export function buildSearchText(entry, label) {
  const spec = entry && entry.spec ? entry.spec : {};
  return [entry.moduleId, entry.prop, label, entry.key, spec.description || '']
    .join(' ')
    .toLowerCase();
}
