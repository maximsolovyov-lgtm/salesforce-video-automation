const puppeteer = require('puppeteer-core');
const { PuppeteerScreenRecorder } = require('puppeteer-screen-recorder');

(async () => {
    const browser = await puppeteer.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: 'new',
        args: ['--no-sandbox', '--window-size=1280,800']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });

    const recorder = new PuppeteerScreenRecorder(page, { fps: 15, videoFrame: { width: 1280, height: 800 } });

    const { execSync } = require('child_process');
    const orgInfo = JSON.parse(execSync('sf org display --json --target-org demo-org').toString());
    const accessToken = orgInfo.result.accessToken;
    const instanceUrl = orgInfo.result.instanceUrl;

    async function removeModals() {
        for (let i = 0; i < 3; i++) {
            await page.evaluate(() => {
                document.querySelectorAll('.slds-modal, .slds-backdrop, [role="dialog"], .modal-container, .forceModalContainer').forEach(el => el.remove());
                document.querySelectorAll('iframe[title*="Canvas"], iframe[src*="canvas"]').forEach(el => el.remove());
            });
            await new Promise(r => setTimeout(r, 200));
        }
    }

    // First reset Lead Score back to 3 via API
    console.log('Resetting Lead Score to 3...');
    execSync('sf data update record --sobject Lead --record-id 00QgL00000BNFBuUAP --values "Lead_Score__c=3" --target-org demo-org');

    // Login
    console.log('Login...');
    await page.goto(`${instanceUrl}/secur/frontdoor.jsp?sid=${accessToken}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 5000));

    // Start recording
    await recorder.start('./lead_score_final_v2.mp4');
    console.log('Recording started');

    // === SCENE 1: Open Lead record (5s) ===
    console.log('Scene 1: Open Lead...');
    await page.goto(`${instanceUrl}/lightning/r/Lead/00QgL00000BNFBuUAP/view`, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 5000));
    await removeModals();
    await new Promise(r => setTimeout(r, 3000));

    // === SCENE 2: Click Details tab (5s) ===
    console.log('Scene 2: Details tab...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if((n.tagName==='A'||n.getAttribute('role')==='tab')&&n.textContent.trim()==='Details'){n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 3000));
    await removeModals();
    await new Promise(r => setTimeout(r, 2000));

    // === SCENE 3: Scroll to show Lead Score field (4s) ===
    console.log('Scene 3: Scroll to Lead Score...');
    await page.evaluate(() => window.scrollBy(0, 200));
    await new Promise(r => setTimeout(r, 4000));

    // === SCENE 4: Click Edit Lead Score pencil (5s) ===
    console.log('Scene 4: Edit Lead Score...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if(n.tagName==='BUTTON'&&n.title==='Edit Lead Score'){n.scrollIntoView({block:'center'});n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 5000));

    // === SCENE 5: Open Lead Score dropdown (5s) ===
    console.log('Scene 5: Open dropdown...');
    await page.evaluate(() => {
        function findInShadow(root) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let node;
            while (node = walker.nextNode()) {
                if (node.shadowRoot) { const r = findInShadow(node.shadowRoot); if (r) return r; }
                if (node.tagName === 'BUTTON' && node.getAttribute('role') === 'combobox') {
                    const ariaLabel = node.getAttribute('aria-label') || '';
                    if (ariaLabel.includes('Lead Score')) { node.scrollIntoView({block:'center'}); node.click(); return true; }
                }
            }
            return false;
        }
        return findInShadow(document);
    });
    await new Promise(r => setTimeout(r, 5000));

    // === SCENE 6: Select value 4 (5s) ===
    console.log('Scene 6: Select 4...');
    await page.evaluate(() => {
        function findInShadow(root) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let n;
            while (n = walker.nextNode()) {
                if (n.shadowRoot) { const r = findInShadow(n.shadowRoot); if (r) return r; }
                if (n.getAttribute('data-value') === '4' && n.getAttribute('role') === 'option') { n.click(); return true; }
            }
            return false;
        }
        return findInShadow(document);
    });
    await new Promise(r => setTimeout(r, 5000));

    // === SCENE 7: Click Save (6s) ===
    console.log('Scene 7: Save...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if(n.tagName==='BUTTON'&&n.textContent.trim()==='Save'&&n.offsetParent!==null){n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 4000));
    await removeModals();
    await new Promise(r => setTimeout(r, 4000));

    // Stop recording
    await recorder.stop();
    console.log('Recording saved!');
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
