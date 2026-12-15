"""The GUI install is marked FAILED when ROM-less patches are requested for an AP
version with no patch set (⚖ the maintainer 2026-12-15, "Refuse by name").

Runs the real InstallerApp._install_thread and the real romless patcher on a stand-in
app that records update_status / show_message. Headless: no window, no network, and the
patch root is a tmp dir. The control runs the same install with the patch set present.
"""
import json
import zipfile
from types import SimpleNamespace

import pytest

from worlds.json_tools_installer.config import InstallerConfig
from worlds.json_tools_installer.installer import dependencies, romless_patcher

REFUSAL = (
    "Installation failed: No ROM-less patches for Archipelago 0.6.9. This JSON Tools "
    "release has ROM-less patches for: 0.6.7, 0.6.8. ROM-less patches are made for one "
    "Archipelago version, and another version's patches would break worlds, so none were "
    "applied. Use an Archipelago version listed here, or install without ROM-less patches."
    "\n\nThe JSON Tools components were installed; Uninstall removes them."
)


@pytest.fixture
def run_install(tmp_path, monkeypatch):
    pytest.importorskip("kivy")
    try:
        from worlds.json_tools_installer.gui import installer_gui as gui
    except Exception as e:  # kivy present but not importable headless
        pytest.skip(f"installer GUI not importable in this environment: {e}")
    from worlds.json_tools_installer import config as config_module

    def download(source, dest_path, progress_callback=None):
        with zipfile.ZipFile(dest_path, "w") as zf:
            for v in ("0.6.8", "0.6.7"):
                zf.writestr(f"repo-main/json_tools_patches/{v}/romless/manifest.json", "{}")
        return SimpleNamespace(success=True, error=None)

    monkeypatch.setattr(gui, "check_connectivity", lambda: True)
    monkeypatch.setattr(gui, "check_installer_compatibility",
                        lambda source: SimpleNamespace(compatible=True))
    monkeypatch.setattr(gui, "download_archive", download)
    monkeypatch.setattr(gui, "extract_tools",
                        lambda *a, **k: SimpleNamespace(success=True, errors=[], warnings=[]))
    monkeypatch.setattr(gui, "get_latest_commit_hash", lambda source: "0" * 40)
    monkeypatch.setattr(gui, "Clock", SimpleNamespace(schedule_once=lambda fn, *a: None))
    monkeypatch.setattr(dependencies, "install_all_dependencies", lambda: (True, "stub"))
    monkeypatch.setattr(romless_patcher, "local_path",
                        lambda *parts: str(tmp_path.joinpath(*parts)))
    monkeypatch.setattr(romless_patcher, "detect_ap_version", lambda: "0.6.9")
    # every config writer (the patcher's backups too) goes through this path;
    # unpatched, a source checkout's tracked json_tools_config.json is rewritten
    monkeypatch.setattr(config_module, "get_config_path",
                        lambda: tmp_path / "json_tools_config.json")

    def run():
        seen = SimpleNamespace(statuses=[], messages=[], recorded=[])
        monkeypatch.setattr(config_module, "update_installation_info",
                            lambda config, *a: seen.recorded.append(a))
        app = SimpleNamespace(
            installer_config=InstallerConfig(), is_working=True, progress=None,
            apply_monkey_patch=False, apply_romless_patches_prop=True, configure_export=False,
            get_selected_version=lambda: "dev",
            get_selected_components=lambda: ["scripts", "romless_patches"],
            update_status=seen.statuses.append, update_progress=lambda pct: None,
            show_message=lambda title, text: seen.messages.append((title, text)))
        gui.InstallerApp._install_thread(app)
        assert app.is_working is False
        return seen
    return run


RECORDED = [("dev", ["scripts", "romless_patches"], "0" * 40)]


def test_gui_missing_patch_set_fails_the_install(run_install):
    seen = run_install()
    assert seen.messages == [("Error", REFUSAL)]
    assert seen.statuses[-1] == "Installation failed"
    assert "Installation complete!" not in seen.statuses
    # still recorded, so Uninstall can remove the components
    assert seen.recorded == RECORDED


def test_gui_install_succeeds_when_the_patch_set_exists(run_install, tmp_path):
    snapshot = tmp_path / "json_tools_patches" / "0.6.9" / "romless"
    snapshot.mkdir(parents=True)
    (snapshot / "manifest.json").write_text(
        json.dumps({"version": "0.6.9", "files": {}, "infrastructure_files": {}}))
    (snapshot / "settings.py").write_text("patched = True\n")

    seen = run_install()
    assert [title for title, _ in seen.messages] == ["Success"]
    assert "JSON Tools installed successfully!" in seen.messages[0][1]
    assert seen.statuses[-1] == "Installation complete!"
    assert "Installation failed" not in seen.statuses
    assert seen.recorded == RECORDED
    # the control really went through the patcher
    assert (tmp_path / "settings.py").read_text() == "patched = True\n"
    assert json.loads((tmp_path / "json_tools_config.json").read_text())["patches"]["romless_applied"]
