/**
 * procgenCore/labSetList — **THE APP'S "LAB SETS" LIST, ITS DECISIONS** (document library B6).
 *
 * Pure: no DOM, no IndexedDB, no import. The Presets panel's section (`presets/labSetsSection.js`) reads the
 * library and hands the answers here; every rule below is a vitest row (`labSetList.test.js`).
 *
 *   · THE ROWS (`labSetRowsOf`): one per lineage, NEWEST FIRST (by its newest entry's `saved_at`), each with ALL its
 *     entries, newest first — numbered versions and drafts alike. A draft is marked; a won't-play draft carries its
 *     reason (⚖ the maintainer, study Q5 "drafts visible"). Built from `inventory()` + `entriesOf()` — the same two reads
 *     the lab's own "Recent sets" makes; B3's row builder (`recentRowsOf`) keeps only a lineage's NEWEST version,
 *     and this list shows every version, so it is a second builder over the same reads, not a copy of that one.
 *   · LOADABLE OR NOT (`loadBlockOf`): a won't-play draft, or an entry with no rules member (every draft holds the
 *     set and its overlay only), is listed with Load DISABLED and the reason.
 *   · THE READS (`memberReadsOf`): every member BY FINGERPRINT (`{idKey, docId, contentHash}`), for the library's
 *     `get`, which recomputes the hash.
 *   · THE PLAN (`loadPlanOf`): every member `held` → the documents; ANY other answer (`absent`, `mismatch`,
 *     `corrupt`, `unavailable`, `failed`) → a refusal naming each one, and NO document — the panel then loads nothing,
 *     not even the members it could read.
 *
 * ⛔ GAME-NEUTRAL (⚖ no single-game code in shared modules): nothing here names a substrate or a game. The entry's
 *   `substrate` is a string the writer stored; it is shown, never branched on, so a set another lab writes lists the
 *   same way. A word pin in the test holds it.
 */

/** Library roles → what the list calls them (data from the writer; an unknown role is shown as itself). */
const ROLE_WORDS = Object.freeze({ set: 'set', overlay: 'overlay', rules: 'rules', atlas: 'atlas' });

/** Why a Load is disabled. */
export const LOAD_BLOCK = Object.freeze({
    wontPlay: 'wont-play',
    noRules: 'no-rules',
});

const time = (e) => (Number.isFinite(e?.saved_at) ? e.saved_at : 0);

/** Newest first: by `saved_at`, then the higher seq, then the entry id (a stable order). */
const newestFirst = (a, b) => time(b) - time(a)
    || (Number.isInteger(b.seq) ? b.seq : -1) - (Number.isInteger(a.seq) ? a.seq : -1)
    || (a.entry_id < b.entry_id ? -1 : a.entry_id > b.entry_id ? 1 : 0);

/**
 * Why this entry cannot be loaded, or null when it can.
 * @returns {{code: string, why: string}|null}
 */
export function loadBlockOf(entry) {
    const wont = entry?.wont_play?.why ?? null;
    if (wont) return { code: LOAD_BLOCK.wontPlay, why: `won't play: ${wont}` };
    if (!(entry?.members ?? []).some((m) => m.role === 'rules')) {
        return {
            code: LOAD_BLOCK.noRules,
            why: entry?.draft ? 'a draft holds no rules (the set and its overlay only)' : 'this version holds no rules',
        };
    }
    return null;
}

/** One list row for an entry. */
export function versionRowOf(entry) {
    return {
        entry_id: entry.entry_id,
        seq: Number.isInteger(entry.seq) ? entry.seq : null,
        draft: entry.draft === true,
        saved_at: time(entry),
        saved_because: entry.saved_because ?? null,
        substrate: typeof entry.substrate === 'string' ? entry.substrate : null,
        label: entry.label ?? null,
        wontPlay: entry.wont_play?.why ?? null,
        members: entry.members ?? [],
        block: loadBlockOf(entry),
    };
}

/**
 * The list: lineages newest first, each with every entry newest first.
 * @param {Array<{lineage_id: string, label?: string|null}>} lineages  `inventory().lineages`
 * @param {Map<string, object[]>} entriesByLineage  `entriesOf(id).entries` per lineage
 */
export function labSetRowsOf(lineages, entriesByLineage) {
    const rows = (lineages ?? []).map((l) => {
        const entries = [...(entriesByLineage.get(l.lineage_id) ?? [])].sort(newestFirst);
        const newest = entries[0] ?? null;
        return {
            lineage_id: l.lineage_id,
            label: l.label ?? newest?.label ?? '(unnamed set)',
            substrate: newest?.substrate ?? null,
            latest: newest ? time(newest) : 0,
            versionCount: entries.filter((e) => !e.draft).length,
            draftCount: entries.filter((e) => e.draft).length,
            versions: entries.map(versionRowOf),
        };
    });
    return rows.sort((a, b) => b.latest - a.latest || (a.lineage_id < b.lineage_id ? -1 : 1));
}

/** A version's name, for the panel and the load notification. */
export function versionNameOf(lineageLabel, row) {
    return `${lineageLabel} ${row.draft ? 'draft' : `v${row.seq}`}`;
}

/** Every member, read by fingerprint. */
export function memberReadsOf(entry) {
    return (entry?.members ?? []).map((m) => ({
        role: m.role,
        ref: { idKey: m.id_key ?? null, docId: m.doc_id ?? null, contentHash: m.content_hash },
    }));
}

/** A non-`held` answer, by name (never a fallback). */
export function memberRefusalOf(role, ref, answer) {
    const what = `${ROLE_WORDS[role] ?? role} ${ref.docId ?? '(no id)'} @ ${ref.contentHash}`;
    switch (answer?.status) {
    case 'absent': return `the ${what} is not in the library (absent)`;
    case 'mismatch': return `the library holds ${ref.docId} only as ${(answer.heldHashes ?? []).join(', ')}, not ${ref.contentHash} (mismatch)`;
    case 'corrupt': return `the stored ${what} is corrupt (corrupt): ${answer.why}`;
    case 'unavailable': return `the library is unavailable (unavailable): ${answer.why}`;
    default: return `the ${what} answered ${answer?.status ?? 'nothing'}${answer?.why ? `: ${answer.why}` : ''}`;
    }
}

/**
 * What a Load does with the answers: all `held` → `{ok: true, docs: [{role, doc}]}`; otherwise
 * `{ok: false, refusals: [text]}` and no document at all.
 * @param {Array<{role: string, ref: object, answer: object}>} reads
 */
export function loadPlanOf(reads) {
    if (!reads.length) return { ok: false, refusals: ['this version names no members'] };
    const refusals = reads.filter((r) => r.answer?.status !== 'held').map((r) => memberRefusalOf(r.role, r.ref, r.answer));
    if (refusals.length) return { ok: false, refusals };
    return { ok: true, docs: reads.map((r) => ({ role: r.role, doc: r.answer.doc })) };
}

/** The list's own status line for a read that did not answer `ok`, by name (no silent empty list). */
export function listStatusOf(answer) {
    switch (answer?.status) {
    case 'ok': return (answer.lineages ?? []).length ? null : 'No lab sets saved yet (the library is empty).';
    case 'absent': return `No lab sets saved yet — ${answer.why ?? 'no library in this browser'}.`;
    case 'unavailable': return `Lab sets unavailable — ${answer.why}.`;
    case 'failed': return `Lab sets could not be read — ${answer.why}.`;
    default: return `Lab sets could not be read — the library answered ${answer?.status ?? 'nothing'}.`;
    }
}

/** A short "when" for a row: `YYYY-MM-DD HH:MM` in the viewer's local time. */
export function whenOf(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '—';
    const d = new Date(ms);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** The room count of a set member's document (null when it is not a set of rooms). */
export function roomCountOf(doc) {
    return Array.isArray(doc?.rooms) ? doc.rooms.length : null;
}
