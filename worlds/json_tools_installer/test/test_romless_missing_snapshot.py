"""ROM-less patches requested for an AP version with no patch set: the install fails by name.

⚖ the maintainer 2026-12-15 ("Refuse by name"): before this, the CLI printed a WARN,
reported "Installation Complete" and exited 0, so a ROM-less test run against a newer
AP (upstream main, 0.6.9) failed ~40 minutes later on a missing ALttP ROM instead.
Falling back to an older version's patch set is NOT an option: a 0.6.7 set applied to
0.6.8 de-registered alttp.

No network, no tree writes: the patch root is a tmp dir, the download is stubbed.
"""
import zipfile
from types import SimpleNamespace

import pytest

from worlds.json_tools_installer.cli import install as cli_install
from worlds.json_tools_installer.installer import romless_patcher


@pytest.fixture
def patch_root(tmp_path, monkeypatch):
    """A local_path() root carrying ROM-less patch sets for 0.6.7 and 0.6.10 only."""
    for version in ("0.6.10", "0.6.7"):
        (tmp_path / "json_tools_patches" / version / "romless").mkdir(parents=True)
    # a version dir without romless/ is not a patch set
    (tmp_path / "json_tools_patches" / "0.6.5").mkdir()
    monkeypatch.setattr(romless_patcher, "local_path", lambda *parts: str(tmp_path.joinpath(*parts)))
    return tmp_path


def test_available_versions_sorted_numerically(patch_root):
    assert romless_patcher.available_romless_versions() == ["0.6.7", "0.6.10"]


def test_missing_patch_set_is_refused_by_name(patch_root):
    result = romless_patcher.apply_romless_patches(version="0.6.9")
    assert not result.success
    assert result.missing_snapshot
    assert result.errors == [romless_patcher.missing_romless_patches_message("0.6.9")]
    msg = result.errors[0]
    assert "No ROM-less patches for Archipelago 0.6.9" in msg
    assert "ROM-less patches for: 0.6.7, 0.6.10." in msg


def test_versions_from_the_archive_name_the_release(patch_root):
    """The install extracts only the detected version's patch set, so the
    caller passes the versions the downloaded archive carries."""
    result = romless_patcher.apply_romless_patches(version="0.6.9", available_versions=["0.6.8"])
    assert result.missing_snapshot
    assert "JSON Tools release has ROM-less patches for: 0.6.8." in result.errors[0]


def _archive(path, versions):
    with zipfile.ZipFile(path, "w") as zf:
        zf.writestr("Archipelago-CC-main/README.md", "x")
        for v in versions:
            zf.writestr(f"Archipelago-CC-main/json_tools_patches/{v}/romless/manifest.json", "{}")
        # a patch-set directory without romless/ is not a patch set
        zf.writestr("Archipelago-CC-main/json_tools_patches/0.6.5/notes.md", "x")
    return path


def test_romless_versions_in_archive(tmp_path):
    archive = _archive(tmp_path / "a.zip", ["0.6.10", "0.6.7", "0.6.8"])
    assert romless_patcher.romless_versions_in_archive(archive) == ["0.6.7", "0.6.8", "0.6.10"]
    assert romless_patcher.romless_versions_in_archive(tmp_path / "missing.zip") == []


def test_no_patch_sets_at_all_says_none(tmp_path, monkeypatch):
    monkeypatch.setattr(romless_patcher, "local_path", lambda *parts: str(tmp_path.joinpath(*parts)))
    assert "ROM-less patches for: none." in romless_patcher.missing_romless_patches_message("0.6.9")


def test_other_romless_failures_are_not_a_missing_snapshot(patch_root):
    """A patch set without a manifest stays the old warning path, not the refusal."""
    result = romless_patcher.apply_romless_patches(version="0.6.7")
    assert not result.success
    assert not result.missing_snapshot


def _stub_install(monkeypatch, romless_result):
    """Stub every network/disk step of do_install up to the ROM-less step."""
    monkeypatch.setattr(cli_install, "check_connectivity", lambda: True)
    monkeypatch.setattr(cli_install, "check_installer_compatibility",
                        lambda source: SimpleNamespace(compatible=True, current_version="1.0.0"))
    monkeypatch.setattr(cli_install, "get_latest_commit_hash", lambda source: "0" * 40)
    monkeypatch.setattr(cli_install, "get_download_url", lambda source: "stub://archive")
    def download(source, dest_path, progress_callback=None):
        _archive(dest_path, ["0.6.7", "0.6.8"])
        return SimpleNamespace(success=True, size_bytes=1, error=None)
    monkeypatch.setattr(cli_install, "download_archive", download)
    monkeypatch.setattr(cli_install, "extract_tools",
                        lambda *a, **k: SimpleNamespace(
                            success=True, errors=[], extracted_files=[], submodules=[],
                            skipped_files=[], removed_files=[], warnings=[]))
    from worlds.json_tools_installer.installer import dependencies
    monkeypatch.setattr(dependencies, "install_all_dependencies", lambda: (True, "stub"))
    applied = []
    monkeypatch.setattr(cli_install, "apply_romless_patches",
                        lambda config, **k: (applied.append(k), romless_result)[1])
    recorded = []
    monkeypatch.setattr(cli_install, "update_installation_info",
                        lambda *a, **k: recorded.append(a))
    return recorded, applied


def _install(monkeypatch):
    return cli_install.do_install(
        SimpleNamespace(get_source=lambda v: SimpleNamespace(repo="r", branch="b"),
                        patches=SimpleNamespace(method=None)),
        "dev", ["scripts", "romless_patches"], patch_mode="none",
        skip_confirmation=True, configure_export=False, apply_romless=True)


def test_cli_install_fails_on_missing_patch_set(monkeypatch, capsys):
    refusal = romless_patcher.RomlessPatchResult(
        success=False, errors=["No ROM-less patches for Archipelago 0.6.9. (stub)"],
        missing_snapshot=True)
    recorded, applied = _stub_install(monkeypatch, refusal)
    assert _install(monkeypatch) is False
    # the versions come from the downloaded archive
    assert applied == [{"available_versions": ["0.6.7", "0.6.8"]}]
    out = capsys.readouterr().out
    assert "[ERROR] No ROM-less patches for Archipelago 0.6.9." in out
    assert "Installation Failed" in out
    assert "Installation Complete" not in out
    # the components were still recorded, so uninstall can remove them
    assert len(recorded) == 1


def test_cli_install_other_romless_issue_still_warns(monkeypatch, capsys):
    issue = romless_patcher.RomlessPatchResult(success=False, errors=["Manifest not found"])
    _stub_install(monkeypatch, issue)
    assert _install(monkeypatch) is True
    out = capsys.readouterr().out
    assert "[WARN] ROM-less patching issues:" in out
    assert "Installation Complete" in out
