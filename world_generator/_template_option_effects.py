"""Option effects: what a generated world's OWN options do to its rules, pool and placements.

A rules.json may carry ``world[player].option_effects``, a list of declarative effects, alongside the
``option_definitions`` that make the options exist. The rules in the document stay the DEFAULT, literally
(every frontend evaluator reads them as they are); the effects act only inside the generated world, at
generation time, and the export resolves them to constants like any other option.

⛔ OPT-IN. With no block, ``option_count_bindings`` is empty and ``apply_option_effects`` returns the text it
was given unchanged, so every existing package generates byte for byte as before.

Three kinds:

``item_count`` ``{option, item, count}``
    Every ``Has(item, count)`` in the rules (the document's default count) becomes
    ``Has(item, FromOption(<Option>))``, and ``generate_early`` REFUSES, by name, an option value larger than
    the number of ``item`` the pool holds under the chosen options.

``location_items`` ``{option, value, item, locations}``
    While ``option`` == ``value``, each listed location's vanilla item is ``item`` instead: the pool loses one
    of the location's canonical item and gains one ``item`` per location, and a non-randomized fill places
    ``item`` there.

``entrance_shuffle`` ``{option, target_groups, exits, fixed, source}``
    While ``option`` is on, ``connect_entrances`` shuffles the listed two-way exits among themselves with
    Archipelago's generic entrance randomizer. ``exits`` is ``[{exit, reverse, group, place, label}]``: ``reverse`` is
    the listed exit that leads back, ``place`` the place it stands in (no pair joins a place to itself, whatever
    regions the place is split into), ``label`` the spoiler's name for it. ``target_groups`` maps each group to the
    groups it may join. ``fixed`` is ``[{exit, reverse, group}]``, the exits of the same kind that stay where they are.
    ``source`` is what the layout's ``entrance_randomization`` block names as its own source. The package gets
    ``_entrance_shuffle.py`` (``ext_template/``), which holds the mechanism, and sends the layout in slot_data. The shuffle is always coupled: there is
    no field for it, and an unknown field is refused. It needs randomized items, and ``generate_early`` says so.

First user: Seedling Playthrough (``seals_required``, ``boss_location_items``, ``shuffle_staircases``).
"""

from typing import Any, Dict, List, Mapping, Optional

KINDS = ('item_count', 'location_items', 'entrance_shuffle')

#: The package file an ``entrance_shuffle`` world gets, copied from ``ext_template/``.
ENTRANCE_SHUFFLE_FILE = '_entrance_shuffle.py'

ENTRANCE_SHUFFLE_FIELDS = {'kind', 'option', 'why', 'target_groups', 'exits', 'fixed', 'source'}


def option_class_name(option: str) -> str:
    """The Options class world_generator emits for an option (``_template_options``'s own spelling)."""
    return ''.join(word.capitalize() for word in option.split('_'))


def _effects(effects: List[Dict[str, Any]], kind: str) -> List[Dict[str, Any]]:
    out = [e for e in effects or [] if e.get('kind') == kind]
    for e in effects or []:
        if e.get('kind') not in KINDS:
            raise ValueError(f"option_effects: unknown kind {e.get('kind')!r} (known: {', '.join(KINDS)})")
    return out


def option_count_bindings(effects: List[Dict[str, Any]]) -> Dict[Any, str]:
    """``(item, default count) -> Options class`` for every ``item_count`` effect."""
    out = {}
    for e in _effects(effects, 'item_count'):
        key = (e['item'], int(e['count']))
        if key in out:
            raise ValueError(f"option_effects: Has({e['item']!r}, {e['count']}) is bound to two options")
        out[key] = option_class_name(e['option'])
    return out


def entrance_shuffle_of(effects: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """The one ``entrance_shuffle`` effect, its shape checked, or None."""
    found = _effects(effects, 'entrance_shuffle')
    if not found:
        return None
    if len(found) > 1:
        raise ValueError("option_effects: a world has one entrance_shuffle, not "
                         + ', '.join(repr(e.get('option')) for e in found))
    effect = found[0]
    unknown = sorted(set(effect) - ENTRANCE_SHUFFLE_FIELDS)
    if unknown:
        raise ValueError(f"option_effects: entrance_shuffle has no field {', '.join(map(repr, unknown))} "
                         f"(the shuffle is always coupled)")
    rows = {row['exit']: row for row in effect['exits']}
    fixed = {row['exit']: row for row in effect['fixed']}
    groups = effect['target_groups']
    problems = []
    if len(rows) != len(effect['exits']):
        problems.append('an exit is listed twice')
    for name, row in rows.items():
        back = rows.get(row['reverse'])
        if not row.get('place'):
            problems.append(f'{name!r} names no place')
        if name in fixed:
            problems.append(f'{name!r} is both shuffled and fixed')
        if back is None or back['reverse'] != name:
            problems.append(f"{name!r} and its reverse {row['reverse']!r} are not a listed pair")
        elif back['group'] not in groups.get(row['group'], []):
            problems.append(f"{name!r} ({row['group']}) may not join its own reverse's group {back['group']!r}")
    for name, row in fixed.items():
        if fixed.get(row['reverse'], {}).get('reverse') != name:
            problems.append(f"the fixed {name!r} and its reverse {row['reverse']!r} are not a listed pair")
    if problems:
        raise ValueError('option_effects: entrance_shuffle: ' + '; '.join(problems))
    return effect


def check_entrance_shuffle(effects: List[Dict[str, Any]], exits: Mapping[str, Any]) -> None:
    """Refuse an ``entrance_shuffle`` whose exits the world doesn't have, or whose pairs don't lead to each other
    (``exits``: name -> an object with ``source_region`` and ``target_region``)."""
    effect = entrance_shuffle_of(effects)
    if effect is None:
        return
    problems = [f"no exit {row['exit']!r}" for row in effect['exits'] + effect['fixed'] if row['exit'] not in exits]
    for row in effect['exits']:
        there, back = exits.get(row['exit']), exits.get(row['reverse'])
        if there and back and there.target_region != back.source_region:
            problems.append(f"{row['exit']!r} doesn't lead to where {row['reverse']!r} leaves from")
    if problems:
        raise ValueError('option_effects: entrance_shuffle: ' + '; '.join(problems))


def _weave_entrance_shuffle(text: str, effect: Dict[str, Any], class_name: str) -> str:
    """``ENTRANCE_SHUFFLE``, the generate_early check, ``connect_entrances``, and the layout in slot_data (in the rules
    document too), in the rules export and from the tracker's slot_data."""
    option = effect['option']
    rows = ''.join(f"        {{'exit': {r['exit']!r}, 'reverse': {r['reverse']!r},\n"
                   f"         'group': {r['group']!r}, 'place': {r['place']!r}, 'label': {r['label']!r}}},\n"
                   for r in effect['exits'])
    fixed = ''.join(f"        {{'exit': {r['exit']!r}, 'reverse': {r['reverse']!r}, 'group': {r['group']!r}}},\n"
                    for r in effect['fixed'])
    constant = f'''
# Option effect: while {option} is on, these entrances are shuffled in pairs (_entrance_shuffle.py)
ENTRANCE_SHUFFLE: Dict[str, Any] = {{
    'option': {option!r},
    'target_groups': {effect['target_groups']!r},
    'exits': [
{rows}    ],
    'fixed': [
{fixed}    ],
    'source': {effect.get('source') or {}!r},
}}
'''
    text = _replace_once(text, 'from . import _spoiler_hook_client\n',
                         f"from . import {ENTRANCE_SHUFFLE_FILE[:-len('.py')]}, _spoiler_hook_client\n", 'client import')
    text = _replace_once(text, f'\n\nclass {class_name}Web(WebWorld):',
                         f'\n{constant}\n\nclass {class_name}Web(WebWorld):', 'WebWorld class')
    text = _replace_once(text, '        self._check_option_effects()\n',
                         '        self._check_option_effects()\n'
                         '        _entrance_shuffle.check_options(self, ENTRANCE_SHUFFLE)\n', 'option effect check')
    text = _replace_once(text, '    def create_items(self) -> None:', f'''    _entrance_shuffle_pairs: List[tuple] = []  # none until connect_entrances draws a layout

    def connect_entrances(self) -> None:
        """Shuffle the entrances ENTRANCE_SHUFFLE lists, while its option is on; a tracked room's are its own."""
        self._entrance_shuffle_pairs = _entrance_shuffle.connect_layout(self, ENTRANCE_SHUFFLE)

    def interpret_slot_data(self, slot_data: Dict[str, Any]) -> Any:
        """Universal Tracker: generate again with the room's own layout (a new draw would be another one)."""
        shuffled = self.options.{option}.value or _entrance_shuffle.LAYOUT_KEY in slot_data
        return slot_data if shuffled else None

    def export_entrance_layout(self, export_data: Dict[str, Any], player: str) -> Dict[str, Any]:
        """The rules export's part of the layout (exporter/games/base/handler.py asks for it)."""
        return _entrance_shuffle.export_layout(self, ENTRANCE_SHUFFLE, export_data, player)

    def create_items(self) -> None:''', 'create_items')
    text = _replace_once(text, '        if not cap_kb:\n            return data\n', '''        if self._entrance_shuffle_pairs:
            # Sent whatever the cap: a client with rules of its own for this world lays them out as this room's.
            data[_entrance_shuffle.LAYOUT_KEY] = _entrance_shuffle.layout(ENTRANCE_SHUFFLE, self._entrance_shuffle_pairs)
            if not cap_kb:
                data["worldgen_rules_omitted"] = {"cap_kb": cap_kb, "reason": "over_cap"}
        if not cap_kb:
            return data
''', 'embedded rules cap')
    return _replace_once(text, '        raw = pkgutil.get_data(__name__, "_worldgen_rules.json")\n', '''        raw = pkgutil.get_data(__name__, "_worldgen_rules.json")
        if self._entrance_shuffle_pairs:
            raw = _entrance_shuffle.laid_out_rules_file(raw, ENTRANCE_SHUFFLE, self._entrance_shuffle_pairs)
''', 'embedded rules read')


def _replace_once(text: str, old: str, new: str, what: str) -> str:
    if text.count(old) != 1:
        raise ValueError(f"option_effects: the generated __init__.py has {text.count(old)} copies of the "
                         f"{what} anchor, expected exactly 1 — the template moved under this effect")
    return text.replace(old, new, 1)


def apply_option_effects(init_py: str, effects: List[Dict[str, Any]], class_name: str) -> str:
    """Weave the effects into a generated ``__init__.py``. No effects: the text comes back unchanged."""
    if not effects:
        return init_py
    counts = _effects(effects, 'item_count')
    swaps = _effects(effects, 'location_items')

    count_rows = '\n'.join(f'    ({e["option"]!r}, {e["item"]!r}, {int(e["count"])}),' for e in counts)
    swap_rows = []
    for e in swaps:
        locs = ''.join(f'        {loc!r},\n' for loc in e['locations'])
        swap_rows.append(f'    ({e["option"]!r}, {e["value"]!r}, {e["item"]!r}, [\n{locs}    ]),')
    swap_rows = '\n'.join(swap_rows)
    constants = f'''
# Option effects (world[p].option_effects): an option whose value bounds a Has() count, by the item it counts
# and the count the rules document holds (its default)
OPTION_ITEM_COUNTS: List[tuple] = [
{count_rows}
]

# Option effects: (option, value, item, locations) — while the option holds that value, those locations hold item
OPTION_LOCATION_ITEMS: List[tuple] = [
{swap_rows}
]
'''
    methods = '''
    def _option_location_items(self) -> Dict[str, str]:
        """Location -> item for every OPTION_LOCATION_ITEMS row whose option holds its value."""
        out: Dict[str, str] = {}
        for option, value, item, locations in OPTION_LOCATION_ITEMS:
            if getattr(self.options, option).value == value:
                for location in locations:
                    out[location] = item
        return out

    def _option_item_pool_counts(self) -> Dict[str, int]:
        """ITEMPOOL_COUNTS under the chosen options: each swapped location trades its canonical item."""
        counts = dict(ITEMPOOL_COUNTS)
        for location, item in self._option_location_items().items():
            canonical = self.canonical_placements.get(location)
            if canonical is None or counts.get(canonical, 0) <= 0:
                raise OptionError(f"{self.player_name}: option effect on {location!r} has no canonical item "
                                  f"in the pool to replace")
            counts[canonical] -= 1
            counts[item] = counts.get(item, 0) + 1
        return counts

    def _check_option_effects(self) -> None:
        """Refuse, by name, a count option the pool cannot meet under the chosen options."""
        counts = self._option_item_pool_counts()
        for option, item, _default in OPTION_ITEM_COUNTS:
            needed = getattr(self.options, option).value
            held = counts.get(item, 0)
            if needed > held:
                swapped = ', '.join(f"{o} = {getattr(self.options, o).current_key}"
                                    for o, _v, _i, _l in OPTION_LOCATION_ITEMS)
                raise OptionError(f"{self.player_name}: {option} = {needed} needs {needed} {item!r}, but the "
                                  f"pool holds only {held}" + (f" with {swapped}" if swapped else ""))

    def _embedded_rules_option_effects(self, doc: Dict[str, Any], player: str) -> None:
        """The effects, applied to the embedded rules document as the export resolves them: each bound
        Has(item, default) reads the rolled count, and the pool counts trade each swapped location's item."""
        counts = {(item, default): getattr(self.options, option).value
                  for option, item, default in OPTION_ITEM_COUNTS}

        def rebind(node):
            if isinstance(node, dict):
                args = node.get("args")
                if node.get("rule") == "Has" and isinstance(args, dict):
                    key = (args.get("item_name"), args.get("count", 1))
                    if key in counts:
                        args["count"] = counts[key]
                for value in node.values():
                    rebind(value)
            elif isinstance(node, list):
                for value in node:
                    rebind(value)

        rebind(doc.get("regions"))
        rebind(doc.get("helpers"))
        rebind(doc.get("game_info"))
        pool = doc.get("itempool_counts", {}).get(player)
        if isinstance(pool, dict):
            for location, item in self._option_location_items().items():
                canonical = self.canonical_placements.get(location)
                if canonical in pool:
                    pool[canonical] -= 1
                pool[item] = pool.get(item, 0) + 1
'''

    text = init_py
    text = _replace_once(text, f'from .Options import {class_name}Options\n',
                         f'from .Options import {class_name}Options\nfrom Options import OptionError\n',
                         'Options import')
    text = _replace_once(text, f'\n\nclass {class_name}Web(WebWorld):',
                         f'\n{constants}\n\nclass {class_name}Web(WebWorld):', 'WebWorld class')
    # generate_early ends by checking the effects (after any canonical options are loaded)
    start = text.index('    def generate_early(self) -> None:')
    end = text.index('\n    def ', start + 1)
    text = text[:end] + '        self._check_option_effects()\n' + text[end:]
    text = _replace_once(text, '    def create_regions(self) -> None:',
                         methods.lstrip('\n') + '\n    def create_regions(self) -> None:', 'create_regions')
    text = _replace_once(text, '        for item_name, count in ITEMPOOL_COUNTS.items():',
                         '        for item_name, count in self._option_item_pool_counts().items():',
                         'item pool loop')
    text = _replace_once(text, '        self._embedded_rules_options(envelope["doc"]["world"][envelope["player"]])\n',
                         '        self._embedded_rules_options(envelope["doc"]["world"][envelope["player"]])\n'
                         '        self._embedded_rules_option_effects(envelope["doc"], envelope["player"])\n',
                         'embedded rules options')
    anchor = '        for location_name, item_name in sorted_placements:\n'
    if anchor in text:
        text = _replace_once(text, anchor,
                             '        option_items = self._option_location_items()\n' + anchor
                             + '            item_name = option_items.get(location_name, item_name)\n',
                             'original placement loop')
    shuffle = entrance_shuffle_of(effects)
    if shuffle:
        text = _weave_entrance_shuffle(text, shuffle, class_name)
    return text
