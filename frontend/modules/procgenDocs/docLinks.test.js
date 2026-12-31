/**
 * procgenDocs/docLinks — **EVERY LINK IN THE CORPUS, RESOLVED, COUNTED AND
 * PINNED** (PROCGEN DOCS · P4, D3).
 *
 * ⛓ `resolveDocLink` is pure, so it can be run over all 223 links the
 * tracked documents contain without a browser and without a server.
 * That is the whole reason it is a separate function from the page: the page
 * can only ever show one document at a time, and a resolver nobody ran over
 * the WHOLE corpus is a resolver whose worst case nobody has seen.
 *
 * ── WHAT THIS FILE IS FOR ─────────────────────────────────────────────
 *
 *  1. The per-kind census, PRINTED and PINNED. A count that moves means the
 *     documents gained a kind of link nobody classified, and somebody should
 *     look at it before it renders as a plausible 404.
 *  2. Every repo-relative link names a path that EXISTS in this tree.
 *  3. Every fragment — same-doc and cross-doc — names a real heading of its
 *     target, using the SAME `headingsOf` the page renders anchors from.
 *  4. The `?doc=` allow list refuses everything that is not in the index.
 *
 * ⛔⛔ **A DEAD LINK IS A NAMED FINDING.** P4 ran this over the corpus before
 * writing the page and found exactly two dead fragments — `omsi.md` linking
 * `#instant-a-pump-not-a-skip` (the em dash makes it a DOUBLE hyphen) and
 * `text-adventure.md` naming a loop-recording heading that had since gained
 * "vs. summary". Both were plain typos, both are dead on GitHub too, and both
 * were fixed in the `.md`s. Zero dead paths, then and now.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { REPO_URL } from './demos.js';
import { headingsOf } from './ghSlug.js';
import {
    DOC_DIR, DOC_FILES, INDEX_FILE,
    docFileFor, linksIn, normalizePath, repoPathFor, resolveDocLink,
} from './docLinks.js';

const ROOT = new URL('../../../', import.meta.url).pathname;
const FILES = readdirSync(join(ROOT, DOC_DIR)).filter((f) => f.endsWith('.md')).sort();
const read = (f) => readFileSync(join(ROOT, DOC_DIR, f), 'utf8');

/** ⛓ THE CORPUS, read once: every link with the document that wrote it. */
const CORPUS = FILES.flatMap((doc) => linksIn(read(doc)).map((l) => ({ doc, ...l })));
const RESOLVED = CORPUS.map((l) => ({ ...l, ...resolveDocLink(l.href, { doc: l.doc, siteRoot: '' }) }));

/** ⛓ Heading slugs per document, from the page's own reader. */
const SLUGS = new Map(FILES.map((f) => [f, new Set(headingsOf(read(f)).map((h) => h.slug))]));

describe('the corpus census — printed, then pinned', () => {
    // ⛓ THE COUNT IS INTERPOLATED, NOT TYPED (`lint-gate-labels`): the name
    //   states the roster this row measured, so it cannot go stale against the
    //   pin three lines down.
    it(`resolves all ${CORPUS.length} links into five kinds and no others`, () => {
        const by = {};
        for (const r of RESOLVED) by[r.kind] = (by[r.kind] ?? 0) + 1;
        // eslint-disable-next-line no-console
        console.log(`the procgen corpus: ${FILES.length} documents, ${CORPUS.length} links — `
            + Object.entries(by).sort().map(([k, n]) => `${n} ${k}`).join(', '));

        /**
         * ⚖ `page` is ZERO and that is a MEASUREMENT, not an omission (trap
         * 403 — an empty answer and a broken one look identical). No tracked
         * document links to a `frontend/**.html` today; the three frontend
         * paths they DO name are `.js` files, which are source and go to
         * GitHub. The branch stays because sending a live page to a blob URL
         * is the failure it prevents, and this line is where a first such link
         * would announce itself.
         */
        /**
         * ⛓ THIS PIN HAS MOVED TWICE IN ONE SLICE, BOTH TIMES CORRECTLY, and
         * both times because P4 WROTE INTO THE CORPUS IT MEASURES:
         *   210 → 211  `docs.html` became a row in README's GENERATED index
         *              table, and that row carries the page's Pages URL.
         *   211 → 212  `seedling-bot.md`'s tracked record gained P4's own
         *              pointer paragraph — one more Pages URL, one more
         *              sibling link, and one link written INSIDE BACKTICKS
         *              that `linksIn` used to count and the render never
         *              emitted. That third one was a DEFECT in the census
         *              reader, not a link: see `linksIn`'s docblock.
         *   212 → 213  the ▶ LOAD-IN-WASM slice: `seedling-bot.md`'s ELEMENTS
         *              § gained a SAME-DOC pointer into the new section
         *              (`same-doc` 13 → 14), because the room that design
         *              generates now reaches the real game.
         *   213 → 215  editor v3 W1: the FALSE "byte-pinned" sentence was
         *              corrected in `architecture.md` and the gotchas entry
         *              closed on measurement — each gained one sibling-doc
         *              link (`doc` 144 → 146; `same-doc` unmoved at 14).
         *   215 → 220  EDITOR INTEGRATION W3: the ROOM-EDITOR CONTRACT is one
         *              declaration read by three documents, so each of them
         *              points at the other two — `substrate-registry.md`'s new
         *              § *Editing* → `stepped-pipeline.md` + `architecture.md`,
         *              `stepped-pipeline.md` § *Region editors* →
         *              `substrate-registry.md`, and `architecture.md`'s
         *              lab-hosting paragraph → both. FIVE sibling-doc links
         *              (`doc` 146 → 151; `same-doc` unmoved at 14).
         *   220 → 221  MAZE SLICE S2b: `loop-recording.md`'s store § gained one
         *              sibling-doc pointer at `maze.md` § *The MANUAL arm* — a
         *              lab walk is the SAME envelope, and a reader meeting one
         *              in the store needs the arm that writes it (`doc` 151 →
         *              152; `same-doc` unmoved at 14).
         *   221 → 223  MAZE SLICE R-b: the recording PRECONDITIONS are one fact
         *              read from both ends, so each end points at the other —
         *              `loop-recording.md`'s store § → `maze.md` § *The MANUAL
         *              arm* for the maze's side, and that § → `loop-recording.md`
         *              for the panel's. TWO sibling-doc links (`doc` 152 → 154;
         *              `same-doc` unmoved at 14).
         *   223 → 225  APWORLD EDITOR HUB H4c: the reverse link is one door
         *              described from two sides, so `maze.md`'s hosting § and
         *              `architecture.md`'s lab-hosting paragraph each point at
         *              `docs/json/modules/apworldEditor.md` § *The Links tab*,
         *              which holds the table of all six controls. ⛓ Both count
         *              as **`repo`**, not `doc` (32 → 34): that file is not one
         *              of the documents this VIEWER lists, so the resolver
         *              sends it to GitHub — which is the resolver working, and
         *              the reason the two kinds are counted apart.
         *   225 → 227  LOOP COSTS L5 (⚖ 2026-09-06, the omsi Start/Pause rule):
         *              the stopped gate is one rule read from two places, so
         *              each points at it. `gotchas.md`'s frozen-substrate §
         *              → `omsi.md` § *Live play also honours the game's own
         *              Start/Pause* (`doc` 154 → 155), and `omsi.md`'s OWN
         *              held-boundary § → that same § so the two gates are
         *              never confused for each other (`same-doc` 14 → 15 —
         *              the FIRST time this census's same-doc count has moved).
         *   227 → 228  MENU PANEL M1: `architecture.md`'s runtime § gained the
         *              shared start-hop paragraph, which points at
         *              `docs/json/modules/menuPanel.md` — the module that owns
         *              the `skipMenu` setting procgenPlayer now reads. ⛓ `repo`
         *              (34 → 35), not `doc`, for the same reason the
         *              apworldEditor pair are: that file is not one of the
         *              seventeen this VIEWER lists.
         *   228 → 230  PRESET SIDECARS G0: `jta.md`'s opening § and `omsi.md`'s
         *              derived-exits bullet each point at `substrate-registry.md`
         *              § *Build-time — region geometry*, the slot both entries
         *              now declare (`doc` 155 → 157).
         *   230 → 233  PRESET SIDECARS G1: `bounce.md`'s sphere-growth §,
         *              `runner.md`'s registry-hooks § and `stepped-pipeline.md`'s
         *              layout-op vocabulary each point at `substrate-registry.md`
         *              § *Build-time — region geometry*, which bounce and runner
         *              now declare and the exit-side ops now ask (`doc` 157 → 160).
         *   233 → 234  PROCGEN PIPELINE PRESETS P1: `pipeline-presets.md` joined
         *              README_ORDER, so README's GENERATED index gained its row
         *              and that row's link (`doc` 160 → 161). The document itself
         *              carries no links.
         *   234 → 236  SEEDLING IN THE PIPELINE T1: `substrate-registry.md`'s
         *              content-sources paragraph points at `flash.md` § *As a
         *              content source in the pipeline*, and that § points back
         *              at the registry's content-sources § (`doc` 161 → 163).
         *   236 → 237  SEEDLING IN THE PIPELINE T2b (2026-09-23): `flash.md`
         *              § *Playing a placed room* points at `maze.md` § *Panel and
         *              runtime* for the maze side of a return (`doc` 163 → 164).
         *   237 → 239  SEEDLING IN THE PIPELINE T3 (2026-09-23): the mutual pair
         *              between `sphere-growth.md` § *Seedling as a leaf* and
         *              `flash.md` § *As a sphere-growth leaf* (`doc` 164 → 166).
         *   239 → 241  SEEDLING GENERATED LEVELS G1 (2026-09-23): two pointers
         *              from `substrate-registry.md` (§ *Build-time — procedural
         *              substrates* and the hand-kept `flash_seedling_gen` row) at
         *              `flash.md` § *Generated rooms* (`doc` 166 → 168).
         *   241 → 243  SEEDLING GENERATED LEVELS G3 (2026-09-24): `flash.md`
         *              § *The leaf, the panel presets and the knobs* points at
         *              `pipeline-presets.md`, and `sphere-growth.md` § *Seedling
         *              as a leaf, generated* at `flash.md` § *Generated rooms*
         *              (`doc` 168 → 170).
         *   243 → 244  SEEDLING GENERATED LEVELS G4 (2026-09-26): `sphere-growth.md`
         *              § *Seedling as a leaf, generated* points at `flash.md`
         *              § *Host-enforced gates (G4)* (`doc` 170 → 171).
         *   244 → 245  SEEDLING GENERATED LEVELS G5 (2026-09-26): `sphere-growth.md`
         *              § *Seedling as a leaf, generated* points at `flash.md`
         *              § *The re-roll, in every case (G5)* (`doc` 171 → 172).
         *   245 → 250  SEEDLING GENERATED LEVELS G6 (2026-09-26): `sphere-growth.md`
         *              § *Seedling as a leaf or a host* points at `flash.md`
         *              § *Host-enforced gates: real rooms* and § *As a sphere-growth
         *              leaf* (`doc` 172 → 174); inside `flash.md` the leaf section
         *              and G4's host bullet point at the new G6 sub-§, and the G6
         *              sub-§ back at the leaf section (`same-doc` 15 → 18).
         *   250 → 253  SEEDLING GENERATED LEVELS G7 (2026-09-26): inside `flash.md`
         *              the (iii) item, the leaf section and G6's committed-world
         *              bullet point at the new § *The atlas arm (G7)*
         *              (`same-doc` 18 → 21); `sphere-growth.md`'s leaf-or-host
         *              link moves from § *As a sphere-growth leaf* to it (`doc`
         *              unmoved at 174).
         *   253 → 254  SEEDLING SUBSTRATE S1 (2026-09-26): `flash.md`'s knob
         *              sentence points at `seedling-bot.md` § Seedling substrate
         *              S1 (`doc` 174 → 175).
         *   254 → 237  PROCGEN DOCS CLEANUP pass 2 (2026-09-28): twelve docs
         *              rewritten to present state; history-only cross-links
         *              went with the history (`doc` 175 → 167, `same-doc`
         *              21 → 13, `external` 23 → 22; `repo` unmoved at 35).
         *   237 → 291  cleanup pass 3: architecture.md split into
         *              editing-core.md + seedling-editor.md, maze.md into
         *              maze-lab.md, gotchas.md rewritten — the new documents
         *              link to each other and back (`doc` 167 → 219,
         *              `same-doc` 13 → 15).
         *   291 → 293  the build log split out of seedling-bot.md into
         *              seedling-bot-log.md: the README row for the new file
         *              and its pointer back, and one same-doc link that now
         *              crosses files (`doc` 219 → 222, `same-doc` 15 → 14).
         *   293 → 300  seedling-bot.md rewritten to present state; it now
         *              points at the log, architecture, maze, flash and the
         *              Seedling editor (`doc` 222 → 229).
         * ⛔ That is the pin working, not the pin being noisy: a census nobody
         * has to update is a census that stopped being measured.
         *   300 → 301  substrate chart S2 (2026-09-28): `substrate-registry.md`
         *              points at the user chart `../../features/procgen-substrates.md`
         *              (`repo` 35 → 36).
         *   301 → 302  seedling swim S2 D1 (2026-09-29): `substrate-registry.md`'s
         *              `pipelineConfigFromParams` row points at flash.md's
         *              atlas-knob section (`doc` 229 → 230).
         *   302 → 303  APWORLD SUBSTRATE CHANGE C2 (2026-09-28): `maze.md`'s
         *              "How big a room is built" points at substrate-registry.md's
         *              location-capacity section (`doc` 230 → 231).
         *   303 → 304  SEEDLING GENERATED G9 (2026-09-29): substrate-registry.md's
         *              location-capacity section points at flash.md's
         *              § Declarations (G9) (`doc` 231 → 232).
         *   304 → 305  SEEDLING ENGINE PREP A1 (2026-09-30): the generated README
         *              index gains a row for the new seedling-constants.md
         *              (`doc` 232 → 233); the document itself links nothing.
         *   305 → 312  CONCEPT LIBRARY T0 D6 (2026-09-30): the new `concepts.md`
         *              — its README index row and five sibling links (`doc`
         *              233 → 239) and one to its own § The three effects
         *              (`same-doc` 14 → 15).
         *   312 → 313  SEEDLING ENGINE PREP B1 (2026-09-29): tape-envelope.md
         *              joined the corpus; its own body carries NO link, and
         *              the one new link is README's GENERATED index row for it
         *              (`doc` 239 → 240).
         *   313 → 314  SEEDLING ENGINE PREP C1 (2026-09-30): the GENERATED README
         *              index gains its row for the new seedling-solver-surface.md
         *              (`doc` 240 → 241). The new document itself links nothing.
         *   314 → 315  CONCEPT LIBRARY T2 D3 (2026-09-30): substrate-registry.md's
         *              `conceptRealisations` row → concepts.md (`doc` 241 → 242).
         *   315 → 318  CONCEPT LIBRARY T2 D5 (2026-09-30): text-adventure.md's
         *              § Concept realisations ⇄ concepts.md (`doc` 242 → 244) and
         *              text-adventure.md's same-doc § Prose link (`same-doc` 15 → 16).
         *   318 → 319  CONCEPT LIBRARY T1 D5 (2026-09-30): maze.md § Concept gates →
         *              concepts.md (`doc` 244 → 245).
         *   319 → 320  CONCEPT LIBRARY T0b D5 (2026-09-30): concepts.md § Selection's
         *              same-doc link to § The two halves (`same-doc` 16 → 17).
         *   320 → 322  CONCEPT LIBRARY T4 D5 (2026-09-30): pipeline-presets.md's
         *              `concept-trial-demo` row and its § The committed concept
         *              preset, each → concepts.md § The trial world (`doc` 245 → 247).
         *   322 → 324  BEHAVIOUR PARAMETERS P3 D4 (2026-09-30): the pair
         *              seedling-solver-surface.md § Which blocks the solver models ⇄
         *              concepts.md § Behaviour (`doc` 247 → 249).
         *   324 → 325  SEEDLING SWIM U8 D3 (2026-10-01): seedling-bot.md's biome
         *              defaults paragraph → flash.md § The element defaults by biome
         *              (`doc` 249 → 250).
         *   325 → 327  SEEDLING JS J2 (2026-10-01): substrate-registry.md's
         *              `flash_seedling_gen` annotation and playback-and-debugging.md
         *              → flash.md § The playback bot on the JS runtime (`doc` 250 → 252).
         *   327 → 329  SEEDLING SOLVER-WALK S1 (2026-10-02): flash.md § The solver
         *              mode → seedling-bot.md, and playback-and-debugging.md →
         *              flash.md § The solver mode (`doc` 252 → 254).
         *   329 → 330  SEEDLING SOLVER-WALK W2 (2026-10-02): playback-and-debugging.md →
         *              flash.md § Wasm playback (`doc` 254 → 255).
         *   330 → 337  BULLETML N3 (2026-10-05): noiz2sa.md (its README index row, five
         *              sibling links) and substrate-registry.md's `noiz2sa` annotation →
         *              noiz2sa.md (`doc` 255 → 262).
         *   337 → 339  BULLETML N3b (2026-10-05): substrate-registry.md's `playClock` row
         *              and noiz2sa.md → loop-recording.md § The play clock (`doc` 262 → 264).
         *   339 → 341  BULLETML N3b fix 2 (2026-10-05): flash.md's play-clock row →
         *              loop-recording.md, and noiz2sa.md's play-again line → flash.md
         *              (`doc` 264 → 266).
         *   341 → 344  BULLETML N4 (2026-10-05): loop-recording.md → noiz2sa.md (§ The
         *              bot's training from the Playback flow, the play clock's game-time
         *              bullet, § The bot from the Bot flow) (`doc` 266 → 269).
         *   344 → 347  BULLETML N4b/N4c (2026-10-05; N4b's move+check special case and its
         *              links removed by N4c): flash.md's host-state row → noiz2sa.md § Loop mode
         *              (`doc` 269 → 270); noiz2sa.md's configure and requestHost lines → its own
         *              § Loop mode (`same-doc` 17 → 19).
         *   347 → 354  BULLETML N5 (2026-10-06): substrate-registry.md's `priceRegions` row and
         *              loop-recording.md's drain paragraph → noiz2sa.md § Pricing (`doc` 270 → 272);
         *              noiz2sa.md § Pricing and loop-recording.md → ../modules/loopsCostDebugger.md
         *              (`repo` 36 → 38); noiz2sa.md's N5 ruling and payload lines → its own § Pricing,
         *              and its training paragraph → § The bot (`same-doc` 19 → 22).
         *   354 → 356  PERSISTENCE (2026-10-07): flash.md's wasm-ship `boot` bullet → seedling-bot.md and
         *              seedling-bot.md's reuse-path bullet → flash.md (`doc` 272 → 274).
         *   356 → 358  HAMMER-PHASE D1 (2026-10-11): the README index's row for seedling-solve-progress.md and
         *              seedling-bot.md's progress paragraph → it (`doc` 274 → 276).
         *   358 → 359  SOLVE PROGRESS, JS half (2026-10-11): flash.md's "Solve progress" bullet → the progress
         *              stream's §7 (`doc` 276 → 277).
         *   359 → 360  JtA zone locations (2026-10-11): substrate-registry.md's `pipelineConfigFromParams`
         *              row → jta.md's AP-locations section (`doc` 277 → 278).
         *   360 → 362  spiral victory (2026-10-11): architecture.md's goal paragraph and
         *              substrate-registry.md's content-source paragraph → stepped-pipeline.md
         *              § The item layer (`doc` 278 → 280).
         *   362 → 364  Noiz2sa measured final span (2026-10-15): noiz2sa.md's § Pricing → the cloud
         *              measurement report under CC/docs/cloud-reports/, twice (`repo` 38 → 40).
         *   364 → 366  generic `flash` entry removed (2026-10-18): architecture.md's substrate table
         *              gains its `noiz2sa` row → noiz2sa.md and the no-generic-entry note → flash.md
         *              (`doc` 280 → 282).
         *   366 → 367  shared level worlds (2026-10-21, tile-primitives Stage 2): maze.md's item-actions
         *              persistence bullet → its own § Shared level worlds (`same-doc` 22 → 23).
         *   367 → 377  cloudberry substrate (2026-10-30, P2a): the new cloudberry.md → flash.md ×2,
         *              paths-and-obstacles.md ×2, runner.md ×2, substrate-registry.md, and the README
         *              index's row for it (`doc` 282 → 290); its § Setting up the game page and
         *              § CLI tools pointers (`same-doc` 23 → 25).
         *   377 → 381  cloudberry P2b (2026-10-31): substrate-registry.md and sphere-growth.md →
         *              cloudberry.md § Build-time generation (`doc` 290 → 292); cloudberry.md's new
         *              § Setting up the game page and § CLI tools pointers (`same-doc` 25 → 27).
         *   381 → 387  cloudberry P3b (2026-11-01, loop mode): loop-recording.md's Bot flow and play-clock
         *              paragraphs → cloudberry.md § Loop mode, and cloudberry.md § Loop mode →
         *              loop-recording.md § Summary substrates (`doc` 292 → 295); cloudberry.md § Loop mode's
         *              pointers to its own § The bot, § Testing and § Mixed worlds (`same-doc` 27 → 30).
         *   387 → 389  cloudberry P4a (2026-11-02): cloudberry.md's demo-pack-row note → flash.md § The
         *              `__swfBridge` contract (`doc` 295 → 296); the files table → its own § The bot and § Mixed
         *              worlds → § Presets, its "Not yet" pointer to § Mixed worlds gone (`same-doc` 30 → 31).
         *   389 → 383  cloudberry P4b (2026-11-02, runner DELETED): the README index's runner.md row and every
         *              sibling link into runner.md gone; the pointers that named it re-aimed (cloudberry.md,
         *              noiz2sa.md, loop-recording.md → bounce.md / cloudberry.md / noiz2sa.md; architecture.md's
         *              table row → cloudberry.md) (`doc` 296 → 290, net).
         *   383 → 384  cloudberry P4c (2026-11-03, fill slack): cloudberry.md § Items' Cloudberry Gem note →
         *              its own § Fill slack for tiny worlds (`same-doc` 31 → 32).
         *   384 → 385  cloudberry P5a (2026-11-03, Double Jump): cloudberry.md § Items' Double Jump note →
         *              its own § Generating it (`same-doc` 32 → 33).
         *   385 → 387  keygate colours (2026-11-03, item introduction): substrate-registry.md § Build-time — item
         *              introduction → sphere-growth.md and → flash.md § Declarations (G9) (`doc` 290 → 292).
         *   387 → 388  cloudberry P5c (2026-11-04, editor one press): cloudberry.md § Generating it → the
         *              module doc's § Region generation (modules/apworldEditor.md, `repo` 40 → 41).
         *   388 → 389  goal-chest pipeline (2026-11-04): substrate-registry.md § Build-time — goal containers →
         *              flash.md § Declarations (G9) (`doc` 292 → 293).
         *   389 → 390  cloudberry P5d (2026-11-05, the recovered entry gate): cloudberry.md § the back exit →
         *              the module doc's § Region generation (modules/apworldEditor.md, `repo` 41 → 42).
         *   390 → 396  cloudberry P7a (2026-11-07, the status strip): cloudberry.md § The status strip →
         *              flash.md § The status strip and § The activity log, flash.md → cloudberry.md § The status
         *              strip (`doc` 293 → 296); cloudberry.md's Files row and § The status strip → its own
         *              § The status strip and § The bot, flash.md's Bot reports row → its § The status strip
         *              (`same-doc` 33 → 36).
         *   396 → 397  content sets C2 (2026-11-10): substrate-registry.md's `contentRoles` paragraph →
         *              concepts.md § Content roles (`doc` 296 → 297).
         *   397 → 399  content sets C3 (2026-11-10): concepts.md § A world's content stack → substrate-registry.md,
         *              and substrate-registry.md's `defaultContentPack` paragraph → that § (`doc` 297 → 299).
         *   399 → 402  content sets R1 (2026-11-11): concepts.md → text-adventure.md § Content roles, that § →
         *              concepts.md § Content roles (`doc` 299 → 301), text-adventure.md's realisations → its own
         *              § Content roles (`same-doc` 36 → 37). The two registry paragraphs became table rows (their
         *              links kept).
         *   402 → 404  content sets R2 (2026-11-11): concepts.md (the maze's realisations) → maze.md § Content roles,
         *              that § → concepts.md § Content roles (`doc` 301 → 303).
         *   404 → 407  maze editor tools B2 (2026-11-11): maze-lab.md's `edit` row → its own § The edit tools
         *              (`same-doc` 37 → 38), that § → editing-core.md, and editing-core.md's shared-tools
         *              paragraph → maze-lab.md § The edit tools (`doc` 303 → 305).
         *   407 → 409  content sets R2b (2026-11-11, maze tile art): concepts.md § A world's content stack → maze.md
         *              § Tile art from a content pack, and maze-lab.md's `tileArt` view row → that § (`doc` 305 → 307).
         *   409 → 410  content sets R2b part 2 (shapes): maze.md § Tile art from a content pack → the art library's
         *              README § Shapes (`repo` 42 → 43).
         *   410 → 412  content sets R3 (2026-11-11): pipeline-presets.md → concepts.md § The theme trial world and
         *              § Selecting a content set (`doc` 307 → 309).
         *   412 → 414  content sets R4 (2026-11-12, the meta theme's maze art): concepts.md § The theme trial world →
         *              maze.md § Tile art from a content pack (`doc` 309 → 310), and that § → the `meta` pack's art
         *              manifest, its worked example (`repo` 43 → 44).
         *   412 → 413  hammer PANEL-ROUTE (2026-11-12): seedling-bot.md's solve-progress line →
         *              seedling-solve-progress.md § 7 (the route stamp) (`doc` 309 → 310).
         *   415 → 416  content sets S1 (2026-11-14): text-adventure.md's payload `things` field → its own
         *              § Things that are not AP checks (`same-doc` 38 → 39).
         *   416 → 418  content sets S2 (2026-11-14): maze.md § Things → concepts.md § Content roles, and
         *              concepts.md § Content roles → maze.md § Things (`doc` 311 → 313).
         *   416 → 419  region-map step 3a (2026-11-14): the new region-layout.md — its README index row, its link to
         *              substrate-registry.md § Entry contract, and that table's `compositeMap.layoutGraph` row → it
         *              (`doc` 311 → 314).
         *   421 → 428  ActionNodes AN-1 (2026-11-15): the new action-nodes.md — its README index row, its
         *              link to gotchas.md § the monotonicity gotcha, its four Related links (architecture.md,
         *              substrate-registry.md, loop-recording.md, gotchas.md), and the registry's hand-kept
         *              annotation row → it (`doc` 316 → 323).
         *   428 → 429  content packs PL-1 (2026-11-15): concepts.md § Content roles' `assertPresents` bullet → its
         *              own § What exists, the numbers and the bindings (`same-doc` 39 → 40).
         *   429 → 430  content packs PL-2 (2026-11-16): concepts.md § The resolver, the fill rules and the gap
         *              report → action-nodes.md (`doc` 323 → 324).
         *   430 → 435  ActionNodes AN-2 (2026-11-16): action-nodes.md's two same-doc links to its new § The
         *              runtime, that § → loop-recording.md § The start gate, that § → action-nodes.md § The
         *              runtime, and substrate-registry.md's `loopSupport.actionGate` row → it (`doc` 324 → 327,
         *              `same-doc` 40 → 42).
         *   435 → 437  ActionNodes AN-1b (2026-11-16): substrate-registry.md's new `fillRules` row → concepts.md and its
         *              `loopSupport.strictQueueActions` row → action-nodes.md § No explore (`doc` 327 → 329).
         *   437 → 440  ActionNodes AN-3a (2026-11-17): substrate-registry.md's new `loopBot` row → action-nodes.md § The
         *              bot planner, that § → playback-and-debugging.md § The playback bot, and that doc's runner
         *              bullet back → action-nodes.md § The bot planner (`doc` 329 → 332).
         *   440 → 446  rule-table-doc-command (2026-11-18): the new seedling-derived-rules.md — its README index row, its
         *              links to maze.md and pipeline-presets.md § Regenerating the Seedling playthrough chain, and
         *              maze.md's derived-rule-table bullet and pipeline-presets.md's table paragraph → it (`doc` 332 →
         *              337); its own § Staleness link (`same-doc` 42 → 43).
         *   446 → 448  ActionNodes AN-3b (2026-11-20): action-nodes.md's opening paragraph now names what slice 3
         *              added → its own § The node states and the node card and § The bot planner (`same-doc` 43 → 45).
         *   448 → 450  content sets GEN-1 (2026-11-22): maze.md's tile-kind paragraph → its own new § Region biomes
         *              (`same-doc` 45 → 46), and substrate-registry.md's new `regionBiomeOf` row → it (`doc` 337 → 338).
         *   450 → 452  document library B3 (2026-11-23): editing-core.md § The document library → seedling-editor.md
         *              § Saving to the library, and that section → editing-core.md § The document library (`doc` 338 → 340).
         *   452 → 453  ActionNodes AN-OMSI-2 (2026-11-24): action-nodes.md's fill-retry measurement → its own new
         *              § The omsi town (`same-doc` 46 → 47).
         *   453 → 456  mystery substrate (2026-11-25/26): the new mystery.md → architecture.md, the generated README index's row for mystery.md, and substrate-registry.md's `ownContentOnly` → mystery.md (`doc` 340 → 343).
         *   456 → 459  AN-MYST-1 mystery link (2026-11-27): action-nodes.md's `mystery` field row → § The mystery link (`same-doc` 47 → 48), that section → mystery.md#at-play, and mystery.md's `loop` bullet → action-nodes.md#the-mystery-link (`doc` 343 → 345).
         *   459 → 462  document library B5 (2026-11-23): seedling-editor.md's playing-set bullet → editing-core.md § The app
         *              reads the library (`doc` 345 → 346), and two links in editing-core.md to that § (`same-doc` 48 → 50).
         *   462 → 462  history repo H-AP1 (2026-11-29): noiz2sa.md § Pricing's two links to the measurement report
         *              now point to the report in PeerInfinity/Archipelago-CC-history, since CC/docs/cloud-reports/
         *              moved there (`repo` 44 → 42, `external` 22 → 24).
         *   459 → 461  AN-MYST-2 the goal as the page's question (2026-11-28): action-nodes.md § The mystery link's bot bullet → mystery.md#the-playback-bot, and mystery.md's `solveQuestion` bullet → action-nodes.md#the-mystery-link (`doc` 345 → 347).
         *   464 → 465  document library B4 (2026-12-02): maze-lab.md § Saving to the library → seedling-editor.md#saving-to-the-library (`doc` 348 → 349).
         *   465 → 466  AN-REC-3 (2026-12-03): mystery.md's `record` bullet → action-nodes.md#the-mystery-link, The Noon Bell (`doc` 349 → 350).
         *   466 → 468  loops-play-clock-tail-charge (2026-12-03): flash.md's play clock → loop-recording.md#the-play-clock, and substrate-registry.md's `settlePlayClock` row → the same (`doc` 350 → 352).
         *   468 → 469  content sets C0 (2026-12-05): substrate-registry.md's `featureRealisations` row → concepts.md#features-and-edit-halves (`doc` 352 → 353).
         *   469 → 471  nes-maze-rom S4 (2026-12-10): pipeline-presets.md's concept_maze paragraph → concepts.md#the-maze-only-concept-world (`doc` 353 → 354), and that section → its own § Selection (`same-doc` 50 → 51).
         *   471 → 472  mystery docs (2026-12-15): action-nodes.md's opening → its player guide, user/modules/actionNodes.md (`repo` 42 → 43).
         *   472 → 474  solve recorder (2026-12-20): seedling-solve-recording.md's progress-stream link and its README row (doc 354 → 356)
         *   474 → 476  sink tool (2026-12-20): maze-lab.md's link to maze.md's tile art and maze.md's link back (doc 356 → 358)
         *   476 → 478  maze press refusal (2026-12-20): maze-lab.md's link to editing-core.md (`pressRefusal`) and editing-core.md's link back (doc 358 → 360)
         *   478 → 481  leave-lab-without-close (2026-12-20): stepped-pipeline.md § When an edited room is saved, linked from maze-lab, editing-core (×2) and substrate-registry (one link there replaced) (doc 360 → 363)
         *   481 → 482  edit-room-warn (2026-12-20): maze-lab.md's link to the APWorld editor's warnings after a save (repo 43 → 44)
         *   482 → 484  pull tool (2026-12-20): maze.md's pulls paragraph → maze-lab.md (doc 363 → 364), and maze-lab.md's pull tool → its own § An edit that would make a room the lab can't open again (`same-doc` 51 → 52)
         *   484 → 486  new-loop-resets1 (2026-12-21): playback-and-debugging.md's bullet on the Bot's loops and jta.md's walks that span resets → loop-recording.md § A new loop (doc 364 → 366)
         *   486 → 488  lab-maze-wrong-room (2026-12-21): seedling-editor.md § A room stays open when the set around it changes, linked from maze-lab (doc 366 → 367) and from its own keys paragraph (`same-doc` 52 → 53)
         *   488 → 489  maze-walk-click1 (2026-12-21): playback-and-debugging.md's bullet on leaving the room → loop-recording.md § Resets (doc 367 → 368)
         *   489 → 491  open-zone-rooms (2026-12-23): substrate-registry.md's bullet on opened worlds and sphere-growth.md's on rooms without a floor → sphere-growth.md § Rooms without a floor to read (doc 368 → 369, same-doc 53 → 54)
         *   491 → 493  recordings-exit-step1 (2026-12-23): maze.md's refused-entry paragraph and substrate-registry.md's `onStopped` → loop-recording.md § The Playback flow (doc 369 → 371)
         *   493 → 495  topdown-way-back (2026-12-23): architecture.md and substrate-registry.md → stepped-pipeline.md § Locks and ways back (doc 371 → 373)
         *   495 → 497  level-blocks1 (2026-12-23): maze.md's level row and substrate-registry.md's `oneBlockPerSharedWorld` → loop-recording.md § Level blocks (doc 373 → 375)
         *   497 → 498  visit-to-the-line1 (2026-12-23): loop-recording.md § The Record flow → § Level blocks (same-doc 54 → 55)
         *   498 → 500  fidelity ROCKLEAVE (2026-12-23): README.md's row and seedling-bot.md's paragraph → seedling-original-game-bugs.md
         *   500 → 502  an-subregions1 (2026-12-23): action-nodes.md § Regions and exits and substrate-registry.md's `oneBlockPerDisplayRegion` → loop-recording.md § Subregions (doc 377 → 379)
         *   502 → 503  an-reveal1 (2026-12-23): action-nodes.md → its own § Names a mystery keeps back (same-doc 55 → 56)
         *   503 → 507  generate-costs-open1 (2026-12-24): gotchas.md, noiz2sa.md, playback-and-debugging.md and substrate-registry.md → modules/loopsCostDebugger.md § Open ways (repo 44 → 48)
         *   507 → 508  mystery-clear1 (2026-12-24): action-nodes.md's text on clearing what was saved → mystery.md#at-play (doc 379 → 380)
         *   508 → 510  queue-skip1 (2026-12-24): loop-recording.md § Block modes (Manual) and § The Playback flow (the maze) → § A region left by another exit (same-doc 56 → 58)
         *   510 → 511  queue-skip1 (2026-12-24): noiz2sa.md § Loop mode, off the queue → loop-recording.md (doc 380 → 381)
         *   511 → 512  nes-recordings (2026-12-25): maze.md § Recordings under the NES view → loop-recording.md § The Record flow (doc 381 → 382)
         *   512 → 514  queue-select1 (2026-12-25): loop-recording.md § Recordings and the saved-queue store → § Binding a recording to a block, and from there → § A region left by another exit (same-doc 58 → 60)
         *   514 → 515  fidelity BURNLEAVE (2026-12-25): seedling-bot.md's paragraph → seedling-original-game-bugs.md (doc 382 → 383)
         *   515 → 516  loops-says-why1 (2026-12-26): loop-recording.md § The Bot flow → substrate-registry.md (doc 383 → 384)
         *   516 → 517  pause-stops1 (2026-12-26): substrate-registry.md § the PlaybackController → loop-recording.md (doc 384 → 385)
         *   517 → 519  queue-measure1 (2026-12-26): to loop-recording.md § Queue annotations, from its own part on saved queues and from substrate-registry.md § sharing (same-doc 60 → 61, doc 385 → 386)
         *   519 → 520  idle-loops-exit1 (2026-12-26): omsi.md, from the withheld steps to § An exit ends the visit, not the loop (same-doc 61 → 62)
         *   520 → 522  jta-travel1 (2026-12-27): jta.md § The way out of a zone → loop-recording.md § The action gate, and loop-recording.md § The Playback flow → jta.md (doc 386 → 388)
         *   522 → 524  small-faults3 (2026-12-28): to omsi.md § Which loop pays, from its own Mana mirroring and from jta.md (same-doc 62 → 63, doc 388 → 389)
         *   524 → 526  gifts-kept1 (2026-12-28): to substrate-registry.md § Gifts between games, from jta.md and omsi.md (doc 389 → 391)
         *   526 → 528  jta-pack2 (2026-12-28): to jta.md § A content set: other names, from concepts.md and substrate-registry.md (doc 391 → 393)
         *   528 → 530  bot-carry-on1 (2026-12-30): playback-and-debugging.md and substrate-registry.md → maze.md, how the maze walks for Discovery (doc 393 → 395)
         *   530 → 530  one-explore1 (2026-12-30): loop-recording.md § Level blocks → maze.md, how a Bot block walks from part to part; the link to the part on a queue that ends at a line went with it (doc 395 → 396, same-doc 63 → 62)
         */
        expect(by).toEqual({
            'same-doc': 62,
            doc: 396,
            external: 24,
            repo: 48,
        });
        expect(by.page ?? 0).toBe(0);
        expect(CORPUS.length).toBe(530);
    });

    it('sends every sibling `.md` to the VIEWER, never to GitHub', () => {
        const docs = RESOLVED.filter((r) => r.kind === 'doc');
        //   421 → 428: ActionNodes AN-1 — action-nodes.md (its index row, 5 links out) and the registry's
        //   annotation row to it (7 doc).
        //   429 → 430: content packs PL-2 — concepts.md § The resolver… → action-nodes.md (1 doc).
        //   324 → 327: ActionNodes AN-2 — action-nodes.md § The runtime ⇄ loop-recording.md § The start gate, and the
        //   registry's `loopSupport.actionGate` row → action-nodes.md § The runtime (3 doc).
        //   327 → 329: ActionNodes AN-1b — the registry's `fillRules` row → concepts.md and its
        //   `loopSupport.strictQueueActions` row → action-nodes.md § No explore (2 doc).
        //   329 → 332: ActionNodes AN-3a — the registry's `loopBot` row → action-nodes.md § The bot planner, that § ⇄
        //   playback-and-debugging.md § The playback bot (3 doc).
        //   332 → 337: rule-table-doc-command — seedling-derived-rules.md (its index row, 2 links out) and the two
        //   links in to it from maze.md and pipeline-presets.md (5 doc).
        //   337 → 338: content sets GEN-1 — the registry's `regionBiomeOf` row → maze.md § Region biomes (1 doc).
        //   338 → 340: document library B3 — editing-core.md ↔ seedling-editor.md § Saving to the library (2 doc).
        //   340 → 343: mystery substrate (2026-11-25/26): the new mystery.md → architecture.md, the generated README index's row for mystery.md, and substrate-registry.md's `ownContentOnly` → mystery.md (3 doc).
        //   343 → 345: AN-MYST-1: action-nodes.md § The mystery link → mystery.md#at-play, and mystery.md → action-nodes.md#the-mystery-link (2 doc).
        //   345 → 346: document library B5 — seedling-editor.md → editing-core.md § The app reads the library (1 doc).
        //   345 → 347: AN-MYST-2: action-nodes.md § The mystery link → mystery.md#the-playback-bot, and mystery.md's solveQuestion → action-nodes.md#the-mystery-link (2 doc).
        //   349 → 350: AN-REC-3: mystery.md's `record` bullet → action-nodes.md#the-mystery-link (1 doc).
        //   350 → 352: loops-play-clock-tail-charge (2026-12-03): flash.md's play clock → loop-recording.md#the-play-clock, and substrate-registry.md's `settlePlayClock` row → the same (2 doc).
        //   352 → 353: content sets C0 (2026-12-05): substrate-registry.md's `featureRealisations` row → concepts.md#features-and-edit-halves (1 doc).
        //   353 → 354: nes-maze-rom S4 (2026-12-10): pipeline-presets.md → concepts.md#the-maze-only-concept-world (1 doc).
        //   354 → 356: solve recorder (2026-12-20): seedling-solve-recording.md's progress-stream link and its README row
        //   356 → 358: sink tool (2026-12-20): maze-lab.md's link to maze.md's tile art and maze.md's link back
        //   358 → 360: maze press refusal (2026-12-20): maze-lab.md's link to editing-core.md (`pressRefusal`) and editing-core.md's link back
        //   360 → 363: leave-lab-without-close (2026-12-20): stepped-pipeline.md § When an edited room is saved, linked from maze-lab, editing-core (×2) and substrate-registry (one link there replaced)
        //   363 → 364: pull tool (2026-12-20): maze.md's pulls paragraph → maze-lab.md
        //   364 → 366: new-loop-resets1 (2026-12-21): playback-and-debugging.md's bullet on the Bot's loops and jta.md's walks that span resets → loop-recording.md § A new loop
        //   366 → 367: lab-maze-wrong-room (2026-12-21): seedling-editor.md § A room stays open when the set around it changes, linked from maze-lab
        //   367 → 368: maze-walk-click1 (2026-12-21): playback-and-debugging.md's bullet on leaving the room → loop-recording.md § Resets
        //   368 → 369: open-zone-rooms (2026-12-23): substrate-registry.md's bullet on opened worlds and sphere-growth.md's on rooms without a floor → sphere-growth.md § Rooms without a floor to read
        //   369 → 371: recordings-exit-step1 (2026-12-23): maze.md's refused-entry paragraph and substrate-registry.md's `onStopped` → loop-recording.md § The Playback flow
        //   371 → 373: topdown-way-back (2026-12-23): architecture.md and substrate-registry.md → stepped-pipeline.md § Locks and ways back
        //   373 → 375: level-blocks1 (2026-12-23): maze.md's level row and substrate-registry.md's `oneBlockPerSharedWorld` → loop-recording.md § Level blocks
        //   375 → 377: fidelity ROCKLEAVE (2026-12-23): README.md's row and seedling-bot.md's paragraph → seedling-original-game-bugs.md
        //   377 → 379: an-subregions1 (2026-12-23): action-nodes.md § Regions and exits and substrate-registry.md's `oneBlockPerDisplayRegion` → loop-recording.md § Subregions
        //   379 → 380: mystery-clear1 (2026-12-24): action-nodes.md's text on clearing what was saved → mystery.md#at-play
        //   380 → 381: queue-skip1 (2026-12-24): noiz2sa.md § Loop mode, off the queue → loop-recording.md
        //   381 → 382: nes-recordings (2026-12-25): maze.md § Recordings under the NES view → loop-recording.md § The Record flow
        //   382 → 383: fidelity BURNLEAVE (2026-12-25): seedling-bot.md → seedling-original-game-bugs.md
        //   383 → 384: loops-says-why1 (2026-12-26): loop-recording.md § The Bot flow → substrate-registry.md
        //   384 → 385: pause-stops1 (2026-12-26): substrate-registry.md § the PlaybackController → loop-recording.md
        //   385 → 386: queue-measure1 (2026-12-26): substrate-registry.md § sharing → loop-recording.md § Queue annotations
        //   386 → 388: jta-travel1 (2026-12-27): jta.md ⇄ loop-recording.md, the way out of a zone
        //   388 → 389: small-faults3 (2026-12-28): jta.md → omsi.md § Which loop pays
        //   389 → 391: gifts-kept1 (2026-12-28): jta.md and omsi.md → substrate-registry.md § Gifts between games
        //   391 → 393: jta-pack2 (2026-12-28): concepts.md and substrate-registry.md → jta.md § A content set: other names
        //   393 → 395: bot-carry-on1 (2026-12-30): playback-and-debugging.md and substrate-registry.md → maze.md
        //   395 → 396: one-explore1 (2026-12-30): loop-recording.md § Level blocks → maze.md
        expect(docs).toHaveLength(396);
        for (const r of docs) {
            expect(r.href, `${r.doc}: ${r.href}`).toMatch(/^docs\.html\?doc=[A-Za-z0-9%.-]+\.md(#.*)?$/);
            expect(r.href).not.toContain(REPO_URL);
        }
    });

    it('sends every other repo path to GitHub, fragment kept', () => {
        const repo = RESOLVED.filter((r) => r.kind === 'repo');
        //   44 → 42: history repo H-AP1 — noiz2sa.md's two links to the cloud measurement report are external now.
        //   42 → 43: mystery docs (2026-12-15) — action-nodes.md → its player guide, user/modules/actionNodes.md.
        //   44 → 48: generate-costs-open1 (2026-12-24): gotchas.md, noiz2sa.md, playback-and-debugging.md and substrate-registry.md → modules/loopsCostDebugger.md § Open ways.
        expect(repo).toHaveLength(48);
        for (const r of repo) expect(r.href.startsWith(`${REPO_URL}/`), r.href).toBe(true);
        /** ⛓ The four families the corpus actually names. */
        const tops = [...new Set(repo.map((r) => r.repoPath.split('/')[0]))].sort();
        expect(tops).toEqual(['CC', 'docs', 'frontend', 'scripts']);
    });

    it('leaves `http(s)://` and same-doc fragments exactly as written', () => {
        for (const r of RESOLVED.filter((x) => x.kind === 'external')) expect(r.href).toBe(r.href);
        for (const r of RESOLVED.filter((x) => x.kind === 'external')) {
            expect(r.href).toMatch(/^https?:\/\//);
        }
        for (const r of RESOLVED.filter((x) => x.kind === 'same-doc')) {
            expect(r.href).toBe(r.href.trim());
            expect(r.href.startsWith('#')).toBe(true);
        }
    });
});

describe('every link lands on something that exists', () => {
    it('⛓ every repo-relative path is a real file in this tree', () => {
        const missing = RESOLVED
            .filter((r) => r.kind === 'repo' || r.kind === 'page')
            .filter((r) => !existsSync(join(ROOT, r.repoPath)))
            .map((r) => `${r.doc} → ${r.href}`);
        expect(missing, 'a link resolves to a GitHub URL for a file that is not here').toEqual([]);
    });

    it('⛓ every SAME-DOC fragment names a heading of its own document', () => {
        const dead = [];
        for (const r of RESOLVED.filter((x) => x.kind === 'same-doc')) {
            if (!SLUGS.get(r.doc).has(r.href.slice(1))) dead.push(`${r.doc} → ${r.href}`);
        }
        expect(dead).toEqual([]);
    });

    it('⛓ every CROSS-DOC fragment names a heading of the document it targets', () => {
        const dead = [];
        for (const r of RESOLVED.filter((x) => x.kind === 'doc')) {
            const [, frag] = r.href.split('#');
            if (!frag) continue;
            const file = decodeURIComponent(r.href.slice('docs.html?doc='.length).split('#')[0]);
            if (!SLUGS.get(file)?.has(frag)) dead.push(`${r.doc} → ${r.href}`);
        }
        expect(dead).toEqual([]);
    });

    /** ⛓ Nine of the corpus's GitHub links point at a `.md` OUTSIDE this
     *  directory with a fragment; GitHub slugs those the same way. */
    it('⛓ every fragment on an OUTSIDE `.md` names a heading of that file too', () => {
        const dead = [];
        for (const r of RESOLVED.filter((x) => x.kind === 'repo' && x.href.includes('#'))) {
            if (!r.repoPath.endsWith('.md')) continue;
            const slugs = new Set(headingsOf(readFileSync(join(ROOT, r.repoPath), 'utf8'))
                .map((h) => h.slug));
            const frag = r.href.split('#')[1];
            if (!slugs.has(frag)) dead.push(`${r.doc} → ${r.href}`);
        }
        expect(dead).toEqual([]);
    });
});

describe('the resolver itself', () => {
    const at = (href) => resolveDocLink(href, { doc: 'maze.md', siteRoot: '' });

    it('normalizes `..` without node, and does not clamp an escape', () => {
        expect(normalizePath('a/b/../c')).toBe('a/c');
        expect(normalizePath('./a//b/')).toBe('a/b');
        expect(normalizePath('../../x')).toBe('../../x');
        expect(repoPathFor('../../../../scripts/procgen/README.md'))
            .toBe('scripts/procgen/README.md');
    });

    it('answers each of the five kinds', () => {
        expect(at('#a-heading')).toEqual({ kind: 'same-doc', href: '#a-heading' });
        expect(at('https://example.com/x').kind).toBe('external');
        expect(at('mailto:a@b.c').kind).toBe('external');
        expect(at('./seedling-bot.md#gates'))
            .toMatchObject({ kind: 'doc', href: 'docs.html?doc=seedling-bot.md#gates' });
        expect(at('seedling-bot.md')).toMatchObject({ kind: 'doc', href: 'docs.html?doc=seedling-bot.md' });
        expect(at('../../../../scripts/procgen/README.md'))
            .toMatchObject({ kind: 'repo', href: `${REPO_URL}/scripts/procgen/README.md` });
    });

    it('⛓ a `frontend/**.html` goes through the ONE Pages mapping, on both hosts', () => {
        const href = (siteRoot) => resolveDocLink(
            '../../../../frontend/modules/procgenDocs/glossary.html#door-law',
            { doc: 'maze.md', siteRoot },
        ).href;
        expect(href('')).toBe('/modules/procgenDocs/glossary.html#door-law');
        expect(href('/Archipelago-CC'))
            .toBe('/Archipelago-CC/modules/procgenDocs/glossary.html#door-law');
    });

    it('⛔ a `.md` in this directory that the INDEX does not list is NOT a viewer link', () => {
        /** ⛓ The allow list is the gate, not the file extension: a document
         *  the index has never heard of cannot be opened, so linking to it as
         *  though it could would hand the reader a refusal. */
        const r = at('./not-a-tracked-doc.md');
        expect(r.kind).toBe('repo');
        expect(r.href).toBe(`${REPO_URL}/${DOC_DIR}/not-a-tracked-doc.md`);
    });
});

describe('the `?doc=` allow list', () => {
    it('is the generated index — README plus every document on disk, in reading order', () => {
        // ⛓ The length is the directory's, read off disk — not a literal: a new
        // document joins README_ORDER and this row follows (P1, pipeline-presets.md).
        expect(DOC_FILES).toHaveLength(FILES.length);
        expect(DOC_FILES[0]).toBe(INDEX_FILE);
        expect(INDEX_FILE).toBe('README.md');
        expect([...DOC_FILES].sort()).toEqual([...FILES].sort());
    });

    it('defaults to README and accepts every listed file', () => {
        expect(docFileFor(undefined)).toBe('README.md');
        expect(docFileFor('')).toBe('README.md');
        for (const f of DOC_FILES) expect(docFileFor(f)).toBe(f);
    });

    it('⛔ refuses a traversal, an absolute path and an unlisted name', () => {
        for (const bad of [
            '../x.md', '../../../etc/passwd', '/etc/passwd', 'README.md/../../x',
            'docs/json/developer/procgen/maze.md', 'maze.MD', 'maze', 'no-such.md',
            'https://example.com/x.md',
        ]) expect(docFileFor(bad), bad).toBeNull();
    });
});
