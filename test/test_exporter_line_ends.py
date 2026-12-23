"""The files of an export have the same line ends on every system. Windows writes "\\r\\n" wherever a file is opened as
text without saying how lines end. Here `open` does so on every system, and an export must not show it."""
import builtins
import io
import types
from unittest import mock

import pytest

from exporter.exporter import export_game_rules, write_field_by_field
from exporter.sphere_logger import create_playthrough_with_logging
from Fill import distribute_items_restrictive
from test.general import setup_multiworld
from worlds import AutoWorldRegister

SETTINGS = types.SimpleNamespace(
    save_rules_json=True, use_tracking_mode_config=False, rules_json_indent=2, sphere_log_per_player=True,
    log_fractional_sphere_details=True, log_integer_sphere_details=False, verbose_sphere_log=False,
    extend_sphere_log_to_all_locations=False, auto_collect_events=False, filter_event_items=False)


@pytest.fixture
def as_on_windows(monkeypatch):
    """Gives the files opened so: a later write can hide one."""
    real, seen = builtins.open, []

    def opened(file, mode="r", buffering=-1, encoding=None, errors=None, newline=None, *rest, **more):
        if newline is None and "b" not in mode and set(mode) & set("wax+"):
            newline = "\r\n"
            seen.append(str(file))
        return real(file, mode, buffering, encoding, errors, newline, *rest, **more)
    monkeypatch.setattr(builtins, "open", opened)
    monkeypatch.setattr(io, "open", opened)
    return seen


def test_the_imitation_writes_windows_line_ends(tmp_path, as_on_windows):
    with open(tmp_path / "a", "w") as f:
        f.write("1\n2\n")
    assert (tmp_path / "a").read_bytes() == b"1\r\n2\r\n"


@pytest.mark.parametrize("cleared", [{}, {"clear_all_presets": True}, {"clear_game_presets": True}])
def test_every_file_of_an_export_has_the_same_line_ends_everywhere(tmp_path, monkeypatch, as_on_windows, cleared):
    game = AutoWorldRegister.world_types["APQuest"]
    multiworld = setup_multiworld([game, game], seed=1)
    distribute_items_restrictive(multiworld)
    out, presets = tmp_path / "out", tmp_path / "frontend" / "presets"
    out.mkdir()
    (presets / "apquest" / "AP_old").mkdir(parents=True)
    (presets / "preset_files.json").write_bytes(
        b'{"metadata": {"a": 1}, "apquest": {"name": "APQuest", "folders": {"AP_old": {}}}}')
    multiworld.temp_dir_for_sphere_log = str(out)
    monkeypatch.setattr("Utils.local_path", lambda *path: str(tmp_path.joinpath(*path)))
    with mock.patch("worlds.json_tools_installer.json_tools_settings.get_json_tools_settings", return_value=SETTINGS):
        create_playthrough_with_logging(multiworld.spoiler, create_paths=False)
        export_game_rules(multiworld, str(out), f"AP_{multiworld.seed_name}", save_presets=True,
                          rules_json_format="both", **cleared)
    files = {path.relative_to(tmp_path).as_posix(): path.read_bytes() for path in tmp_path.rglob("*") if path.is_file()}
    kinds = ["_rules.json", "_P1_rules.json", "_P2_rules.json", "_rules-ast.json", "_P1_rules-ast.json",
             "_sphere_log.jsonl", "_P1_sphere_log.jsonl", "preset_files.json"]
    for kind in kinds:
        assert any(name.endswith(kind) for name in files), (kind, sorted(files))
    assert b"rules" in files["frontend/presets/preset_files.json"]
    assert ("AP_old" in files["frontend/presets/preset_files.json"].decode()) == (not cleared)
    assert [name for name, data in files.items() if b"\r" in data] == []
    assert [name for name in as_on_windows if name.startswith(str(tmp_path))] == []
    assert all(b"\n" in data for data in files.values())


def test_a_file_written_part_by_part_too(tmp_path, as_on_windows):
    """What is left when the whole export can't be written."""
    assert write_field_by_field({"regions": {"1": {}}}, str(tmp_path / "part.json"))
    assert b"\n" in (tmp_path / "part.json").read_bytes() and as_on_windows == []
