"""What a generated seed itself says, for a client to be held to: `python truth.py <seed dir> <out.json>` (repo root).
The world is built again from the package and joined the way the seed's own rules export says (exit -> region: that field
was right before this slice too), without any of the layout code: the exits, and the regions and locations the start
reaches with the starting items and with every item of the pool."""
import glob
import json
import sys

sys.path.insert(0, '.')
from BaseClasses import CollectionState  # noqa: E402
from test.general import setup_multiworld  # noqa: E402
from worlds.seedling_playthrough import SeedlingPlaythroughWorld  # noqa: E402

folder, out = sys.argv[1:3]
export = json.load(open(glob.glob(f"{folder}/*_rules.json")[0]))
to = {e["name"]: e["connected_region"] for r in export["regions"]["1"].values() for e in r["exits"]}
mw = setup_multiworld([SeedlingPlaythroughWorld], ("generate_early", "create_regions", "create_items", "set_rules",
                                                   "generate_basic"), 2, [{}])
world = mw.worlds[1]
moved = {}
for name, region in to.items():
    entrance = world.get_entrance(name)
    if entrance.connected_region.name != region:
        moved[name] = {"room": region, "original": entrance.connected_region.name}
        entrance.connected_region.entrances.remove(entrance)
        entrance.connected_region = None
        entrance.connect(world.get_region(region))


def reached(items):
    state = CollectionState(mw)
    for item in items:
        world.collect(state, item)
    state.sweep_for_advancements(world.get_locations())
    return {"regions": sorted(r.name for r in world.get_regions() if r.can_reach(state)),
            "locations": sorted(l.name for l in world.get_locations() if l.address is not None and l.can_reach(state))}


json.dump({"exits": to, "moved": moved, "start": reached([]), "everything": reached(mw.itempool)}, open(out, "w"), indent=0)
start = reached([])
print(f"{len(moved)} exits moved; the start reaches {len(start['regions'])} regions and {len(start['locations'])} locations")
