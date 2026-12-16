"""rules-no-wand-kills: summarise compare.py's reach losses — per variant and preset, how many holdings lose anything,
and what every losing holding has in common (holds the Wand? the Sword? the Ghost Spear? Shield x2? the fused Wand?).
  lostsummary.py <evidence_dir>   (reads <dir>/{A,B}/compare-*.json; regenerates the holdings with compare.holdings)"""
import json, sys, os
sys.path.insert(0, os.path.dirname(__file__))
from compare import holdings
E = sys.argv[1]
for v in ('A', 'B'):
    for p in ('seedling_playthrough', 'seedling_er', 'seedling_playthrough_maze'):
        r = json.load(open(f'{E}/{v}/compare-{p}.json'))
        base = json.load(open(f'.cache/wand/base/{p}.json'))
        H = dict(holdings(base, r['reach']['random'], 1))
        losers = set()
        for l, x in r['reach']['lost'].items(): pass
        # recompute the full losing set per location from the stored examples is lossy: recount from all names
        names_by_loc = {}
        for l, x in r['reach']['lost'].items(): names_by_loc[l] = x['count']
        print(f"{v} {p}: holdings {r['reach']['holdings']}, all-items {r['reach']['all_items']['variant']}/92, "
              f"The Seed lost under {r['reach']['the_seed_lost_under']}, locations lost under some holding: {len(names_by_loc)}")
        for l, c in names_by_loc.items(): print(f"    {l}: {c}")
