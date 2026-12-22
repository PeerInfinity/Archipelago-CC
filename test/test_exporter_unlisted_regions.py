"""The exporter also exports the regions a world connected without adding them to the multiworld's list
(``BaseGameExportHandler.postprocess_regions``). The world here is made up."""
from BaseClasses import MultiWorld, Region
from exporter.games.base.handler import BaseGameExportHandler


def build():
    """Menu -> Cave -> Deep Cave -> Menu, and Menu -> a second Cave. Only Menu and the first Cave are listed."""
    multiworld = MultiWorld(2)
    menu, cave, deep, other = (Region(name, 1, multiworld) for name in ("Menu", "Cave", "Deep Cave", "Cave"))
    multiworld.regions += [menu, cave]
    menu.connect(cave)
    cave.connect(deep)
    deep.connect(menu)
    menu.connect(other, "Hole")
    foreign = Region("Elsewhere", 2, multiworld)
    menu.connect(foreign, "Portal")
    return multiworld, (menu, cave, deep, other)


def listed(multiworld):
    return {region.name: region for region in multiworld.get_regions(1)}


def test_a_region_that_is_only_connected_is_listed():
    multiworld, (menu, cave, deep, other) = build()
    BaseGameExportHandler().postprocess_regions(multiworld, 1)
    assert listed(multiworld) == {"Menu": menu, "Cave": cave, "Deep Cave": deep, "Cave (2)": other}
    assert [getattr(r, "dynamically_added", False) for r in (menu, cave, deep, other)] == [False, False, True, True]
    assert not list(multiworld.get_regions(2))


def test_twice_is_the_same_as_once():
    """The sphere log and the export both do it."""
    multiworld, _ = build()
    for _ in range(2):
        BaseGameExportHandler().postprocess_regions(multiworld, 1)
    assert sorted(listed(multiworld)) == ["Cave", "Cave (2)", "Deep Cave", "Menu"]
