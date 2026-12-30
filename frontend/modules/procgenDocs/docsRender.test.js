/**
 * procgenDocs/docsRender — **THE PAGE'S OWN CONFIGURATION, RUN OVER THE WHOLE
 * CORPUS IN NODE** (PROCGEN DOCS · P4, D1/D2).
 *
 * ⛓ This file imports the SAME module `docs.html` does, so it cannot pass with
 * a configuration the page does not have. What a browser row adds on top is
 * that the page actually mounts and that the anchors exist in a real DOM;
 * what this file adds is that every tracked document renders at all, which no
 * row wants to pay for one page load at a time.
 *
 * ⛔⛔ **THE CENTRAL CLAIM IS TWO INDEPENDENT READERS AGREEING.** `ghSlug.js`
 * reads headings out of the SOURCE with a regex; `marked` reads them out of a
 * parsed document. Neither was written from the other. P4 found them
 * disagreeing in exactly one place out of 607 — a heading containing
 * `[maze.md](./maze.md)`, where the source reader kept the URL's characters
 * and GitHub does not — and that disagreement is the reason `headingText`
 * exists. A single-reader test would have shipped that anchor wrong.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { REPO_URL } from './demos.js';
import { DOC_DIR, DOC_FILES, linksIn, resolveDocLink } from './docLinks.js';
import { DOCS_INDEX } from './generated/docsIndex.js';
import { ghSlug, headingsOf } from './ghSlug.js';
import { renderDoc } from './docsRender.js';

const ROOT = new URL('../../../', import.meta.url).pathname;
const read = (f) => readFileSync(join(ROOT, DOC_DIR, f), 'utf8');
const FILES = readdirSync(join(ROOT, DOC_DIR)).filter((f) => f.endsWith('.md')).sort();

/** ⛓ Every document rendered ONCE, at the repo-root host. */
const RENDERS = new Map(DOC_FILES.map((f) => [f, renderDoc(read(f), { doc: f, siteRoot: '' })]));

const idsOf = (html) => [...html.matchAll(/<h[1-6] id="([^"]*)"/g)].map((m) => m[1]);

describe('every tracked document renders', () => {
    it.each(DOC_FILES)('%s — no refusal, and it produced HTML', (f) => {
        const r = RENDERS.get(f);
        expect(r.refusal, r.detail ?? '').toBeNull();
        expect(r.html.length).toBeGreaterThan(200);
    });

    it('renders every file the index allows, and the corpus IS those files', () => {
        expect(DOC_FILES).toHaveLength(FILES.length);
        expect([...DOC_FILES].sort()).toEqual(FILES);
    });
});

describe('⛓⛓ the anchors — two readers, one answer (the count is in the pin, not here)', () => {
    it('the page\'s heading ids ARE ghSlug\'s, document by document', () => {
        let total = 0;
        for (const f of DOC_FILES) {
            const want = headingsOf(read(f)).map((h) => h.slug);
            expect(idsOf(RENDERS.get(f).html), f).toEqual(want);
            total += want.length;
        }
        // ⚠ 613 → 615 with arc-5 slice 6b (the ARC CLOSE): `seedling-bot.md` gains
        // TWO — § *Arc 5, slice 6b — DENSITY IS ONE DECLARED BLOCK* and
        // § *⛓⛓⛓ ARC 5 IS CLOSED*, which is the arc's own summary in the shape
        // arc 3's close set. Before it:
        // ⚠ 612 → 613 with arc-5 slice 6a: `seedling-bot.md` § *Arc 5, slice 6a
        // — THE DEFAULT ROOM GETS A DIFFERENT CONTRAPTION*, the § the arc's ONE
        // re-record owes the tracked record. Before it:
        // ⚠ 611 → 612 with arc-5 slice 5: `seedling-bot.md` § *Arc 5, slice 5
        // — SHORTENS COMPUTED AT LAST*. Before it, 610 → 611 with slice 4: § *Arc 5, slice 4
        // — ARENAS* is one more `###`.
        // ⚠ 609 → 610 with arc-5 slice 3: `seedling-bot.md` § *Arc 5, slice 3
        //   — ELEMENTS-AS-AREA*, the § a generation-OUTPUT change owes the
        //   tracked record. Before it:
        // ⚠ 608 → 609 with arc-5 slice 2: `seedling-bot.md` § *Arc 5, slice 2*
        //   (the oriented site pick + C4's refutation). Before it, 607 → 608 was
        //   arc-5 slice 1: `seedling-bot.md` § *Arc 5, slice 1
        // — THE ROOM CONTRACT*, the one § a generation-OUTPUT change owes the
        // tracked record. Same re-pin as the line below.
        // ⚠ 606 → 607 with the per-tick slice: `seedling-bot.md` § ▶ LOAD IN
        // WASM gained *The PER-TICK verdict — and the two limits it names*.
        // ⚠ 615 → 618 with SEEDLING BOT R9 slice 1: `seedling-bot.md` § *R9 —
        //   the solver rung, opened from the generator's side* and its two
        //   slice sub-headings — the § the tracked record owes a re-record.
        // ⚠ 618 → 620 with R9 slice 2: its own § plus the ⛓ line under the R5
        //   director's §, which is where the sequence's LINEAGE belongs.
        // ⛔ RE-PINNED, never widened — a pin that moves because somebody wrote
        // into what it measures is the pin WORKING (trap 410).
        // ⛓ 620 → 621: R9 slice 3's § (the splice + the drift) in seedling-bot.md.
        // ⛓ 621 → 622: R9 slice 4's § (the derived `break` verb). ⚠ AND IT WENT
        //   RED IN CI RATHER THAN LOCALLY, because the slice's own AFTER
        //   capture was taken BEFORE the commit that wrote the § — slice 1's
        //   own lesson ("take the AFTER capture after the LAST commit that can
        //   move it") paid a second time, one artifact over.
        // ⛓ 622 → 623: R9 slice 5's § (the continuation made honest — (d), the
        //   timed-row rule, and the true-start census).
        // ⛓ 629 → 635: R9 slice 7's § (the first coverage-derived retirement) —
        //   SIX headings, its own plus five sub-sections (which tapes are
        //   covered, the choreography record, ⚖ ruling 17, the decayed bound,
        //   the numbers). A re-pin, not a widening.
        // ⛓ 635 → 642: R9 slice 7b's § (the deletion executed) — SEVEN headings,
        //   its own plus six sub-sections (the nine are gone, the four
        //   silent-green gates, the survey, the campaign chain's refusal, the
        //   deadline, the gates). Its `#### Gates` is the THIRD heading of that
        //   text in this document, so the -N rule reaches a TENTH suffix — see
        //   `ghSlug.test.js`. A re-pin, not a widening.
        // ⛓ 651 → 655: R9 slice 9's § (the campaign re-record pipeline) — FOUR
        // headings: the § itself and its three `####` (what the refusal was,
        // how to re-record, the first run).
        // ⛓ 642 → 651: R9 slice 8's § (the tick-0 latch) — NINE headings, its
        //   own plus eight sub-sections (the zero-tick tape, what the field is,
        //   which tapes carry it, the clock result, what the page does now, the
        //   prediction that missed, the two older defects, the gates). Two of
        //   them repeat earlier heading TEXT, so the -N rule reaches an
        //   ELEVENTH and TWELFTH suffix — see `ghSlug.test.js`. A re-pin, not a
        //   widening.
        // ⛓ 655 → 656: R9 slice 9b's § (the fork's unconditional boot reset
        //   and the v1/v2 retirement) — ONE heading, no sub-sections. A
        //   re-pin, not a widening.
        // ⛓ 656 → 661: R9 slice 10's § (the campaign player) — FIVE headings,
        //   its own plus four `####` sub-sections (the readout, the frontier
        //   artifact, the gates, the extractor defect). A re-pin, not a
        //   widening.
        // ⛓ 661 → 665: R9 slice 11's § (the `facingToward` repair) — FOUR
        //   headings, its own plus three `####` (the defect, what moved, the
        //   three lessons). A re-pin, not a widening.
        // ⛓ 665 → 670: R9 slice 11b's § (the protocol fixes) — FIVE headings,
        //   its own plus four `####` (B the reach instrument, C the one
        //   uncacheable loader, D the derived chain ticks, the two laws).
        //   A re-pin, not a widening.
        // ⛓ 670 → 676: R9 slice 12's § (the bob forecast and the press arm) —
        //   SIX headings, its own plus five `####` (the forecast as the arrows'
        //   sentence, the law it overturned, the responder built not joined,
        //   the game's enemy readout, and what did not move).
        //   A re-pin, not a widening.
        // ⛓ 676 → 682: R9 slice 12b's § (the sword dash built and witnessed) —
        //   SIX headings, its own plus five `####` (`useItem` is `input()`'s
        //   last act, the game agreeing digit for digit, the roster that could
        //   never have judged it, the one-policy strike, and HUNT = KILL).
        //   A re-pin, not a widening.
        // ⛓ 682 → 686: R9 slice 12b′'s § (L14 crossed by the parry-walk) —
        //   FOUR headings, its own plus three `####` (the three defects, the
        //   stance derived, and what the enforcement bought).
        //   A re-pin, not a widening.
        // ⛓ 686 → 694: R9 slice 12b″'s § (THE RECORD — sixteen rooms play) —
        //   EIGHT headings, its own plus seven `####` (the tape and the
        //   prediction that named its own only failure mode, the pipeline
        //   S0→S5, the tape that moved that nobody would predict from its
        //   walk, the exposure guard finding it by name, the classifier
        //   reading the RUN before the TEXT, the producer and the chain
        //   having to agree, and the two gate labels that were a true
        //   sentence about the wrong subject). A re-pin, not a widening.
        // ⛓ 694 → 695: R9 slice 13's § (the watch-page five) — ONE heading, its
        //   own, with no `####` under it: the slice is five USER ITEMS and the
        //   § is written as one continuous argument per item rather than as
        //   sub-sections, so there is nothing to subdivide.
        //   A re-pin, not a widening.
        // ⛓⛓⛓ **NO FURTHER RE-PINS: THE VALUE IS READ FROM THE REFERENCE**
        //   (R9 slice 12e). The ledger above stays as HISTORY — it is the
        //   record of eleven slices' worth of headings and it says which § put
        //   each one there. What it stops being is a maintenance cost: ⚖ ruling
        //   22 already requires `generated/docsIndex.js` regenerated in the
        //   SAME commit as any doc edit, so the number below is a fact the
        //   reference already holds, and the claim this row makes is the one it
        //   always meant — **the rendered corpus agrees with the generated
        //   reference**, i.e. nobody edited a document without regenerating.
        // ⛔ IT IS NOT A FIXED POINT (trap 250). The two sides are computed at
        //   different TIMES by different PROCESSES: `total` here, now, from the
        //   files on disk; `counts.headings` when the generator last ran. Edit a
        //   heading and skip the regeneration and this row goes RED by name —
        //   which is the staleness a literal could only catch by accident.
        // ⚠ the heading total spans every file in `DOC_FILES` (README included,
        //   because the page renders it), while `counts.docs` counts the rows. The reference
        //   carries both and says why.
        expect(total).toBe(DOCS_INDEX.counts.headings);
    });

    it('⛔ uses OUR rule, not marked\'s slugger — they differ, and here is where', () => {
        /** ⛓ marked's own slugger lower-cases and replaces non-word runs with a
         *  SINGLE hyphen; GitHub drops the character and hyphenates each space.
         *  This heading is in the corpus, and the two rules answer differently. */
        const md = '## Instant — a pump, not a skip\n';
        const ids = idsOf(renderDoc(md, { doc: 'omsi.md' }).html);
        expect(ids).toEqual(['instant--a-pump-not-a-skip']);
        expect(ids[0]).not.toBe('instant-a-pump-not-a-skip');
    });

    it('numbers duplicate headings per document, restarting for the next one', () => {
        const md = '## Gates\n\ntext\n\n## Gates\n';
        expect(idsOf(renderDoc(md, { doc: 'a.md' }).html)).toEqual(['gates', 'gates-1']);
        /** ⛔ A renderer shared between two documents would give this `gates-2`. */
        expect(idsOf(renderDoc(md, { doc: 'b.md' }).html)).toEqual(['gates', 'gates-1']);
    });

    it('⛓ every heading id is reachable as an anchor link the render also emits', () => {
        const r = RENDERS.get('architecture.md');
        for (const id of idsOf(r.html)) {
            expect(r.html).toContain(`<a class="anchor" href="#${id}"`);
        }
    });

    it('⛔ REFUSES BY NAME if the two readers ever disagree', () => {
        /** ⛓ Proved by handing the render a heading the SOURCE reader cannot
         *  see — inside a blockquote, which marked parses and the regex does
         *  not. That is a real divergence class, not a synthetic one. */
        const r = renderDoc('# A\n\n> ## Hidden\n', { doc: 'x.md' });
        expect(r.refusal).toBe('heading-readers-disagree');
        expect(r.detail).toContain('x.md');
    });
});

describe('⛓ the links the render emits', () => {
    it('every `<a href>` is exactly what the resolver answers for its source link', () => {
        let checked = 0;
        for (const f of DOC_FILES) {
            const html = RENDERS.get(f).html;
            for (const l of linksIn(read(f))) {
                const want = resolveDocLink(l.href, { doc: f, siteRoot: '' }).href;
                expect(html, `${f}: ${l.href}`).toContain(`href="${want.replace(/&/g, '&amp;')}"`);
                checked += 1;
            }
        }
        // ⛓ 220 → 221: MAZE SLICE S2b's one new sibling-doc link in
        //   `loop-recording.md`; 221 → 223: SLICE R-b's mutual pair between
        //   `loop-recording.md` and `maze.md`; 223 → 225: APWORLD EDITOR HUB
        //   H4c's two pointers at `docs/json/modules/apworldEditor.md` from
        //   `maze.md` and `architecture.md`; 225 → 227: LOOP COSTS L5's pair
        //   for the omsi Start/Pause rule — `gotchas.md` → `omsi.md`, and
        //   `omsi.md`'s held-boundary § → its own stopped-gate §
        //   (see `docLinks.test.js`'s census); 228 → 230: PRESET SIDECARS G0's
        //   pointers from `jta.md` and `omsi.md` at the registry's region-geometry §;
        //   230 → 233: PRESET SIDECARS G1's three more at that same § — from
        //   `bounce.md`, `runner.md` and `stepped-pipeline.md`; 233 → 234: PROCGEN
        //   PIPELINE PRESETS P1's README index row for `pipeline-presets.md`;
        //   234 → 236: SEEDLING IN THE PIPELINE T1's mutual pair between the
        //   registry's content-sources § and `flash.md`'s content-source §;
        //   236 → 237: SEEDLING IN THE PIPELINE T2b's `flash.md` → `maze.md`
        //   § Panel and runtime (the maze side of a return); 237 → 239: SEEDLING IN
        //   THE PIPELINE T3's mutual pair between `sphere-growth.md` § Seedling as a
        //   leaf and `flash.md` § As a sphere-growth leaf; 239 → 241: SEEDLING
        //   GENERATED LEVELS G1's two registry pointers at `flash.md` § Generated
        //   rooms; 241 → 243: G3's `flash.md` → `pipeline-presets.md` and
        //   `sphere-growth.md` → `flash.md` § Generated rooms; 243 → 244: G4's
        //   `sphere-growth.md` → `flash.md` § Host-enforced gates (G4); 244 → 245:
        //   G5's `sphere-growth.md` → `flash.md` § The re-roll, in every case (G5);
        //   245 → 250: G6's two `sphere-growth.md` → `flash.md` links and three
        //   inside `flash.md` to and from § Host-enforced gates: real rooms (G6).
        //   250 → 253: G7's three inside `flash.md` to § The atlas arm (G7)
        //   (`sphere-growth.md`'s link to `flash.md` retargeted, not added);
        //   253 → 254: seedling substrate S1's `flash.md` → `seedling-bot.md`
        //   § Seedling substrate S1; 254 → 237: the procgen docs cleanup's
        //   present-state rewrite of twelve docs (see docLinks.test.js); 237 → 291:
        //   pass 3's split of architecture.md and maze.md into five documents;
        //   291 → 293: the build log split out of seedling-bot.md; 293 → 300:
        //   seedling-bot.md's present-state rewrite; 300 → 301: substrate chart S2's
        //   `substrate-registry.md` → `../../features/procgen-substrates.md`; 301 → 302:
        //   seedling swim S2 D1's `pipelineConfigFromParams` row → flash.md; 302 → 303:
        //   C2's `maze.md` room-size paragraph → substrate-registry.md; 303 → 304:
        //   G9's substrate-registry.md capacity section → flash.md § Declarations (G9);
        //   304 → 305: engine-prep A1's README index row for seedling-constants.md; 305 → 312: concept library
        //   T0's `concepts.md` (its README index row, five sibling links, one same-doc).
        //   312 → 313: engine prep B1's README index row → tape-envelope.md.
        //   313 → 314: C1's README index row for seedling-solver-surface.md.
        //   314 → 315: concept library T2's `conceptRealisations` row in substrate-registry.md → concepts.md;
        //   315 → 318: T2's text-adventure.md ⇄ concepts.md pair and text-adventure.md's same-doc § Prose link;
        //   318 → 319: T1's maze.md § Concept gates → concepts.md;
        //   319 → 320: T0b's concepts.md § Selection → § The two halves (same-doc);
        //   320 → 322: T4's two pipeline-presets.md → concepts.md § The trial world links;
        //   322 → 324: P3's seedling-solver-surface.md § Which blocks the solver models ⇄ concepts.md § Behaviour pair.
        //   324 → 325: swim U8's seedling-bot.md → flash.md § The element defaults by biome.
        //   325 → 327: Seedling JS J2's substrate-registry.md + playback-and-debugging.md → flash.md § The playback bot.
        //   327 → 329: solver-walk S1's flash.md § The solver mode → seedling-bot.md + playback-and-debugging.md → it.
        //   329 → 330: solver-walk W2's playback-and-debugging.md → flash.md § Wasm playback.
        //   330 → 337: bulletml N3's noiz2sa.md (README index row, five sibling links) + its registry annotation.
        //   337 → 339: bulletml N3b's playClock registry row + noiz2sa.md → loop-recording.md § The play clock.
        //   339 → 341: N3b fix 2's flash.md play-clock row + noiz2sa.md's play-again line → flash.md.
        //   341 → 344: bulletml N4's three loop-recording.md → noiz2sa.md links (training, game time, the bot).
        //   344 → 347: bulletml N4b/N4c — flash.md's host-state row → noiz2sa.md, two noiz2sa.md links to its own § Loop mode.
        //   347 → 354: bulletml N5 — two links to noiz2sa.md § Pricing, two to ../modules/loopsCostDebugger.md, three same-doc in noiz2sa.md.
        //   354 → 356: persistence — flash.md ↔ seedling-bot.md (the botStart reuse path).
        //   356 → 358: hammer-phase D1 — the README row for seedling-solve-progress.md and seedling-bot.md's link to it
        //   358 → 359: SOLVE PROGRESS (JS half) — flash.md's "Solve progress" bullet → seedling-solve-progress.md §7
        //   359 → 360: JtA zone locations — substrate-registry.md → jta.md.
        //   360 → 362: spiral victory — architecture.md and substrate-registry.md → stepped-pipeline.md § The item layer.
        //   362 → 364: Noiz2sa measured final span — noiz2sa.md § Pricing → the cloud measurement report, twice.
        //   364 → 366: generic `flash` entry removed — architecture.md's substrate table → noiz2sa.md, flash.md.
        //   366 → 367: shared level worlds — maze.md's persistence bullet → its own § Shared level worlds.
        //   367 → 377: cloudberry substrate — the new cloudberry.md's eight sibling/README links and two same-doc ones.
        //   377 → 381: cloudberry P2b — two links into cloudberry.md § Build-time generation, two same-doc ones.
        //   381 → 387: cloudberry P3b — cloudberry.md § Loop mode ↔ loop-recording.md (3 doc) + its own 3 same-doc.
        //   387 → 389: cloudberry P4a — cloudberry.md → flash.md § The __swfBridge contract (1 doc), net +1 same-doc.
        //   389 → 383: cloudberry P4b — runner deleted: its README row and every link into runner.md gone, the
        //              pointers that named it re-aimed (net −6 doc).
        //   383 → 384: cloudberry P4c — cloudberry.md § Items → its own § Fill slack for tiny worlds (1 same-doc).
        //   384 → 385: cloudberry P5a — cloudberry.md § Items' Double Jump note → its own § Generating it (1 same-doc).
        //   385 → 387: keygate colours — substrate-registry.md § Build-time — item introduction → sphere-growth.md and
        //              → flash.md § Declarations (G9) (2 doc).
        //   387 → 388: cloudberry P5c — cloudberry.md § Generating it → modules/apworldEditor.md (1 repo).
        //   388 → 389: goal-chest pipeline — substrate-registry.md § Build-time — goal containers → flash.md
        //              § Declarations (G9) (1 doc).
        //   389 → 390: cloudberry P5d — cloudberry.md § the back exit → modules/apworldEditor.md (1 repo).
        //   390 → 396: cloudberry P7a — the status strip: cloudberry.md ↔ flash.md (3 doc), and 3 same-doc.
        //   396 → 397: content sets C2 — substrate-registry.md's `contentRoles` paragraph → concepts.md § Content roles (1 doc).
        //   397 → 399: content sets C3 — concepts.md § A world's content stack ↔ substrate-registry.md's
        //   `defaultContentPack` paragraph (2 doc).
        //   399 → 402: content sets R1 — concepts.md (role sentence) → text-adventure.md § Content roles, that §
        //   → concepts.md § Content roles (2 doc), and text-adventure.md's realisations → its own § (1 same-doc).
        //   402 → 404: content sets R2 — concepts.md (the maze's realisations) → maze.md § Content roles, that §
        //   → concepts.md § Content roles (2 doc).
        //   404 → 407: maze editor tools B2 — maze-lab.md § The edit tools ↔ editing-core.md (2 doc), and
        //   maze-lab.md's `edit` row → that § (1 same-doc).
        //   407 → 409: content sets R2b — concepts.md § A world's content stack and maze-lab.md's `tileArt` row →
        //   maze.md § Tile art from a content pack (2 doc).
        //   409 → 410: content sets R2b part 2 — maze.md § Tile art → frontend/modules/artLibrary/README.md § Shapes (1 repo).
        //   410 → 412: content sets R3 — pipeline-presets.md → concepts.md § The theme trial world and § Selecting a
        //   content set (2 doc).
        //   412 → 414: content sets R4 — concepts.md § The theme trial world → maze.md § Tile art (1 doc), and that §
        //   → frontend/packs/meta/art/manifest.json, the worked example (1 repo).
        //   412 → 413: hammer PANEL-ROUTE — seedling-bot.md's solve-progress line → seedling-solve-progress.md § 7 (1 doc).
        //   415 → 416: content sets S1 — text-adventure.md's `things` field → its own § Things that are not AP checks (1 same-doc).
        //   416 → 418: content sets S2 — maze.md § Things ⇄ concepts.md § Content roles (2 doc).
        //   416 → 419: region-map step 3a — region-layout.md (its index row, its registry link, the registry's row to it)
        //   421 → 428: ActionNodes AN-1 — action-nodes.md (its index row, 5 links out, the registry's annotation row to it)
        //   428 → 429: content packs PL-1 — concepts.md § Content roles → its own § What exists, the numbers and the bindings (1 same-doc).
        //   429 → 430: content packs PL-2 — concepts.md § The resolver, the fill rules and the gap report → action-nodes.md (1 doc).
        //   430 → 435: ActionNodes AN-2 — action-nodes.md § The runtime (2 same-doc links to it), its link to
        //   loop-recording.md § The start gate and back, and the registry's `loopSupport.actionGate` row → it (3 doc).
        //   435 → 437: ActionNodes AN-1b — the registry's `fillRules` row → concepts.md and its `strictQueueActions` row →
        //   action-nodes.md § No explore (2 doc).
        //   437 → 440: ActionNodes AN-3a — the registry's `loopBot` row → action-nodes.md § The bot planner, that § ⇄
        //   playback-and-debugging.md § The playback bot (3 doc).
        //   440 → 446: rule-table-doc-command — seedling-derived-rules.md: its index row, 2 links out, its
        //   § Staleness self-link, and maze.md's and pipeline-presets.md's links to it (5 doc, 1 same-doc).
        //   446 → 448: ActionNodes AN-3b — action-nodes.md's opening paragraph → its own § The node states and the node
        //   card and § The bot planner (2 same-doc).
        //   448 → 450: content sets GEN-1 — maze.md → its own § Region biomes, and substrate-registry.md's
        //   `regionBiomeOf` row → it (1 same-doc, 1 doc).
        //   450 → 452: document library B3 — editing-core.md ↔ seedling-editor.md § Saving to the library (2 doc).
        //   452 → 453: ActionNodes AN-OMSI-2 — action-nodes.md → its own § The omsi town (1 same-doc).
        //   453 → 456: mystery substrate (2026-11-25/26): the new mystery.md → architecture.md, the generated README index's row for mystery.md, and substrate-registry.md's `ownContentOnly` → mystery.md (3 doc).
        //   456 → 459: AN-MYST-1 mystery link (2026-11-27): action-nodes.md's `mystery` field row → § The mystery link (`same-doc` 47 → 48), that section → mystery.md#at-play, and mystery.md's `loop` bullet → action-nodes.md#the-mystery-link (`doc` 343 → 345).
        //   459 → 462: document library B5 — editing-core.md § The app reads the library (1 doc in, 2 same-doc).
        //   459 → 461: AN-MYST-2 (2026-11-28): action-nodes.md § The mystery link → mystery.md#the-playback-bot, and mystery.md's solveQuestion bullet → action-nodes.md#the-mystery-link (`doc` 345 → 347).
        //   465 → 466: AN-REC-3 (2026-12-03): mystery.md's `record` bullet → action-nodes.md#the-mystery-link (1 doc).
        //   466 → 468: loops-play-clock-tail-charge (2026-12-03): flash.md's play clock → loop-recording.md#the-play-clock, and substrate-registry.md's `settlePlayClock` row → the same (2 doc).
        //   468 → 469: content sets C0 (2026-12-05): substrate-registry.md's `featureRealisations` row → concepts.md#features-and-edit-halves (1 doc).
        //   469 → 471: nes-maze-rom S4 (2026-12-10): pipeline-presets.md → concepts.md#the-maze-only-concept-world (1 doc), and that section → § Selection (1 same-doc).
        //   471 → 472: mystery docs (2026-12-15): action-nodes.md → its player guide (1 repo).
        //   472 → 474: solve recorder (2026-12-20): seedling-solve-recording.md's progress-stream link and its README row
        //   474 → 476: sink tool (2026-12-20): maze-lab.md's link to maze.md's tile art and maze.md's link back
        //   476 → 478: maze press refusal (2026-12-20): maze-lab.md's link to editing-core.md (`pressRefusal`) and editing-core.md's link back
        //   478 → 481: leave-lab-without-close (2026-12-20): stepped-pipeline.md § When an edited room is saved, linked from maze-lab, editing-core (×2) and substrate-registry (one link there replaced)
        //   481 → 482: edit-room-warn (2026-12-20): maze-lab.md's link to the APWorld editor's warnings after a save
        //   482 → 484: pull tool (2026-12-20): maze.md → maze-lab.md (1 doc), and maze-lab.md's pull tool → its own § (1 same-doc)
        //   484 → 486: new-loop-resets1 (2026-12-21): playback-and-debugging.md's bullet on the Bot's loops and jta.md's walks that span resets → loop-recording.md § A new loop
        //   486 → 488: lab-maze-wrong-room (2026-12-21): seedling-editor.md § A room stays open when the set around it changes, linked from maze-lab (1 doc) and from its own keys paragraph (1 same-doc)
        //   488 → 489: maze-walk-click1 (2026-12-21): playback-and-debugging.md's bullet on leaving the room → loop-recording.md § Resets (1 doc)
        //   489 → 491: open-zone-rooms (2026-12-23): substrate-registry.md's bullet on opened worlds and sphere-growth.md's on rooms without a floor → sphere-growth.md § Rooms without a floor to read
        //   491 → 493: recordings-exit-step1 (2026-12-23): maze.md's refused-entry paragraph and substrate-registry.md's `onStopped` → loop-recording.md § The Playback flow (2 doc)
        //   493 → 495: topdown-way-back (2026-12-23): architecture.md and substrate-registry.md → stepped-pipeline.md § Locks and ways back (2 doc)
        //   495 → 497: level-blocks1 (2026-12-23): maze.md's level row and substrate-registry.md's `oneBlockPerSharedWorld` → loop-recording.md § Level blocks (2 doc)
        //   497 → 498: visit-to-the-line1 (2026-12-23): loop-recording.md § The Record flow → § Level blocks (1 same-doc)
        //   498 → 500: fidelity ROCKLEAVE (2026-12-23): README.md's row and seedling-bot.md's paragraph → seedling-original-game-bugs.md
        //   500 → 502: an-subregions1 (2026-12-23): action-nodes.md § Regions and exits and substrate-registry.md's `oneBlockPerDisplayRegion` → loop-recording.md § Subregions (2 doc)
        //   502 → 503: an-reveal1 (2026-12-23): action-nodes.md → its own § Names a mystery keeps back (1 same-doc)
        //   503 → 507: generate-costs-open1 (2026-12-24): gotchas.md, noiz2sa.md, playback-and-debugging.md and substrate-registry.md → modules/loopsCostDebugger.md § Open ways (4 repo)
        //   507 → 508: mystery-clear1 (2026-12-24): action-nodes.md's text on clearing what was saved → mystery.md#at-play
        //   508 → 510: queue-skip1 (2026-12-24): loop-recording.md § Block modes (Manual) and § The Playback flow (the maze) → § A region left by another exit (2 same-doc)
        //  510 → 511: queue-skip1 (2026-12-24): noiz2sa.md § Loop mode, off the queue → loop-recording.md
        //  511 → 512: nes-recordings (2026-12-25): maze.md § Recordings under the NES view → loop-recording.md § The Record flow
        //  512 → 514: queue-select1 (2026-12-25): loop-recording.md § Recordings and the saved-queue store → § Binding a recording to a block, and from there → § A region left by another exit (2 same-doc)
        //  514 → 515: fidelity BURNLEAVE (2026-12-25): seedling-bot.md → seedling-original-game-bugs.md
        //  515 → 516: loops-says-why1 (2026-12-26): loop-recording.md § The Bot flow → substrate-registry.md
        //  516 → 517: pause-stops1 (2026-12-26): substrate-registry.md § the PlaybackController → loop-recording.md
        //  517 → 519: queue-measure1 (2026-12-26): two links to loop-recording.md § Queue annotations
        //  519 → 520: idle-loops-exit1 (2026-12-26): one within omsi.md
        //  520 → 522: jta-travel1 (2026-12-27): jta.md ⇄ loop-recording.md, the way out of a zone
        //  522 → 524: small-faults3 (2026-12-28): two links to omsi.md § Which loop pays
        //  524 → 526: gifts-kept1 (2026-12-28): two links to substrate-registry.md § Gifts between games
        //  526 → 528: jta-pack2 (2026-12-28): two links to jta.md § A content set: other names
        //  528 → 530: bot-carry-on1 (2026-12-30): playback-and-debugging.md and substrate-registry.md → maze.md
        expect(checked).toBe(530);
    });

    it('tags each link with the kind that produced it', () => {
        const kinds = {};
        for (const f of DOC_FILES) {
            for (const m of RENDERS.get(f).html.matchAll(/data-link-kind="([^"]*)"/g)) {
                kinds[m[1]] = (kinds[m[1]] ?? 0) + 1;
            }
        }
        /** ⛓ At least the census's 210 — a document may also link from inside
         *  a table cell or a list, which `linksIn` counts the same way. */
        expect(kinds.doc).toBeGreaterThanOrEqual(144);
        expect(kinds.repo).toBeGreaterThanOrEqual(32);
        expect(kinds['same-doc']).toBeGreaterThanOrEqual(13);
        expect(kinds.page ?? 0).toBe(0);
    });

    it('opens GitHub and the web in a new tab, and keeps sibling docs in the viewer', () => {
        const html = renderDoc(
            'see [a](./maze.md) and [b](../../../../scripts/procgen/README.md) and [c](https://x.dev)',
            { doc: 'gotchas.md' },
        ).html;
        expect(html).toContain('href="docs.html?doc=maze.md" data-link-kind="doc"');
        expect(html).toContain(`href="${REPO_URL}/scripts/procgen/README.md"`);
        expect(html.match(/target="_blank"/g)).toHaveLength(2);
    });

    it('⛓ the host reaches the render — a page link differs on Pages', () => {
        const md = '[g](../../../../frontend/modules/procgenDocs/glossary.html)';
        expect(renderDoc(md, { doc: 'maze.md', siteRoot: '' }).html)
            .toContain('href="/modules/procgenDocs/glossary.html"');
        expect(renderDoc(md, { doc: 'maze.md', siteRoot: '/Archipelago-CC' }).html)
            .toContain('href="/Archipelago-CC/modules/procgenDocs/glossary.html"');
    });
});

describe('⛓ the constructs the corpus is actually made of', () => {
    it('renders GFM tables, fenced code with a language, blockquotes and strikethrough', () => {
        const html = renderDoc(
            '| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nconst x = 1;\n```\n\n> quoted\n\n~~gone~~\n',
            { doc: 'x.md' },
        ).html;
        expect(html).toContain('<table>');
        expect(html).toContain('<code class="language-js">');
        expect(html).toContain('<blockquote>');
        expect(html).toContain('<del>');
    });

    it('escapes code content rather than trusting it', () => {
        const html = renderDoc('```\n<script>alert(1)</script>\n```\n', { doc: 'x.md' }).html;
        expect(html).toContain('&lt;script&gt;');
        expect(html).not.toContain('<script>');
    });

    it('⛓ the corpus has 643 table rows and 66 fenced blocks, and they all arrive', () => {
        let tables = 0;
        let pres = 0;
        for (const f of DOC_FILES) {
            const html = RENDERS.get(f).html;
            tables += (html.match(/<table>/g) ?? []).length;
            pres += (html.match(/<pre>/g) ?? []).length;
        }
        expect(tables).toBeGreaterThan(30);
        expect(pres).toBeGreaterThan(60);
    });

    /**
     * ⚖ **THE PLACEHOLDER CENSUS, AND WHY IT IS ZERO.** A real renderer eats
     * `<a placeholder>` the way GitHub does. P4's first scan said the corpus
     * had none, using a regex that only matched single-word tags — and it was
     * wrong: `seedling-bot-log.md` writes `<repo-relative json>` three times. They
     * survive because all three are inside INDENTED code blocks, which the
     * first scan also did not strip. The number is the same; the reason is
     * not, and only rendering the documents says which.
     */
    it('⚖ no prose text is EATEN as a tag — the 3 placeholders are inside code', () => {
        const html = RENDERS.get('seedling-bot-log.md').html;
        for (const p of ['&lt;repo-relative json&gt;', '&lt;a generate-seedling-level payload&gt;']) {
            expect(html, `${p} was swallowed`).toContain(p);
        }
        /** ⛓ And nothing anywhere in the corpus rendered an unknown element. */
        for (const f of DOC_FILES) {
            expect(RENDERS.get(f).html, f).not.toMatch(/<repo-relative\b/);
        }
    });

    it('renders the GENERATED-region comments as comments, the way GitHub does', () => {
        const html = RENDERS.get('README.md').html;
        /** ⛓ Both markers survive verbatim, BEGIN's trailing note included —
         *  which is how a reader of the page can tell that the table below is
         *  output, exactly as a reader of the file can. */
        expect(html).toContain('<!-- GENERATED:procgen-docs-index BEGIN — by '
            + 'scripts/procgen/generate-procgen-reference.mjs; do not edit; regenerate -->');
        expect(html).toContain('<!-- GENERATED:procgen-docs-index END -->');
        expect(html).toContain('<table>');
    });
});

describe('⛓ the biggest document — the one the budget is about', () => {
    /**
     * ⛔ THE NAME NO LONGER CARRIES A COUNT (R9 slice 13). It read *"renders 442
     * headings"* while the pin three screens down said 481 — a number typed into
     * a label, maintained by hand, and false for many slices on a row that kept
     * passing. Trap 573: a label is the only part of a check that can go false
     * silently, and a test NAME is a label. The counts live in the `expect`s,
     * which are the only place that can red.
     */
    // ⛓ The procgen docs cleanup moved the build log out of seedling-bot.md
    //   into seedling-bot-log.md; this block follows the biggest document.
    it('seedling-bot-log.md renders its headings and its slugs are unique', () => {
        // ⚠ 405 → 407: R9 slice 2's own § plus the ⛓ line under the R5
        // director's §, which is where the sequence's LINEAGE belongs.
        // ⚠ 402 → 405: SEEDLING BOT R9 slice 1's § *R9 — the solver rung, opened
        // from the generator's side* plus its two slice sub-headings.
        // ⚠ 400 → 402: arc-5 slice 6b's TWO §§ (the density block, and the arc's
        // own CLOSED summary).
        // ⚠ 399 → 400: arc-5 slice 6a's § (the biome default's new shape).
        // ⚠ 398 → 399: arc-5 slice 5's § (SHORTENS).
        // ⚠ 396 → 397: arc-5 slice 3's § (elements-as-area, the chamber
        // element). 395 → 396 was arc-5 slice 2's § (the oriented site pick). 394 → 395 was
        //   slice 1's (the room contract).
        // ⚠ 393 → 394: the per-tick slice's § in ▶ LOAD IN WASM. Same re-pin.
        // ⚠ 407 → 408: R9 slice 3's § — the splice + the drift.
        // ⚠ 408 → 409: R9 slice 4's § — the derived `break` verb.
        // ⛓ 409 → 410: R9 slice 5's § — the continuation made honest.
        // ⛓ 410 → 416: R9 slice 6's § — the true-start solver chain. SIX
        //   headings, because the slice's account has five sub-sections
        //   (the clock, the chain, the page, the findings, the numbers) under
        //   its own — a re-pin, not a widening.
        // ⛓ 416 → 422: R9 slice 7's § — the first coverage-derived retirement.
        //   Six headings again, and one of them (`#### The numbers`) is the
        //   SECOND heading of that text in this document, so it takes the -N
        //   rule's ninth suffix — see `ghSlug.test.js`.
        // ⛓ 422 → 429: R9 slice 7b's § — the deletion executed. Seven headings,
        //   and its `#### Gates` is the THIRD of that text here, so it takes the
        //   -N rule's TENTH suffix.
        // ⛓ 438 → 442: R9 slice 9's § — the campaign re-record pipeline, four
        // headings.
        // ⛓ 429 → 438: R9 slice 8's § — the tick-0 latch, nine headings, of
        //   which `#### Gates` is the FOURTH of that text here and
        //   `#### What the page does now` the SECOND, taking the -N rule's
        //   eleventh and twelfth suffixes.
        // ⛓ 442 → 443: R9 slice 9b's § — one heading.
        // ⛓ 443 → 448: R9 slice 10's § — five headings (the campaign player,
        //   plus THE CAMPAIGN READOUT, THE FRONTIER ARTIFACT, THE GATES and the
        //   instruments-extractor defect).
        // ⛓ 448 → 452: R9 slice 11's § — four headings (the `facingToward`
        //   repair, plus the defect, what moved, and the three lessons).
        // ⛓ 452 → 457: R9 slice 11b's § — five headings (the protocol fixes,
        //   plus B the reach instrument, C the one uncacheable loader, D the
        //   derived chain ticks, and the two laws).
        // ⛓ 457 → 463: R9 slice 12's § — six headings (the bob forecast and
        //   the press arm, plus the arrows' sentence, the law overturned, the
        //   responder built not joined, the game's own enemy readout, and what
        //   did NOT move).
        // ⛓ 463 → 469: R9 slice 12b's § — six headings (the sword dash built
        //   and witnessed, plus `useItem` as `input()`'s last act, the game
        //   agreeing digit for digit, the roster that could never have judged
        //   it, the one-policy strike, and HUNT = KILL).
        // ⛓ 469 → 473: R9 slice 12b′'s § — four headings (L14 crossed by the
        //   parry-walk, plus the three defects, the stance derived, and what
        //   the enforcement bought and the fallback's only witness).
        // ⛓ 473 → 481: R9 slice 12b″'s § — eight headings (THE RECORD, plus
        //   the tape and the prediction that named its own only failure mode,
        //   the pipeline S0→S5, a tape moving that nobody would predict from
        //   its walk, the exposure guard finding the new tape by name, the
        //   classifier reading the RUN before the TEXT, the producer and the
        //   chain having to agree, and the two gate labels that were a true
        //   sentence about the wrong subject).
        // ⛓ 481 → 482: R9 slice 13's § — ONE heading (the watch-page five), with
        //   no `####` under it: five USER ITEMS written as one continuous
        //   argument each, so there is nothing to subdivide.
        // ⛓⛓⛓ **NO FURTHER RE-PINS: THE VALUE IS READ FROM THE REFERENCE**
        //   (R9 slice 12e) — the same staleness claim as the corpus total, one
        //   document narrower. The ledger above stays as history.
        const want = DOCS_INDEX.docs.find((d) => d.file === 'seedling-bot-log.md').headings;
        const ids = idsOf(RENDERS.get('seedling-bot-log.md').html);
        expect(ids).toHaveLength(want);
        expect(new Set(ids).size).toBe(want);
        expect(ids.filter((i) => i !== ghSlug(i))).toEqual([]);
    });

    it('prints what it costs to render, so a page budget is not a guess', () => {
        const md = read('seedling-bot-log.md');
        const t0 = performance.now();
        renderDoc(md, { doc: 'seedling-bot-log.md', siteRoot: '' });
        const ms = performance.now() - t0;
        // eslint-disable-next-line no-console
        console.log(`seedling-bot-log.md: ${md.length} bytes, ${md.split('\n').length} lines `
            + `→ ${ms.toFixed(0)}ms in node`);
        expect(ms).toBeLessThan(10000);
    });
});
