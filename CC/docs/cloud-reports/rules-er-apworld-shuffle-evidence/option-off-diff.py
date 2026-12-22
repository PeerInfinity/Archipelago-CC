"""Seed 1 with the option off, against the base's: remove the option itself from the new files, then compare bytes.
Run in the repository: python option-off-diff.py <dir with the base's rules, sphere log, spoiler and .archipelago> <new dir>"""
import json, sys, warnings, zlib
warnings.simplefilter('ignore')
sys.path.insert(0, '.')
from pathlib import Path
from Utils import restricted_loads
OPT = 'shuffle_staircases'
def strip(world):
    out = []
    for key in ('options', 'option_definitions'):
        if world.get(key, {}).pop(OPT, None) is not None: out.append(f'{key}.{OPT}')
    kept = [e for e in world.get('option_effects', []) if e.get('option') != OPT]
    if len(kept) != len(world.get('option_effects', [])):
        out.append(f'option_effects[{OPT}]')
        world['option_effects'] = type(world['option_effects'])(kept)
    return out
def files(d):
    d = Path(d)
    return {s: next(d.glob('*' + s)) for s in ('_rules.json', '_sphere_log.jsonl', '_Spoiler.txt', '.archipelago')}
base, new = files(sys.argv[1]), files(sys.argv[2])
ok = True
def say(name, same, removed):
    global ok; ok &= same
    print(f"{name}: {'identical' if same else 'DIFFERENT'}" + (f" once {', '.join(removed)} is taken out" if removed else ' byte for byte'))
b, n = (p['_sphere_log.jsonl'].read_bytes() for p in (base, new)); say('sphere log', b == n, [])
b, n = (p['_Spoiler.txt'].read_text().splitlines() for p in (base, new))
extra = [l for l in n if l.startswith('Shuffle Staircases:')]
say('spoiler', b == [l for l in n if l not in extra], [repr(l) for l in extra])
b, n = (json.loads(p['_rules.json'].read_text()) for p in (base, new)); gone = strip(n['world']['1'])
say('rules', json.dumps(b) == json.dumps(n), gone)
b, n = (restricted_loads(zlib.decompress(p['.archipelago'].read_bytes()[1:])) for p in (base, new))
gone = strip(n['slot_data'][1]['worldgen_rules']['doc']['world']['1'])
say('.archipelago', b == n, ['the package\'s embedded rules file\'s ' + g for g in gone])
sys.exit(not ok)
