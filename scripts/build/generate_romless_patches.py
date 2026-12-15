#!/usr/bin/env python3
"""
Generate the ROM-less patch snapshot for the current AP version.

The fork maintains its ROM-less world patches *in place* inside ``worlds/``
(each patched ``__init__.py`` checks ``skip_required_files`` / uses
``check_rom_available`` so generation can run without a ROM). The JSON Tools
installer, however, ships and applies a *snapshot* of those patched files from
``json_tools_patches/<version>/romless/``. That snapshot must match the AP
version it will be applied to: applying a snapshot from an older AP version can
overwrite a world ``__init__.py`` with stale code whose imports no longer exist
upstream (e.g. ``check_enemizer`` removed in 0.6.8), which de-registers the
world and breaks generation/spoiler tests.

This script (re)generates ``json_tools_patches/<version>/romless/`` from the
repo's current (already-patched) world files plus the infrastructure files, and
writes a ``manifest.json`` with the patched hashes. Run it whenever the AP
version changes (after an upstream sync) or when a romless world's patched
``__init__.py`` is edited.

Staleness. Each shipped file is a whole-file copy: the upstream file *plus*
the fork's ROM-less edits. When upstream changes that file (a release tag cut
after the snapshot, say), applying the snapshot silently reverts upstream's
change. Pass ``--base-ref <upstream ref>`` when generating to record which
upstream commit the patched files were derived from, and each file's unpatched
upstream sha256, in the manifest (``base``, ``upstream_sha256``). Then
``--check --ref <upstream tag>`` lists every shipped file whose upstream copy
differs between that base and the tag, and exits 1 if any does. For a manifest
written without a base, name it with ``--base <upstream commit>``. The upstream
objects are read with ``git`` from ``--upstream-git`` (default: this repository,
which carries upstream's history and tags through the sync merges).

Usage:
    python scripts/build/generate_romless_patches.py            # use detected AP version
    python scripts/build/generate_romless_patches.py --version 0.6.8
    python scripts/build/generate_romless_patches.py --dry-run
    python scripts/build/generate_romless_patches.py --base-ref 0.6.8   # record the upstream base
    python scripts/build/generate_romless_patches.py --check --version 0.6.8 --ref 0.6.8
    python scripts/build/generate_romless_patches.py --check --version 0.6.8 --ref 0.6.8 --base <sha>
"""

import argparse
import hashlib
import json
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Dict, List, Optional

# Worlds that carry ROM-less patches. Keep in sync with
# worlds/json_tools_installer/installer/romless_patcher.py:ROMLESS_WORLDS
ROMLESS_WORLDS = [
    "alttp",
    "ff1",
    "lufia2ac",
    "mmbn3",
    "oot",
    "smw",
    "soe",
    "tloz",
    "yoshisisland",
]

# Additional files shipped alongside the world __init__.py patches (infra +
# world-specific romless patches). Keep in sync with
# worlds/json_tools_installer/installer/romless_patcher.py:ROMLESS_INFRASTRUCTURE_FILES
ROMLESS_INFRASTRUCTURE_FILES = [
    "settings.py",
    "worlds/RomlessUtils.py",
    "worlds/alttp/EnemyShuffle.py",
]


def get_repo_root() -> Path:
    """Locate the repository root (has worlds/ and BaseClasses.py)."""
    current = Path(__file__).resolve()
    for parent in current.parents:
        if (parent / "worlds").exists() and (parent / "BaseClasses.py").exists():
            return parent
    raise RuntimeError("Could not find repository root")


def detect_version(repo_root: Path) -> str:
    """Read the AP base version (e.g. '0.6.8') from Utils.__version__."""
    sys.path.insert(0, str(repo_root))
    try:
        from Utils import __version__
    except ImportError as exc:  # pragma: no cover - defensive
        raise RuntimeError(f"Could not import AP version from Utils: {exc}")
    # Strip any pre-release suffix ("0.6.8-rc1" -> "0.6.8").
    return __version__.split("-")[0]


def shipped_bytes(src: Path) -> bytes:
    """The bytes to hash and ship for ``src``: CRLF becomes LF.

    On a CRLF checkout (Windows, core.autocrlf=true) the working tree differs from
    the LF blobs git stores, so hashing it raw would record checksums that the
    committed copies do not match. A file holding a NUL byte is
    treated as binary and left as it is.
    """
    data = src.read_bytes()
    return data if b"\0" in data else data.replace(b"\r\n", b"\n")


def git_resolve(git_dir: Path, ref: str) -> str:
    """Resolve ``ref`` to a full commit sha in ``git_dir``; raise if it does not exist."""
    proc = subprocess.run(
        ["git", "-C", str(git_dir), "rev-parse", "--verify", "-q", f"{ref}^{{commit}}"],
        capture_output=True, text=True,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise RuntimeError(f"upstream ref {ref!r} not found in {git_dir}")
    return proc.stdout.strip()


def git_blob(git_dir: Path, commit: str, path: str) -> Optional[bytes]:
    """The bytes of ``path`` at ``commit``, or None when the file does not exist there."""
    proc = subprocess.run(
        ["git", "-C", str(git_dir), "cat-file", "blob", f"{commit}:{path}"],
        capture_output=True,
    )
    if proc.returncode != 0:
        return None
    return proc.stdout


def blob_sha256(data: Optional[bytes]) -> Optional[str]:
    return None if data is None else hashlib.sha256(data).hexdigest()


def record_upstream_base(manifest: Dict, upstream_git: Path, base_ref: str,
                         base_commit: str) -> None:
    """Stamp the upstream base into ``manifest``: ``base`` plus each file's
    unpatched upstream sha256 (None, JSON null, when the file is absent upstream,
    e.g. a fork-only file)."""
    manifest["base"] = {"ref": base_ref, "commit": base_commit}
    for section in ("files", "infrastructure_files"):
        for path, entry in manifest.get(section, {}).items():
            entry["upstream_sha256"] = blob_sha256(git_blob(upstream_git, base_commit, path))


def manifest_paths(manifest: Dict) -> List[str]:
    """Every repo-relative path the snapshot ships, world files first."""
    return list(manifest.get("files", {})) + list(manifest.get("infrastructure_files", {}))


def check_snapshot(manifest: Dict, upstream_git: Path, ref: str,
                   base: Optional[str] = None) -> Dict:
    """Compare each shipped file's upstream copy at the snapshot's base against ``ref``.

    The base is ``base`` when given, else the manifest's recorded ``base.commit``.
    With a recorded per-file ``upstream_sha256`` that hash is the base side, so
    the base commit's objects are not needed. Returns
    ``{"base", "ref", "stale", "removed", "added", "fork_only", "unchanged"}``:
    ``stale`` changed upstream, ``removed`` existed at the base but not at the
    ref, ``added`` is absent at the base but present at the ref, ``fork_only``
    is absent from both (a fork file such as worlds/RomlessUtils.py).
    """
    base_commit = base or (manifest.get("base") or {}).get("commit")
    if not base_commit:
        raise RuntimeError(
            "manifest records no upstream base: pass --base <upstream commit> "
            "(the upstream commit the snapshot's files were derived from)")
    if base:
        base_commit = git_resolve(upstream_git, base)
    ref_commit = git_resolve(upstream_git, ref)

    entries = {**manifest.get("files", {}), **manifest.get("infrastructure_files", {})}
    report = {"base": base_commit, "ref": ref_commit, "stale": [], "removed": [],
              "added": [], "fork_only": [], "unchanged": []}
    for path in manifest_paths(manifest):
        if base or "upstream_sha256" not in entries[path]:
            before = blob_sha256(git_blob(upstream_git, base_commit, path))
        else:
            before = entries[path]["upstream_sha256"]  # None records "absent upstream"
        after = blob_sha256(git_blob(upstream_git, ref_commit, path))
        if before is None and after is None:
            report["fork_only"].append(path)
        elif before is None:
            report["added"].append(path)
        elif after is None:
            report["removed"].append(path)
        elif before != after:
            report["stale"].append(path)
        else:
            report["unchanged"].append(path)
    return report


def run_check(repo_root: Path, version: str, upstream_git: Path, ref: str,
              base: Optional[str]) -> int:
    manifest_path = repo_root / "json_tools_patches" / version / "romless" / "manifest.json"
    if not manifest_path.exists():
        print(f"[ERROR] No romless snapshot for AP {version}: {manifest_path} does not exist")
        return 2
    manifest = json.loads(manifest_path.read_text())
    try:
        report = check_snapshot(manifest, upstream_git, ref, base)
    except RuntimeError as exc:
        print(f"[ERROR] {exc}")
        return 2
    print(f"Snapshot: json_tools_patches/{version}/romless")
    print(f"Base:     {report['base']}")
    print(f"Ref:      {ref} ({report['ref']})")
    for key, label in (("stale", "STALE (upstream changed this file)"),
                       ("removed", "REMOVED upstream"),
                       ("added", "NEW upstream (absent at the base)"),
                       ("fork_only", "fork-only (absent upstream at both)"),
                       ("unchanged", "unchanged")):
        for path in report[key]:
            print(f"  {label}: {path}")
    bad = report["stale"] + report["removed"] + report["added"]
    if bad:
        print(f"\n[STALE] {len(bad)} shipped file(s) differ upstream between the base "
              f"and {ref}: regenerate the snapshot from a tree synced to {ref}.")
        return 1
    print(f"\n[OK] The snapshot's upstream files are unchanged between the base and {ref}.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--version", help="AP version to label the snapshot "
                        "(default: detected from Utils.__version__)")
    parser.add_argument("--dry-run", "-n", action="store_true",
                        help="Show what would be written without writing")
    parser.add_argument("--base-ref",
                        help="When generating: the upstream ref the patched files were "
                        "derived from; recorded in the manifest with each file's "
                        "unpatched upstream sha256")
    parser.add_argument("--check", action="store_true",
                        help="Write nothing: report whether the snapshot is stale against --ref")
    parser.add_argument("--ref", help="With --check: the upstream ref (e.g. a release tag) "
                        "to compare against")
    parser.add_argument("--base", help="With --check: the upstream base commit, for a "
                        "manifest that records none (overrides a recorded one)")
    parser.add_argument("--upstream-git", type=Path,
                        help="A git repository holding the upstream objects "
                        "(default: this repository)")
    args = parser.parse_args()

    repo_root = get_repo_root()
    upstream_git = args.upstream_git or repo_root
    if args.check:
        if not args.ref:
            parser.error("--check needs --ref <upstream ref>")
        if not args.version:
            parser.error("--check needs --version (the snapshot to check)")
        return run_check(repo_root, args.version, upstream_git, args.ref, args.base)
    if args.ref or args.base:
        parser.error("--ref and --base are only used with --check")

    version = args.version or detect_version(repo_root)
    base_commit = None
    if args.base_ref:
        try:
            base_commit = git_resolve(upstream_git, args.base_ref)
        except RuntimeError as exc:
            print(f"[ERROR] {exc}")
            return 1

    out_dir = repo_root / "json_tools_patches" / version / "romless"
    print(f"Repository root: {repo_root}")
    print(f"AP version:      {version}")
    print(f"Output dir:      {out_dir}")

    manifest = {"version": version, "infrastructure_files": {}, "files": {}}
    missing = []

    # Validate sources first so a partial snapshot is never written.
    planned = []  # (src, dest, manifest_section, manifest_key)
    for world in ROMLESS_WORLDS:
        src = repo_root / "worlds" / world / "__init__.py"
        if not src.exists():
            missing.append(f"worlds/{world}/__init__.py")
            continue
        dest = out_dir / world / "__init__.py"
        planned.append((src, dest, "files", f"worlds/{world}/__init__.py"))

    for infra in ROMLESS_INFRASTRUCTURE_FILES:
        src = repo_root / infra
        if not src.exists():
            missing.append(infra)
            continue
        dest = out_dir / infra
        planned.append((src, dest, "infrastructure_files", infra))

    if missing:
        print("\n[ERROR] Missing source files (cannot snapshot):")
        for m in missing:
            print(f"  - {m}")
        return 1

    if args.dry_run:
        print("\n[DRY RUN] Would write:")
    else:
        # Clean the target dir so removed worlds don't linger.
        if out_dir.exists():
            shutil.rmtree(out_dir)

    for src, dest, section, key in planned:
        data = shipped_bytes(src)
        digest = hashlib.sha256(data).hexdigest()
        manifest[section][key] = {"patched_sha256": digest}
        if args.dry_run:
            print(f"  {key}  ({digest[:12]})")
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        shutil.copystat(src, dest)

    if base_commit:
        record_upstream_base(manifest, upstream_git, args.base_ref, base_commit)
        print(f"Upstream base:   {args.base_ref} ({base_commit})")

    if args.dry_run:
        print(f"\n[DRY RUN] Would write manifest with "
              f"{len(manifest['files'])} world(s) + "
              f"{len(manifest['infrastructure_files'])} infra file(s).")
        return 0

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", newline="\n")

    print(f"\n[OK] Wrote {len(manifest['files'])} world patch(es) + "
          f"{len(manifest['infrastructure_files'])} infra file(s)")
    print(f"     Manifest: {manifest_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
