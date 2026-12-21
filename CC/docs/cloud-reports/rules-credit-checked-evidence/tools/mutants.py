#!/usr/bin/env python3
"""Mutants of the credit tie: each edit must turn creditTies.test.js red. Restores every file. Run at the repo root."""
import pathlib, re, subprocess
B = pathlib.Path('frontend/modules/stateManager')
TIES, PERSIST, KEPT, SM = B/'core/creditTies.js', B/'core/statePersistence.js', B/'core/keptItems.js', B/'stateManager.js'
MUTANTS = [
    ('no tie at all', TIES, "  return sm.creditTies?.get(name) ?? NONE;", "  return NONE;"),
    ('one direction: a credit does not check its event', TIES, "  return sm.creditTies?.get(name) ?? NONE;",
     "  return sm.locations.get(name)?.credit_of ? NONE : sm.creditTies?.get(name) ?? NONE;"),
    ('one direction: an event does not check its credits', TIES, "  return sm.creditTies?.get(name) ?? NONE;",
     "  return sm.locations.get(name)?.credit_of ? sm.creditTies?.get(name) ?? NONE : NONE;"),
    ('single adds only: a replaced set is not tied', SM, "new TiedCheckedSet(names, (name) => tiedPlaces(this, name))",
     "Object.assign(new TiedCheckedSet([], (name) => tiedPlaces(this, name))); for (const n of names) Set.prototype.add.call(this._checkedLocations, n)"),
    ('the re-derive counts the item per place', PERSIST, "forEachTiedOnce(sm, kept, (loc) => {", "kept.forEach((loc) => {"),
    ('a connect takes a learned thing in per place', KEPT, "    if (event && sm.checkedLocations.has(name)) return false;", "    //"),
    ('the carry takes an item off per place', KEPT, "forEachTiedOnce(sm, collected, (location) => less(location.item?.name));", "collected.forEach((location) => less(location.item?.name));"),
    ('a dangling credit_of is tied', TIES, " || !locations.has(event)", ""),
]
bad = 0
for name, path, old, new in MUTANTS:
    text = path.read_text()
    assert text.count(old) == 1, (name, text.count(old))
    try:
        path.write_text(text.replace(old, new))
        r = subprocess.run(['npx', 'vitest', 'run', '--maxWorkers=1', str(B/'core/creditTies.test.js')], capture_output=True, text=True)
    finally:
        path.write_text(text)
    out = re.sub(r'\x1b\[[0-9;]*m', '', r.stdout)
    tests = re.search(r'Tests +(.*)', out)
    first = re.search(r'FAIL .*?> (.*)', out)
    red = r.returncode != 0 and tests and 'failed' in tests.group(1)
    bad += not red
    print(f"{'RED     ' if red else 'SURVIVED'} {name}: {tests.group(1) if tests else 'no summary'} | first: {first.group(1) if first else '-'}")
raise SystemExit(bad)
