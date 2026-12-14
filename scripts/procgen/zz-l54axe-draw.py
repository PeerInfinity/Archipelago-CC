#!/usr/bin/env python3
"""MEASURE-ONLY (slice `seedling-fidelity-l54axe`): draw L54 rows 18-29 with `spinningaxe@128,432`'s sweep.

Reads the evidence this slice wrote (`sweep-grid.json`, `game-nb-*.json`, `game-idle-conch.json`,
`routes/game-l54axe-main-L53door.json`, `routes/game-l54axe-main-edge-to-r18c15.json`) and the sub-region partition;
writes `l54axe-sweep.png` beside them. A schematic from the tile semantics, not the game's art.

Run: python3 scripts/procgen/zz-l54axe-draw.py
"""
import json
import math
import os
from PIL import Image, ImageDraw, ImageFont

REPO = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
EV = os.path.join(REPO, 'frontend/modules/seedlingDemo/fixtures/l54axe-evidence')
S = 4            # px per game px
Y0 = 18 * 16     # first row drawn
W, H = 320, 12 * 16
MARGIN = 230     # legend strip under the map

grid = json.load(open(os.path.join(EV, 'sweep-grid.json')))
axe = grid['axe']
img = Image.new('RGB', (W * S, H * S + MARGIN), (255, 255, 255))
d = ImageDraw.Draw(img, 'RGBA')
try:
    font = ImageFont.truetype('DejaVuSans.ttf', 13)
    small = ImageFont.truetype('DejaVuSans.ttf', 11)
except OSError:
    font = small = ImageFont.load_default()

def P(x, y):
    return (x * S, (y - Y0) * S)

COL = {'water': (120, 170, 225), 'wall': (70, 70, 70), 'ice': (205, 240, 250), 'open': (215, 195, 150),
       'pit': (20, 20, 20), 'waterfall': (90, 140, 210)}
for t in grid['tiles']:
    x, y = t['tx'] * 16, t['ty'] * 16
    d.rectangle([P(x, y), P(x + 16, y + 16)], fill=COL.get(t['label'], (200, 120, 200)), outline=(255, 255, 255, 60))

# sub-regions (partition letters) as outlines
part = json.load(open(os.path.join(REPO, 'frontend/modules/flashPanel/atlases/seedling-subregion-partition.json')))
rules = json.load(open(os.path.join(REPO, 'frontend/presets/seedling_playthrough/AP_1/AP_1_rules.json')))
reg = part['atlases'][rules['region_atlas']['1']['atlas_id']]['regions']['level_54']
SUBCOL = {'r18c15': (230, 120, 0), 'r18c19': (160, 0, 160), 'r20c6': (0, 140, 0), 'r27c8': (200, 0, 0)}
for ty, row in enumerate(reg['rows']):
    for tx, ch in enumerate(row):
        if ch == '.' or ty < 18:
            continue
        sub = reg['sub_regions'][part['alphabet'].index(ch)]
        c = SUBCOL.get(sub)
        if not c:
            continue
        x, y = tx * 16, ty * 16
        d.rectangle([P(x + 1, y + 1), P(x + 15, y + 15)], outline=c + (255,), width=3)
for sub, (tx, ty) in {'r18c15': (13, 22), 'r18c19': (19, 18), 'r20c6': (6, 20), 'r27c8': (8, 27)}.items():
    d.text(P(tx * 16 + 1, ty * 16 - 9 if sub == 'r27c8' else ty * 16 + 1), sub, fill=SUBCOL[sub] + (255,), font=small)

# the reach (blade length 32 from the hub), the blade every 5 updates, the hub
cx, cy = axe['cx'], axe['cy']
d.ellipse([P(cx - 32, cy - 32), P(cx + 32, cy + 32)], outline=(200, 0, 0, 255), width=2)
for b in grid['blades']:
    if b['u'] % 5:
        continue
    hue = b['u'] / 180
    c = (int(255 * hue), 40, int(255 * (1 - hue)), 150)
    d.line([P(cx, cy), P(b['x1'], b['y1'])], fill=c, width=2)
for u in (0, 45, 90, 135):
    b = grid['blades'][u]
    d.text(P(cx + (b['x1'] - cx) * 1.08 - 4, cy + (b['y1'] - cy) * 1.08 - 4), f'u{u}', fill=(0, 0, 0), font=font)
d.rectangle([P(cx - 6, cy - 6), P(cx + 6, cy + 6)], outline=(0, 0, 0), width=2)
d.rectangle([P(cx - 4, cy - 4), P(cx + 4, cy + 4)], fill=(60, 60, 60))

# first-hit update per tile for a player STANDING there (model geometry); * = measured on the game
measured = {}
for name in os.listdir(EV):
    if name.startswith('game-nb-') or name == 'game-idle-conch.json':
        g = json.load(open(os.path.join(EV, name)))
        b = g['spec']['boot']
        first = next((r['t'] for a, r in zip(g['sampled'], g['sampled'][1:]) if (r['hits'] or 0) > (a['hits'] or 0)), None)
        measured[(b['x'] // 16, b['y'] // 16)] = first
for t in grid['tiles']:
    if t['firstHitUpdate'] is None or t['label'] in ('wall',):
        continue
    key = (t['tx'], t['ty'])
    mark = '*' if key in measured and measured[key] == t['firstHitUpdate'] else ('!' if key in measured else '')
    d.text(P(t['tx'] * 16 + 2, t['ty'] * 16 + 9), f"{t['firstHitUpdate']}{mark}", fill=(0, 0, 0), font=small)

# the landing, the L52 door, two hitless escapes (game streams)
lx, ly = 136, 456
d.ellipse([P(lx - 2.5, ly - 2.5), P(lx + 2.5, ly + 2.5)], fill=(255, 255, 0), outline=(0, 0, 0))
d.rectangle([P(128, 464), P(144, 480)], outline=(255, 255, 0), width=3)
def path(name, colour, upto):
    g = json.load(open(os.path.join(EV, 'routes', name)))
    pts = [P(o['x'], o['y']) for o in g['stream'][:upto] if o['level'] == 54 and o['y'] >= Y0]
    if len(pts) > 1:
        d.line(pts, fill=colour, width=3)
path('game-l54axe-main-L53door.json', (0, 170, 0, 255), 200)
path('game-l54axe-main-edge-to-r18c15.json', (255, 140, 0, 255), 400)
g = json.load(open(os.path.join(EV, 'game-idle-conch.json')))
pts = [P(o['x'], o['y']) for o in g['ticks'][:88]]
d.line(pts, fill=(255, 0, 255, 255), width=3)

y = H * S + 6
lines = [
    'L54 rows 18-29 (x 0-320, y 288-480). spinningaxe@128,432 rate -2: hub (136,440); blade angle = 2u deg clockwise from +x, u = updates since',
    'the room was built (door, death, ending reboot), live frames only (not the load fade). Red circle: the blade\'s 32 px reach. Blade drawn every 5 u, blue (u0) -> red (u175).',
    'Numbers: first u at which a player STANDING on that tile (a new Game boot there) is hit, from the model geometry; * = the game measured the same tick.',
    'Yellow dot: the landing (136,456); yellow box: the L52 door (128,464). Magenta: idle with the conch (game): hits t41, t68, dies t88 (3rd hit).',
    'Green: the solver\'s plan to the L53 door (game stream, first 200 t; leaves via r20c6). Orange: a hitless swim into r18c15 with Progressive Swim only (game).',
    'Outlined tiles: sub-regions of the partition (r27c8 = the axe tile; r18c15, r18c19, r20c6 = the exits). Water is crossing material (no sub-region).',
]
for line in lines:
    d.text((8, y), line, fill=(0, 0, 0), font=font)
    y += 20
img.save(os.path.join(EV, 'l54axe-sweep.png'))
print('wrote', os.path.relpath(os.path.join(EV, 'l54axe-sweep.png'), REPO))
