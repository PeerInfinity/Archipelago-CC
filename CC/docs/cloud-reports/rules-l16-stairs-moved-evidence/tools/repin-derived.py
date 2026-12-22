"""Re-record a derived-rules pin from a probe run: python repin-derived.py <expected.json> <derived-rules.json> <why.txt>.
Every pinned leaf that moved is set to the measured value and listed in the top-level $comment; prints the moves."""
import json, sys
path, measured, why = sys.argv[1:4]
doc = json.load(open(path)); got = json.load(open(measured))['summary']; moves = []
def walk(e, g, at=()):
    for k, v in e.items():
        if k.startswith('$'): continue
        if isinstance(v, dict): walk(v, g[k], at + (k,))
        elif g[k] != v: moves.append(f"{'.'.join(at + (k,))} {v} -> {g[k]}"); e[k] = g[k]
walk(doc['summary'], got)
doc['$comment'] += ' ' + open(why).read().strip() + ' Moved: ' + '; '.join(moves) + '.'
doc['summary']['certifier']['$comment'] += f" RE-RECORDED by rules-l16-stairs-moved: {doc['summary']['certifier']['problems']} / {doc['summary']['certifier']['accepted']} / {doc['summary']['certifier']['threw']} (the top-level $comment names the rows)."
open(path, 'w').write(json.dumps(doc, ensure_ascii=False, indent=2) + '\n')
print('\n'.join(moves))
