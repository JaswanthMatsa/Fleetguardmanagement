const puppeteer = require('puppeteer');

async function runTest() {
  console.log('--- STARTING FRONTEND E2E TEST ---');
  let browser;
  try {
    browser = await puppeteer.launch({ headless: 'new', args: ['--no-sandbox', '--disable-setuid-sandbox'] });
    const page = await browser.newPage();
    
    // Automatically accept any dialogs (like the delete confirmation)
    page.on('dialog', async dialog => {
      console.log(`[Dialog Action] Accepted dialog: ${dialog.message()}`);
      await dialog.accept();
    });

    const APP_URL = 'http://localhost:5173';

    console.log('[1] Navigating to root (should redirect to login)...');
    await page.goto(APP_URL, { waitUntil: 'networkidle2' });
    
    console.log('[2] Checking for redirect to /login...');
    if (!page.url().includes('/login')) {
      throw new Error(`Expected redirect to /login, but URL is ${page.url()}`);
    }
    console.log('Successfully redirected to /login');

    console.log('[3] Performing login...');
    await page.waitForSelector('input[type="email"]');
    await page.type('input[type="email"]', 'admin@fleetguard.ai');
    await page.type('input[type="password"]', 'admin123');
    await page.click('button[type="submit"]');

    console.log('[4] Waiting for navigation to dashboard...');
    await page.waitForNavigation({ waitUntil: 'networkidle2' });
    
    if (page.url().includes('/login')) {
      throw new Error('Failed to login. Still on login page.');
    }
    console.log('Login successful. Now at Dashboard.');

    console.log('[5] Navigating to Vehicles page...');
    // Find the link that contains "Vehicles" and click it
    await page.evaluate(() => {
      const links = Array.from(document.querySelectorAll('a'));
      const vehicleLink = links.find(a => a.textContent.includes('Vehicles'));
      if (vehicleLink) vehicleLink.click();
    });
    
    await page.waitForSelector('table', { timeout: 10000 }).catch(() => {
      console.log('Table not found, waiting for "No vehicles found" or empty state...');
    });

    console.log('[6] Creating a test vehicle...');
    // Click Add Vehicle button
    const addButton = await page.evaluateHandle(() => {
      return Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Add Vehicle'));
    });
    if (addButton) await addButton.click();
    
    await page.waitForSelector('input[value="INACTIVE"]', { timeout: 10000 }).catch(e=>e); // Wait for modal to open
    // We can just wait for text 'Add Vehicle' in the modal
    await new Promise(r => setTimeout(r, 1000)); 

    // Fill form (Assuming order of inputs based on React code: 0: Plate, 1: Make, 2: Model, 3: Year)
    const inputs = await page.$$('input');
    await inputs[0].type('TEST-E2E-999'); // Plate
    await inputs[1].type('Honda'); // Manufacturer
    await inputs[2].type('Civic'); // Model
    await inputs[3].click({ clickCount: 3 }); 
    await inputs[3].type('2024'); // Year
    
    // Select Status
    await page.select('select', 'ACTIVE');
    
    // Click Save
    const saveButton = await page.evaluateHandle(() => {
      return Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save'));
    });
    await saveButton.click();
    
    console.log('[7] Waiting for vehicle to appear in the list...');
    await new Promise(r => setTimeout(r, 2000)); // wait for api to refresh
    let html = await page.content();
    if (!html.includes('TEST-E2E-999')) throw new Error('Vehicle was not created or not displayed!');
    console.log('Vehicle successfully created and displayed.');

    console.log('[8] Refreshing browser to check persistence...');
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 2000)); 
    html = await page.content();
    if (!html.includes('TEST-E2E-999')) throw new Error('Vehicle did not persist after refresh!');
    console.log('Vehicle persisted successfully after refresh.');

    console.log('[9] Editing the test vehicle...');
    // Click the edit button for TEST-E2E-999
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr'));
      const targetRow = rows.find(r => r.textContent.includes('TEST-E2E-999'));
      if (targetRow) {
        const buttons = targetRow.querySelectorAll('button');
        if(buttons.length > 0) buttons[0].click(); // First button is Edit
      }
    });
    
    await new Promise(r => setTimeout(r, 1000));
    const editInputs = await page.$$('input');
    await editInputs[3].click({ clickCount: 3 }); 
    await editInputs[3].type('2025'); // Change Year
    
    const saveEditButton = await page.evaluateHandle(() => {
      return Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Save'));
    });
    await saveEditButton.click();
    
    await new Promise(r => setTimeout(r, 2000)); 
    console.log('[10] Refreshing browser to verify edit persistence...');
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 2000)); 
    html = await page.content();
    // Assuming the year column displays '2025' in the same row
    if (!html.includes('2025')) throw new Error('Vehicle edit did not persist!');
    console.log('Vehicle edit persisted successfully.');

    console.log('[11] Deleting the test vehicle...');
    await page.evaluate(() => {
      const rows = Array.from(document.querySelectorAll('tr'));
      const targetRow = rows.find(r => r.textContent.includes('TEST-E2E-999'));
      if (targetRow) {
        const buttons = targetRow.querySelectorAll('button');
        if(buttons.length > 1) buttons[1].click(); // Second button is Delete
      }
    });
    
    await new Promise(r => setTimeout(r, 2000)); 
    html = await page.content();
    if (html.includes('TEST-E2E-999')) throw new Error('Vehicle was not deleted from UI!');
    console.log('Vehicle deleted from UI.');

    console.log('[12] Refreshing browser to verify deletion persistence...');
    await page.reload({ waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 2000)); 
    html = await page.content();
    if (html.includes('TEST-E2E-999')) throw new Error('Deleted vehicle reappeared after refresh!');
    console.log('Vehicle deletion persisted successfully.');

    console.log('[13] Testing Logout...');
    const signOutButton = await page.evaluateHandle(() => {
      return Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Sign Out'));
    });
    if(signOutButton) await signOutButton.click();
    
    await new Promise(r => setTimeout(r, 1500));
    if (!page.url().includes('/login')) throw new Error('Sign out did not redirect to login!');
    console.log('Sign out successful.');

    console.log('[14] Testing protected routes (accessing /vehicles while logged out)...');
    await page.goto(`${APP_URL}/vehicles`, { waitUntil: 'networkidle2' });
    await new Promise(r => setTimeout(r, 1000));
    if (!page.url().includes('/login')) throw new Error('Protected route was accessed without token!');
    console.log('Protected routes correctly enforced.');

    console.log('--- ALL FRONTEND TESTS PASSED SUCCESSFULLY ---');
  } catch (err) {
    console.error('TEST FAILED:', err);
  } finally {
    if (browser) await browser.close();
  }
}

runTest();
