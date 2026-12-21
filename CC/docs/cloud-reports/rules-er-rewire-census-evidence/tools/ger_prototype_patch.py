"""ger_prototype_patch — SCRATCH ONLY (slice rules-er-rewire-census, Q5): patch a THROWAWAY worktree's generated
Seedling Playthrough world with a `connect_entrances` that hands the 50 unpinned stairs to Archipelago's own generic
entrance randomizer (entrance_rando.randomize_entrances, coupled), exactly as the frontend pool classifies them, and with
NO rule change (each exit keeps the rule the producer wrote for its vanilla landing).

    python ger_prototype_patch.py <worktree> <pool-names.json>

Never run it on a tracked checkout: it rewrites worlds/seedling_playthrough/__init__.py in place.
"""
import json
import pathlib
import sys

wt = pathlib.Path(sys.argv[1])
pool_json = pathlib.Path(sys.argv[2]).resolve()
init = wt / "worlds" / "seedling_playthrough" / "__init__.py"
src = init.read_text()
# drop the flag arm a previous experiment may have left
src = src.replace("    explicit_indirect_conditions: ClassVar[bool] = False  # census Q5 scratch: OFF arm\n", "")
marker = "    def create_regions(self) -> None:\n"
assert marker in src and "census Q5 GER prototype" not in src
patch = f'''    # census Q5 GER prototype (scratch)
    def connect_entrances(self) -> None:
        import json as _json
        import os as _os
        from BaseClasses import EntranceType
        from entrance_rando import disconnect_entrance_for_randomization, randomize_entrances
        if _os.environ.get("CENSUS_GER", "1") != "1":
            return
        pool = _json.load(open({str(pool_json)!r}))
        group = {{"stairsdown": 1, "stairsup": 2}}
        for row in pool:
            if row["pinned"]:
                continue
            e = self.get_entrance(row["apName"])
            e.randomization_type = EntranceType.TWO_WAY
            e.randomization_group = group[row["group"]]
        for row in pool:
            if not row["pinned"]:
                disconnect_entrance_for_randomization(self.get_entrance(row["apName"]))
        state = randomize_entrances(self, True, {{1: [2], 2: [1]}})
        self.census_pairings = state.pairings
        print(f"[census GER] {{len(state.pairings)}} pairing(s)", flush=True)
        for a, b in state.pairings:
            print(f"[census GER] {{a}}  =>  {{b}}", flush=True)

'''
init.write_text(src.replace(marker, patch + marker, 1))
print(f"patched {init}")
