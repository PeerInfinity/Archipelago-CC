/**
 * Which Cloudberry build the panel plays — pure (no DOM, no storage): `buildController.js` feeds it
 * the user's choice and the stored build's record, and it answers where the game page is.
 *
 * ⚖ the maintainer 2026-12-01 (Q2 + its clarification): there is NO automatic fallback to a hosted site or a
 * local copy. The sources are
 *   - `stored`: the build the user gave this browser (a dropped ZIP, a picked folder, or a build
 *     copied in from another site), served by zipBuild/sw.js — the default whenever one is stored;
 *   - `url`:    a build served on THIS origin at a URL the user typed (the bridge is injected into
 *     the game page, so the page must be same-origin; a build on another origin is COPIED into the
 *     store instead — buildStore.importFromUrl);
 *   - `path`:   a path on this server the user typed, e.g. ./external/cloudberry/ (what
 *     scripts/setup/fetch-cloudberry-site.mjs fills) — the same mechanism as `url`, its own option;
 *   - `none`:   nothing is played (the panel shows the drop zone and how to build one).
 * With no choice made: the stored build if there is one, else `none`. Never a hosted site.
 */

export const SOURCE_KINDS = Object.freeze(['', 'stored', 'url', 'path', 'none']);

/** The settings keys (registerSettingsSchema in index.js). */
export const SOURCE_KIND_KEY = 'moduleSettings.cloudberryDemo.sourceKind';
export const SOURCE_URL_KEY = 'moduleSettings.cloudberryDemo.sourceUrl';
export const REMEMBER_KEY = 'moduleSettings.cloudberryDemo.rememberSource';
/** Retired (before 2026-12-01 it overrode the automatic site); read once by `legacyChoice`. */
export const LEGACY_SITE_URL_KEY = 'moduleSettings.cloudberryDemo.siteUrl';

/**
 * A typed URL or path, resolved against the frontend page. Returns
 * `{ ok: true, href, sameOrigin, relative }` (href ends in '/', no query/hash) or `{ ok: false, reason }`.
 */
export function resolveLocation(input, pageHref) {
    const raw = typeof input === 'string' ? input.trim() : '';
    if (!raw) return { ok: false, reason: 'Type a URL or a path first.' };
    let url;
    try {
        url = new URL(raw, pageHref);
    } catch {
        return { ok: false, reason: `"${raw}" is not a URL or a path.` };
    }
    if (!/^https?:$/.test(url.protocol)) return { ok: false, reason: `"${raw}" is not an http(s) address.` };
    url.search = '';
    url.hash = '';
    // A typed index.html means its folder.
    if (/\/index\.html$/.test(url.pathname)) url.pathname = url.pathname.replace(/index\.html$/, '');
    if (!url.pathname.endsWith('/')) url.pathname += '/';
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(raw) && !raw.startsWith('//');
    return { ok: true, href: url.href, sameOrigin: url.origin === new URL(pageHref).origin, relative };
}

/** The retired `siteUrl` setting → a choice (once), or null. A relative value is a path on this server. */
export function legacyChoice(siteUrl) {
    const raw = typeof siteUrl === 'string' ? siteUrl.trim() : '';
    if (!raw) return null;
    const relative = !/^[a-z][a-z0-9+.-]*:/i.test(raw) && !raw.startsWith('//');
    return { kind: relative ? 'path' : 'url', url: raw };
}

/** A choice read from settings, normalised (an unknown kind is no choice). */
export function normaliseChoice(kind, url) {
    const k = SOURCE_KINDS.includes(kind) ? kind : '';
    return { kind: k, url: (k === 'url' || k === 'path') && typeof url === 'string' ? url.trim() : '' };
}

/**
 * Where the game page is. `choice` = { kind, url }; `meta` = the stored build's record or null;
 * `playUrl` = the worker's play/ folder (absolute); `pageHref` = the frontend page.
 * Returns `{ kind: 'stored'|'url'|'path'|'none', base, meta?, problem? }` — `base` is the site folder
 * (absolute, ending in '/') or null for `none`. `problem` explains a `none` the user did not ask for.
 */
export function resolveSource({ choice, meta, playUrl, pageHref }) {
    const c = normaliseChoice(choice?.kind, choice?.url);
    if (c.kind === 'none') return { kind: 'none', base: null };
    if (c.kind === 'url' || c.kind === 'path') {
        const loc = resolveLocation(c.url, pageHref);
        if (loc.ok && loc.sameOrigin) return { kind: c.kind, base: loc.href };
        const why = loc.ok
            ? `${loc.href} is on another site; the game page must be on this one. Import it with the URL option (it is copied into this browser).`
            : loc.reason;
        return { kind: 'none', base: null, problem: `The remembered Cloudberry build cannot be played: ${why}` };
    }
    if (c.kind === 'stored' && !meta) {
        return { kind: 'none', base: null, problem: 'The stored Cloudberry build is gone (it was cleared, or the browser removed it).' };
    }
    if (meta) return { kind: 'stored', base: playUrl, meta };
    return { kind: 'none', base: null };
}

/** One line for the panel's build bar. */
export function describeSource(resolved) {
    if (!resolved || resolved.kind === 'none') return 'No Cloudberry build loaded';
    if (resolved.kind === 'stored') {
        const m = resolved.meta ?? {};
        const from = { zip: 'ZIP', folder: 'folder', url: 'copied from' }[m.sourceKind] ?? 'stored';
        const size = typeof m.bytes === 'number' ? `, ${(m.bytes / 1048576).toFixed(1)} MB` : '';
        return `Build ${m.build ?? '(no id)'} — ${from} ${m.sourceName ?? ''}${size}`.replace(/\s+/g, ' ').trim();
    }
    return `Build served at ${resolved.base}`;
}
