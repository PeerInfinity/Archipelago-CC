"""Every layout of a seed range, in process: `python layouts.py <first> <last> <out.json>` (run from the repo root).
Per seed: the pairs, the draws turned down by reason, the pairs that join one level to itself, and whether the fill
finishes and the goal can be reached. The level is read off the region name HERE only (this tool also runs on the base,
whose effect carries no `place`)."""
import json
import re
import sys
from multiprocessing import Pool

sys.path.insert(0, '.')


def one(seed):
    from Fill import FillError, distribute_items_restrictive
    from test.general import setup_multiworld
    from worlds.seedling_playthrough import SeedlingPlaythroughWorld
    steps = ("generate_early", "create_regions", "create_items", "set_rules", "connect_entrances", "generate_basic", "pre_fill")
    mw = setup_multiworld([SeedlingPlaythroughWorld], steps, seed, [{"shuffle_staircases": True}])
    world = mw.worlds[1]
    level = lambda exit_: re.match(r"level_\d+", world.get_entrance(exit_).parent_region.name)[0]
    try:
        distribute_items_restrictive(mw)
        fill = "ok" if mw.can_beat_game() and mw.fulfills_accessibility() else "not beatable"
    except FillError as e:
        fill = f"FillError: {str(e)[:80]}"
    return seed, {"pairs": world._entrance_shuffle_pairs, "draws": dict(world._entrance_shuffle_draws),
                  "self": [p for p in world._entrance_shuffle_pairs if level(p[0]) == level(p[1])], "fill": fill}


if __name__ == "__main__":
    first, last, out = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
    with Pool(4) as pool:
        rows = dict(pool.imap_unordered(one, range(first, last + 1), chunksize=4))
    rows = {str(k): rows[k] for k in sorted(rows)}
    json.dump(rows, open(out, "w"), indent=0)
    n = [sum(r["draws"].values()) for r in rows.values()]
    print(f"{len(rows)} seeds; redraws mean {sum(n)/len(n):.2f}, most {max(n)}; "
          f"fills ok {sum(r['fill'] == 'ok' for r in rows.values())}; "
          f"with a self-pair: {[(s, r['self']) for s, r in rows.items() if r['self']]}")
