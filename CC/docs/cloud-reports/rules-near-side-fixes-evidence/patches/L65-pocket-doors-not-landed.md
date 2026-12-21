# Not landed: L65's two pocket doors (UNWITNESSED)

`pocketSeal` (make-seedling-playthrough-rules.mjs) finds two more pocket doors whose gate the
region's other ways in/out already imply. They are OUTSIDE the licensed table (⚖ the maintainer
2026-12-21 licensed L60, L101 and the L101 stairs only), so the landing restricts freeing to a
pocket that also gets a credit (derived: `if (why && seal.credit)`), and these stay gated.
The producer prints them as `NOT LANDED` (rules.write.log).

| Exit (preset `seedling_playthrough` AP_1) | Pole conjunct today | If landed | Producer's reason | Witnessed |
|---|---|---|---|---|
| `level_63__r6c9 -> level_65__r0c8` (door `level_63/out_teleporter_128_304`) | `Or(L65 flag 0: lightpole@128,168 cleared, Ghost Spear)`, And-ed with the L63 flag 7 conjunct | the L65 conjunct dropped; the L63 flag 7 conjunct stays | everything of r0c8 beyond the pocket costs `Or(L65 flag 0, Ghost Spear)` | no |
| `level_65__r0c8 -> level_63__r6c9` (door `level_65/out_teleporter_128_0`) | `Or(L65 flag 0, Ghost Spear)`, And-ed with the L63 flag 7 conjunct | the L65 conjunct dropped | every way into r0c8 beyond the pocket brings the event | no |

L65 gets no credit because its pole's stance already lies in the event's own place, r0c8, so no
second place exists to earn it. To land these, a maintainer ruling and a game witness (the walk
L63 r6c9 → L65 → back, holding neither the L65 flag nor the Ghost Spear) are needed; the code change
is to drop `&& seal.credit` from the freeing condition in `playthroughInRoomPoleEvents`.
