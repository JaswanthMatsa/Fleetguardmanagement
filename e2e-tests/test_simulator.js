const { chromium } = require('playwright');

async function runTest() {
  console.log('--- STARTING MILESTONE 4 E2E TEST ---');
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    
    // Log errors
    page.on('console', msg => console.log('PAGE LOG:', msg.text()));

    const APP_URL = 'http://localhost:5173';

    console.log('[1] Logging in...');
    await page.goto(APP_URL + '/login');
    await page.fill('input[type="email"]', 'admin@fleetguard.ai');
    await page.fill('input[type="password"]', 'admin123');
    await page.click('button[type="submit"]');

    await page.waitForURL(APP_URL + '/');
    console.log('Login successful.');

    console.log('[2] Creating a vehicle to simulate...');
    await page.click('text="Vehicles"');
    await page.waitForURL('**/vehicles');
    
    // Check if any exist, if not create one
    const empty = await page.isVisible('text="No vehicles found"');
    if (empty) {
      await page.click('button:has-text("Add Vehicle")');
      await page.waitForSelector('text="Add Vehicle"'); 
      await page.fill('label:has-text("Vehicle Number") + input', 'TEST-SIM-001');
      const inputs = await page.$$('input');
      await inputs[1].fill('Volvo');
      await inputs[2].fill('FH16');
      await inputs[3].fill('2024');
      await page.selectOption('select', 'ACTIVE');
      await page.click('button:has-text("Save")');
      await page.waitForSelector('text=TEST-SIM-001');
    }

    console.log('[3] Navigating to Live Tracking...');
    await page.click('text="Live Tracking"');
    await page.waitForURL('**/tracking');
    
    console.log('[3] Checking UI State (Offline)...');
    // Ensure the start button is visible
    await page.waitForSelector('button:has-text("Start")');
    console.log('Start button is ready.');

    console.log('[4] Starting Simulator...');
    await page.click('button:has-text("Start")');
    
    // Wait for the "Connected" indicator to show
    await page.waitForSelector('text="Connected to Telemetry Stream"');
    console.log('WebSocket connected successfully!');
    
    console.log('[5] Verifying telemetry updates...');
    // We should see Speed values updating. Wait for "Speed: " followed by a number
    await page.waitForFunction(() => {
      return document.body.innerText.includes('km/h') && !document.body.innerText.includes('Waiting for telemetry...');
    }, { timeout: 10000 });
    console.log('Telemetry is being actively received and displayed in the sidebar.');
    
    console.log('[6] Verifying Leaflet map markers...');
    // Wait for Leaflet marker panes to populate
    await page.waitForSelector('.leaflet-marker-icon', { timeout: 10000 });
    const markersCount = await page.locator('.leaflet-marker-icon').count();
    console.log(`Found ${markersCount} vehicle markers on the map!`);
    
    if (markersCount === 0) throw new Error('No map markers rendered!');

    // Run ADAS Drowsiness trigger
    console.log('[7] Triggering ADAS Drowsiness Event...');
    const { execSync } = require('child_process');
    execSync('python trigger_drowsiness.py', { 
      cwd: 'C:\\Users\\heman\\OneDrive\\Documents\\Fleet management\\temp_adas_inspection' 
    });
    
    // Wait for the UI alert
    console.log('[8] Verifying UI alert...');
    await page.waitForSelector('text=CRITICAL: Drowsiness detected');
    console.log('UI alert appeared successfully!');

    console.log('[9] Stopping Simulator...');
    await page.click('button:has-text("Stop")');
    await page.waitForTimeout(1000);

    console.log('--- ALL SIMULATOR AND ADAS TESTS PASSED SUCCESSFULLY ---');
  } catch (err) {
    console.error('TEST FAILED:', err);
  } finally {
    if (browser) await browser.close();
  }
}

runTest();
