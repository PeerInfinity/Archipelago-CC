"""Two generated seeds, compared whole: `python compare-seeds.py <dir A> <dir B>` (each holds one seed's unzipped output).
Prints every path that differs in the rules export and in the multidata (slot data, placements, precollected, ...), and
whether the spoiler differs."""
import glob
import json
import sys
import zlib

sys.path.insert(0, '.')
from Utils import restricted_loads  # noqa: E402


def walk(a, b, at=""):
    if type(a) is type(b) and isinstance(a, dict):
        for k in sorted(set(a) | set(b), key=str):
            if k not in a or k not in b:
                yield f"{at}/{k}: only in {'B' if k not in a else 'A'}"
            else:
                yield from walk(a[k], b[k], f"{at}/{k}")
    elif type(a) is type(b) and isinstance(a, (list, tuple)) and len(a) == len(b):
        for i, (x, y) in enumerate(zip(a, b)):
            yield from walk(x, y, f"{at}[{i}]")
    elif a != b:
        yield f"{at}: {str(a)[:70]!r} | {str(b)[:70]!r}"


def read(d, end):
    return open(glob.glob(f"{d}/*{end}")[0], "rb").read()


A, B = sys.argv[1:3]
rows = {"rules export": list(walk(*(json.loads(read(d, "_rules.json")) for d in (A, B)))),
        "multidata": list(walk(*(restricted_loads(zlib.decompress(read(d, ".archipelago")[1:])) for d in (A, B))))}
for name, diff in rows.items():
    print(f"{name}: {len(diff)} difference(s)")
    for line in diff[:15]:
        print("  " + line)
print("spoiler:", "the same" if read(A, "_Spoiler.txt") == read(B, "_Spoiler.txt") else "DIFFERS")
