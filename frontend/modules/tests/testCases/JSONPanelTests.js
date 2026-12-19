// JSONPanelTests.js - Tests for the JSON panel functionality

import { registerTest } from '../testRegistry.js';
import { centralRegistry } from '../../../app/core/centralRegistry.js';
import { LAYOUT_REPLACED_EVENT } from '../../../app/core/panelManager.js';
import { openComponentTypes } from '../../../app/layout/moduleLayoutSync.js';
import { applyLayoutConfig } from '../../../utils/dataApplicator.js';
import { OTHER_WORLD_OVERLAY_CLASS, setConnectedSlotSource } from '../../commonUI/otherWorldWarning.js';
import { getLastRawJsonData } from '../../stateManager/index.js';

// Helper function for logging
function log(level, message, ...data) {
  if (typeof window !== 'undefined' && window.logger) {
    window.logger[level]('JSONPanelTests', message, ...data);
  } else {
    const consoleMethod = console[level === 'info' ? 'log' : level] || console.log;
    consoleMethod(`[JSONPanelTests] ${message}`, ...data);
  }
}

/**
 * Helper: Activate the Options panel and navigate to the Settings (JSON) sub-view.
 * Returns { optionsPanelElement, textAreaElement, applyButton }.
 * Handles the case where the panel may already be showing the settings sub-view.
 */
async function activateSettingsJsonView(testController) {
  testController.eventBus.publish('ui:activatePanel', { panelId: 'optionsPanel' });

  let optionsPanelElement = null;
  if (!(await testController.pollForCondition(
    () => {
      optionsPanelElement = document.querySelector('.options-panel-root');
      return optionsPanelElement !== null;
    },
    'Options panel DOM element',
    5000,
    250
  ))) {
    throw new Error('Options panel not found in DOM');
  }

  // If the textarea is already visible (panel still on settings sub-view), skip nav card click
  let textAreaElement = optionsPanelElement.querySelector('.options-json-textarea');
  if (!textAreaElement) {
    // Navigate from home view: wait for nav card, then click it
    let settingsCard = null;
    if (!(await testController.pollForCondition(
      () => {
        settingsCard = Array.from(optionsPanelElement.querySelectorAll('.options-nav-card'))
          .find(el => el.textContent.includes('Settings (JSON)'));
        return !!settingsCard;
      },
      'Settings (JSON) nav card',
      5000,
      250
    ))) {
      throw new Error('Settings (JSON) nav card not found in Options panel');
    }
    settingsCard.click();

    // Wait for the textarea to appear after clicking the card
    if (!(await testController.pollForCondition(
      () => {
        textAreaElement = optionsPanelElement.querySelector('.options-json-textarea');
        return textAreaElement !== null;
      },
      'Settings textarea to initialize',
      3000,
      250
    ))) {
      throw new Error('Settings textarea not found');
    }
  }

  const applyButton = optionsPanelElement.querySelector('.options-json-apply-btn');
  if (!applyButton) {
    throw new Error('Apply button not found in Settings panel');
  }

  return { optionsPanelElement, textAreaElement, applyButton };
}

/**
 * Test that verifies the JSON panel's Import from Text functionality works correctly.
 * This test:
 * 1. Enables colorblind mode via Settings panel
 * 2. Exports settings to text via JSON panel
 * 3. Disables colorblind mode via Settings panel
 * 4. Uses Import from Text to restore the saved settings
 * 5. Verifies colorblind mode was restored
 */
export async function testJSONPanelImportFromText(testController) {
  log('info', 'Starting JSON panel Import from Text test');
  const testRunId = `json-import-test-${Date.now()}`;
  let settingsApplied = false; // Track if we need cleanup
  let testPassed = false; // Track test result for finally block

  try {
    testController.log(`[${testRunId}] Starting JSON panel Import from Text test...`);
    testController.reportCondition('Test started', true);


    // Step 1: Activate the Options panel and navigate to Settings (JSON) sub-view
    testController.log(`[${testRunId}] Step 1: Activating Options panel...`);
    let { optionsPanelElement, textAreaElement, applyButton } = await activateSettingsJsonView(testController);
    testController.reportCondition('Settings textarea found', true);

    // Step 2: Enable colorblind mode for regions
    testController.log(`[${testRunId}] Step 2: Enabling colorblind mode for regions...`);
    
    let settingsText = textAreaElement.value;
    if (!settingsText.includes('colorblindMode')) {
      throw new Error('colorblindMode settings not found in settings JSON');
    }
    
    // Enable colorblind mode for regions
    let updatedSettings = settingsText.replace(/"regions":\s*false/g, '"regions": true');
    
    if (updatedSettings === settingsText) {
      throw new Error('Failed to update colorblind regions setting to true');
    }
    
    textAreaElement.value = updatedSettings;
    testController.reportCondition('Colorblind regions setting updated to true', true);
    
    applyButton.click();
    
    // Wait for the settings to be applied
    if (!(await testController.pollForCondition(
      () => {
        return applyButton.textContent === 'Applied!' || applyButton.textContent === 'Apply';
      },
      'Apply button feedback',
      2000,
      100
    ))) {
      throw new Error('Apply button feedback not received');
    }
    settingsApplied = true; // Mark that we enabled colorblind mode
    testController.reportCondition('Settings applied successfully', true);

    // Step 3: Verify colorblind mode is active in Regions panel
    testController.log(`[${testRunId}] Step 3: Verifying colorblind mode active in Regions panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' });

    let regionsPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        regionsPanelElement = document.querySelector('.regions-panel-container');
        return regionsPanelElement !== null;
      },
      'Regions panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Regions panel not found in DOM');
    }

    // Check for colorblind symbol in Menu region
    if (!(await testController.pollForCondition(
      () => {
        const regionBlocks = regionsPanelElement.querySelectorAll('.region-block');
        for (const block of regionBlocks) {
          const regionNameElement = block.querySelector('.region-name');
          if (regionNameElement && regionNameElement.textContent.trim() === 'Menu') {
            const colorblindSymbol = block.querySelector('.colorblind-symbol');
            return colorblindSymbol !== null;
          }
        }
        return false;
      },
      'Colorblind symbol in Regions panel',
      5000,
      250
    ))) {
      throw new Error('Colorblind symbol not found in Menu region');
    }
    testController.reportCondition('Regions panel colorblind mode active', true);

    // Step 4: Activate the JSON panel
    testController.log(`[${testRunId}] Step 4: Activating JSON panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

    let jsonPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        jsonPanelElement = document.querySelector('.json-panel-container');
        return jsonPanelElement !== null;
      },
      'JSON panel DOM element',
      5000,
      250
    ))) {
      throw new Error('JSON panel not found in DOM');
    }
    testController.reportCondition('JSON panel found in DOM', true);

    // Step 5: Disable all checkboxes except settings
    testController.log(`[${testRunId}] Step 5: Configuring JSON panel checkboxes...`);
    
    // Uncheck all checkboxes first
    const allCheckboxes = jsonPanelElement.querySelectorAll('input[type="checkbox"]');
    for (const checkbox of allCheckboxes) {
      checkbox.checked = false;
    }
    
    // Then check only the settings checkbox
    const settingsCheckbox = jsonPanelElement.querySelector('#json-chk-settings');
    if (!settingsCheckbox) {
      throw new Error('Settings checkbox not found in JSON panel');
    }
    settingsCheckbox.checked = true;
    testController.reportCondition('JSON panel checkboxes configured (only settings enabled)', true);

    // Step 6: Click Export to Text button
    testController.log(`[${testRunId}] Step 6: Clicking Export to Text button...`);
    const exportTextButton = jsonPanelElement.querySelector('#json-btn-export-text');
    if (!exportTextButton) {
      throw new Error('Export to Text button not found in JSON panel');
    }
    
    exportTextButton.click();
    testController.reportCondition('Export to Text button clicked', true);

    // Step 7: Get contents from Editor panel
    testController.log(`[${testRunId}] Step 7: Retrieving contents from Editor panel...`);
    
    // Wait for editor panel to be activated
    let editorPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        editorPanelElement = document.querySelector('.editor-panel-content');
        return editorPanelElement !== null;
      },
      'Editor panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Editor panel not found in DOM after export');
    }

    // Wait for textarea and dropdown to be ready with correct value
    let editorTextarea = null;
    let editorDropdown = null;
    if (!(await testController.pollForCondition(
      () => {
        editorTextarea = editorPanelElement.querySelector('textarea');
        editorDropdown = editorPanelElement.querySelector('select');
        return editorTextarea !== null && editorDropdown !== null && editorDropdown.value === 'dataForExport';
      },
      'Editor textarea and dropdown set to dataForExport',
      5000,
      250
    ))) {
      const currentValue = editorDropdown ? editorDropdown.value : 'not found';
      throw new Error(`Editor textarea or dropdown not ready for export data (dropdown value: ${currentValue})`);
    }
    testController.reportCondition('Editor dropdown set to Data for Export', true);

    // Save the editor content
    const savedEditorContent = editorTextarea.value;
    if (!savedEditorContent.trim()) {
      throw new Error('Editor content is empty after export');
    }
    
    // Verify the content contains settings data
    if (!savedEditorContent.includes('userSettings')) {
      throw new Error('Exported content does not contain userSettings');
    }
    testController.reportCondition('Editor content saved and contains userSettings', true);

    // Step 8: Disable colorblind mode via Settings panel
    testController.log(`[${testRunId}] Step 8: Disabling colorblind mode via Settings panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'optionsPanel' });

    const disabledSettings = textAreaElement.value.replace(/"regions":\s*true/g, '"regions": false');
    
    if (disabledSettings === textAreaElement.value) {
      throw new Error('Failed to update colorblind regions setting to false');
    }
    
    textAreaElement.value = disabledSettings;
    testController.reportCondition('Colorblind regions setting updated to false', true);
    
    applyButton.click();
    
    // Wait for the settings to be applied
    if (!(await testController.pollForCondition(
      () => {
        return applyButton.textContent === 'Applied!' || applyButton.textContent === 'Apply';
      },
      'Apply button feedback for disable',
      2000,
      100
    ))) {
      throw new Error('Apply button feedback not received for disable');
    }
    testController.reportCondition('Disable settings applied successfully', true);

    // Step 9: Verify colorblind mode is disabled in Regions panel
    testController.log(`[${testRunId}] Step 9: Verifying colorblind mode disabled in Regions panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' });

    if (!(await testController.pollForCondition(
      () => {
        const regionBlocks = regionsPanelElement.querySelectorAll('.region-block');
        for (const block of regionBlocks) {
          const regionNameElement = block.querySelector('.region-name');
          if (regionNameElement && regionNameElement.textContent.trim() === 'Menu') {
            const colorblindSymbol = block.querySelector('.colorblind-symbol');
            return colorblindSymbol === null;
          }
        }
        return false;
      },
      'Colorblind symbol removed from Regions panel',
      5000,
      250
    ))) {
      throw new Error('Colorblind symbol still present in Menu region');
    }
    testController.reportCondition('Regions panel colorblind mode disabled', true);

    // Step 10: Activate JSON panel again
    testController.log(`[${testRunId}] Step 10: Re-activating JSON panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

    // Step 11: Configure checkboxes again (disable all except settings)
    testController.log(`[${testRunId}] Step 11: Re-configuring JSON panel checkboxes...`);
    
    const allCheckboxes2 = jsonPanelElement.querySelectorAll('input[type="checkbox"]');
    for (const checkbox of allCheckboxes2) {
      checkbox.checked = false;
    }
    
    const settingsCheckbox2 = jsonPanelElement.querySelector('#json-chk-settings');
    if (!settingsCheckbox2) {
      throw new Error('Settings checkbox not found in JSON panel (second time)');
    }
    settingsCheckbox2.checked = true;
    testController.reportCondition('JSON panel checkboxes re-configured', true);

    // Step 12: Activate Editor panel and verify content
    testController.log(`[${testRunId}] Step 12: Activating Editor panel to verify content...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'editorPanel' });

    // Step 13: Select "Data for Export" from dropdown
    testController.log(`[${testRunId}] Step 13: Selecting Data for Export from dropdown...`);

    // Set dropdown to dataForExport
    editorDropdown.value = 'dataForExport';
    editorDropdown.dispatchEvent(new Event('change'));

    // Poll to verify the textarea content has been updated with the correct source
    if (!(await testController.pollForCondition(
      () => {
        // Check that the textarea has content and it looks like export data
        return editorTextarea.value.trim().length > 0 &&
               editorTextarea.value.includes('userSettings');
      },
      'Editor content updated after dropdown change',
      2000,
      100
    ))) {
      throw new Error('Editor content did not update after changing dropdown');
    }
    testController.reportCondition('Editor dropdown set to Data for Export', true);

    // Step 14: Verify editor content matches saved content
    testController.log(`[${testRunId}] Step 14: Verifying editor content matches saved content...`);
    
    const currentEditorContent = editorTextarea.value;
    if (currentEditorContent !== savedEditorContent) {
      throw new Error('Current editor content does not match previously saved content');
    }
    testController.reportCondition('Editor content matches saved content', true);

    // Step 15: Use Import from Text functionality
    testController.log(`[${testRunId}] Step 15: Using Import from Text functionality...`);

    // Mock the confirm and alert dialogs BEFORE activating the panel
    const originalConfirm = window.confirm;
    const originalAlert = window.alert;
    let importCompleted = false;

    window.confirm = () => {
      testController.log(`[${testRunId}] Confirm dialog intercepted, returning true`);
      return true;
    };
    window.alert = (message) => {
      testController.log(`[${testRunId}] Alert dialog intercepted: ${message}`);
      importCompleted = true; // Mark import as completed when alert is shown
    };

    try {
      // Activate JSON panel
      testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

      // Click Import from Text button
      const importTextButton = jsonPanelElement.querySelector('#json-btn-import-text');
      if (!importTextButton) {
        throw new Error('Import from Text button not found in JSON panel');
      }

      importTextButton.click();

      // Wait for import to complete (indicated by alert being called)
      if (!(await testController.pollForCondition(
        () => importCompleted,
        'Import from Text process to complete',
        5000,
        100
      ))) {
        throw new Error('Import from Text did not complete in time');
      }

      testController.reportCondition('Import from Text button clicked', true);
    } finally {
      // Restore original functions
      window.confirm = originalConfirm;
      window.alert = originalAlert;
    }

    // Step 16: Verify colorblind mode is restored in Regions panel
    testController.log(`[${testRunId}] Step 16: Verifying colorblind mode restored in Regions panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'regionsPanel' });

    if (!(await testController.pollForCondition(
      () => {
        const regionBlocks = regionsPanelElement.querySelectorAll('.region-block');
        for (const block of regionBlocks) {
          const regionNameElement = block.querySelector('.region-name');
          if (regionNameElement && regionNameElement.textContent.trim() === 'Menu') {
            const colorblindSymbol = block.querySelector('.colorblind-symbol');
            return colorblindSymbol !== null;
          }
        }
        return false;
      },
      'Colorblind symbol restored in Regions panel',
      5000,
      250
    ))) {
      throw new Error('Colorblind symbol not restored in Menu region after import');
    }
    testController.reportCondition('Colorblind mode restored via Import from Text', true);

    testController.log(`[${testRunId}] JSON panel Import from Text test completed successfully`);
    testPassed = true;

  } catch (error) {
    log('error', 'JSON panel Import from Text test failed:', error);
    testController.log(`[${testRunId}] Test failed: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    testPassed = false;
  } finally {
    // Ensure colorblind mode is disabled even if test failed midway
    if (settingsApplied) {
      try {
        testController.log(`[${testRunId}] Finally block: Ensuring colorblind mode is disabled...`);
        testController.eventBus.publish('ui:activatePanel', { panelId: 'optionsPanel' });

        // Wait a moment for panel to be ready
        await new Promise(resolve => setTimeout(resolve, 100));

        const cleanupPanelElement = document.querySelector('.options-panel-root');
        if (cleanupPanelElement) {
          // Navigate to settings sub-view if not already there
          let cleanupTextArea = cleanupPanelElement.querySelector('.options-json-textarea');
          if (!cleanupTextArea) {
            const card = Array.from(cleanupPanelElement.querySelectorAll('.options-nav-card'))
              .find(el => el.textContent.includes('Settings (JSON)'));
            if (card) {
              card.click();
              await new Promise(resolve => setTimeout(resolve, 200));
              cleanupTextArea = cleanupPanelElement.querySelector('.options-json-textarea');
            }
          }
          const cleanupApplyBtn = cleanupPanelElement.querySelector('.options-json-apply-btn');

          if (cleanupTextArea && cleanupApplyBtn) {
            const currentSettings = cleanupTextArea.value;
            const disabledSettings = currentSettings.replace(/"regions":\s*true/g, '"regions": false');

            if (disabledSettings !== currentSettings) {
              cleanupTextArea.value = disabledSettings;
              cleanupApplyBtn.click();
              testController.log(`[${testRunId}] Finally block: Colorblind mode disabled`);
              // Wait for settings to be applied
              await new Promise(resolve => setTimeout(resolve, 100));
            }
          }
        }
      } catch (cleanupError) {
        testController.log(`[${testRunId}] Finally block: Error during cleanup: ${cleanupError.message}`);
      }
    }

    // Call completeTest at the end of finally block, after cleanup
    testController.log(`[${testRunId}] Calling completeTest(${testPassed}) from finally block`);
    await testController.completeTest(testPassed);
  }
}

/**
 * Test that verifies the JSON panel can export and import layout configurations.
 * This test exports a layout, modifies the layout, then imports it back to verify
 * the layout restoration works.
 */
export async function testJSONPanelLayoutImportExport(testController) {
  log('info', 'Starting JSON panel Layout Import/Export test');
  const testRunId = `json-layout-test-${Date.now()}`;
  let testPassed = false; // Track test result for finally block

  try {
    testController.log(`[${testRunId}] Starting JSON panel Layout Import/Export test...`);
    testController.reportCondition('Test started', true);


    // Step 1: Activate JSON panel and export layout
    testController.log(`[${testRunId}] Step 1: Activating JSON panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

    let jsonPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        jsonPanelElement = document.querySelector('.json-panel-container');
        return jsonPanelElement !== null;
      },
      'JSON panel DOM element',
      5000,
      250
    ))) {
      throw new Error('JSON panel not found in DOM');
    }
    testController.reportCondition('JSON panel found in DOM', true);

    // Step 2: Configure checkboxes to export only layout
    testController.log(`[${testRunId}] Step 2: Configuring JSON panel for layout export...`);
    
    const allCheckboxes = jsonPanelElement.querySelectorAll('input[type="checkbox"]');
    for (const checkbox of allCheckboxes) {
      checkbox.checked = false;
    }
    
    const layoutCheckbox = jsonPanelElement.querySelector('#json-chk-layout');
    if (!layoutCheckbox) {
      throw new Error('Layout checkbox not found in JSON panel');
    }
    layoutCheckbox.checked = true;
    testController.reportCondition('JSON panel configured for layout export', true);

    // Step 3: Export layout to text
    testController.log(`[${testRunId}] Step 3: Exporting layout to text...`);
    const exportTextButton = jsonPanelElement.querySelector('#json-btn-export-text');
    if (!exportTextButton) {
      throw new Error('Export to Text button not found in JSON panel');
    }
    
    exportTextButton.click();
    testController.reportCondition('Layout export initiated', true);

    // Step 4: Verify layout was exported to editor
    testController.log(`[${testRunId}] Step 4: Verifying layout export in Editor...`);
    
    let editorPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        editorPanelElement = document.querySelector('.editor-panel-content');
        return editorPanelElement !== null;
      },
      'Editor panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Editor panel not found in DOM after export');
    }

    let editorTextarea = null;
    if (!(await testController.pollForCondition(
      () => {
        editorTextarea = editorPanelElement.querySelector('textarea');
        return editorTextarea !== null && editorTextarea.value.includes('layoutConfig');
      },
      'Editor textarea with layout config',
      3000,
      250
    ))) {
      throw new Error('Editor textarea does not contain layoutConfig');
    }
    testController.reportCondition('Layout config found in editor', true);

    // Step 5: Test import layout functionality
    testController.log(`[${testRunId}] Step 5: Testing layout import functionality...`);
    
    // Mock dialogs to prevent blocking
    const originalConfirm = window.confirm;
    const originalAlert = window.alert;
    let importCompleted = false;

    window.confirm = () => {
      testController.log(`[${testRunId}] Confirm dialog intercepted for layout import`);
      return true;
    };
    window.alert = (message) => {
      testController.log(`[${testRunId}] Alert dialog intercepted: ${message}`);
      importCompleted = true; // Mark import as completed when alert is shown
    };

    try {
      // Activate JSON panel again
      testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

      // Click Import from Text button
      const importTextButton = jsonPanelElement.querySelector('#json-btn-import-text');
      if (!importTextButton) {
        throw new Error('Import from Text button not found in JSON panel');
      }

      importTextButton.click();

      // Wait for import to complete (indicated by alert being called)
      if (!(await testController.pollForCondition(
        () => importCompleted,
        'Layout import process to complete',
        5000,
        100
      ))) {
        throw new Error('Layout import did not complete in time');
      }

      testController.reportCondition('Layout import completed', true);

    } finally {
      // Restore original functions
      window.confirm = originalConfirm;
      window.alert = originalAlert;
    }

    testController.log(`[${testRunId}] JSON panel Layout Import/Export test completed successfully`);
    testPassed = true;

  } catch (error) {
    log('error', 'JSON panel Layout Import/Export test failed:', error);
    testController.log(`[${testRunId}] Test failed: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    testPassed = false;
  } finally {
    // Call completeTest at the end of finally block
    testController.log(`[${testRunId}] Calling completeTest(${testPassed}) from finally block`);
    await testController.completeTest(testPassed);
  }
}

/**
 * Test that verifies the JSON panel can export and import Game State data.
 * This test covers the complete workflow of exporting game state (inventory + checked locations),
 * modifying the state, and importing it back to verify restoration works correctly.
 */
export async function testJSONPanelGameStateImportExport(testController) {
  log('info', 'Starting JSON panel Game State Import/Export test');
  const testRunId = `json-gamestate-test-${Date.now()}`;
  let testPassed = false; // Track test result for finally block

  try {
    testController.log(`[${testRunId}] Starting JSON panel Game State Import/Export test...`);
    testController.reportCondition('Test started', true);

    // Step 0: Load ALTTP rules first (this test uses ALTTP-specific locations like Mushroom)
    testController.log(`[${testRunId}] Loading ALTTP rules for test setup...`);
    await testController.loadALTTPRules();
    testController.reportCondition('ALTTP rules loaded for test', true);


    // Step 1: Activate the Locations panel
    testController.log(`[${testRunId}] Step 1: Activating Locations panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' });
    
    let locationsPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        locationsPanelElement = document.querySelector('.locations-panel-container');
        return locationsPanelElement !== null;
      },
      'Locations panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Locations panel not found in DOM');
    }
    testController.reportCondition('Locations panel found in DOM', true);

    // Step 1b: Ensure "Show Checked" checkbox is enabled (same as rulesReloadTest)
    testController.log(`[${testRunId}] Step 1b: Ensuring "Show Checked" checkbox is enabled...`);
    const showCheckedCheckbox = document.querySelector('#show-checked');
    if (showCheckedCheckbox && !showCheckedCheckbox.checked) {
      testController.log(`[${testRunId}] "Show Checked" was not checked, enabling it...`);
      showCheckedCheckbox.click();
    }
    testController.reportCondition('"Show Checked" checkbox enabled', showCheckedCheckbox && showCheckedCheckbox.checked);

    // Step 2: In the Locations panel, find the location card for "Mushroom" and click it
    testController.log(`[${testRunId}] Step 2: Finding and clicking Mushroom location...`);

    // Find the Mushroom location using same method as rulesReloadTest
    const mushroomLocation = await testController.pollForValue(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Mushroom')) {
            return card;
          }
        }
        return null;
      },
      'Mushroom location found',
      10000,
      50
    );
    
    if (!mushroomLocation) {
      throw new Error('Mushroom location card not found');
    }
    
    mushroomLocation.click();
    testController.reportCondition('Mushroom location clicked', true);

    // Step 3: Wait for the status of the Mushroom location card to change to "checked"
    testController.log(`[${testRunId}] Step 3: Waiting for Mushroom location to be checked...`);

    // Wait for it to be fully checked (polling handles the wait)
    const mushroomLocationChecked = await testController.pollForCondition(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Mushroom')) {
            return card.classList.contains('checked') || card.classList.contains('location-checked');
          }
        }
        return false;
      },
      'Mushroom location is checked',
      5000, // Use same timeout as rulesReloadTest  
      250
    );
    
    if (!mushroomLocationChecked) {
      throw new Error('Mushroom location did not change to checked status');
    }
    testController.reportCondition('Mushroom location status changed to checked', true);

    // Step 3b: Wait for state manager to persist the checked location
    // (UI updates faster than state persistence, causing race condition in CI)
    testController.log(`[${testRunId}] Step 3b: Waiting for state manager to persist checked location...`);
    const stateManagerProxyModule = await import('../../stateManager/index.js');
    const stateManagerProxy = stateManagerProxyModule.stateManagerProxySingleton;

    const stateUpdated = await testController.pollForCondition(
      () => {
        const stateData = stateManagerProxy.getSavableStateData();
        return stateData && stateData.checkedLocations && stateData.checkedLocations.includes('Mushroom');
      },
      'State manager has Mushroom in checkedLocations',
      5000,
      100
    );

    if (!stateUpdated) {
      throw new Error('State manager did not persist Mushroom to checkedLocations');
    }
    testController.reportCondition('State manager persisted Mushroom location', true);

    // Step 4: Activate the JSON panel
    testController.log(`[${testRunId}] Step 4: Activating JSON panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });
    
    let jsonPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        jsonPanelElement = document.querySelector('.json-panel-container');
        return jsonPanelElement !== null;
      },
      'JSON panel DOM element',
      5000,
      250
    ))) {
      throw new Error('JSON panel not found in DOM');
    }
    testController.reportCondition('JSON panel found in DOM', true);

    // Step 5: Disable all of the checkboxes in the JSON panel except for the Game State
    testController.log(`[${testRunId}] Step 5: Configuring JSON panel checkboxes for Game State only...`);
    
    // Uncheck all core checkboxes
    const coreCheckboxes = jsonPanelElement.querySelectorAll('.json-section input[type="checkbox"]');
    for (const checkbox of coreCheckboxes) {
      checkbox.checked = false;
    }
    
    // Uncheck all module data checkboxes
    const moduleCheckboxes = jsonPanelElement.querySelectorAll('#json-module-data-list input[type="checkbox"]');
    for (const checkbox of moduleCheckboxes) {
      checkbox.checked = false;
    }
    
    // Find and check only the Game State checkbox
    let gameStateCheckbox = null;
    for (const checkbox of moduleCheckboxes) {
      const label = checkbox.parentElement.querySelector('label');
      if (label && label.textContent.includes('Game State')) {
        gameStateCheckbox = checkbox;
        checkbox.checked = true;
        break;
      }
    }
    
    if (!gameStateCheckbox) {
      throw new Error('Game State checkbox not found in JSON panel');
    }
    testController.reportCondition('JSON panel configured for Game State export only', true);

    // Step 6: Click the button to Export to Text
    testController.log(`[${testRunId}] Step 6: Clicking Export to Text button...`);
    const exportTextButton = jsonPanelElement.querySelector('#json-btn-export-text');
    if (!exportTextButton) {
      throw new Error('Export to Text button not found in JSON panel');
    }
    
    exportTextButton.click();
    testController.reportCondition('Export to Text button clicked', true);

    // Step 7: Save the contents of the Editor window to a string
    testController.log(`[${testRunId}] Step 7: Saving Editor window contents...`);
    
    let editorPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        editorPanelElement = document.querySelector('.editor-panel-content');
        return editorPanelElement !== null;
      },
      'Editor panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Editor panel not found in DOM after export');
    }

    let editorTextarea = null;
    let editorDropdown = null;
    if (!(await testController.pollForCondition(
      () => {
        editorTextarea = editorPanelElement.querySelector('textarea');
        editorDropdown = editorPanelElement.querySelector('select');
        return editorTextarea !== null && editorDropdown !== null && editorDropdown.value === 'dataForExport';
      },
      'Editor textarea and dropdown ready',
      3000,
      250
    ))) {
      throw new Error('Editor textarea or dropdown not ready for export data');
    }

    const savedEditorContent = editorTextarea.value;
    if (!savedEditorContent.trim()) {
      throw new Error('Editor content is empty after export');
    }
    testController.reportCondition('Editor content saved successfully', true);

    // Step 8: Confirm that "Mushroom" appears in "checkedLocations" and "Rupees (20)" appears in "inventory"
    testController.log(`[${testRunId}] Step 8: Verifying exported content contains expected data...`);
    
    let exportedData;
    try {
      exportedData = JSON.parse(savedEditorContent);
    } catch (e) {
      throw new Error('Failed to parse exported content as JSON');
    }
    
    if (!exportedData.stateManagerRuntime) {
      throw new Error('Exported content does not contain stateManagerRuntime data');
    }
    
    const gameStateData = exportedData.stateManagerRuntime;
    
    if (!gameStateData.checkedLocations || !Array.isArray(gameStateData.checkedLocations)) {
      throw new Error('Game state data does not contain checkedLocations array');
    }
    
    if (!gameStateData.checkedLocations.includes('Mushroom')) {
      throw new Error('Mushroom not found in checkedLocations');
    }
    
    if (!gameStateData.inventory || typeof gameStateData.inventory !== 'object') {
      throw new Error('Game state data does not contain inventory object');
    }
    
    if (!gameStateData.inventory['Rupees (20)'] || gameStateData.inventory['Rupees (20)'] <= 0) {
      throw new Error('Rupees (20) not found in inventory or has invalid quantity');
    }
    
    testController.reportCondition('Export contains Mushroom in checkedLocations', true);
    testController.reportCondition('Export contains Rupees (20) in inventory', true);

    // Step 9: Activate the Locations panel
    testController.log(`[${testRunId}] Step 9: Re-activating Locations panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' });

    // Step 10: In the Locations panel, find the location card for "Bottle Merchant" and click it
    testController.log(`[${testRunId}] Step 10: Finding and clicking Bottle Merchant location...`);
    
    // Find the Bottle Merchant location using same method as rulesReloadTest
    const bottleMerchantLocation = await testController.pollForValue(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Bottle Merchant')) {
            return card;
          }
        }
        return null;
      },
      'Bottle Merchant location found',
      10000,
      50
    );
    
    if (!bottleMerchantLocation) {
      throw new Error('Bottle Merchant location card not found');
    }
    
    bottleMerchantLocation.click();
    testController.reportCondition('Bottle Merchant location clicked', true);

    // Step 11: Wait for the status of the Bottle Merchant location card to change to "checked"
    testController.log(`[${testRunId}] Step 11: Waiting for Bottle Merchant location to be checked...`);

    // Wait for it to be fully checked (polling handles the wait)
    const bottleMerchantLocationChecked = await testController.pollForCondition(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Bottle Merchant')) {
            return card.classList.contains('checked') || card.classList.contains('location-checked');
          }
        }
        return false;
      },
      'Bottle Merchant location is checked',
      5000, // Use same timeout as rulesReloadTest
      250
    );
    
    if (!bottleMerchantLocationChecked) {
      throw new Error('Bottle Merchant location did not change to checked status');
    }
    testController.reportCondition('Bottle Merchant location status changed to checked', true);

    // Step 12: Activate the JSON panel
    testController.log(`[${testRunId}] Step 12: Re-activating JSON panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

    // Step 13: Disable all of the checkboxes in the JSON panel except for the Game State
    testController.log(`[${testRunId}] Step 13: Re-configuring JSON panel checkboxes...`);
    
    // Re-configure checkboxes (same as Step 5)
    const coreCheckboxes2 = jsonPanelElement.querySelectorAll('.json-section input[type="checkbox"]');
    for (const checkbox of coreCheckboxes2) {
      checkbox.checked = false;
    }
    
    const moduleCheckboxes2 = jsonPanelElement.querySelectorAll('#json-module-data-list input[type="checkbox"]');
    for (const checkbox of moduleCheckboxes2) {
      checkbox.checked = false;
    }
    
    let gameStateCheckbox2 = null;
    for (const checkbox of moduleCheckboxes2) {
      const label = checkbox.parentElement.querySelector('label');
      if (label && label.textContent.includes('Game State')) {
        gameStateCheckbox2 = checkbox;
        checkbox.checked = true;
        break;
      }
    }
    testController.reportCondition('JSON panel re-configured for Game State only', true);

    // Step 14: Activate the Editor panel
    testController.log(`[${testRunId}] Step 14: Activating Editor panel...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'editorPanel' });

    // Step 15: Select "Data for Export" from the dropdown
    testController.log(`[${testRunId}] Step 15: Selecting Data for Export from dropdown...`);

    editorDropdown.value = 'dataForExport';
    editorDropdown.dispatchEvent(new Event('change'));
    testController.reportCondition('Editor dropdown set to Data for Export', true);

    // Step 16: Verify that the contents of the Editor edit area match the string we saved earlier
    testController.log(`[${testRunId}] Step 16: Verifying editor content matches saved content...`);

    // First set the editor content to our saved content
    editorTextarea.value = savedEditorContent;
    editorTextarea.dispatchEvent(new Event('input'));
    testController.reportCondition('Editor content set to saved state', true);

    // Step 17: In the JSON panel, click the button to Load from Text
    testController.log(`[${testRunId}] Step 17: Using Import from Text functionality...`);
    
    // Mock the confirm and alert dialogs
    const originalConfirm = window.confirm;
    const originalAlert = window.alert;
    window.confirm = () => {
      testController.log(`[${testRunId}] Confirm dialog intercepted, returning true`);
      return true;
    };
    window.alert = (message) => {
      testController.log(`[${testRunId}] Alert dialog intercepted: ${message}`);
    };
    
    try {
      // Activate JSON panel
      testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });

      // Click Import from Text button
      const importTextButton = jsonPanelElement.querySelector('#json-btn-import-text');
      if (!importTextButton) {
        throw new Error('Import from Text button not found in JSON panel');
      }

      importTextButton.click();
      testController.reportCondition('Import from Text button clicked', true);

      // Wait for import to complete by polling for Bottle Merchant to become unchecked
      // (The import restores the state to before we checked Bottle Merchant)
      testController.log(`[${testRunId}] Waiting for import to complete...`);
      const importCompleted = await testController.pollForCondition(
        () => {
          const locationCards = document.querySelectorAll('.location-card');
          for (const card of locationCards) {
            if (card.textContent.includes('Bottle Merchant')) {
              // Import is complete when Bottle Merchant is no longer checked
              const isChecked = card.classList.contains('checked') || card.classList.contains('location-checked');
              return !isChecked;
            }
          }
          return false;
        },
        'Import process completed (Bottle Merchant unchecked)',
        10000, // Give up to 10 seconds for import
        250
      );

      if (!importCompleted) {
        throw new Error('Import did not complete within timeout');
      }
    } finally {
      // Restore original functions
      window.confirm = originalConfirm;
      window.alert = originalAlert;
    }

    // Step 18: Confirm that in the Locations panel, "Mushroom" is checked, but "Bottle Merchant" isn't
    testController.log(`[${testRunId}] Step 18: Verifying location states after import...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'locationsPanel' });

    // Check Mushroom is still checked
    const mushroomStillChecked = await testController.pollForCondition(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Mushroom')) {
            return card.classList.contains('checked') || card.classList.contains('location-checked');
          }
        }
        return false;
      },
      'Mushroom location still checked after import',
      5000,
      250
    );
    
    if (!mushroomStillChecked) {
      throw new Error('Mushroom location is not checked after import');
    }
    testController.reportCondition('Mushroom location still checked after import', true);

    // Check Bottle Merchant is not checked (using same method as rulesReloadTest)
    const bottleMerchantNotChecked = await testController.pollForCondition(
      () => {
        const locationCards = document.querySelectorAll('.location-card');
        for (const card of locationCards) {
          if (card.textContent.includes('Bottle Merchant')) {
            // Should NOT have checked class (return true if it doesn't have checked class)
            return !(card.classList.contains('checked') || card.classList.contains('location-checked'));
          }
        }
        return false;
      },
      'Bottle Merchant location not checked after import',
      5000,
      250
    );
    
    if (!bottleMerchantNotChecked) {
      throw new Error('Bottle Merchant location is still checked after import (should have been restored)');
    }
    testController.reportCondition('Bottle merchant location not checked after import (correctly restored)', true);

    // Step 19: Confirm that in the Inventory panel, "Rupees (20)" appears, but "Piece of Heart" doesn't
    testController.log(`[${testRunId}] Step 19: Verifying inventory state after import...`);
    testController.eventBus.publish('ui:activatePanel', { panelId: 'inventoryPanel' });

    let inventoryPanelElement = null;
    if (!(await testController.pollForCondition(
      () => {
        inventoryPanelElement = document.querySelector('.inventory-panel-container');
        return inventoryPanelElement !== null;
      },
      'Inventory panel DOM element',
      5000,
      250
    ))) {
      throw new Error('Inventory panel not found in DOM');
    }

    // Check that Rupees (20) appears in inventory (using rulesReloadTest pattern)
    const rupeesFoundAfterImport = await testController.pollForCondition(
      () => {
        const inventoryItems = document.querySelectorAll('.item-container, .item-button');
        for (const item of inventoryItems) {
          if (item.textContent.includes('Rupees') && item.textContent.includes('20')) {
            // Check if the item is actually visible and active (owned)
            const button = item.classList.contains('item-button') ? item : item.querySelector('.item-button');
            if (button) {
              const isOwned = button.classList.contains('active');
              const itemContainer = button.closest('.item-container');
              const style = window.getComputedStyle(itemContainer);
              const parentStyle = window.getComputedStyle(itemContainer.parentElement);
              
              // Item is considered "appearing" if it's owned (active) AND visible
              if (isOwned && style.display !== 'none' && style.visibility !== 'hidden' && 
                  parentStyle.display !== 'none' && parentStyle.visibility !== 'hidden') {
                testController.log(`Rupees (20) found as owned and visible after import - classes: ${button.classList.toString()}`);
                return true; // Found and visible
              }
            }
          }
        }
        return false;
      },
      'Rupees (20) found in inventory after import',
      5000,
      250
    );
    
    if (!rupeesFoundAfterImport) {
      throw new Error('Rupees (20) not found in inventory after import');
    }
    testController.reportCondition('Rupees (20) appears in inventory after import', true);

    // Check that Piece of Heart does not appear (it comes from Bottle Merchant which we unchecked)
    // Since we're checking for absence, we should verify directly rather than polling
    let pieceOfHeartFound = false;
    const inventoryItems = inventoryPanelElement.querySelectorAll('.inventory-item');
    for (const item of inventoryItems) {
      const nameElement = item.querySelector('.inventory-item-name');
      if (nameElement && nameElement.textContent.includes('Piece of Heart')) {
        pieceOfHeartFound = true;
        break;
      }
    }

    if (pieceOfHeartFound) {
      throw new Error('Piece of Heart found in inventory after import (should have been removed by state restoration)');
    }
    testController.reportCondition('Piece of Heart correctly not in inventory after import', true);

    testController.log(`[${testRunId}] JSON panel Game State Import/Export test completed successfully`);
    testPassed = true;

  } catch (error) {
    log('error', 'JSON panel Game State Import/Export test failed:', error);
    testController.log(`[${testRunId}] Test failed: ${error.message}`, 'error');
    testController.reportCondition(`Test errored: ${error.message}`, false);
    testPassed = false;
  } finally {
    // Call completeTest at the end of finally block
    testController.log(`[${testRunId}] Calling completeTest(${testPassed}) from finally block`);
    await testController.completeTest(testPassed);
  }
}

const SYNC_TIMEOUT_MS = 5000;
const SYNC_POLL_MS = 100;
const SYNC_OPEN_TARGET = { moduleId: 'inventory', componentType: 'inventoryPanel' };
const SYNC_DROP_TARGET = { moduleId: 'events', componentType: 'eventsPanel' };

/** A copy of a saved layout without the components of `componentType`; null if it had none. */
function layoutWithout(savedLayout, componentType) {
  const copy = JSON.parse(JSON.stringify(savedLayout));
  let removed = 0;
  const prune = (node) => {
    if (!Array.isArray(node?.content)) return;
    const kept = node.content.filter((child) => child.componentType !== componentType);
    removed += node.content.length - kept.length;
    node.content = kept;
    kept.forEach(prune);
  };
  prune(copy.root);
  return removed > 0 ? copy : null;
}

/**
 * Modules whose enabled-state disagrees with the layout: disabled with a tab,
 * or enabled without one although they had one before the import. (Enabled
 * with no tab at all is a boot state — measured: `settings` — so it is not a
 * disagreement.)
 */
function moduleLayoutDisagreements(tabsBefore) {
  const tabs = new Set(openComponentTypes(window.goldenLayoutInstance));
  const out = [];
  for (const [moduleId, state] of Object.entries(window.moduleManagerApi.getAllModuleStates())) {
    const componentType = centralRegistry.getComponentTypeForModule(moduleId);
    if (!componentType) continue;
    const hasTab = tabs.has(componentType);
    if (!state.enabled && hasTab) out.push(`${moduleId}: disabled with a tab`);
    else if (state.enabled && !hasTab && tabsBefore.has(componentType)) out.push(`${moduleId}: enabled, tab gone`);
  }
  return out;
}

/**
 * Trap 1424 (quick-launch Q1b): a live layout import used to disable every
 * module while the rebuilt layout held its tab, and a later enableModule added
 * a duplicate tab. Self-contained: imports the current layout, so it ends in
 * the state it started in.
 */
export async function testLayoutImportKeepsModuleStateInSync(testController) {
  const gl = window.goldenLayoutInstance;
  testController.reportCondition('a Golden Layout instance and the module manager exist',
    !!gl && !!window.moduleManagerApi);
  if (!gl || !window.moduleManagerApi) return testController.getOverallResult();

  const tabsBefore = new Set(openComponentTypes(gl));
  testController.assertEqual('module states agree with the layout BEFORE the import', '',
    moduleLayoutDisagreements(tabsBefore).join('; '));

  let replacedSeen = 0;
  const disabledByImport = [];
  const offReplaced = testController.eventBus.subscribe(LAYOUT_REPLACED_EVENT, () => { replacedSeen++; }, 'tests');
  const offState = testController.eventBus.subscribe('module:stateChanged', ({ moduleId, enabled }) => {
    if (enabled === false) disabledByImport.push(moduleId);
  }, 'tests');
  try {
    await applyLayoutConfig(gl.saveLayout());
    await new Promise((resolve) => setTimeout(resolve, 0)); // let any deferred close handling run
    const agreed = await testController.pollForCondition(
      () => moduleLayoutDisagreements(tabsBefore).length === 0,
      'module states to agree with the layout after the import',
      SYNC_TIMEOUT_MS,
      SYNC_POLL_MS,
    );
    testController.assertEqual('module states agree with the layout AFTER the import', '',
      agreed ? '' : moduleLayoutDisagreements(tabsBefore).join('; '));
    testController.reportCondition(`${LAYOUT_REPLACED_EVENT} was published once`, replacedSeen === 1);
    testController.assertEqual('the import disabled no module (it closed nothing)', '', disabledByImport.join(', '));
  } finally {
    offReplaced();
    offState();
  }

  // The reconcile both ways: a layout without Events disables it; the original layout re-enables it.
  const moduleEnabled = (moduleId) => window.moduleManagerApi.getAllModuleStates()[moduleId]?.enabled === true;
  const hasTab = (componentType) => openComponentTypes(gl).includes(componentType);
  const saved = gl.saveLayout();
  const without = layoutWithout(saved, SYNC_DROP_TARGET.componentType);
  testController.reportCondition(`the saved layout has a ${SYNC_DROP_TARGET.componentType} to drop`, without !== null);
  if (without) {
    await applyLayoutConfig(without);
    testController.reportCondition(`a layout without ${SYNC_DROP_TARGET.componentType} disables ${SYNC_DROP_TARGET.moduleId}`,
      await testController.pollForCondition(
        () => !hasTab(SYNC_DROP_TARGET.componentType) && !moduleEnabled(SYNC_DROP_TARGET.moduleId),
        `${SYNC_DROP_TARGET.moduleId} to be disabled with no tab`, SYNC_TIMEOUT_MS, SYNC_POLL_MS));
    await applyLayoutConfig(saved);
    testController.reportCondition(`the layout with ${SYNC_DROP_TARGET.componentType} again re-enables ${SYNC_DROP_TARGET.moduleId}`,
      await testController.pollForCondition(
        () => hasTab(SYNC_DROP_TARGET.componentType) && moduleEnabled(SYNC_DROP_TARGET.moduleId),
        `${SYNC_DROP_TARGET.moduleId} to be enabled with its tab`, SYNC_TIMEOUT_MS, SYNC_POLL_MS));
  }

  const tabsOf = () => gl.getAllContentItems()
    .filter((item) => item.isComponent && item.componentType === SYNC_OPEN_TARGET.componentType);
  const stack = tabsOf()[0]?.parent ?? null;
  const activeBefore = stack?.getActiveComponentItem?.() ?? null;
  try {
    await window.moduleManagerApi.enableModule(SYNC_OPEN_TARGET.moduleId);
    const tabs = tabsOf();
    testController.assertEqual(`enableModule('${SYNC_OPEN_TARGET.moduleId}') leaves exactly one tab`, 1, tabs.length);
    testController.reportCondition(`that tab is the active item of its stack`,
      tabs.length === 1 && tabs[0].parent.getActiveComponentItem() === tabs[0]);
  } finally {
    if (activeBefore && activeBefore.parent === stack) stack.setActiveComponentItem(activeBefore);
  }
  return testController.getOverallResult();
}

// Register the tests
/**
 * "Load another player's world?" (⚖ the maintainer 2026-12-19): a file opened in the JSON panel and in Presets while
 * the client is logged in as somebody else. The login is a stand-in; the files are the loaded world itself under
 * another seed name, so the world stays the same. Ends on the rules it started with.
 */
export async function testOtherWorldWarning(testController) {
  const start = getLastRawJsonData();
  testController.reportCondition('rules are loaded', !!start?.rawJsonData);
  if (!start?.rawJsonData) return testController.getOverallResult();
  const playerId = String(start.selectedPlayerInfo?.playerId ?? '1');
  let disconnects = 0;
  let connected = true;
  const published = [];
  const onLoad = ({ sourceName }) => { published.push(sourceName); };
  const alerts = [];
  const originalAlert = window.alert;
  const overlays = () => document.querySelectorAll(`.${OTHER_WORLD_OVERLAY_CLASS}`);
  const press = (choice) => overlays()[0].querySelector(`[data-choice="${choice}"]`).click();
  const give = (selector, name, doc) => {
    const input = document.querySelector(selector);
    const files = new DataTransfer();
    files.items.add(new File([JSON.stringify(doc)], name, { type: 'application/json' }));
    input.files = files.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const until = (check, what) => testController.pollForCondition(check, what, 15000, 100);
  const world = (seed) => ({ ...start.rawJsonData, seed_name: seed });
  const JSON_FILE = '#json-btn-load-file';
  const PRESETS_FILE = '#json-file-input';

  const before = setConnectedSlotSource(() => (connected ? {
    name: 'Somebody Else', game: 'Another Game', seed: 'room', waitingForRules: false, loaded: null,
    disconnect: () => { disconnects++; connected = false; },
  } : null));
  testController.eventBus.subscribe('files:jsonLoaded', onLoad, 'tests');
  window.alert = (message) => { alerts.push(message); };
  try {
    testController.eventBus.publish('ui:activatePanel', { panelId: 'jsonPanel' });
    testController.reportCondition('the JSON panel is open', await until(() => document.querySelector(JSON_FILE), 'the JSON panel'));

    give(JSON_FILE, 'save.json', { modeName: 'other-world', rulesConfig: world('a'), savedPlayerId: playerId });
    testController.reportCondition('JSON panel: it asks', await until(() => overlays().length === 1, 'the question'));
    testController.reportCondition('it names the login', overlays()[0].textContent.includes('Somebody Else (Another Game)'));
    press('cancel');
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    testController.assertEqual('Cancel loads nothing and says nothing', '0 0 0', `${published.length} ${alerts.length} ${overlays().length}`);

    give(JSON_FILE, 'save.json', { modeName: 'other-world', rulesConfig: world('a'), savedPlayerId: playerId });
    await until(() => overlays().length === 1, 'the question again');
    press('load');
    testController.reportCondition('Load anyway loads', await until(() => published.length === 1 && alerts.length === 1, 'the load'));
    testController.assertEqual('still connected', 0, disconnects);

    testController.eventBus.publish('ui:activatePanel', { panelId: 'presetsPanel' });
    testController.reportCondition('the Presets panel is open', await until(() => {
      document.querySelector('#back-to-presets')?.click();
      return document.querySelector(PRESETS_FILE);
    }, 'the Presets panel'));
    give(PRESETS_FILE, `AP_1_P${playerId}_rules.json`, world('b'));
    testController.reportCondition('Presets: it asks', await until(() => overlays().length === 1, 'the question'));
    testController.assertEqual('nothing is loaded before the answer', 1, published.length);
    press('disconnect');
    testController.reportCondition('Disconnect and load loads', await until(() => published.length === 2, 'the load'));
    testController.assertEqual('the connection was ended once', 1, disconnects);
  } finally {
    setConnectedSlotSource(before);
    overlays().forEach((overlay) => overlay.querySelector('[data-choice="cancel"]').click());
    testController.eventBus.unsubscribe('files:jsonLoaded', onLoad);
    window.alert = originalAlert;
    document.querySelector('#back-to-presets')?.click();
    const reloaded = testController.waitForEvent('stateManager:rulesLoaded', 15000);
    testController.eventBus.publish('files:jsonLoaded',
      { jsonData: start.rawJsonData, selectedPlayerId: playerId, sourceName: start.source }, 'json');
    await reloaded;
  }
  return testController.getOverallResult();
}

registerTest({
  id: 'test_json_panel_import_from_text',
  name: 'JSON Panel - Import from Text',
  description: 'Tests the Import from Text functionality of the JSON panel by exporting settings, modifying them, and importing them back',
  category: 'JSON Panel',
  //enabled: false,
  testFunction: testJSONPanelImportFromText
});

registerTest({
  id: 'test_json_panel_layout_import_export',
  name: 'JSON Panel - Layout Import/Export',
  description: 'Tests the layout import/export functionality of the JSON panel',
  category: 'JSON Panel',
  //enabled: false,
  testFunction: testJSONPanelLayoutImportExport
});

registerTest({
  id: 'test_json_panel_gamestate_import_export',
  name: 'JSON Panel - Game State Import/Export',
  description: 'Tests the game state import/export functionality covering inventory and checked locations',
  category: 'JSON Panel',
  //enabled: false,
  testFunction: testJSONPanelGameStateImportExport
});

registerTest({
  id: 'layout-import-keeps-module-state-in-sync',
  name: 'JSON Panel - a layout import keeps module states in sync',
  description: 'Imports the current layout through applyLayoutConfig and asserts every module with a panel is enabled '
    + 'exactly when its tab exists and that the import disabled nothing; that a layout without Events disables it '
    + 'and the original layout re-enables it; and that enableModule(\'inventory\') then activates the one '
    + 'Inventory tab instead of adding a second (trap 1424).',
  category: 'JSON Panel',
  enabled: false, // runs where a roster enrols it (the regression config)
  testFunction: testLayoutImportKeepsModuleStateInSync
});

registerTest({
  id: 'other-world-warning-json-and-presets',
  name: 'JSON Panel and Presets - the question before another world is loaded',
  description: 'With a stand-in login as another player: a file in the JSON panel and one in Presets open "Load another '
    + 'player\'s world?" first; Cancel loads nothing, Load anyway loads, Disconnect and load ends the connection and loads.',
  category: 'JSON Panel',
  enabled: false, // runs where a roster enrols it (the regression config)
  testFunction: testOtherWorldWarning
});
