/**
 * Client 1's final report in the multiplayer test: the count lines `scripts/lib/test_utils.py`
 * (`parse_multiclient_test_results`) reads, and the pass / fail condition. Its own file, with no imports, so the
 * parser's round-trip test (test_json/test_multiclient_report.py) can run it under node.
 *
 * ⛔ The parser reads these lines' WORDS: "Final result: N locations checked", "Total locations: N",
 * "Manually-checkable locations: N", "Manually-checkable locations checked: N", "Event locations: N",
 * "Event locations checked: N". Without them a passing run reports 0 checked.
 *
 * @param {{log: Function, reportCondition: Function}} testController
 * @param {Object} staticData
 * @param {{checkedLocations?: string[]}} finalSnapshot
 */
export function reportClient1Counts(testController, staticData, finalSnapshot) {
  const checkedCount = finalSnapshot.checkedLocations?.length || 0;

  // staticData was already loaded at the start of the test
  if (staticData && staticData.locations) {
    // staticData.locations is always a Map after initialization
    const locationsArray = Array.from(staticData.locations.values());

    // Count total locations
    const totalLocations = locationsArray.length;

    // Count manually-checkable locations (those with IDs > 0)
    // Locations with id=null are events that get checked automatically
    const manuallyCheckableLocations = locationsArray.filter(
      loc => loc.id !== null && loc.id !== undefined && loc.id !== 0
    );
    const totalManuallyCheckable = manuallyCheckableLocations.length;

    // Get event locations from staticData (pre-computed Map for efficiency)
    const eventLocations = staticData.eventLocations
      ? Object.values(staticData.eventLocations)
      : [];
    const totalEventLocations = eventLocations.length;

    // Count how many of each type were checked
    const checkedSet = new Set(finalSnapshot.checkedLocations || []);
    const checkedManualLocations = manuallyCheckableLocations.filter(
      loc => checkedSet.has(loc.name)
    ).length;
    const checkedEventLocations = eventLocations.filter(
      loc => checkedSet.has(loc.name)
    ).length;

    testController.log(`Final result: ${checkedCount} locations checked`);
    testController.log(`Total locations: ${totalLocations}`);
    testController.log(`Manually-checkable locations: ${totalManuallyCheckable}`);
    testController.log(`Manually-checkable locations checked: ${checkedManualLocations}`);
    testController.log(`Event locations: ${totalEventLocations}`);
    testController.log(`Event locations checked: ${checkedEventLocations}`);

    // Diagnostic: Log unchecked event locations
    const uncheckedEvents = eventLocations.filter(loc => !checkedSet.has(loc.name));

    if (uncheckedEvents.length > 0) {
      testController.log(`Unchecked event locations: ${uncheckedEvents.length}`);

      // Group by region to understand accessibility patterns
      const byRegion = {};
      for (const loc of uncheckedEvents) {
        const region = loc.region || 'unknown';
        if (!byRegion[region]) byRegion[region] = [];
        byRegion[region].push(loc);
      }

      // Log region summary
      const regionSummary = Object.entries(byRegion)
        .map(([region, locs]) => `${region}(${locs.length})`)
        .join(', ');
      testController.log(`Unchecked by region: ${regionSummary}`);

      // Log first 20 unchecked events with their access rules
      testController.log('Sample unchecked events:');
      for (let i = 0; i < Math.min(20, uncheckedEvents.length); i++) {
        const loc = uncheckedEvents[i];
        const ruleType = loc.access_rule?.type || 'none';
        const ruleStr = JSON.stringify(loc.access_rule || {}).slice(0, 100);
        testController.log(`  ${loc.name} (region: ${loc.region}, rule: ${ruleType}) - ${ruleStr}`);
      }

      // Check if all manually-checkable locations were checked
      const manualLocs = locationsArray.filter(loc => loc.id !== null && loc.id !== undefined);
      const uncheckedManual = manualLocs.filter(loc => !checkedSet.has(loc.name));
      if (uncheckedManual.length > 0) {
        // Log diagnostic info when test is failing
        testController.log(`UNCHECKED MANUAL LOCATIONS: ${uncheckedManual.length}`);
        for (let i = 0; i < Math.min(10, uncheckedManual.length); i++) {
          const loc = uncheckedManual[i];
          testController.log(`  ${loc.name} (region: ${loc.region}, item: ${loc.item?.name})`);
        }
      }
    }

    // Test passes if ALL locations were checked (including auto-checked events)
    if (checkedCount >= totalLocations) {
      testController.reportCondition(
        `All ${totalLocations} locations successfully checked (${totalManuallyCheckable} manual + ${totalLocations - totalManuallyCheckable} events)`,
        true
      );
    } else if (checkedCount >= totalManuallyCheckable) {
      testController.reportCondition(
        `Only ${checkedCount}/${totalLocations} locations checked - ${totalLocations - checkedCount} event locations missing - TEST FAILED`,
        false
      );
    } else {
      testController.reportCondition(
        `Only ${checkedCount}/${totalManuallyCheckable} manually-checkable locations were checked - TEST FAILED`,
        false
      );
    }
  } else {
    testController.reportCondition(`${checkedCount} locations checked (no static data to verify)`, true);
  }

}
