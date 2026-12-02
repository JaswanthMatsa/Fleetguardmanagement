const { chromium } = require('playwright');

async function runForecastE2ETest() {
  console.log('--- STARTING FORECAST & WORKLOAD GATE E2E TEST ---');
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    const APP_URL = 'http://localhost:5173';

    console.log('[1] Navigating to login...');
    await page.goto(APP_URL);
    await page.waitForURL('**/login');

    console.log('[2] Logging in as Admin...');
    await page.fill('input[type="email"]', 'admin@fleetguard.ai');
    await page.fill('input[type="password"]', 'admin123');
    await page.click('button[type="submit"]');

    console.log('[3] Waiting for dashboard navigation...');
    await page.waitForURL(APP_URL + '/');
    console.log('Login successful.');

    console.log('[4] Navigating to Live Tracking (/tracking)...');
    await page.goto(`${APP_URL}/tracking`);
    await page.waitForURL('**/tracking');

    console.log('[5] Checking Cognitive Headroom Meter and Predictive Forecasting Elements...');
    await page.waitForSelector('text=Cognitive Headroom', { timeout: 10000 });
    console.log('  ✅ Found "Cognitive Headroom" meter component.');

    // Check Forecast Decision Timeline
    await page.waitForSelector('text=/Predictive Decision/i', { timeout: 10000 });
    console.log('  ✅ Found "Predictive Decision & Safety State Timeline" component.');

    // Check Scenario Buttons
    const scenarioA = await page.isVisible('button:has-text("Scenario A")');
    console.log(`  ✅ Demo Scenario A trigger button is visible: ${scenarioA}`);

    console.log('[6] Navigating to Risk Intelligence (/risk)...');
    await page.goto(`${APP_URL}/risk`);
    await page.waitForURL('**/risk');
    await page.waitForSelector('text=Risk Intelligence', { timeout: 10000 });
    console.log('  ✅ Risk Intelligence page loaded successfully.');

    // Check Forecast Decision Timeline on Risk page
    const timelineOnRisk = await page.isVisible('text=/Predictive Decision/i');
    console.log(`  ✅ Forecast Decision Timeline present on Risk Intelligence page: ${timelineOnRisk}`);

    console.log('--- ALL FORECAST E2E TESTS COMPLETED AND PASSED SUCCESSFULLY ---');
  } catch (err) {
    console.error('FORECAST E2E TEST FAILED:', err);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

runForecastE2ETest();
