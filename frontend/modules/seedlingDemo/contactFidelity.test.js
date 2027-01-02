/**
 * seedling-fidelity-terrain — the divergence sweep's "terrain" rows, as GAME WITNESSES replayed on the model.
 *
 * Each fixture in `fixtures/contact-witness/` is one leg the production wasm engine served on p4f
 * (`probe-seedling-contact-divergence.mjs --capture`): the solve request as the engine sent it, the leg's room
 * record from the delivered set, the plan, and every game tick the in-page sampler read while the game played it.
 * `replay-seedling-contact-capture.mjs` rebuilds the model's run and compares the player tick by tick.
 *
 * The pins:
 *   - switches all OFF (the BEFORE model): every witness leaves the model at the tick the sweep named, and the game's side
 *     of that tick carries `hits` 0 → 1 or a body the model's run lacks (it is a CONTACT, not terrain);
 *   - each switch alone fixes exactly its own rows (W1 the two ray rows, W2 the three struck-flyer rows, W3 the
 *     four L88 rows), which is also the mutation: switch one off and its rows come back at their tick;
 *   - all ON (the shipped default since LINEFLIP): the nine reproduce the game at 0 px; the four residue rows still
 *     leave at their named tick.
 *   - ⛓ fidelity BOBSOLDIER: W4 (`bobSoldierLive`) moves legs 308/309 from residue to fixed — eleven reproduce, two
 *     residue rows (576 AXE, 589 ARRIVAL) remain.
 *   - ⛓ JS wave-16 wiring: 589 re-captured at the `Bot`'s observation point (`seedlingContactLab`'s LAST poll per tick);
 *     its rule is `buttonFallReleaseStep` (fidelity SMALLGAPS D1), and twelve reproduce — 576 is the one residue row.
 *   - ⚖ (user, 2026-10-15, fidelity planning-8): 576's 10-05 capture is DELETED — today's plan for that leg plays to
 *     `done` even with every switch OFF (JS witness refresh), so the parted capture witnessed a plan no one walks. Twelve
 *     witnesses, all of which reproduce at the defaults; no residue row remains.
 */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { replayCapture } from '../../../scripts/procgen/replay-seedling-contact-capture.mjs';
import { CONTACT_FIDELITY, withContactFidelity } from './contactFidelity.js';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'contact-witness');
const load = (id) => JSON.parse(readFileSync(join(DIR, `${id}.json`), 'utf8'));

/**
 * leg id → [the tick the sweep named, the switch that fixes it, or null for residue]
 *
 * ⛓ JS witness refresh: the solver's plans for 264, 269, 308, 309, 659, 661 and 666 had drifted since the 10-05
 * captures (fidelity's model changes), so those seven were re-captured under today's plans (switches none,
 * `--poll=last`) and their ticks re-pinned from the replay. The other five are the 10-05 captures, byte-untouched
 * (their plans are unchanged). 269's closing rule moved: the 10-05 plan was struck by a wallflyer
 * (`wallFlyerSwordHits`); on today's plan the model takes a hit the game does not take (a WallFlyer and two Bobs in
 * reach), and `collideLinePointsExact` alone closes it.
 */
const ROWS = {
    243: [52, 'wallFlyerSwordHits'], // L22, wallflyer@64,80 struck at t46 in the game
    251: [60, 'wallFlyerSwordHits'], // L22
    269: [70, 'collideLinePointsExact'], // L25, the model takes a hit the game does not (10-05: t55, wallFlyerSwordHits)
    264: [116, 'collideLinePointsExact'], // L25, a knockback in the game the model lacks; WallFlyer@72,79 and two Bobs in reach (10-05: t80)
    283: [19, 'collideLinePointsExact'], // L27, the launch a tick early in the model
    659: [96, 'drillLive'], // L88, the drill@104,184 hops onto the player (10-05: t48)
    661: [96, 'drillLive'], // (10-05: t48)
    663: [104, 'drillLive'],
    666: [98, 'drillLive'], // L88, the drill@136,136 (10-05: t53)
    308: [95, 'bobSoldierLive'], // L30 BobSoldier — its sword (fidelity BOBSOLDIER W4; 10-05: t67)
    309: [131, 'bobSoldierLive'], // L30 BobSoldier — its sword (10-05: t66)
    // L74 — the arrival button's release step a tick late in the model (fidelity SMALLGAPS D1). ⛓ JS wave-16 wiring: the
    // 10-05 capture took each tick's FIRST poll, 20 frames into the 175-frame freeze (t1 y 136, vy 0), which read as
    // L74ARRIVAL's frozen t1 (`arrivalButtonArm`); at the `Bot`'s own observation point t1 is the release step (135.2,
    // vy −0.8), every other common sample unchanged (re-captured with switches none, `--poll=last`).
    589: [2, 'buttonFallReleaseStep'],
};
/** ⛓ fidelity L74ARRIVAL: a capture shorter than the usual window (589 holds the game's t0–t4 only). */
const SHORT = { 589: 5 };
/**
 * A row the model leaves on something other than a contact knockback — no `hits` moves at its tick.
 * 589: the arrival button's freeze.
 */
const NOT_A_CONTACT = { 589: 'the arrival button freeze' };
/**
 * ⛓ JS wave-16 wiring — a row whose mutant (every switch but its own) leaves it at ANOTHER tick. 589: `arrivalButtonArm`
 * without `buttonFallReleaseStep` freezes the arrival's t1, where the `Bot` reads the release step — it parts a tick
 * earlier than the all-OFF model, which moves on t1 and stalls on t2.
 */
const MUTANT_TICK = { 589: 1 };
const ALL_OFF = Object.fromEntries(Object.keys(CONTACT_FIDELITY).map((k) => [k, false]));

describe('contact witnesses (fixtures/contact-witness)', () => {
    it('holds exactly the twelve measured legs', () => {
        const ids = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => Number.parseInt(f, 10)).sort((a, b) => a - b);
        expect(ids).toEqual(Object.keys(ROWS).map(Number).sort((a, b) => a - b));
    });

    // ⛓ a measuring run sets SEEDLING_CONTACT_FIDELITY on purpose; the default is what this pins
    // ⛓ TERRAIN D3 shipped W2 and W3 ON; LINEFLIP turned W1 ON (licensed: r9-solve-18 re-recorded on the game, 510 → 519 t)
    it.skipIf(!!process.env.SEEDLING_CONTACT_FIDELITY || !!process.env.SEEDLING_STRIKE_IFRAME_LAPSE
        || !!process.env.SEEDLING_FALLROCK_POSTFALL || !!process.env.SEEDLING_FORECAST_SPEED_BY_TERRAIN
        || !!process.env.SEEDLING_ARRIVAL_BUTTON_ARM
        || !!process.env.SEEDLING_UNBILLED_DAMAGE_GATE || !!process.env.SEEDLING_BUTTON_FALL_RELEASE_STEP
        || !!process.env.SEEDLING_WAYPOINT_SLIDE || !!process.env.SEEDLING_LAVA_CHAIN_PLAYER_HIT
        || !!process.env.SEEDLING_CEREMONY_SHOVE
        || !!process.env.SEEDLING_FLYER_LIVE
        || !!process.env.SEEDLING_BEAMTOWER_DRIFT || !!process.env.SEEDLING_BEAMTOWER_BEAM_HIT
        || !!process.env.SEEDLING_SPINNING_AXE_PLAYER_HIT || !!process.env.SEEDLING_PARTIAL_DODGE_REPROBE
        || !!process.env.SEEDLING_CORRIDOR_BODY_PRICING || !!process.env.SEEDLING_CORRIDOR_FORECAST_MEMO
        || !!process.env.SEEDLING_WALLFLYER_CORPSE_GONE
        || !!process.env.SEEDLING_DARK_SUIT_STATIC_RETALIATION || !!process.env.SEEDLING_DARK_SUIT_BOSS_RETALIATION
        || !!process.env.SEEDLING_OWL_CONTACT_IN_STEP || !!process.env.SEEDLING_TURRET_SUIT_RETALIATION
        || !!process.env.SEEDLING_PICKUP_TICK_FREEZE || !!process.env.SEEDLING_DIALOGUE_FRAME_FREEZE
        || !!process.env.SEEDLING_FROZEN_TICK_UNGATED
        || !!process.env.SEEDLING_FREEZE_EDGE_FRAMES
        || !!process.env.SEEDLING_FREEZE_RELEASE_TICK
        || !!process.env.SEEDLING_FREEZE_SPAN_UPDATES
        || !!process.env.SEEDLING_NESTED_ROCK_CEREMONY
        || !!process.env.SEEDLING_PLAIN_PICKUP_IN_FREEZE
        || !!process.env.SEEDLING_CHEST_COVER_FENCEPOST
        || !!process.env.SEEDLING_PRESSER_RECURSION_HANG
        || !!process.env.SEEDLING_PUBLISHED_BUTTON_ROOM_SETTER
        || !!process.env.SEEDLING_RESPONDER_STEP_AFTER_READERS
        || !!process.env.SEEDLING_DEAD_FRAME_RESPONDER_STEP || !!process.env.SEEDLING_ENEMY_PRESSES_FALL_ROCK_BUTTON
        || !!process.env.SEEDLING_FREEZE_FRAMES_STEP_RESPONDERS || !!process.env.SEEDLING_PULSER_DEAD_FRAME_UPDATE
        || !!process.env.SEEDLING_BLOCK_PRESSES_FALL_ROCK_BUTTON_SAME_FRAME
        || !!process.env.SEEDLING_ARROW_LANE_CROSSING
        || !!process.env.SEEDLING_AXE_TIMING_RUNG || !!process.env.SEEDLING_AXE_GATE_TRANSIT
        || !!process.env.SEEDLING_STATUE_TALK_RANGE
        || !!process.env.SEEDLING_AXE_PRICED_CROSSING
        || !!process.env.SEEDLING_GUARD_APPROACH_STANCE || !!process.env.SEEDLING_COVERED_GOAL_REFUSAL
        || !!process.env.SEEDLING_SHAKE_BAND_MOOT || !!process.env.SEEDLING_SPINNER_SWING_LOS
        || !!process.env.SEEDLING_KING_OF_FIRE_FIGHT || !!process.env.SEEDLING_TENTACLE_BEAST_FIGHT
        || !!process.env.SEEDLING_LIGHTS_SORTIE_PORTFOLIO
        || !!process.env.SEEDLING_CRUSHER_BAIT_PRESS_GOAL || !!process.env.SEEDLING_FORCED_HIT_WITNESS_FIRST
        || !!process.env.SEEDLING_WEIGH_HYPOTHESIS_CHAIN || !!process.env.SEEDLING_DASH_SPINNER_FORECAST
        || !!process.env.SEEDLING_ENCOUNTER_SWING_IN_FLIGHT
        || !!process.env.SEEDLING_BAIT_COMPONENT_MEMO || !!process.env.SEEDLING_BAIT_ALIGN_SAFE_MEMO
        || !!process.env.SEEDLING_BAIT_PARKED_TAIL
        || !!process.env.SEEDLING_CORPSE_BUMP_REST_READ || !!process.env.SEEDLING_SPINNER_ROSTER_GONE
        || !!process.env.SEEDLING_PULSER_FORECAST_PULSE
        || !!process.env.SEEDLING_CRUSHER_JAM_AWARE || !!process.env.SEEDLING_PLACED_GRENADE_LEAVES_COUNT || !!process.env.SEEDLING_FALL_HOLDS_HIT_TIMER
        || !!process.env.SEEDLING_ROCK_LEFT_MID_BREAK)('the shipped defaults: all three ON', () => {
        // ⛓ fidelity BOBSOLDIER: W4 `bobSoldierLive` ships ON as well; W5 `chaserPointExact` was retired as a switch at
        // the wave-8 harvest (its OFF arm was a second `Point.length` spelling — the one-spelling law).
        // ⛓ fidelity WALLFLYER: W6 `wallFlyerKill` and W7 `wallFlyerShieldBump` ship ON (nothing committed moved).
        // ⛓ fidelity STATICLADDER D2: `darkTrapLight` shipped OFF; ⚖ (user, 2026-10-10) ON at the wave-10 harvest, then
        // OFF again the same day (game-refuted in L65 by PUSHBLOCK) until a fix slice re-witnesses it.
        expect(CONTACT_FIDELITY).toEqual({ collideLinePointsExact: true, wallFlyerSwordHits: true, drillLive: true,
            bobSoldierLive: true, wallFlyerKill: true, wallFlyerShieldBump: true, darkTrapLight: true,
            // ⛓ fidelity DARKTRAP2 D2: the spear's `spearing` window and the press a pit fall burns — ⚖ (user, 2026-10-10, "Yes to all") ON since the wave-11 harvest, with
            // `darkTrapLight` (DARKTRAP2 re-witnessed L62/L65/L63).
            spearingWindow: true, fallBurnsPress: true,
            // ⛓ fidelity BULB: W8 `bulbLive` — ⚖ (user, 2026-10-10, "Yes to all") ON since the wave-11 harvest.
            bulbLive: true,
            // ⛓ fidelity LEASH D2: `baitForecast` (`solverBot.BAIT_FORECAST`) shipped OFF — ⚖ (user, 2026-10-11) ON since
            // the wave-12 harvest.
            baitForecast: true,
            // ⛓ fidelity FORCEDHIT D2: `forcedHits` (`forcedHit.FORCED_HITS`) — ⚖ ON since the wave-13 harvest.
            forcedHits: true,
            // ⛓ fidelity BOMBPUSHER D2: `bombPusherLive` (the lobber, its Bomb and its Explosion) — ⚖ ON since the wave-13 harvest.
            bombPusherLive: true,
            // ⛓ fidelity MOVINGWAIT D2: `movingWait` (`solverBot.MOVING_WAIT`, a latched wait inside a lobber's reach
            // paces) shipped OFF; ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD) turns it ON.
            movingWait: true,
            // ⛓ fidelity MOVINGWAIT D4: `totemShotBlastInt` (the totem shot's Explosion at its int point, r 15) and
            // `rebootShake` (a death reboot settles the camera through the shake) shipped OFF — ⚖ (user, 2026-10-12,
            // "Both ON") ON since the wave-14 flip.
            totemShotBlastInt: true,
            rebootShake: true,
            // ⛓ fidelity L74LEG624: `strikeIframeLapse` (D3), `fallRockPostFall` (D2), `forecastSpeedByTerrain` (D4)
            // shipped OFF — ⚖ (user, 2026-10-12, "All three ON") ON since the wave-14 flip (fidelity FLIP14); the lapse
            // waited for STRIKELAPSE + LAPSECOST (its flip, licensed ⚖ 2026-10-14, "Flip after DD lands").
            strikeIframeLapse: true, fallRockPostFall: true, forecastSpeedByTerrain: true,
            // ⛓ fidelity L74ARRIVAL: `arrivalButtonArm` (a button under a room arrival presses on the first live
            // frame) ships ON.
            arrivalButtonArm: true,
            // ⛓ fidelity UNBILLEDGATE D2: `unbilledDamageGate` (`solverBot.UNBILLED_DAMAGE`) ships OFF.
            unbilledDamageGate: false,
            // ⛓ fidelity SMALLGAPS: `buttonFallReleaseStep` (D1), `waypointSlide` (D2), `lavaChainPlayerHit` (D3) shipped OFF —
            // ⚖ (user, 2026-10-14, "Flip all three") ON since the wave-16 harvest.
            buttonFallReleaseStep: true, waypointSlide: true, lavaChainPlayerHit: true,
            // ⛓ fidelity CEREMONYSHOVE D2: `ceremonyShove` (a pickup ceremony's dead frames stepped) shipped OFF —
            // ⚖ (user, 2026-10-14, "Flip now") ON since the wave-16 harvest.
            ceremonyShove: true,
            // ⛓ fidelity LAPSECOST D2: `flyerLive` (the Flyer stepped: its chase, its "fall" and its drop) ships OFF.
            // ⛓ fidelity LAPSECOST D2: `flyerLive` (the Flyer stepped: its chase, its "fall" and its drop) shipped OFF;
            // ⛓ fidelity BEAMTOWER: `beamTowerDrift` (D1, the tower's Solid drifts with its `y`) and `beamTowerBeamHit`
            // (D3, the run bills the beam on the player) shipped OFF — ⚖ ON together since planning-9's flip (user
            // "BeamTower trio", 2026-10-18).
            flyerLive: true,
            beamTowerDrift: true, beamTowerBeamHit: true,
            // ⛓ fidelity SPINNINGAXE D1: `spinningAxePlayerHit` (a spinning axe bills the player) ships OFF.
            // ⛓ planning-9's axe flip (⚖ user "Axe flip", 2026-10-18) turns it ON.
            spinningAxePlayerHit: true,
            // ⛓ fidelity SPINNINGAXE D2: `partialDodgeReprobe` (a phase dodge's partial stall re-probed) ships ON since the reprobe + jam flip.
            partialDodgeReprobe: true,

            // ⛓ fidelity L40CONTACT D1: `chaserSpinnerWalls` (a live spinner walls a chaser whose list holds "Enemy") — ON since the BOBIFRAME flip (⚖ user 2026-11-11).
            chaserSpinnerWalls: true,

            // ⛓ fidelity CORRIDOR D2: `corridorBodyPricing` (the walk corridor prices the live wallflyers and drills) shipped OFF;
            // ⛓ CORRIDORFLIP D1 (wave 42): ON on the measurement branch (not licensed).
            corridorBodyPricing: true,

            // ⛓ fidelity SEALDOOR D2: `sealDoorApproach` (the solver steps the FinalDoor's open-on-approach) ships OFF.
            // ⛓ planning-9's flip (⚖ user "Build the flip", 2026-10-17) turns it ON.
            sealDoorApproach: true,
            // ⛓ fidelity ARROWLANE D2: `arrowLaneCrossing` (an ARMED lane crossed, its arrows billed) ships OFF.
            arrowLaneCrossing: false,
            // ⛓ fidelity AXETIMING D2: `axeTimingRung` (a spinning axe's gap crossed on its clock at dash speed) ships OFF.
            // ⛓ planning-9's axe flip (⚖ user "Axe flip", 2026-10-18) turns it ON.
            axeTimingRung: true,
            // ⛓ fidelity AXETIMING D2b: `axeGateTransit` (the walk's gate times a spinning axe's blade) ships OFF.
            // ⛓ planning-9's axe flip (⚖ user "Axe flip", 2026-10-18) turns it ON.
            axeGateTransit: true,
            // ⛓ fidelity DASHSTEP D2: `statueTalkRange` (a statue's talk circle is its class's 32 px) shipped OFF;
            // ⛓ planning-9's flip (⚖ user "Harvest, then flip it ON", 2026-10-17) turns it ON.
            statueTalkRange: true,
            // ⛓ fidelity AXEFORCEDU D2: `axePricedCrossing` (a spinning axe's forced U, crossed and its hits billed) ships OFF.
            axePricedCrossing: false,
            // ⛓ fidelity WATCHERTALK D2: `watcherTalkVerb` (the Watcher's {114,0} clear-tag talks) shipped OFF;
            // ⛓ planning-9's flip (⚖ user "Flip watcherTalkVerb", 2026-10-19) turns it ON.
            watcherTalkVerb: true,
            // ⛓ housekeep D3: `walkerBeamTowers` (the walker's planner reads the beam towers' drifted Solids) ships OFF.
            walkerBeamTowers: false,
            // ⛓ fidelity BOMBBLAST D2: `bombBlastBody` (a bomb's Explosion lands on a body) shipped OFF;
            // ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD) turns it ON.
            bombBlastBody: true,
            // ⛓ fidelity APBOSSES D2: `apReportBosses` (the R4 boss-report AS3) shipped OFF; ⛓ APFLIP D6 flipped it ON
            // inside the R7 merge (⚖ user 2026-10-19, "ON in R7 merge").
            apReportBosses: true,
            // ⛓ fidelity L40GUARD: `guardApproachStance` (D2), `coveredGoalRefusal` (D3), `shakeBandMoot` and
            // `spinnerSwingLineOfSight` (D4) shipped OFF; ⛓ planning-9's flip (⚖ user "Flip all four", 2026-10-19) turns them ON.
            guardApproachStance: true, coveredGoalRefusal: true, shakeBandMoot: true, spinnerSwingLineOfSight: true,
            // ⛓ fidelity IGNEOUS D2: `igneousLava` (the type-31 tile crumbles to lava) shipped OFF;
            // ⛓ planning-9's flip (⚖ user "Flip igneousLava ON", 2026-10-21) turns it ON.
            igneousLava: true,
            // ⛓ fidelity LIGHTS (wave 20): the L69 fight's model and verb, OFF;
            // ⛓ planning-10's flip (⚖ user "Flip lightsBossFight", 2026-10-22) turns it ON.
            lightsBossFight: true,
            // ⛓ seedling-fidelity-bosskills: the King of Fire's and the Tentacled Beast's fights ship OFF;
            // ⛓ planning-10's flip (⚖ user "Flip kingOfFireFight", 2026-10-21) turns `kingOfFireFight` ON.
            // ⛓ planning-10's flip (⚖ user "Flip now, hitless later", 2026-10-22) turns `tentacleBeastFight` ON.
            kingOfFireFight: true, tentacleBeastFight: true,
            // ⛓ fidelity ROPE (wave 22): the `rope` verb ships OFF.
            // ⛓ planning-9's flip (⚖ user "Yes, flip it", 2026-10-21) turns `ropeCutVerb` ON.
            ropeCutVerb: true,
            // ⛓ fidelity L1516 D2: `chestProbeLineEnd` (a chest's probe line stops at px+11) shipped OFF;
            // ⛓ fidelity L1516 D3: `enclosedPitCorner` (an enclosed pit entered across a corner) shipped OFF;
            // ⛓ planning-9's flip (⚖ user "Flip chest / pit switches", 2026-10-21) turns both ON.
            chestProbeLineEnd: true,
            enclosedPitCorner: true,
            // ⛓ fidelity IGFADE (wave 23): `igneousDeadFrames` (the type-31 tiles count the dead frames' renders) shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Harvest + flip ON", 2026-10-21) turns it ON.
            igneousDeadFrames: true,
            // ⛓ fidelity ROPESTANCE (wave 23): the spear / fire rope cut shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Harvest + flip ON", 2026-10-21) turns it ON.
            ropeCutAnyWeapon: true,
            // ⛓ fidelity DRILL (wave 24): every drill of a mixed room stepped shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Harvest + flip ON", 2026-10-21) turns it ON.
            drillMixedRooms: true,
            // ⛓ fidelity YETI (wave 25): the Yeti's talk and its {58,1} teleporter shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Yes, please do the flip", 2026-10-22) turns it ON.
            yetiTalk: true,
            // ⛓ fidelity MASKS (wave 25): `pixelMaskSightLines` (every run line samples the "Solid" pixelmasks) shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Harvest + flip ON", 2026-10-22) turns it ON.
            pixelMaskSightLines: true,
            // ⛓ fidelity SPEARRECT (wave 25): the spear's test as the game runs it, for every arm — shipped OFF;
            // ⛓ planning-10's flip (⚖ user "Harvest + flip ON", 2026-10-22) turns it ON.
            spearGameTest: true,
            // ⛓ fidelity DRILLKILL (wave 26): the solver kills L28's drills before the rope cut; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip ON", 2026-10-23) turns it ON.
            drillKillFirst: true,
            // ⛓ fidelity REMBODY (wave 27): a body removed this frame still blocks the bodies stepped after it — shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip ON", 2026-10-23) turns it ON.
            removedBodyBlocks: true,
            // ⛓ seedling-fidelity-slowfix D-A (wave 27): the Lights verb's sortie portfolio — shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip ON", 2026-10-23) turns it ON.
            lightsSortiePortfolio: true,
            // ⛓ fidelity HITLESS (wave 27): the Tentacled Beast's fork ranks hitless variants first — shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip ON", 2026-10-23) turns it ON.
            tentacleHitlessFirst: true,
            // ⛓ fidelity TIMEDPASS (wave 27): the solver's timed pass past a drill it cannot kill; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip ON", 2026-10-23) turns it ON.
            drillTimedPass: true,
            // ⛓ fidelity PITPORT (wave 26): a live door on a Pit tile is an exit the walk ends on; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip, re-pin", 2026-10-23) turns it ON.
            pitTeleporterCrossing: true,
            // ⛓ fidelity WANDHOLD (wave 28): a cover behind plain Buttons refines to `weigh`; shipped OFF;
            // ⛓ planning-11's flip (⚖ user, 2026-10-23, WANDHOLD) turns it ON.
            coverWeighRefine: true,
            // ⛓ fidelity SEARCHGAPS D-A (wave 28): the crusher bait's press goal + L41's chains; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip both ON", 2026-10-23) turns it ON.
            crusherBaitPressGoal: true,
            // ⛓ fidelity SEARCHGAPS D-B (wave 28): the forced-hit proof asks one hitless witness first; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip both ON", 2026-10-23) turns it ON.
            forcedHitWitnessFirst: true,
            // ⛓ seedling-fidelity-residue D-A (wave 28): the timed pass extended to a `reach-exit`; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip both ON", 2026-10-23) turns it ON.
            drillTimedPassExit: true,
            // ⛓ seedling-fidelity-residue D-B (wave 28): a whirlpool's drown transcribed, its pull priced; shipped OFF;
            // ⛓ planning-11's flip (⚖ user "Harvest + flip both ON", 2026-10-23) turns it ON.
            whirlpoolDrown: true,
            // ⛓ fidelity FIREPUSH (wave 28): a fire block shoved by the room's pulser, a Fire press reaching a turret
            // where it is now, a pulser reading its button's last-tick publish — shipped OFF;
            // ⛓ planning-12's flip (⚖ user "Flip all 3 ON if A/B clean", 2026-10-24) turns them ON.
            fireBlockPulseShove: true,
            fireLiveTurretReach: true,
            pulserPublishLag: true,
            // ⛓ fidelity FIREMOVE (wave 29): the solver moves a fire block by Fire presses, and weighs with it — OFF.
            fireBlockRoute: true,
            // ⛓ fidelity CORPSEBUMP (wave 29): the block's glide and the corpse's slide see the stepped bodies — shipped OFF.
            blockSweepBodies: true,
            // ⛓ fidelity CORPSEBUMP D2 (wave 29): an ice turret's corpse bumped onto a button as a weigh's holder — shipped OFF.
            corpseBumpWeigh: true,
            // ⛓ planning-12's flip (⚖ user 2026-10-24) turns the wave-29 MISCRES + L40RES keys ON.
            // ⛓ fidelity MISCRES D1 (wave 29): REMBODY's rule for drills / wallflyers / ice turrets, and the forecast
            // fading a corpse — shipped OFF.
            nonChaserRemovalBlocks: true,
            forecastCorpseFade: true,
            // ⛓ fidelity MISCRES D3 (wave 29): the phase arm stalls at the walk's start first in an igneous room — OFF.
            phaseDodgeArrivalStall: true,
            // ⛓ fidelity L40RES (wave 29): a stance walk that re-enters its own order walks on along its frontier; a
            // spinner sees a responder's turn-off one tick later — shipped OFF.
            stanceReentryNextDoor: true,
            spinnerLockLag: true,
            // ⛓ planning-13's flip turns the wave-30 BEAMLANE + TURRETCIRCLE keys ON.
            // ⛓ fidelity BEAMLANE (wave 29): a corridor along a beam band rides the band-to-band lane — shipped OFF.
            beamLaneWalk: true,
            // ⛓ fidelity TURRETCIRCLE (wave 29): a blast stops on the shield, the Sword kills on the move, a death stops
            // the shot — shipped OFF.
            iceBlastShield: true,
            turretCircleKill: true,
            iceTurretDeathAnim: true,
            // ⛓ fidelity SHAKEEXACT (wave 31): a split run's camera shake stepped exactly — shipped OFF.
            shakeExactSplit: true,
            // ⛓ fidelity L67BK4 (wave 31): a spear block that holds an armed lane's button is parked, not sunk; and the
            // Totem is fought — both shipped OFF.
            laneWeigh: true,
            totemBossFight: true,
            owlBossFight: true,
            owlShieldBump: true,
            // ⛓ fidelity L39SHAFT (wave 31): L39's three-block shaft as a licensed solver special case — shipped OFF.
            l39ShaftPress: true,
            // ⛓ fidelity L39SHAFT D2b (wave 31): a collect from a stance in the pickup's span closes on one axis — OFF.
            collectSpanAim: true,
            // ⛓ fidelity L39SHAFT D2c (wave 31): `Spinner.friction()` in the runtime's `Point` spelling — OFF.
            spinnerPointExact: true,
            // ⛓ fidelity L40BK2 (wave 31): a weigh's holder derived under the rest of the stance hypothesis (D1), and a
            // struck spinner priced where the walk's strike left it (D2, ⛓ hammer hand-over 368) — shipped OFF.
            // ⛓ planning-13's wave-31 flip (⚖ user 2026-10-25): SHAKEEXACT, L67BK4, L39SHAFT, and L40BK2's D1 turn ON;
            // dashSpinnerForecast waits on L18's wall time ("Chain ON; forecast after L18").
            weighHypothesisChain: true,
            // ⛓ and dashSpinnerForecast after the L18 wall-time check (OFF 6,192 vs ON 6,116 ms; hammer-2 signed).
            dashSpinnerForecast: true,
            // ⛓ planning-14's wave-32 flip (⚖ user 2026-10-26): CHESTSEAL, L40LATCH, L32BOB and RULESREF turn ON.
            // ⛓ fidelity CHESTSEAL (wave 32): a chest `checkBySeal()` removed is open and its flag banked — shipped OFF.
            chestSealRemoval: true,
            // ⛓ fidelity L40LATCH D1 (wave 32): a hold's still wait priced as its stance walk's tail — shipped OFF.
            holdWaitPriced: true,
            // ⛓ fidelity L40LATCH D1b (wave 32): a BobSoldier killed on the move, behind its blade — shipped OFF.
            chaserOrbitKill: true,
            // ⛓ fidelity L32BOB (wave 32): the Bob Boss forecast carries the swing in flight — ships OFF.
            encounterSwingInFlight: true,
            // ⛓ fidelity RULESREF D2 (wave 32): a closed spear bridge on the frontier opened by a thrust — ships OFF.
            spearBridgeVerb: true,
            // ⛓ fidelity RULESREF D3 (wave 32): a frontier with no actionable entry flooded again at 8 px — ships OFF.
            fineFrontierFlood: true,
            // ⛓ fidelity RULESREF D1 (wave 32): the walk's gate times a puncher's punch — ships OFF.
            punchGateTimed: true,
            // ⛓ fidelity DETERM (c) F1 (wave 33): a released Cover under a hitable keeps its faded alpha — ON since the W33 flip.
            coverHeldFade: true,
            // ⛓ fidelity DETERM (c) F2 (wave 33): a Lock re-closes at alpha 0, restored a step later — ON since the W33 flip.
            lockRecloseLag: true,
            // ⛓ fidelity L41TOTEM D1 (wave 33): the bait search floods each component once (a cost key) — ON since the W33 flip.
            baitComponentMemo: true,
            // ⛓ fidelity L41TOTEM D1b (wave 33): the bait alignment asks each position once (a cost key) — ON since the W33 flip.
            baitAlignSafeMemo: true,
            // ⛓ fidelity L41TOTEM D3 (wave 33): a bait's idle ends when the crusher has parked — ON since the W33 flip.
            baitParkedTail: true,
            // ⛓ fidelity L100 (wave 33): a swing stance asked on the 8 px lattice once every 16 px cell fails — OFF at the W33 flip (leg 371's L42→L40 walk refused with it ON); L100FIX (wave 34) asks only the cells the 16 px ring cannot name — ON since the W34 flip.
            fineSwingStance: true,
            // ⛓ fidelity L40BK2B D1 (wave 33): the orbit kill steers to a point the player can stand on — ON since hammer-phase L40-CHEST (⚖ the maintainer 2026-12-30).
            orbitFreeAim: true,
            // ⛓ fidelity L40BK2B D2 (wave 33): the strategy bound counts distinct applications — ships OFF.
            strategyBoundDistinct: false,
            // ⛓ seedling-js-inventory-menu C4: a C press is `useItem(Main.secondary)` — held OFF at the W36 flip, then ⚖ (user,
            // 2026-11-02, "Flip after W36 lands") ON once seedling-js-help-dismiss-press witnessed the Help-dismiss swing.
            secondaryUse: true,
            // ⛓ fidelity LIGHTPOLE D2 (wave 34): an in-room pole's clear-tag is a Spear thrust — ON since the W34 flip.
            inRoomPoleThrust: true,
            // ⛓ fidelity L12DOORS D1 (wave 34): a WandShot in a room with a stepped chaser — ON since the W34 flip.
            wandShotChaserBodies: true,
            // ⛓ fidelity L12DOORS D2 (wave 34): a hidden door nearer the aim asks the 8 px frontier — ON since the W34 flip.
            fineFrontierHiddenDoor: true,
            // ⛓ fidelity L12DOORS D3 (wave 34): a wand stance the 8 px lattice reaches — ON since the W34 flip.
            fineWandStance: true,
            // ⛓ fidelity TURRETSNAP D1 (wave 35): a live ice turret priced at its snapped two-cycle — ON since the W35 flip.
            turretSnapPricing: true,
            // ⛓ fidelity WATERFALL D1 (wave 35): the corridor planner prices the waterfall's push — ON since the W35 flip.
            waterfallPushPricing: true,
            // ⛓ fidelity L32ROCK D1 (wave 35): the BobBoss arena rock's arm banks its {32,1} clear — ON since the W35 flip.
            bobArenaRockClear: true,
            // ⛓ fidelity REFUSALS D1 (wave 36): a chest placement is probed at its body's centre — ON since the W36 flip.
            chestBodyPlacementProbe: true,
            // ⛓ fidelity REFUSALS D2 (wave 36): a run standing in a pit falls out with no input — ON since the W36 flip.
            inPitFallOut: true,
            // ⛓ fidelity CORPSEBUMP2 D1 (wave 36): a bumped corpse is re-read at the stance after the walk — ON since the W36 flip.
            corpseBumpRestRead: true,
            // ⛓ fidelity SHIELDBUMP D1 (wave 36): the spinner forecasts step the plain shield bump — ships OFF.
            forecastShieldBump: false,
            // ⛓ fidelity L100LATTICE D1 (wave 36): a walk to an 8 px arm's stance plans on the 8 px lattice — HELD 2026-11-03;
            // ⚖ (user, 2026-11-05) ON since the W37b flip (L105's hit was the preview's frozen BeamTower, fixed by previewBeamTowerDrift).
            fineStanceWalk: true,
            // ⛓ fidelity FROZENPRESS D1 (wave 37): the walk's strike stands down on a refused input tick — ON since the L100 joint flip.
            frozenPressForecast: true,
            // ⛓ fidelity L105 D1 (wave 37): a preview steps the drifting BeamTower Solid per previewed tick — ON since the W37b flip.
            previewBeamTowerDrift: true,
            // ⛓ fidelity CEREMONY126 D1 (wave 37b), made EXACT by CEREMONYEXACT (wave 37c): the walk's strike stands down only on a
            // tick whose one-tick stepped forecast starts a pickup ceremony — ON since the CEREMONYEXACT flip (⚖ user 2026-11-05).
            ceremonyPressForecast: true,
            // ⛓ fidelity CEREMONY126 D2 (wave 37b): a collect stance walk hands its pickup's ceremony to the verb — ON since the W37b flip.
            ceremonyWalkHandoff: true,
            // ⛓ fidelity L25APITEM D1 (wave 37d): the survey stages a playthrough AP chest as its delivered apitem — ON since its flip (⚖ user 2026-11-06).
            apChestItem: true,
            // ⛓ fidelity KNOCKBACK376 D1 (wave 37c): a broken rock's cell opens on the game's tick — ON since its flip (⚖ user 2026-11-05).
            rockGoneFencepost: true,
            // ⛓ fidelity DRILLWATER D1 (wave 37e): a drill's `Enemy.update` terrain switch (water/lava/pit) — ON since its flip (⚖ user 2026-11-08).
            drillTerrainSwitch: true,
            // ⛓ fidelity L39PHANTOM D1 (wave 38): a spinner the run's roster lost is not priced at its placement — ON since the wave-38 joint flip (⚖ user 2026-11-10).
            spinnerRosterGone: true,
            // ⛓ fidelity FIRESPINNER D1 (wave 38): a Fire press that reaches a spinner knocks it back (no damage) — ON since the wave-38 joint flip (⚖ user 2026-11-10).
            fireSpinnerArm: true,
            // ⛓ fidelity ROCKFIRE D1 (wave 39): a Fire press that reaches a BreakableRock breaks it as a swing would — ON since the ROCKFIRE flip (⚖ user 2026-11-11).
            fireRockArm: true,
            // ⛓ fidelity FIREBREAK D1 (wave 40): the solver's `break` verb takes Fire for a run with no Sword — ON since the FIREBREAK flip (⚖ user 2026-11-11).
            fireBreakArm: true,
            // ⛓ fidelity FENCEPOST D1 (wave 40): a faded-out spinner leaves the roster on the read the game's world has dropped it by — OFF.
            spinnerRemoveRead: false,
            // ⛓ fidelity ROCKBUTTON D1 (wave 41): a landed FallRock is a Solid that holds a Button down — ON since the ROCKBUTTON flip (⚖ user 2026-11-12).
            fallRockHoldsButton: true,
            // ⛓ fidelity CORRIDORFLIP D2 (wave 42): the corridor forecast memoises its frozen geometry reads — ON since the CORRIDORFLIP flip (⚖ user 2026-11-12).
            corridorForecastMemo: true,
            // ⛓ fidelity WALLFLYERCORPSE D2 (wave 45): a wallflyer the run no longer holds live is not priced at its placement — ON since the WALLFLYERCORPSE flip.
            wallFlyerCorpseGone: true,
            // ⛓ fidelity DARKSUITSTATIC D2 (wave 46): the dark suit retaliates into a static body — ON since the dark-suit flip (⚖ the maintainer 2026-12-24).
            darkSuitStaticRetaliation: true,
            // ⛓ fidelity L39HIT D2 (wave 47): a spinner forecast steps the room's pulsers and their pulse on the bodies — OFF.
            pulserForecastPulse: false,
            // ⛓ fidelity DARKSUITBOSSES D2 (wave 48): the dark suit retaliates into a boss — ON since the dark-suit flip (⚖ the maintainer 2026-12-24).
            darkSuitBossRetaliation: true,
            // ⛓ fidelity OWLSUIT D2 (wave 49): the Owl's body contact is billed at its AS3 slot, with its "Suit" retaliation — ON since the dark-suit flip (⚖ the maintainer 2026-12-24).
            owlContactInStep: true,
            // ⛓ fidelity TURRETSUIT D2 (wave 50): a Turret's body contact is billed at its AS3 slot, with its "Suit" retaliation — ON since the dark-suit flip (⚖ the maintainer 2026-12-24).
            turretSuitRetaliation: true,
            // ⛓ fidelity PICKUPFREEZE D2 (wave 51): a pickup's first frame freezes the families that update after it — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            pickupTickFreeze: true,
            // ⛓ fidelity DIALOGUEFREEZE D2 (wave 52): a dialogue's later frames freeze the families that update after the NPC — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            dialogueFrameFreeze: true,
            // ⛓ fidelity FROZENTICK D2 (wave 53): the chasers' and the blocks' ungated update runs on the frozen frames too — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            frozenTickUngated: true,
            // ⛓ fidelity CEREMONYTOWER D2 (wave 54): a texted ceremony's later frames step the beam tower once, and a rock's release frame steps the families after it — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            freezeEdgeFrames: true,
            // ⛓ fidelity RELEASETICK D2 (wave 55): a texted ceremony's finishing tick steps the four families once more, unfrozen (the release frame) — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            freezeReleaseTick: true,
            // ⛓ fidelity RELEASEPICKUP D2 (wave 56): the beam tower's graphic through a texted pickup's phase A, and a pickup inside a rock's span refused — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            freezeSpanUpdates: true,
            // ⛓ fidelity NESTEDFREEZE D2 (wave 57): a pickup ceremony that starts on a button's frame A runs as the union with the rock's span — ON since the freeze-group flip (⚖ the maintainer 2026-12-27).
            nestedRockCeremony: true,
            // ⛓ fidelity PLAINSPAN D2 (wave 59): every plain pickup (APItem) under the box a freeze's frame tests is taken on that frame — ON (flipped 2026-11-27).
            plainPickupInFreeze: true,
            // ⛓ fidelity CHESTCOVER D2 (wave 61): the vanilla chest reads a responder over it one step older (the game's update order) — ON (flipped 2026-11-27).
            chestCoverFencepost: true,
            // ⛓ fidelity PRESSERLOOP D2 (wave 62): a group whose re-publishing setters reach each other hangs the game — OFF.
            presserRecursionHang: false,
            // ⛓ fidelity BUTTONROOMCLEAR D2 (wave 63): a ButtonRoom reached by another presser's publish runs its whole setter — OFF.
            publishedButtonRoomSetter: true,
            // ⛓ fidelity RESPONDERORDER D2 (wave 65): the responders step after the readers, on the previous frame's publish (the game's frame order) — OFF.
            responderStepAfterReaders: false,
            // ⛓ fidelity DEADFRAME D2 (wave 66): the responders step on the dead frames (pickup lumps, a button rock's span) — OFF.
            deadFrameResponderStep: true,
            // ⛓ fidelity DEADFRAME D2 (wave 66): a spinner or wallflyer on a FallRock's Button drops the rock, in the enemy's frame — OFF.
            enemyPressesFallRockButton: true,
            // ⛓ fidelity WANDTRAPBODIES (wave 67): a wand shot stops on a live darktrap or a collidable placed grenade — ON (the flip).
            // ⛓ fidelity WANDENEMYBODIES (wave 68): … and on the six other Enemy classes — ON since the wand-shot group.
            wandShotTrapBodies: true, wandShotEnemyBodies: true,
            // ⛓ fidelity DEADFRAME2 D2 (wave 69): a seal piece's dead frames step the responders; the Pulsers run through every dead span; a block's FallRock press is read in its own frame — ON.
            freezeFramesStepResponders: true, pulserDeadFrameUpdate: true, blockPressesFallRockButtonSameFrame: true,
            // ⛓ fidelity WANDCHASERHIT (wave 74): a wand shot that stops on a bridged chaser lands `Enemy.hit` — ON since the wand-shot group.
            wandShotChaserHit: true,
            // ⛓ fidelity WANDSWINGDRILL (wave 70): a lone wand/fire press during a swing is dropped — ON since the wand-shot group; a drill's first-tick line sees no tile — OFF.
            itemPressHeldBySlash: true, drillSightLineGame: true,
            // ⛓ fidelity WANDKILL (wave 71): the plain wand's sixth landed hit kills with the class's own death (and waves 73, 75: its blast on a second body, a chaser's death) — ON since the wand-shot group.
            wandShotKill: true, wandKillBlastBodies: true, wandShotChaserKill: true,
            // ⛓ fidelity CRUSHERJAM (wave 76): a crusher charge jammed by a pinned Solid is not a trigger — ON since the reprobe + jam flip.
            crusherJamAware: true,
            // ⛓ fidelity GRENADECOUNT: a removed placed grenade leaves the kill-lock count — ON since 2026-12-23.
            placedGrenadeLeavesCount: true,
            // ⛓ fidelity CEILINGFALL: a fall from the ceiling holds the hit timer — ON.
            fallHoldsHitTimer: true,
            // ⛓ fidelity ROCKLEAVE: a rock whose break a crossing or a death cuts is whole again — ON (as the game; three tapes' ledgers move).
            rockLeftMidBreak: true,
            // ⛓ fidelity TOTEMRESTART: a death after the Totem Boss wakes restarts in his arena — ON (as the game).
            totemWakeRestart: true,
            // ⛓ fidelity PODTRAP: a live sand trap stops a pushed block — ON (⚖ the maintainer 2026-12-25).
            blockStopsOnSandTrap: true,
            // ⛓ fidelity PODTRAP: a pod closes on the player, holds and hurts them — ON (⚖ the maintainer 2026-12-25).
            podHoldsPlayer: true,
            // ⛓ fidelity BLOCKENEMIES D1: a pushed block stops at the other "Enemy" bodies — ON (⚖ the maintainer 2026-12-26).
            blockStopsOnOtherEnemies: true,
            // ⛓ fidelity BURNLEAVE: a tree left while it burns is whole again — ON (⚖ the maintainer 2026-12-26).
            treeLeftMidBurn: true,
            // ⛓ fidelity WANDLOCKS: an opened lock's flag is in the earned list — ON (⚖ the maintainer 2026-12-26).
            lockFlagsEarned: true,
            // ⛓ fidelity FREEZEGAPS: the hit timer through a rock's fall, the drills and ice turrets through a pickup, the
            // clock while a pickup's text is up — all ON (⚖ the maintainer 2026-12-27).
            rockFallPlayerHitTimer: true,
            pickupSpanDrillIceTurret: true,
            pickupTextClock: true,
            // ⛓ fidelity LAVATONGUE: a lava trap's tongue carries the player — ON (as the game; ⚖ the maintainer 2026-12-29).
            lavaTrapTongue: true,
            // ⛓ fidelity FREEZETIMERS: the player's hit timer, ice freeze and sword window through a freeze — ON (as the
            // game; ⚖ the maintainer 2026-12-31: "Repair page mistake, then on").
            pickupTextlessHitTimer: true,
            freezeIceTimer: true,
            freezeSwordWindow: true,
            // ⛓ fidelity ARROWLAG: an arrow trap reads its button one tick back for a block too — ON (as the game; ⚖ the
            // maintainer 2026-12-29: "Turn it ON").
            arrowTrapBlockLag: true,
            // ⛓ fidelity FIREWAND: the Fire Wand in use — OFF (⚖ the maintainer 2026-12-30: "Copy the Fire Wand").
            fireWandUse: true,
            // ⛓ fidelity PLAINWEAPONS: the ordinary Fire's push, both weapons through a freeze, and through a door — ON (⚖ the
            // maintainer 2026-12-31: "All on, after one more check").
            plainFirePush: true,
            plainWeaponFreeze: true,
            plainWeaponRoomEnd: true,
            // ⛓ fidelity PICKUPTOUCH: the talk key let go on a texted pickup's touch tick (⚖ the maintainer 2026-12-31).
            pickupTouchRelease: true });
    });

    // ⛓ LINEFLIP: with W1 ON by default, #264 and #283 reproduce at the default too (they waited on W1 at TERRAIN)
    // ⛓ fidelity L74ARRIVAL: a row whose switch is OFF in this process is still at its tick
    it.skipIf(!!process.env.SEEDLING_CONTACT_FIDELITY).each(Object.entries(ROWS))('leg %s — the shipped defaults: fixed rows at 0 px, residue at its tick', async (id, [t, sw]) => {
        const r = await replayCapture(load(id));
        expect(r.error).toBeNull();
        if (sw && CONTACT_FIDELITY[sw]) expect(r.worst).toBe(0);
        else expect(r.firstDiff?.t).toBe(t);
    });

    it.each(Object.entries(ROWS))('leg %s — switches OFF, the model leaves the game at the named tick, on a contact', async (id, [t]) => {
        const cap = load(id);
        const r = await withContactFidelity(ALL_OFF, () => replayCapture(cap));
        expect(r.error).toBeNull();
        expect(r.firstDiff?.t).toBe(t);
        if (!NOT_A_CONTACT[id]) {
            // a knockback: one side's hits moved at that tick
            const hits = r.firstDiff.fields.find((f) => f.field === 'hits');
            expect(hits).toBeTruthy();
            expect(Math.abs(hits.game - hits.model)).toBe(1);
        }
    });

    /**
     * ⛓ fidelity BOBSOLDIER: leg 309's sword knockback needed a second switch, W5 `chaserPointExact`, for its last ulp
     * (7.1e-15 px with W4 alone). ⚖ W5 was retired as a switch at the wave-8 harvest — the runtime's `Point`
     * arithmetic is now the only one — so its own switch alone reproduces the leg at 0 px.
     */
    it.each(Object.entries(ROWS).filter(([, [, sw]]) => sw))('leg %s — its own switch alone reproduces the game at 0 px', async (id, [, sw]) => {
        const r = await withContactFidelity({ ...ALL_OFF, [sw]: true }, () => replayCapture(load(id)));
        expect(r.error).toBeNull();
        expect(r.compared).toBeGreaterThan(SHORT[id] ? SHORT[id] - 1 : 15);
        expect(r.worst).toBe(0);
        expect(r.firstDiff).toBeNull();
    });

    it.each(Object.entries(ROWS).filter(([, [, sw]]) => sw))('leg %s — every switch EXCEPT its own leaves it at the named tick (the mutant)', async (id, [t, sw]) => {
        const on = Object.fromEntries(Object.keys(CONTACT_FIDELITY).map((k) => [k, k !== sw]));
        const r = await withContactFidelity(on, () => replayCapture(load(id)));
        expect(r.firstDiff?.t).toBe(MUTANT_TICK[id] ?? t);
    });

    it.each(Object.entries(ROWS))('leg %s — all switches ON: fixed rows at 0 px, residue at its tick', async (id, [t, sw]) => {
        const all = Object.fromEntries(Object.keys(CONTACT_FIDELITY).map((k) => [k, true]));
        const r = await withContactFidelity(all, () => replayCapture(load(id)));
        expect(r.error).toBeNull();
        if (sw) expect(r.worst).toBe(0);
        else expect(r.firstDiff?.t).toBe(t);
    });
});
