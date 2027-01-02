/**
 * seedlingDemo/seedlingSetPatches — **THE DELIVERED SET'S PATCHES, NAMED ONCE**
 * (seedling fidelity MOONROCK).
 *
 * ⚖ The user (2026-10-04): *"Instead of having the moon rock event create a
 * backup entrance, maybe it would make more sense to change it so that the moon
 * rock event is never triggered, and the entrance that would normally be reached
 * from falling into the moon rock is instead reached directly from the fall from
 * the room above it."* APPROVED the same day, as two edits to the delivered set:
 *
 *   1. `moonrock-removed` — L0 (`OverWorld1`) loses its `<moonrock>` (240,256,
 *      tag 0). With no `Moonrock` entity nothing reads `Main.beam`
 *      (`Pickups/Shield.as:46` still writes it), `Game.moonrockSet` is never set,
 *      L0's `stairsdown@256,272` → L2 (48,32) is never swapped for the
 *      `moonrock_target` Teleporter, `{2,0}` is never written, and L2's
 *      `moonrockpile@40,16` (`Scenery/MoonrockPile.as:28-31`: there iff `{2,0}`
 *      is cleared) never appears — so L2's `stairsup@48,16` → L0 stays open.
 *   2. `l110-fall-to-l2` — L110 (`Dungeon8_12`, the ONE room with
 *      `fallthrough=0`) has its `<control>` at (64,64) repointed: `fallthrough 2,
 *      xOff -48, yOff -32`, so its only pit (tile (64,64)) lands at L2 (48,32).
 *
 * ⛔⛔ **EDIT 2 IS NOT IN THE TABLE — MEASURED ON THE GAME, IT DEFEATS ITS OWN
 * PURPOSE** (`probe-seedling-moonrock.mjs`, `fixtures/moonrock-oracle.json`,
 * p4f). A fall arrives FROM THE CEILING (`Player.check()` puts the player at
 * the camera top, `Player.update()` drops it to its tile) and `Teleporter.update`
 * fires on any overlap with no `fallFromCeiling` guard:
 *   · repointed to L2 (48,32): the descent crosses L2's `stairsup@48,16`, and
 *     the player is in L2 for 34 ticks and then in **L0 (256,256)** — the fall
 *     ends in L0, not L2;
 *   · NOT repointed (edit 1 alone): the fall lands on L0's `stairsdown@256,272`
 *     tile, and the descent fires those stairs — **L2 (48,32)**, the
 *     `moonrock_target`, 39 ticks later. Vanilla does the same with the rock
 *     unset AND with it set (then through the rock's Teleporter, writing
 *     `{2,0}`): the fall always reached L2 (48,32) by L0's stairs tile;
 *   · repointed to L2 (64,32) instead (`PATCH_L110_FALL_OFF_STAIRS`): the
 *     descent misses the stairs and the fall ends in L2 (64,32), directly.
 * Both repoints are exported below, NAMED and UNAPPLIED; edit 42 is the choice.
 *
 * ⚖ The user (2026-10-10): *"This might require a change to the AS3, to make
 * the path not close except in vanilla mode. Please investigate this."* — and
 * then *"Yes please"* to a third edit of the delivered set, no AS3:
 *
 *   3. `l37-fallrock-removed` — L37 (`OverWorld/region2`) loses its
 *      `<fallrock>` (288,32, tset 0, tag 4). L38's arrival from L37 (its
 *      `teleporter@288,0` → L38 (144,288)) lands ON L38's
 *      `buttonroom@144,288` (tset 4, flip 1, room 37), which writes `{37,4}`
 *      cleared (`ButtonRoom.as:93`), and a cleared `{37,4}` builds L37's rock
 *      FALLEN, a Solid (`FallRock.as:42-45`), in L37's 1-tile column-18
 *      corridor. So after the first entry into L38, L37's door to L38 and L38's
 *      return landing (288,16) were sealed from the rest of L37, while the
 *      rules price `level_37 <-> level_38` free both ways. With no rock, the
 *      button's write reaches nothing (nothing else in L37 has tset 0, and no
 *      other L38 button writes tset 4 into 37), and the corridor stays open in
 *      both directions, as the rules already say. The button itself stays.
 *
 * ⚖ The user (2026-10-18), on fidelity's measure-only ROCKMOVE (should the
 * trigger-sealed rocks be removed, or moved one tile off the door?): **"Remove
 * bundle"** — three more rooms where a trigger drops a `fallrock` onto the one
 * way through, while the rules price every `fallrock` OPEN (an `overlay_rows`
 * `open` row; no rules event names a rock). Removing the rock makes the game
 * match the rules, and the rules do not change (the regeneration moves only
 * `provenance.set_patches`). No move works in any of them: each rock sits in a
 * one-tile neck, and every neighbouring tile seals the same neck or lands on an
 * arrival (ROCKMOVE's game witnesses). L43's three wand-dropped rocks are LEFT:
 * in the AP delivery the wand is an `apitem`, and no rock falls (edit 10 below
 * removes the VANILLA delivery's doorway rock after all).
 *
 *   4–5. `l74-fallrock-removed` + `l74-button-removed` — L74 (`Dungeon7/3`):
 *      L73's `teleporter@64,0` lands ON `button@288,128` (tset 0), which drops
 *      `fallrock@288,144` (tset 0, tag 2) onto `teleporter@288,144` → L73, the
 *      only door back; the rules price `level_74 <-> level_73` free.
 *   6. `l39-fallrock-removed` — L39 (`Dungeon4/1`): cutting `rope@96,384`
 *      (tset 6, tag 9), which the 1-wide shaft requires, drops
 *      `fallrock@144,624` (tset 6, tag 10) onto `teleporter@144,624` → L38, so
 *      the rules' L39 → L38 exit was never usable after the cut. The ROPE STAYS:
 *      it gates the shaft, and it still drives `pulser@64,96` (tset 6).
 *   7–8. `l29-fallrock-removed` + `l29-button-removed` — L29 (`Dungeon3/8`):
 *      `button@112,128` (tset 0), on the one-tile neck between the south half
 *      (L22's door) and the north half (the L31 stairs and the boss key), drops
 *      `fallrock@112,112` (tset 0, tag 0) into the neck, severing the halves
 *      both ways; the rules hold the room as one region.
 * The BUTTON goes with the rock in L74 and L29: the rock is the only tset-0
 * responder in either room (and no `buttonroom` in any level writes into 29 or
 * 74), so a button left behind presses a group nothing answers, and the solver
 * refuses a `hold` on it. L39's tset 6 keeps its pulser, so its rope stays.
 * The measurement: `CC/docs/cloud-reports/seedling-fidelity-rockmove.md` (D1
 * census, D2 game witnesses, D3 solver legs, D5 table) and its evidence dir.
 * Game witness: `probe-seedling-rock-remove.mjs`.
 *
 * ⚖ The user (2026-10-19, relayed by fidelity: "Level-data patch") — the first
 * `move` row:
 *
 *   9. `l32-bossrock-moved` — L32 (Bob's arena) has its `fallrocklarge@64,128`
 *      (tset 0, tag 1, `bossrock 1`, `thirdboss 1`) moved to (88,128). Under R4
 *      Bob is always fought and Fire comes from the server, not the kill; after
 *      the fight the rock falls onto `stairsdown@72,136` → L30, and the room's
 *      other way out (the `burnabletree@64,0` over the `control` pit) needs
 *      Fire. So a player without Fire was stuck in L32, while the rules price
 *      the stairs free. At (88,128) the landed rock spans [88,120)×[128,160),
 *      clear of the stairs' [72,88)×[136,152) — the smallest move (24 px) that
 *      clears them. The arm test (`p.y < fallTo − 16 − 8`) reads y alone, so
 *      the trigger, the fight and the kill are vanilla's. ⚠ THE MODEL
 *      FOLLOWS ONLY WITH fidelity APFLIP: here `bobBossFight.bobBossRockRect()`
 *      is still the constant (64,128), and APFLIP's switched
 *      `levelRun.bobArenaRockRect()` is what reads the rock's own world row.
 *      Measured: fidelity APFLIP D1 (`seedling-fidelity-apflip.md`, the cloud
 *      reports); game witness `probe-seedling-l32-rock-move.mjs`.
 *
 * ⚖ The user (2026-10-22, RULES rules-l39's fallrock corridor census): **"Remove
 * that rock"** — the doorway rock only:
 *
 *  10. `l43-fallrock-removed` — L43 (`Dungeon4/Boss`) loses `fallrock@176,384`
 *      (tset 0, tag 3). Picking up the VANILLA Wand (`Pickups/Wand.as:53-68`,
 *      `doBossActions`) drops all three tset-0 rocks, and they are rebuilt
 *      fallen on every later entry (`FallRock.as:42-47`). This one lands in the
 *      south doorway (11,24), between the arena (`level_43__r13c7`, the Wand)
 *      and `stairsup@176,464` → L40, the room's only way in; the rules price
 *      `level_43__r13c7 <-> level_40` open. A death after the Wand sealed the
 *      arena for good, losing the Totem of Lacste and the L37 link. The two
 *      other rocks (6,21)/(12,21) seal pockets holding only orbs and STAY. In
 *      the AP delivery the Wand is an `apitem` (`Pickups/APItem.as`: no
 *      Activators), so nothing falls there either way. Game witness:
 *      `probe-seedling-l39-pulser.mjs` (its `l43-*` tapes).
 *
 * ⚖ The user (2026-11-16, RULES rules-fire-only-witness's L73 south finding): fix the arrival by CHANGING
 * THE LEVEL DATA — move the enemy so it does not hit the player on entry ("Census + move patch, then Fire
 * fix"):
 *
 *  11. `l73-lavarunner-moved` — L73 (`Dungeon7/2`) has its `lavarunner@72,24` moved to (32,24), 40 px due
 *      west, from the pocket floor (Igneous Stone r1c4) into the lava behind the Dark Stone at r1c3 (a
 *      LavaRunner holds lava: `LavaRunner.as` `dieInLava = false`, it swims at 1). At (72,24) its 12×12 box
 *      (centre 80,32) touched the L74 door's landing box (centre 72,24) at the boot: the game hit every
 *      arrival at t2, on every input and with every arm, and the knockback threw the player back through
 *      the door at t6, so `level_74 → level_73__r0c4`, priced free, was never hit-free. Every placement on
 *      the pocket floor still reaches an idle arrival (the pocket is inside the runner's 80 px leash), so the
 *      runner has to leave the floor; (32,24) is the smallest such move (40 px, tied with two others that
 *      jam over the L74 door or chase the L72 arrival). Behind r1c3 it parks while the player stands in the
 *      pocket's top row and comes round through r2c2 when the player goes down to the rock, so it still
 *      guards the crossing (the Sword plan of `r3c7 → r0c4` is the vanilla room's, 166 ticks).
 *      Measured: `rules-landing-contact-census` (the cloud reports), the census probe
 *      `probe-seedling-landing-contact.mjs`.
 *
 * ⚖ the maintainer 2026-12-20 (answer "All as recommended", the maintainer's own idea): an arrival that lands
 * ON its exit must be able to step off it — a door fires again only after the player's box (4×5 px) has left
 * its 16×16 tile (`Teleporter.as`) — the first `tile` rows (`tileRow`):
 *
 *  12–13. `l3-exit-floor-right` + `l3-wall-over-water` — L3 (`Dungeon1/1`): L11's door lands ON
 *      `teleporter@96,128` → L11 (tile (6,8)) with `breakablerock@96,112` above, stone left and right and
 *      the room's edge below, so a bare player could never leave the exit (only Sword, Ghost Spear or Fire
 *      broke the rock). The stone at (7,8) (tx 48) becomes dungeon floor (tx 96, the exit tile's own) and
 *      the water at (7,7) (tx 32) becomes stone (tx 48): the wall moves up one tile. The player steps right,
 *      then left onto the exit, and crosses to L11. The exit and the rock stay.
 *  14–17. `l37-stairs-floor-north` + `l37-wall-north`/`-west`/`-east` — L37 (`OverWorld/region2`, answer
 *      "Tile + 3 walls"): L97's stairs land ON `stairsdown@576,144` → L97 (tile (36,9), Igneous Stone tx 288)
 *      with lava on all four sides, so only the Dark Suit let the player off. The lava at (36,8) becomes
 *      Igneous Stone (tx 288), and the three lava cells around it — (36,7), (35,8), (37,8) — become Dark
 *      Stone (tx 272, Solid), so the new cell is a dead end: up, then down onto the stairs, and the player
 *      crosses to L97. The stairs stay; no `cliffsides` cell is touched. ⚠ The stairs' generated region
 *      re-keys (`level_37__r9c36` → `level_37__r8c36`, the rules planner's regeneration).
 *
 * ⚖ the maintainer 2026-12-22: *"One idea for L16 is to move the stairs one tile to the right and three tiles down,
 * and then put three wall tiles in the row above it blocking the arrow traps. This would change the logic, but I
 * think that's okay."* — the player who came up from L17 stood in the armed arrow lane:
 *
 *  18–21. `l16-stairs-moved` + `l16-wall-west`/`-middle`/`-east` — L16 (`Dungeon2/3`): `stairsdown@112,64` → L17
 *      (tile (7,4), in the lane) moves to (128,112), tile (8,7), and the dungeon floor (tx 128) at (6,6), (7,6) and
 *      (8,6) becomes the room's wall (tx 48, Solid). The three cells stand under `arrowtrap@96,32`, `@112,32` and
 *      `@128,32` and meet the walls at (9,6) and (8,5), so no arrow reaches row 7, and row 7 is a one-tile corridor
 *      from the room's west part to the stairs.
 *  22. `l17-stairs-landing` — L17 (`Dungeon2/4`): `stairsup@32,48` → L16 lands at (112,112) instead of (112,48):
 *      tile (7,7), beside the moved stairs and not on them (a door fires only once the player's box has left it).
 *      ⚠ This row is not in the maintainer's words; the move needs it (the old landing is the lane itself).
 *      The rope, the three traps and the three rocks stay. Game witness: `fixtures/l16stairs-witness/`
 *      (`fidelityL16Stairs.js`).
 *
 * ⚖ the maintainer 2026-12-22, "Move this rock one tile left?": *"Yes"* (the maintainer's own idea) — L12's west door
 * lands INSIDE L0's east rock while it is whole, and only Restart freed the player:
 *
 *  23. `l0-rock-west` — L0 (`OverWorld1`): `breakablerock@288,176` (tag 1), tile (18,11), moves to (272,176), tile
 *      (17,11). L12's `teleporter@0,80` still lands at (288,176), now free floor beside `teleporter@304,176` → L12, so
 *      a bare player steps right and is back in L12. The rock still closes the one-tile corridor of row 11: the
 *      `tree@256,144` stands above its new tile and the `pole@272,192` below. The door's generated region re-keys
 *      (`level_0__r11c19` → `level_0__r11c18`), and `L0 flag 1: breakablerock@288,176 cleared` leaves the rules: a rock
 *      has an event only where a landing is inside it, and none is inside this one now. The game still writes the
 *      flag. Game witness: `fixtures/l0rock-witness/` (`fidelityL0Rock.js`).
 *
 * ⚖ the maintainer 2026-12-23: *"Yes, let's build the shift."* — L111's door landed the player in L3's water at (16,64),
 * beside a ghost rock that stood ON the exit back (`teleporter@0,64` → L111), so without the Swim that landing drowned:
 *
 *  24–39. `l3-west-*` — L3 (`Dungeon1/1`): the room's west part moves one tile right. Old columns 0 to 2 become columns 1 to
 *      3, old column 3 goes, and the new column 0 is wall except floor at (0,4), the exit, and (0,5), the way off it.
 *      Sixteen cells change (`L3_WEST_TILES`); the room keeps its size, its other exits and every arrival but one.
 *  40. `l3-ghostrock-east` — L3's `breakablerockghost@0,64` (tag 1) moves with its column to (16,64), tile (1,4), so it
 *      stands beside the exit and closes the way in. Its flag, `{3,1}`, stays.
 *  41. `l111-door-landing` — L111 (`End/1`): `teleporter@304,176` → L3 lands at (0,64) instead of (16,64), ON the exit: a
 *      door fires again only once the player's box has left its tile, so a bare player steps down to (0,5), back up, and
 *      is in L111 again. Going further in takes the ghost rock (Ghost Sword Fusion, Ghost Spear and Sword) and the Swim
 *      for the one water tile (2,4) behind it. The door's generated region re-keys (`level_3__r0c4` → `level_3__r4c0`).
 *      Game witness: `fixtures/l3west-witness/` (`fidelityL3West.js`).
 *
 * ⚖ the maintainer 2027-01-01 (the maintainer's own idea, *"... two tiles north of the stairs to L2, so that after the fall,
 * the player walks into the stairs if they want"*; answer "All as recommended"):
 *
 *  42. `l110-fall-north-of-stairs` — L110 (`Dungeon8_12`): the `<control>`'s `yOff` goes from -272 to -240, so its only pit
 *      lands at L0 (256,240), tile (16,15), instead of on `stairsdown@256,272`. No door is on the way down, the player
 *      lands in L0 and stays there. The L0 <-> L2 stairs stay out of the entrance shuffle by the rules' own pin.
 *      Game witness: `fixtures/descent-oracle.json` (`fidelityDescent.js`).
 *
 * ── ⛔ WHERE THIS APPLIES, AND WHERE IT DOES NOT ─────────────────────────────
 *
 * ONE caller: `levelSetExporter.vanillaRecordSet`, the single source of the
 * vanilla DELIVERY. Everything downstream of it inherits the patch without a
 * line of its own (the AP rewrite, `seedlingLevelSetDelivery`, the wasm
 * engine's `deliveredSet`, the JS page's real-room mount, the vanilla-map
 * playback map). Measured at `0aab89b4d8`: only `seedling_playthrough` reaches
 * it among the presets (the vanilla arm, and the atlas arm's 11 retags); the
 * four atlas presets allocate 0 retags, deliver no set, and run the BUILT-IN
 * map — Moonrock and L37's fallrock included — so they stay VANILLA.
 * ⛓ Measured again by rules-l16-stairs-moved (every committed Seedling preset through `loadSeedlingRandomizer`): three
 * presets are delivered patched, `seedling_playthrough` (both seeds), `seedling_er` (its shuffle retargets the patched
 * doors) and `seedling` (the upstream world, same vanilla arm). The atlas presets still deliver no set, and
 * `seedling_playthrough_maze` runs no game: its tiles are built from the patched rooms by the producer.
 *
 * NOT applied to: `flashPanel/atlases/seedling-map.json` itself (the faithful
 * extract of the game's OEL), `levelSource.loadAtlas()` (the model's built-in
 * map, which every committed tape is recorded against), generated sets
 * (`seedlingGeneratedSet` → `buildLevelSet`), and the atlas arms.
 *
 * ── THE CONTRACT ─────────────────────────────────────────────────────────────
 *
 * `applySetPatches(levels)` takes the map document's `levels` (records with
 * `{level, entities: [{type, x, y, attrs}]}`) and returns a NEW array: every
 * patched record is a copy, every other record is the input's own object, and
 * the input is never mutated. Each patch names its BEFORE and its AFTER:
 *   · the record already in the AFTER state is left alone — the applier is
 *     IDEMPOTENT, so a patched document can be patched again;
 *   · the record in the BEFORE state is patched;
 *   · a record in NEITHER state REFUSES BY NAME — the extract moved under the
 *     patch, and guessing which entity was meant would deliver a room nobody
 *     approved.
 * A `tile` row (`tileRow`) reads the record's `layers` instead of its
 * `entities`, under the same three rules, one cell of one named layer per row.
 */

export class SetPatchError extends Error {
    constructor(message) { super(message); this.name = 'SetPatchError'; }
}
const fail = (m) => { throw new SetPatchError(m); };

/** The ids, so a reader can name what was applied without carrying the bodies. */
export const SET_PATCH_IDS = Object.freeze({
    moonrockRemoved: 'moonrock-removed',
    l110FallToL2: 'l110-fall-to-l2',
    l110FallOffStairs: 'l110-fall-off-stairs',
    l110FallNorthOfStairs: 'l110-fall-north-of-stairs',
    l37FallrockRemoved: 'l37-fallrock-removed',
    l74FallrockRemoved: 'l74-fallrock-removed',
    l74ButtonRemoved: 'l74-button-removed',
    l39FallrockRemoved: 'l39-fallrock-removed',
    l29FallrockRemoved: 'l29-fallrock-removed',
    l29ButtonRemoved: 'l29-button-removed',
    l32BossrockMoved: 'l32-bossrock-moved',
    l43FallrockRemoved: 'l43-fallrock-removed',
    l73LavarunnerMoved: 'l73-lavarunner-moved',
    l3ExitFloorRight: 'l3-exit-floor-right',
    l3WallOverWater: 'l3-wall-over-water',
    l37StairsFloorNorth: 'l37-stairs-floor-north',
    l37WallNorth: 'l37-wall-north',
    l37WallWest: 'l37-wall-west',
    l37WallEast: 'l37-wall-east',
    l16StairsMoved: 'l16-stairs-moved',
    l16WallWest: 'l16-wall-west',
    l16WallMiddle: 'l16-wall-middle',
    l16WallEast: 'l16-wall-east',
    l17StairsLanding: 'l17-stairs-landing',
    l0RockWest: 'l0-rock-west',
    l3GhostrockEast: 'l3-ghostrock-east',
    l111DoorLanding: 'l111-door-landing',
});

/**
 * ⚖ THE PATCHES (the user, 2026-10-04). Every value is the extract's own spelling
 * (attrs are strings in `seedling-map.json`), so a match is an exact compare.
 *
 * `op: 'remove'` deletes the one entity `match` names; `op: 'set-attrs'` rewrites
 * the named attrs of the one entity `match` names (the BEFORE is `match.attrs`,
 * the AFTER is `match.attrs` overlaid with `attrs`); `op: 'move'` re-places the
 * one entity `match` names at `to: {x, y}`, its attrs untouched (the BEFORE is
 * `match` at its placement, the AFTER is `match`'s type and attrs at `to`);
 * `op: 'tile'` re-tiles ONE cell of a named layer (`tileRow` below: the BEFORE
 * and the AFTER are the cell's `[tx, ty]`, `cell` is in tiles, as the layer's
 * `[x, y, tx, ty]` entries are).
 */
export const PATCH_MOONROCK_REMOVED = Object.freeze({
    id: SET_PATCH_IDS.moonrockRemoved,
    level: 0,
    op: 'remove',
    match: Object.freeze({ type: 'moonrock', x: 240, y: 256, attrs: Object.freeze({ tag: '0' }) }),
    why: 'the moonrock event never fires: no rock, no `moonrock_target` Teleporter over '
        + 'L0\'s stairs, no `{2,0}` write, so L2\'s `moonrockpile` never appears and its '
        + 'stairs back to L0 stay open',
});

export const PATCH_L37_FALLROCK_REMOVED = Object.freeze({
    id: SET_PATCH_IDS.l37FallrockRemoved,
    level: 37,
    op: 'remove',
    match: Object.freeze({ type: 'fallrock', x: 288, y: 32, attrs: Object.freeze({ tset: '0', tag: '4' }) }),
    why: 'L38\'s arrival from L37 presses `buttonroom@144,288`, which clears `{37,4}`; with no '
        + 'fallrock in L37 that write builds nothing, so L37\'s column-18 corridor to and from L38 '
        + 'stays open after the first entry',
});

/** One `remove` row of the ROCKMOVE bundle (⚖ 2026-10-18): the one entity `type@x,y` with `attrs`, in `level`. */
const removeRow = (id, level, type, x, y, attrs, why) => Object.freeze({
    id, level, op: 'remove', match: Object.freeze({ type, x, y, attrs: Object.freeze(attrs) }), why,
});

export const PATCH_L74_FALLROCK_REMOVED = removeRow(SET_PATCH_IDS.l74FallrockRemoved, 74, 'fallrock', 288, 144,
    { tset: '0', tag: '2' },
    'L73\'s door lands on L74\'s `button@288,128`, which dropped this rock onto `teleporter@288,144` → L73, '
    + 'the only door back; with no rock L74 ↔ L73 stays open both ways, as the rules price it');

export const PATCH_L74_BUTTON_REMOVED = removeRow(SET_PATCH_IDS.l74ButtonRemoved, 74, 'button', 288, 128,
    { tset: '0' },
    'the L73 arrival tile\'s button: its group (tset 0) had one responder, the removed fallrock@288,144, and '
    + 'no other level writes into 74, so it would press a group nothing answers');

export const PATCH_L39_FALLROCK_REMOVED = removeRow(SET_PATCH_IDS.l39FallrockRemoved, 39, 'fallrock', 144, 624,
    { tset: '6', tag: '10' },
    'cutting `rope@96,384` (tset 6), which the 1-wide shaft requires, dropped this rock onto '
    + '`teleporter@144,624` → L38; with no rock the L38 door stays open after the cut. The rope stays '
    + '(it gates the shaft and drives `pulser@64,96`)');

export const PATCH_L29_FALLROCK_REMOVED = removeRow(SET_PATCH_IDS.l29FallrockRemoved, 29, 'fallrock', 112, 112,
    { tset: '0', tag: '0' },
    '`button@112,128` dropped this rock into the one-tile neck between the south half (L22\'s door) and the '
    + 'north half (the L31 stairs, the boss key), severing them both ways; with no rock the room is the one '
    + 'region the rules hold');

export const PATCH_L29_BUTTON_REMOVED = removeRow(SET_PATCH_IDS.l29ButtonRemoved, 29, 'button', 112, 128,
    { tset: '0' },
    'the neck\'s button: its group (tset 0) had one responder, the removed fallrock@112,112, and no other '
    + 'level writes into 29, so it would press a group nothing answers');

/** The five ROCKMOVE rows, in the table's order (⚖ 2026-10-18 "Remove bundle"). */
export const ROCKMOVE_REMOVE_BUNDLE = Object.freeze([
    PATCH_L74_FALLROCK_REMOVED,
    PATCH_L74_BUTTON_REMOVED,
    PATCH_L39_FALLROCK_REMOVED,
    PATCH_L29_FALLROCK_REMOVED,
    PATCH_L29_BUTTON_REMOVED,
]);

/**
 * ⚖ 2026-10-19 "Level-data patch": Bob's arena rock moves 24 px right, off L32's stairs (header, edit 9).
 * The landed box at (88,128) is [88,120)×[128,160); the stairs are [72,88)×[136,152).
 */
export const PATCH_L32_BOSSROCK_MOVED = Object.freeze({
    id: SET_PATCH_IDS.l32BossrockMoved,
    level: 32,
    op: 'move',
    match: Object.freeze({ type: 'fallrocklarge', x: 64, y: 128,
        attrs: Object.freeze({ tset: '0', tag: '1', bossrock: '1', thirdboss: '1' }) }),
    to: Object.freeze({ x: 88, y: 128 }),
    why: 'after Bob\'s fight this rock fell onto `stairsdown@72,136` → L30, and the only other way out '
        + '(the burnable tree over the pit) needs Fire, which under R4 comes from the server, not the kill; '
        + 'landed at (88,128) it clears the stairs, so a player without Fire leaves L32 by them, as the rules '
        + 'price it. The trigger, the fight and the kill are unchanged (the arm test reads y alone)',
});

export const PATCH_L43_FALLROCK_REMOVED = removeRow(SET_PATCH_IDS.l43FallrockRemoved, 43, 'fallrock', 176, 384,
    { tset: '0', tag: '3' },
    'picking up the vanilla Wand dropped this rock into L43\'s south doorway (11,24), between the arena and '
    + '`stairsup@176,464` → L40, the only way in, and it is rebuilt fallen on every later entry: a death after the '
    + 'Wand sealed the arena, losing the Totem of Lacste and the L37 link. With no rock the doorway stays open, as '
    + 'the rules price it; the two pocket rocks (orbs only) stay');

/**
 * ⚖ 2026-11-16 (header, edit 11): L73's lavarunner moves 40 px west, off the L74 door's landing, into the lava
 * behind r1c3. At (72,24) its box [74,86)×[26,38) touched the landing's [70,74)×[22,27); at (32,24) it is
 * [34,46)×[26,38), with the Dark Stone r1c3 [48,64)×[16,32) between.
 */
export const PATCH_L73_LAVARUNNER_MOVED = Object.freeze({
    id: SET_PATCH_IDS.l73LavarunnerMoved,
    level: 73,
    op: 'move',
    match: Object.freeze({ type: 'lavarunner', x: 72, y: 24, attrs: Object.freeze({}) }),
    to: Object.freeze({ x: 32, y: 24 }),
    why: 'its contact box touched the L74 door\'s landing at the boot, so the game hit every arrival at t2 on every '
        + 'input and with every arm, and the knockback threw the player back through the door at t6: '
        + '`level_74 → level_73__r0c4`, priced free, was never hit-free (⚖ 2026-11-16: move the enemy). In the lava '
        + 'behind the Dark Stone r1c3 it no longer reaches the arrival, and it still guards the rock crossing',
});

/**
 * One `tile` row: in `level`, the cell (`x`, `y`) — in TILES, the layer's own `[x, y, tx, ty]` units — of the
 * layer named `layer` goes from `before` to `after`, each its `[tx, ty]` (tileset px, the extract's spelling).
 * The contract is the entity ops': a cell already holding `after` is left alone (IDEMPOTENT); a cell holding
 * `before` is re-tiled in a copy (record, `layers`, the layer and its `tiles` are new; the input is not
 * mutated); and a cell holding NEITHER, a missing or doubled layer, or a cell with no tile (or two) REFUSES BY
 * NAME. A tile row never adds or removes a cell: the room's outline stays the extract's.
 */
export const tileRow = (id, level, layer, x, y, before, after, why) => Object.freeze({
    id, level, op: 'tile', layer,
    cell: Object.freeze({ x, y }), before: Object.freeze([...before]), after: Object.freeze([...after]), why,
});

/**
 * ⚖ the maintainer 2026-12-20 (header, edits 12–13): L3's L11 landing gets a way off. The wall right of the exit
 * moves up one tile, over the water, and dungeon floor takes its place. In tiles: (6,8) is the exit
 * (`teleporter@96,128` → L11, floor tx 96), (6,7) holds `breakablerock@96,112`, both stay.
 */
export const PATCH_L3_EXIT_FLOOR_RIGHT = tileRow(SET_PATCH_IDS.l3ExitFloorRight, 3, 'tiles', 7, 8, [48, 0], [96, 0],
    'L11\'s door lands ON `teleporter@96,128` → L11, and a door fires again only once the player\'s box has left '
    + 'it; with the rock above and stone, water and stone around, only Sword, Ghost Spear or Fire freed the '
    + 'player. The stone at (7,8) becomes the exit tile\'s own dungeon floor, so a bare player steps right off '
    + 'the exit and back onto it, and leaves (⚖ the maintainer 2026-12-20)');

export const PATCH_L3_WALL_OVER_WATER = tileRow(SET_PATCH_IDS.l3WallOverWater, 3, 'tiles', 7, 7, [32, 0], [48, 0],
    'the stone that stood at (7,8) moves up one tile, over the water at (7,7), so the new floor cell is closed '
    + 'above and the room gains no route but the step off its exit (⚖ the maintainer 2026-12-20)');

/** L3's two rows, in the table's order (⚖ the maintainer 2026-12-20). */
export const L3_EXIT_TILES = Object.freeze([PATCH_L3_EXIT_FLOOR_RIGHT, PATCH_L3_WALL_OVER_WATER]);

/**
 * ⚖ the maintainer 2026-12-20 (header, edits 14–17): L37's L97 landing gets a way off. In tiles: (36,9) is
 * `stairsdown@576,144` → L97 on Igneous Stone (tx 288) in the lava (tx 304); (36,8) north of it becomes that
 * floor, and the three lava cells around the new floor, (36,7), (35,8) and (37,8), become Dark Stone (tx 272:
 * `Game.as` tile column 17 → type 15, Solid in `Tile.as`'s type list), so the new cell is a dead end.
 */
const L37_WHY_WALL = 'one of the three lava cells around the new floor north of L37\'s stairs becomes Dark Stone, the '
    + 'lava levels\' solid wall, so the new cell opens no route but the step off the stairs (⚖ the maintainer '
    + '2026-12-20)';

export const PATCH_L37_STAIRS_FLOOR_NORTH = tileRow(SET_PATCH_IDS.l37StairsFloorNorth, 37, 'tiles', 36, 8,
    [304, 0], [288, 0],
    'L97\'s stairs land ON `stairsdown@576,144` → L97, in lava on every side, and a door fires again only once the '
    + 'player\'s box has left it; only the Dark Suit freed the player. The lava at (36,8) becomes the stairs\' own '
    + 'Igneous Stone, so a bare player steps up off the stairs and back down onto them, and leaves (⚖ the '
    + 'maintainer 2026-12-20)');
export const PATCH_L37_WALL_NORTH = tileRow(SET_PATCH_IDS.l37WallNorth, 37, 'tiles', 36, 7, [304, 0], [272, 0],
    `${L37_WHY_WALL}: (36,7), north of it`);
export const PATCH_L37_WALL_WEST = tileRow(SET_PATCH_IDS.l37WallWest, 37, 'tiles', 35, 8, [304, 0], [272, 0],
    `${L37_WHY_WALL}: (35,8), west of it`);
export const PATCH_L37_WALL_EAST = tileRow(SET_PATCH_IDS.l37WallEast, 37, 'tiles', 37, 8, [304, 0], [272, 0],
    `${L37_WHY_WALL}: (37,8), east of it`);

/** L37's four rows, in the table's order (⚖ the maintainer 2026-12-20). */
export const L37_STAIRS_TILES = Object.freeze([
    PATCH_L37_STAIRS_FLOOR_NORTH, PATCH_L37_WALL_NORTH, PATCH_L37_WALL_WEST, PATCH_L37_WALL_EAST,
]);

/**
 * ⚖ the maintainer 2026-12-22 (header, edits 18–22): L16's stairs to L17 leave the arrow traps' lane. In tiles: the
 * stairs go from (7,4) to (8,7), three walls close row 6 under the traps' columns 6, 7 and 8, and L17's stairs land
 * at (7,7), beside the moved ones.
 */
export const PATCH_L16_STAIRS_MOVED = Object.freeze({
    id: SET_PATCH_IDS.l16StairsMoved,
    level: 16,
    op: 'move',
    match: Object.freeze({ type: 'stairsdown', x: 112, y: 64,
        attrs: Object.freeze({ flip: '1', to: '17', playerx: '48', playery: '48' }) }),
    to: Object.freeze({ x: 128, y: 112 }),
    why: 'the stairs stood in the lane of the three arrow traps, so with the rope uncut a player who came up from L17 '
        + 'arrived in the volley; one tile right and three down they stand in row 7, behind the new walls (⚖ the '
        + 'maintainer 2026-12-22)',
});

const L16_WHY_WALL = 'one of the three floor cells of row 6 under the arrow traps becomes the room\'s wall, so no arrow '
    + 'reaches the moved stairs or the way to them (⚖ the maintainer 2026-12-22)';

export const PATCH_L16_WALL_WEST = tileRow(SET_PATCH_IDS.l16WallWest, 16, 'tiles', 6, 6, [128, 0], [48, 0],
    `${L16_WHY_WALL}: (6,6), under \`arrowtrap@96,32\``);
export const PATCH_L16_WALL_MIDDLE = tileRow(SET_PATCH_IDS.l16WallMiddle, 16, 'tiles', 7, 6, [128, 0], [48, 0],
    `${L16_WHY_WALL}: (7,6), under \`arrowtrap@112,32\``);
export const PATCH_L16_WALL_EAST = tileRow(SET_PATCH_IDS.l16WallEast, 16, 'tiles', 8, 6, [128, 0], [48, 0],
    `${L16_WHY_WALL}: (8,6), under \`arrowtrap@128,32\``);

/** L16's three walls: the witness's control plays the room without them. */
export const L16_LANE_WALLS = Object.freeze([PATCH_L16_WALL_WEST, PATCH_L16_WALL_MIDDLE, PATCH_L16_WALL_EAST]);

export const PATCH_L17_STAIRS_LANDING = Object.freeze({
    id: SET_PATCH_IDS.l17StairsLanding,
    level: 17,
    op: 'set-attrs',
    match: Object.freeze({ type: 'stairsup', x: 32, y: 48,
        attrs: Object.freeze({ flip: '1', to: '16', playerx: '112', playery: '48' }) }),
    attrs: Object.freeze({ playerx: '112', playery: '112' }),
    why: 'L17\'s stairs landed in L16\'s arrow lane; they land beside the moved stairs, on tile (7,7), so one step '
        + 'right goes back down (the move needs this row; ⚖ the maintainer 2026-12-22 names the stairs and the walls)',
});

/** The five rows of the L16 stairs move, in the table's order. */
export const L16_STAIRS_MOVE = Object.freeze([PATCH_L16_STAIRS_MOVED, ...L16_LANE_WALLS, PATCH_L17_STAIRS_LANDING]);

/**
 * ⚖ the maintainer 2026-12-22 (header, edit 23): L0's east rock moves one tile left, off the landing of L12's west door.
 * In tiles: (18,11) is the landing (floor), (19,11) `teleporter@304,176` → L12, (17,11) the rock's new cell.
 */
export const PATCH_L0_ROCK_WEST = Object.freeze({
    id: SET_PATCH_IDS.l0RockWest,
    level: 0,
    op: 'move',
    match: Object.freeze({ type: 'breakablerock', x: 288, y: 176, attrs: Object.freeze({ tag: '1' }) }),
    to: Object.freeze({ x: 272, y: 176 }),
    why: 'L12\'s `teleporter@0,80` lands at (288,176), so with the rock whole the player arrived inside it and could not '
        + 'move; one tile left it still closes the corridor (the tree above, the pole below), and the player who comes '
        + 'from L12 stands beside it, free to go back or to break it (⚖ the maintainer 2026-12-22)',
});

/**
 * ⚖ the maintainer 2026-12-23 (header, edits 24–41): L3's west part one tile right, a way off the exit to L111, and L111's
 * door landing on it. The cells are the extract's own columns: every cell of new columns 1, 2 and 3 holds what the
 * column to its left held, and column 0 is the wall but for the exit (0,4) and the new floor under it.
 */
const L3_WATER = [32, 0];
const L3_WALL = [48, 0];
const L3_FLOOR = [96, 0];
const l3WestRow = (x, y, before, after, why) => tileRow(`l3-west-${x}-${y}`, 3, 'tiles', x, y, before, after,
    `${why} (⚖ the maintainer 2026-12-23)`);
const L3_WHY_SHIFT = 'L3\'s west part moves one tile right, so the exit to L111 gets a tile to step off onto and the ghost '
    + 'rock stands beside the exit instead of on it: this cell takes the tile left of it';

/** The sixteen cells, by column. */
export const L3_WEST_TILES = Object.freeze([
    l3WestRow(0, 5, L3_WALL, L3_FLOOR, 'the way off the exit (0,4): a bare player who came from L111 steps down here and back '
        + 'up onto the exit, and leaves; walls or the room\'s edge close every other side'),
    ...[1, 2, 3, 5, 6, 7].map((y) => l3WestRow(1, y, L3_WATER, L3_WALL, L3_WHY_SHIFT)),
    l3WestRow(1, 4, L3_WATER, L3_FLOOR, `${L3_WHY_SHIFT} (the exit's floor, now under the ghost rock)`),
    ...[2, 3, 4, 5, 6].map((y) => l3WestRow(2, y, L3_FLOOR, L3_WATER, L3_WHY_SHIFT)),
    ...[3, 4, 5].map((y) => l3WestRow(3, y, L3_WATER, L3_FLOOR, L3_WHY_SHIFT)),
]);

export const PATCH_L3_GHOSTROCK_EAST = Object.freeze({
    id: SET_PATCH_IDS.l3GhostrockEast,
    level: 3,
    op: 'move',
    match: Object.freeze({ type: 'breakablerockghost', x: 0, y: 64, attrs: Object.freeze({ tag: '1' }) }),
    to: Object.freeze({ x: 16, y: 64 }),
    why: 'the ghost rock stood on the exit to L111 itself; it moves right with the west part of the room, beside the exit, '
        + 'and still closes the way between them (⚖ the maintainer 2026-12-23)',
});

export const PATCH_L111_DOOR_LANDING = Object.freeze({
    id: SET_PATCH_IDS.l111DoorLanding,
    level: 111,
    op: 'set-attrs',
    match: Object.freeze({ type: 'teleporter', x: 304, y: 176,
        attrs: Object.freeze({ to: '3', playerx: '16', playery: '64', show: '0', tag: '-1', invert: '0' }) }),
    attrs: Object.freeze({ playerx: '0' }),
    why: 'L111\'s door landed at (16,64), in the water beside the rock, where a player without the Swim drowned again and '
        + 'again; it lands on the exit back, on floor (⚖ the maintainer 2026-12-23)',
});

/** The eighteen rows of the L3 west shift, in the table's order. */
export const L3_WEST_SHIFT = Object.freeze([...L3_WEST_TILES, PATCH_L3_GHOSTROCK_EAST, PATCH_L111_DOOR_LANDING]);

/** L110's control, repointed so its pit's fall arrives at L2 (`x`, `y`) — `xOff`/`yOff` solved from (64,64). */
const l110RepointTo = (id, x, y, why) => Object.freeze({
    id,
    level: 110,
    op: 'set-attrs',
    match: Object.freeze({ type: 'control', x: 64, y: 64,
        attrs: Object.freeze({ fallthrough: '0', xOff: '-256', yOff: '-272' }) }),
    // arrival = floor((pit - (64 + xOff)) / 16) * 16 over pit ∈ [64,80) ⇒ xOff = -x, yOff = -y.
    attrs: Object.freeze({ fallthrough: '2', xOff: String(-x), yOff: String(-y) }),
    why,
});

export const PATCH_L110_FALL_TO_L2 = l110RepointTo(SET_PATCH_IDS.l110FallToL2, 48, 32,
    'L110\'s only pit (tile 64,64) lands at L2 (48,32) — the `moonrock_target` — '
    + 'directly, instead of on L0\'s stairs tile (256,272) under the rock');

export const PATCH_L110_FALL_OFF_STAIRS = l110RepointTo(SET_PATCH_IDS.l110FallOffStairs, 64, 32,
    'L110\'s only pit lands at L2 (64,32), one tile right of the `moonrock_target`, so the '
    + 'fall-from-ceiling descent does not cross L2\'s `stairsup@48,16`');

/** ⚖ 2027-01-01 (header, edit 42): the fall stays in L0 and lands two tiles north of the stairs, `yOff` alone moves. */
export const PATCH_L110_FALL_NORTH_OF_STAIRS = Object.freeze({
    id: SET_PATCH_IDS.l110FallNorthOfStairs,
    level: 110,
    op: 'set-attrs',
    match: PATCH_L110_FALL_TO_L2.match,
    attrs: Object.freeze({ fallthrough: '0', xOff: '-256', yOff: '-240' }),
    why: 'L110\'s only pit landed on L0\'s `stairsdown@256,272`, whose stairs fired during the fall, so the player passed '
        + 'L0 and the wasm playback, which takes the first new level for the landing, held the game there; at L0 (256,240), '
        + 'two tiles north, the player lands and walks into the stairs or anywhere else',
});

/**
 * ⚖ THE TABLE THE DELIVERY CARRIES. Edits 1, 3, 4–8, 9, 10, 11, 12–13, 14–17, 18–22, 23, 24–41 and 42. Edit 2 never
 * entered it (the header above): `PATCH_L110_FALL_TO_L2` and `PATCH_L110_FALL_OFF_STAIRS` are probe worlds, and edit 42
 * is what the maintainer chose for that fall.
 */
export const SEEDLING_SET_PATCHES = Object.freeze([
    PATCH_MOONROCK_REMOVED,
    PATCH_L37_FALLROCK_REMOVED,
    ...ROCKMOVE_REMOVE_BUNDLE,
    PATCH_L32_BOSSROCK_MOVED,
    PATCH_L43_FALLROCK_REMOVED,
    PATCH_L73_LAVARUNNER_MOVED,
    ...L3_EXIT_TILES,
    ...L37_STAIRS_TILES,
    ...L16_STAIRS_MOVE,
    PATCH_L0_ROCK_WEST,
    ...L3_WEST_SHIFT,
    PATCH_L110_FALL_NORTH_OF_STAIRS,
]);

/** The table without edit 42: what a probe world that repoints L110's control itself is built on. */
export const SET_PATCHES_BEFORE_L110_LANDING = Object.freeze(
    SEEDLING_SET_PATCHES.filter((p) => p !== PATCH_L110_FALL_NORTH_OF_STAIRS));

const sameAttrs = (have, want) => Object.entries(want)
    .every(([k, v]) => String(have?.[k]) === String(v));
const at = (e, m) => e?.type === m.type && Number(e.x) === m.x && Number(e.y) === m.y;
const describe = (m) => `${m.type}@${m.x},${m.y} ${JSON.stringify(m.attrs)}`;

/**
 * One patch against one record: `{record, applied}` where `record` is a copy
 * when the patch changed it, the input otherwise.
 */
function applyOne(patch, record) {
    if (patch.op === 'tile') return applyTile(patch, record);
    const entities = Array.isArray(record?.entities) ? record.entities : fail(
        `seedlingSetPatches: ${patch.id} — level ${patch.level}'s record has no \`entities\` array`);
    const before = entities.filter((e) => at(e, patch.match) && sameAttrs(e.attrs, patch.match.attrs));
    if (patch.op === 'remove') {
        if (before.length === 0) {
            // ALREADY APPLIED iff no entity of the type stands at the placement.
            if (entities.some((e) => at(e, patch.match))) {
                fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds a `
                    + `${patch.match.type}@${patch.match.x},${patch.match.y} that is not `
                    + `${describe(patch.match)}; the extract moved under the patch`);
            }
            return { record, applied: false };
        }
        if (before.length > 1) {
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds ${before.length} `
                + `${describe(patch.match)}; the patch names exactly one`);
        }
        return { record: { ...record, entities: entities.filter((e) => e !== before[0]) }, applied: true };
    }
    if (patch.op === 'set-attrs') {
        const after = { ...patch.match.attrs, ...patch.attrs };
        const done = entities.filter((e) => at(e, patch.match) && sameAttrs(e.attrs, after));
        if (before.length === 0) {
            if (done.length === 1) return { record, applied: false };
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds no `
                + `${describe(patch.match)} (the BEFORE) and no ${patch.match.type}@`
                + `${patch.match.x},${patch.match.y} ${JSON.stringify(after)} (the AFTER); `
                + 'the extract moved under the patch');
        }
        if (before.length > 1) {
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds ${before.length} `
                + `${describe(patch.match)}; the patch names exactly one`);
        }
        return {
            record: {
                ...record,
                entities: entities.map((e) => (e === before[0]
                    ? { ...e, attrs: { ...e.attrs, ...patch.attrs } } : e)),
            },
            applied: true,
        };
    }
    if (patch.op === 'move') {
        const to = patch.to ?? fail(`seedlingSetPatches: ${patch.id} — a \`move\` names no \`to\``);
        const dest = { ...patch.match, x: to.x, y: to.y };
        const done = entities.filter((e) => at(e, dest) && sameAttrs(e.attrs, patch.match.attrs));
        if (before.length === 0) {
            // ALREADY APPLIED iff exactly one matching entity stands at `to` and none of the type at the source.
            if (done.length === 1 && !entities.some((e) => at(e, patch.match))) return { record, applied: false };
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds no ${describe(patch.match)} `
                + `(the BEFORE) and ${done.length} ${describe(dest)} (the AFTER); the extract moved under the patch`);
        }
        if (before.length > 1) {
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} holds ${before.length} `
                + `${describe(patch.match)}; the patch names exactly one`);
        }
        if (entities.some((e) => at(e, dest))) {
            fail(`seedlingSetPatches: ${patch.id} — level ${patch.level} already holds a `
                + `${dest.type}@${dest.x},${dest.y}; a move onto it would stack two`);
        }
        return {
            record: { ...record, entities: entities.map((e) => (e === before[0] ? { ...e, x: to.x, y: to.y } : e)) },
            applied: true,
        };
    }
    return fail(`seedlingSetPatches: ${patch.id} has an unknown op ${JSON.stringify(patch.op)}`);
}

const sameTile = (t, [tx, ty]) => Number(t[2]) === tx && Number(t[3]) === ty;

/**
 * One `tile` patch against one record (the contract under `tileRow`): `{record, applied}`, `record` a copy
 * (record, `layers`, the one layer, its `tiles`) when the cell changed, the input otherwise.
 */
function applyTile(patch, record) {
    const where = `${patch.id} — level ${patch.level}`;
    const pair = (v) => Array.isArray(v) && v.length === 2 && v.every(Number.isInteger);
    if (typeof patch.layer !== 'string' || !Number.isInteger(patch.cell?.x) || !Number.isInteger(patch.cell?.y)
        || !pair(patch.before) || !pair(patch.after)) {
        fail(`seedlingSetPatches: ${patch.id} — a \`tile\` names a \`layer\`, a \`cell: {x, y}\` and its \`before\` `
            + 'and `after` as [tx, ty]');
    }
    const { layer: name, cell: { x, y }, before, after } = patch;
    const cellName = `layer \`${name}\` cell (${x},${y})`;
    const layers = record?.layers;
    if (layers === null || typeof layers !== 'object') fail(`seedlingSetPatches: ${where}'s record has no \`layers\``);
    const keys = Object.keys(layers).filter((k) => layers[k]?.name === name);
    if (keys.length !== 1) {
        fail(`seedlingSetPatches: ${where} holds ${keys.length} layer(s) named \`${name}\`; the patch names exactly one`);
    }
    const layer = layers[keys[0]];
    const tiles = Array.isArray(layer.tiles) ? layer.tiles : fail(
        `seedlingSetPatches: ${where}'s layer \`${name}\` has no \`tiles\` array`);
    const hits = tiles.filter((t) => Array.isArray(t) && Number(t[0]) === x && Number(t[1]) === y);
    if (hits.length !== 1) {
        fail(`seedlingSetPatches: ${where} holds ${hits.length} tile(s) at ${cellName}; the patch names exactly one`);
    }
    const [hit] = hits;
    if (sameTile(hit, after)) return { record, applied: false };
    if (!sameTile(hit, before)) {
        fail(`seedlingSetPatches: ${where} holds [${hit[2]}, ${hit[3]}] at ${cellName}, neither the BEFORE `
            + `${JSON.stringify(before)} nor the AFTER ${JSON.stringify(after)}; the extract moved under the patch`);
    }
    const nextLayer = { ...layer, tiles: tiles.map((t) => (t === hit ? [t[0], t[1], after[0], after[1], ...t.slice(4)] : t)) };
    const nextLayers = Array.isArray(layers)
        ? layers.map((l, i) => (String(i) === keys[0] ? nextLayer : l))
        : { ...layers, [keys[0]]: nextLayer };
    return { record: { ...record, layers: nextLayers }, applied: true };
}

/**
 * The map document's `levels`, with every patch applied. A NEW array; patched
 * records are copies; the input is not mutated. Idempotent. A patch whose level
 * is missing, or whose entity is in neither its BEFORE nor its AFTER state,
 * refuses by name.
 *
 * @param {Array<object>} levels  the map document's `levels`
 * @param {ReadonlyArray<object>} [patches]  defaults to `SEEDLING_SET_PATCHES`
 * @returns {Array<object>}
 */
export function applySetPatches(levels, patches = SEEDLING_SET_PATCHES) {
    if (!Array.isArray(levels)) fail('seedlingSetPatches: applySetPatches needs the map document\'s `levels` array');
    const out = levels.slice();
    for (const patch of patches) {
        const hits = [];
        out.forEach((r, i) => { if (r?.level === patch.level) hits.push(i); });
        if (hits.length !== 1) {
            fail(`seedlingSetPatches: ${patch.id} — the levels hold ${hits.length} record(s) for `
                + `level ${patch.level}; the patch names exactly one`);
        }
        out[hits[0]] = applyOne(patch, out[hits[0]]).record;
    }
    return out;
}

/**
 * A map DOCUMENT with its `levels` patched (every other field the input's own) —
 * for a node caller that hands a whole document to `levelSourceFromAtlas` /
 * `indexLevels` and must see the DELIVERED rooms (a playthrough-set model run, a
 * game witness on the delivered set).
 */
export function patchedMapDocument(mapDoc, patches = SEEDLING_SET_PATCHES) {
    return { ...mapDoc, levels: applySetPatches(mapDoc?.levels, patches) };
}
