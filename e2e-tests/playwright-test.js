const { chromium } = require('playwright');

async function runTest() {
  console.log('--- STARTING FRONTEND E2E TEST WITH PLAYWRIGHT ---');
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    
    page.on('dialog', async dialog => {
      console.log(`[Dialog Action] Accepted dialog: ${dialog.message()}`);
      await dialog.accept();
    });

    const APP_URL = 'http://localhost:5173';

    console.log('[1] Navigating to root (should redirect to login)...');
    await page.goto(APP_URL);
    await page.waitForURL('**/login');
    console.log('Successfully redirected to /login');

    console.log('[2] Performing login...');
    await page.fill('input[type="email"]', 'admin@fleetguard.ai');
    await page.fill('input[type="password"]', 'admin123');
    await page.click('button[type="submit"]');

    console.log('[3] Waiting for navigation to dashboard...');
    await page.waitForURL(APP_URL + '/');
    console.log('Login successful. Now at Dashboard.');

    console.log('[4] Navigating to Vehicles page...');
    await page.click('a[href="/vehicles"]');
    await page.waitForURL('**/vehicles');
    
    // Wait for empty state or table
    await page.waitForFunction(() => {
       return document.querySelector('table') || document.body.innerText.includes('No vehicles found');
    });

    console.log('[5] Creating a test vehicle...');
    const testPlate = `TEST-PW-${Date.now().toString().slice(-4)}`;
    await page.click('button:has-text("Enroll New Heavy Vehicle")');
    await page.waitForSelector('h2:has-text("Enroll New Heavy Vehicle")'); 
    
    await page.fill('input[placeholder="e.g. KA-04-AB-1234"]', testPlate);
    await page.fill('input[placeholder="e.g. Volvo FH16 Heavy Haul 750"]', 'Volvo FH16 Special');
    
    await page.click('button:has-text("Confirm Asset Enrollment")');
    await page.waitForSelector('h2:has-text("Enroll New Heavy Vehicle")', { state: 'detached' });
    
    console.log('[6] Waiting for vehicle to appear in the list...');
    await page.waitForSelector(`text=${testPlate}`);
    console.log(`  ✅ Vehicle ${testPlate} successfully created and displayed.`);

    console.log('[7] Testing Navigation to all primary Cockpit modules...');
    
    // Live Cockpit
    await page.click('a[href="/tracking"]');
    await page.waitForURL('**/tracking');
    console.log('  ✅ Live Cockpit loaded.');

    // Risk Intelligence
    await page.click('a[href="/risk"]');
    await page.waitForURL('**/risk');
    console.log('  ✅ Risk Intelligence loaded.');

    // Scenario Simulator
    await page.click('a[href="/simulator"]');
    await page.waitForURL('**/simulator');
    console.log('  ✅ Scenario Simulator loaded.');

    // Trip Logs
    await page.click('a[href="/trips"]');
    await page.waitForURL('**/trips');
    console.log('  ✅ Trip Logs loaded.');

    console.log('[8] Testing Logout...');
    await page.click('button:has-text("Terminate Session")');
    await page.waitForURL('**/login');
    console.log('  ✅ Sign out successful.');

    console.log('[9] Testing protected routes...');
    await page.goto(`${APP_URL}/vehicles`);
    await page.waitForURL('**/login');
    console.log('  ✅ Protected routes correctly enforced.');

    console.log('--- ALL FRONTEND TESTS PASSED SUCCESSFULLY ---');
  } catch (err) {
    console.error('TEST FAILED:', err);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

runTest();
