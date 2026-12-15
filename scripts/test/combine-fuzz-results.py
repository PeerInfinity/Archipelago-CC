#!/usr/bin/env python3
"""
Combine the per-split result files of a fuzz workflow run into one results file.

Called by the combine jobs of test-ut-fuzz.yml and test-spoiler-fuzz.yml:

    combine-fuzz-results.py combine --kind ut-fuzz --expected-splits 10 ...   # before the commit
    combine-fuzz-results.py check --expected-splits 10                       # after the commit

`combine` fails when there is no result file at all, so nothing is committed. When only some
splits are missing it combines what exists; `check` runs last and fails naming the missing splits.

actions/download-artifact extracts a single matching artifact straight into its `path`, and
several into one folder per artifact, so the files are searched for recursively.
"""

import argparse
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

METADATA_KEYS = {
    "ut-fuzz": ["ut_version", "prefer_native_ut", "world_source", "seed_mode", "starting_seed",
                "runs_per_game", "jobs", "timeout", "default_options", "disallow_options"],
    "spoiler-fuzz": ["test_type", "world_source", "seed_mode", "starting_seed",
                     "runs_per_game", "generation_timeout", "test_timeout"],
}


def find_split_files(artifacts_dir):
    """Every split result file under artifacts_dir, whichever way the artifacts were extracted."""
    return sorted(Path(artifacts_dir).rglob("test-results-*-split-*.json"))


def missing_splits(files, expected):
    """The split numbers in 1..expected that have no result file."""
    found = {int(match.group(1)) for f in files if (match := re.search(r"-split-(\d+)\.json$", f.name))}
    return [n for n in range(1, expected + 1) if n not in found]


def combine(files, kind):
    """Merge the split files; the metadata comes from the first file that has a seed mode."""
    now = datetime.now(timezone.utc).isoformat()
    metadata = {"created": now, "last_updated": now, "script_version": "1.0.0", "combined_from": len(files)}
    results = {}
    for f in files:
        print(f"Processing: {f}")
        data = json.loads(f.read_text(encoding="utf-8"))
        if "seed_mode" not in metadata:
            source = data.get("metadata", {})
            metadata.update({key: source[key] for key in METADATA_KEYS[kind] if key in source})
        results.update(data.get("results", {}))
    metadata["total_templates"] = len(results)
    return {"metadata": metadata, "results": results}


def output_name(kind, metadata, world_source, ut_version):
    """test-results-[<world source>-][<ut version>-]<seed mode>-seed.json; bundled worlds have no prefix."""
    parts = ["test-results"]
    if kind == "ut-fuzz":
        world_source = metadata.get("world_source", world_source)
    if world_source != "bundled":
        parts.append(world_source)
    if kind == "ut-fuzz":
        parts.append(metadata.get("ut_version", ut_version))
    return "-".join([*parts, metadata.get("seed_mode", "fixed"), "seed.json"])


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("command", choices=["combine", "check"])
    parser.add_argument("--artifacts-dir", default="artifacts")
    parser.add_argument("--expected-splits", type=int, required=True)
    parser.add_argument("--kind", choices=sorted(METADATA_KEYS))
    parser.add_argument("--world-source", default="bundled")
    parser.add_argument("--ut-version", default="worldgen")
    parser.add_argument("--output-dir", help="default: scripts/output/<kind>")
    args = parser.parse_args(argv)
    if args.command == "combine" and not args.kind:
        parser.error("combine needs --kind")

    files = find_split_files(args.artifacts_dir)
    missing = missing_splits(files, args.expected_splits)
    print(f"Found {len(files)} result files; expected {args.expected_splits} splits")

    if args.command == "check":
        if missing:
            print(f"::error::Incomplete results: no result file from split(s) {', '.join(map(str, missing))} "
                  f"of {args.expected_splits}. The results that exist were saved.")
            return 1
        print("All splits reported results")
        return 0

    if not files:
        print("::error::No result files found, so nothing was saved.")
        return 1
    combined = combine(files, args.kind)
    output_dir = Path(args.output_dir or f"scripts/output/{args.kind}")
    output_dir.mkdir(parents=True, exist_ok=True)
    output_file = output_dir / output_name(args.kind, combined["metadata"], args.world_source, args.ut_version)
    output_file.write_text(json.dumps(combined, indent=2), encoding="utf-8")
    print(f"Combined {len(combined['results'])} results into {output_file}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
