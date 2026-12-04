"""`scripts/test/test-all-templates.py --exclude-pattern` is repeatable (slice
sdc-nightly-skip-seedling): the multiclient nightly passes `WorldGen` AND
`Seedling Playthrough.yaml`. These rows pin the filter and the flag's parse."""
import argparse
import importlib.util
import os
import unittest

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_spec = importlib.util.spec_from_file_location(
    'test_all_templates', os.path.join(REPO, 'scripts', 'test', 'test-all-templates.py'))
assert _spec is not None and _spec.loader is not None
tat = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(tat)

ROSTER = [
    'Adventure.yaml',
    'Adventure WorldGen.yaml',
    'Seedling.yaml',
    'Seedling Playthrough.yaml',
    'Seedling Playthrough WorldGen.yaml',
]


class TestApplyExcludePatterns(unittest.TestCase):
    def test_no_flag_keeps_everything(self):
        # argparse gives None when --exclude-pattern is absent.
        for none in (None, []):
            kept, counts = tat.apply_exclude_patterns(ROSTER, none)
            self.assertEqual(kept, ROSTER)
            self.assertEqual(counts, [])

    def test_one_pattern_is_the_old_behaviour(self):
        kept, counts = tat.apply_exclude_patterns(ROSTER, ['WorldGen'])
        self.assertEqual(kept, ['Adventure.yaml', 'Seedling.yaml', 'Seedling Playthrough.yaml'])
        self.assertEqual(counts, [('WorldGen', 2)])

    def test_any_pattern_excludes(self):
        kept, counts = tat.apply_exclude_patterns(ROSTER, ['WorldGen', 'Seedling Playthrough.yaml'])
        # Seedling.yaml stays: the full filename matches only the playthrough template.
        self.assertEqual(kept, ['Adventure.yaml', 'Seedling.yaml'])
        self.assertEqual(counts, [('WorldGen', 2), ('Seedling Playthrough.yaml', 1)])


class TestExcludePatternFlag(unittest.TestCase):
    """The parser's own definition: repeatable, and one value still works."""

    def _parse(self, argv):
        parser = argparse.ArgumentParser()
        with open(os.path.join(REPO, 'scripts', 'test', 'test-all-templates.py'), encoding='utf-8') as f:
            src = f.read()
        start = src.index("    parser.add_argument(\n        '--exclude-pattern',")
        end = src.index('    )\n', start) + len('    )\n')
        exec(compile('if True:\n' + src[start:end], 'exclude-pattern', 'exec'), {'parser': parser})
        return parser.parse_args(argv).exclude_pattern

    def test_absent_is_none(self):
        self.assertIsNone(self._parse([]))

    def test_single_value_is_a_one_item_list(self):
        self.assertEqual(self._parse(['--exclude-pattern', 'WorldGen']), ['WorldGen'])

    def test_repeated_values_accumulate(self):
        self.assertEqual(
            self._parse(['--exclude-pattern', 'WorldGen', '--exclude-pattern', 'Seedling Playthrough.yaml']),
            ['WorldGen', 'Seedling Playthrough.yaml'])


if __name__ == '__main__':
    unittest.main()
