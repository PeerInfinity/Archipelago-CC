"""The multiplayer test's client 1 report, end to end: the lines frontend/modules/tests/multiclientReport.js prints
are the lines scripts/lib/test_utils.py parse_multiclient_test_results reads.

The JS runs under node (the CI runner images ship it). A report that loses a count line makes the parser read 0 and
this test red, instead of a nightly summary that quietly says 0/N.
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts' / 'lib'))

from test_utils import parse_multiclient_test_results  # noqa: E402

# Runs reportClient1Counts on a fake world and prints what the harness would save for client 1.
DRIVER = r"""
import { pathToFileURL } from 'node:url';
const { REPORT_MODULE: modPath, REPORT_WORLD: worldJson } = process.env;
const { reportClient1Counts } = await import(pathToFileURL(modPath).href);
const world = JSON.parse(worldJson);
const logs = [];
let failed = 0;
const controller = {
  log: (message) => logs.push({ message: String(message) }),
  reportCondition: (message, ok) => { logs.push({ message: String(message) }); if (!ok) failed += 1; },
};
const locations = new Map(world.locations.map((l) => [l.name, l]));
const eventLocations = Object.fromEntries(world.locations.filter((l) => l.id === null).map((l) => [l.name, l]));
reportClient1Counts(controller, { locations, eventLocations }, { checkedLocations: world.checked });
console.log(JSON.stringify({ summary: { failedCount: failed }, testDetails: [{ logs }] }));
"""


@unittest.skipIf(shutil.which('node') is None, 'node is not installed')
class TestClient1ReportRoundTrip(unittest.TestCase):
    def parse(self, locations, checked):
        world = json.dumps({'locations': locations, 'checked': checked})
        out = subprocess.run(
            ['node', '--input-type=module', '-e', DRIVER],
            capture_output=True, text=True, check=True, cwd=ROOT,
            env={**os.environ, 'REPORT_WORLD': world,
                 'REPORT_MODULE': str(ROOT / 'frontend' / 'modules' / 'tests' / 'multiclientReport.js')})
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / 'client1-timer-send-1.json').write_text(out.stdout.strip().splitlines()[-1])
            return parse_multiclient_test_results(d, single_client=True)

    def setUp(self):
        self.locations = [{'name': f'Chest {i}', 'id': i, 'region': 'R'} for i in range(1, 6)] \
            + [{'name': 'Boss Event', 'id': None, 'region': 'R'}]

    def test_every_count_is_read_back(self):
        r = self.parse(self.locations, [l['name'] for l in self.locations])
        self.assertTrue(r['client1_passed'])
        self.assertEqual(
            (r['client1_locations_checked'], r['client1_total_locations'], r['client1_manually_checkable'],
             r['client1_manually_checkable_checked'], r['client1_event_locations'],
             r['client1_event_locations_checked']),
            (6, 6, 5, 5, 1, 1))
        self.assertTrue(r['success'])

    def test_a_missing_location_is_a_failure_with_the_real_counts(self):
        r = self.parse(self.locations, [l['name'] for l in self.locations[1:]])
        self.assertFalse(r['client1_passed'])
        self.assertEqual((r['client1_locations_checked'], r['client1_manually_checkable_checked']), (5, 4))


if __name__ == '__main__':
    unittest.main()
