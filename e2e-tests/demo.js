/** Plays the one-minute demo on Live and checks every step and spoken line. Needs both servers running: npm run test:demo */
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:5173';
const PLATE = process.env.PLATE || 'MH-12-PQ-4510';
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Stand-in for the device's voices, which a test browser does not have.
  await page.addInitScript(() => {
    localStorage.setItem('voiceLang', 'hi');
    window.spoken = [];
    window.SpeechSynthesisUtterance = function (text) { this.text = text; };
    Object.defineProperty(window, 'speechSynthesis', { value: { speaking: false, cancel() {}, getVoices: () => [{ lang: 'hi-IN' }], speak: (u) => window.spoken.push(u.text), addEventListener() {}, removeEventListener() {} } });
  });
  await page.goto(`${URL}/login`);
  await page.click('button:text-is("Admin")');
  await page.click('button[type=submit]');
  await page.waitForURL((u) => !u.pathname.includes('login'));
  await page.waitForTimeout(3000);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/fleet.png` });
  await page.goto(`${URL}/tracking?v=${PLATE}`);
  await page.click('button:text-is("Simulate band"):not([disabled])');
  await page.waitForSelector('section:has(h2:text-is("Wrist band")) >> text=Normal', { timeout: 40000 }); // has learned the usual rate
  console.log('PASS  band learns the usual heart rate');
  await page.click('button:text-is("Demo"):not([disabled])');
  for (const step of ['Getting tired', 'Warned', 'Alarm', 'Recovered']) {
    const li = page.locator('section[aria-label=Demo] li[aria-current=step]', { hasText: step });
    await li.waitFor({ timeout: 40000 });
    console.log('PASS ', (await li.innerText()).replace(/\s+/g, ' '));
    if (step === 'Alarm') {
      await page.waitForSelector('section:has(h2:text-is("Wrist band")):has-text("Slow and still"):has-text("Vibrating")', { timeout: 15000 });
      console.log('PASS  band agrees and vibrates');
    }
    if (process.env.SHOTS && step === 'Alarm') { await page.waitForTimeout(2500); await page.screenshot({ path: `${process.env.SHOTS}/demo-alarm.png` }); await page.locator('h2:text-is("Wrist band")').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/band.png` }); }
  }
  const spoken = await page.evaluate(() => window.spoken);
  const ok = spoken.length === 2 && spoken[0].includes('आराम') && spoken[1].includes('खतरा');
  console.log(ok ? 'PASS ' : 'FAIL ', 'spoken in Hindi', spoken);
  await browser.close();
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('FAIL ', e.message); process.exit(1); });
