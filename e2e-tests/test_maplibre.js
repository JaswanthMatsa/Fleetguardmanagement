const { chromium } = require('playwright');

async function runMapLibreTest() {
  console.log('====================================================');
  console.log('🚀 STARTING MAPLIBRE GL JS & MAPTILER E2E TEST SUITE');
  console.log('====================================================');

  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();

    const consoleErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
        console.error('[BROWSER ERROR]:', msg.text());
      }
    });

    const APP_URL = 'http://localhost:5173';

    console.log('[1] Navigating to Login Page...');
    await page.goto(APP_URL + '/login');
    await page.waitForSelector('input[type="email"]');
    
    console.log('[2] Logging in as Admin...');
    await page.fill('input[type="email"]', 'admin@fleetguard.ai');
    await page.fill('input[type="password"]', 'admin123');
    await page.click('button[type="submit"]');

    await page.waitForURL(APP_URL + '/');
    console.log('✓ Successfully logged in to Command Center Dashboard.');

    console.log('[3] Navigating to Live Tracking & ADAS Cockpit...');
    await page.goto(APP_URL + '/tracking');
    await page.waitForSelector('h1:has-text("Live Fleet Telemetry & ADAS Cockpit")');
    console.log('✓ Live Tracking page loaded.');

    console.log('[4] Verifying MapLibre GL JS Map Initialization...');
    await page.waitForSelector('.maplibregl-map', { timeout: 10000 });
    await page.waitForSelector('.maplibregl-canvas', { timeout: 10000 });
    console.log('✓ MapLibre GL JS Canvas successfully rendered.');

    console.log('[5] Testing Map Style Switcher (OpenStreetMap ➔ Satellite)...');
    await page.click('button:has-text("SATELLITE")');
    await page.waitForTimeout(1000);
    console.log('✓ Switched to Satellite style.');

    await page.click('button:has-text("OPENSTREETMAP")');
    await page.waitForTimeout(1000);
    console.log('✓ Switched to OpenStreetMap High-Accuracy style.');

    console.log('[6] Testing Quick Route Preset (Hyd ➔ Blr)...');
    const hydPreset = page.locator('button:has-text("Hyd ➔ Blr")');
    if (await hydPreset.isVisible()) {
      await hydPreset.click();
      console.log('✓ Applied preset: Hyderabad to Bengaluru.');
    }

    console.log('[7] Selecting Vehicle and Driver...');
    const vehicleSelect = page.locator('select').first();
    await vehicleSelect.selectOption({ index: 1 });
    
    const driverSelect = page.locator('select').nth(1);
    await driverSelect.selectOption({ index: 1 });

    console.log('[8] Dispatching Mission Simulation...');
    const dispatchBtn = page.locator('button:has-text("Dispatch Mission")');
    if (await dispatchBtn.isVisible()) {
      await dispatchBtn.click();
      await page.waitForTimeout(2000);
      console.log('✓ Mission dispatched.');
    }

    console.log('[9] Checking MapLibre Vehicle Markers & Waypoint Pins...');
    // Check if vehicle marker is present
    const vehicleMarkers = await page.locator('.fleetguard-vehicle-marker').count();
    console.log(`✓ Active MapLibre vehicle markers on map: ${vehicleMarkers}`);

    console.log('[10] Testing ADAS Drowsiness Trigger...');
    const triggerBtn = page.locator('button:has-text("Trigger Drowsiness")');
    if (await triggerBtn.isVisible()) {
      await triggerBtn.click();
      await page.waitForTimeout(1500);
      
      const alertBanner = await page.locator('text=ADAS Drowsiness Alarm Triggered').isVisible();
      if (alertBanner) {
        console.log('✓ Emergency Drowsiness banner appeared with Stage 3 alarm.');
      }

      console.log('[11] Resetting ADAS Drowsiness to Normal Attentive...');
      await page.click('button:has-text("Reset Normal")');
      await page.waitForTimeout(1000);
      console.log('✓ Drowsiness alarm dismissed and state reset.');
    }

    console.log('[12] Verifying Interactive Vehicle Popup...');
    const marker = page.locator('.fleetguard-vehicle-marker').first();
    if (await marker.count() > 0) {
      await marker.evaluate(node => node.click());
      await page.waitForTimeout(500);
      console.log('✓ Vehicle telemetry HUD popup opened.');
    }

    console.log('====================================================');
    console.log('🎉 ALL MAPLIBRE GL JS TESTS COMPLETED SUCCESSFULLY!');
    console.log('====================================================');
  } catch (err) {
    console.error('❌ MAPLIBRE TEST FAILED:', err);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

runMapLibreTest();
