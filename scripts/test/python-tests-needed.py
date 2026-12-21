#!/usr/bin/env python3
"""Decide whether a push needs the Python test matrix (`unittests.yml`).

Reads changed paths (one per line) on stdin, prints ``true`` or ``false``.

The criterion is the one `unittests_frontend.yml`'s trigger comments use: what
the suite READS, not what it collects. A path can be skipped only if no pytest
test, conftest, or world loaded under pytest reads it. Measured 2026-10-10
(slice ci-workflow-policy-review, finding F1) by grepping `test/`,
`worlds/*/test*` and `conftest.py` for every path they open: pytest reads
`frontend/presets/**` (committed AP_* rules), `frontend/schema/**`
(`test_schema_validation`), `scripts/utils|test|build|data/**`, `.gitmodules`
and every `worlds/**` file (the packed-apworld freshness test). Everything
else under `frontend/`, plus `scripts/procgen/` (non-Python), is read only by
the JavaScript suites. `test_json/` is a pytest folder (`pytest.ini`), so it
always runs the matrix. One file under
`frontend/modules/` is the exception: the flashPanel wiring JSON, which the
Seedling export handler reads (2026-10-15). Two more since 2026-11-04: the APCalc
engine and the shared submodule, which the APCalc parity test runs under node.
One more since 2026-12-20: the multiplayer test's report, which a `test_json/`
test runs under node.

⛔ The list is an ALLOW-TO-SKIP list: anything not matched runs the matrix, an
empty list runs it, and the caller runs it whenever it cannot get the list.
Adding a pattern here needs the same READS check as the trigger comments.
"""
import sys

# A path is skippable when it starts with one of these ...
SKIP_PREFIXES = (
    'frontend/',
    'CC/',
    'docs/',
)
# ... unless it starts with one of these (pytest reads them).
KEEP_PREFIXES = (
    'frontend/presets/',
    'frontend/schema/',
    # The Seedling export handler (exporter/games/unofficial/seedling.py) reads
    # the shared flashPanel wiring, and test_seedling_flash_panel_export.py
    # compares it with the committed seed-1 preset (rules-produced-blocks).
    'frontend/modules/procgenPipeline/flashPanelWiring.json',
    # The APCalc JS<->Python parity test (worlds/apcalc/test/test_generator_parity.py)
    # runs the frontend engine under node; it imports shared/rng.js and
    # shared/rulesJsonBuilder.js (a submodule: a bump is listed as the bare path).
    'frontend/modules/apcalcGenerator/',
    'frontend/modules/shared',
    # The multiplayer test's report lines: test_json/test_multiclient_report.py
    # runs this file under node and parses what it prints.
    'frontend/modules/tests/multiclientReport.js',
)


def skippable(path: str) -> bool:
    if path.startswith(KEEP_PREFIXES):
        return False
    if path.startswith(SKIP_PREFIXES):
        return True
    if path.startswith('scripts/procgen/') and not path.endswith('.py'):
        return True
    # Markdown is prose, except inside a world: a packed apworld embeds its
    # docs, and the freshness test compares the packed bytes.
    if path.endswith('.md') and not path.startswith('worlds/'):
        return True
    return False


def needed(paths) -> bool:
    paths = [p.strip() for p in paths if p.strip()]
    return not paths or not all(skippable(p) for p in paths)


if __name__ == '__main__':
    print('true' if needed(sys.stdin) else 'false')
