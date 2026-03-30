const puppeteer = require('puppeteer-core');

(async () => {
    const browser = await puppeteer.launch({
        executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        headless: 'new',
        args: ['--no-sandbox', '--window-size=1280,800']
    });

    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });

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

    // Login
    console.log('Login...');
    await page.goto(`${instanceUrl}/secur/frontdoor.jsp?sid=${accessToken}`, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 5000));

    // Step 1: Open Lead
    console.log('Step 1: Open Lead...');
    await page.goto(`${instanceUrl}/lightning/r/Lead/00QgL00000BNFBuUAP/view`, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 7000));
    await removeModals();
    await new Promise(r => setTimeout(r, 1000));
    await page.screenshot({ path: 'step1_ok.png' });

    // Step 2: Click Details
    console.log('Step 2: Details tab...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if((n.tagName==='A'||n.getAttribute('role')==='tab')&&n.textContent.trim()==='Details'){n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 4000));
    await removeModals();
    await page.screenshot({ path: 'step2_ok.png' });

    // Step 3: Scroll to Lead Score
    console.log('Step 3: Scroll...');
    await page.evaluate(() => window.scrollBy(0, 200));
    await new Promise(r => setTimeout(r, 1500));
    await removeModals();
    await page.screenshot({ path: 'step3_ok.png' });

    // Step 4: Click Edit Lead Score pencil
    console.log('Step 4: Edit Lead Score...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if(n.tagName==='BUTTON'&&n.title==='Edit Lead Score'){n.scrollIntoView({block:'center'});n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 3000));
    await removeModals();
    await page.screenshot({ path: 'step4_ok.png' });

    // Step 5: Click the Lead Score combobox specifically
    // The edit mode opens an inline edit. We need to find the picklist for Lead Score.
    // Strategy: find the element with label "Lead Score" and then find the SELECT or combobox within it
    console.log('Step 5: Click Lead Score picklist...');

    const comboResult = await page.evaluate(() => {
        function findInShadow(root) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let node;
            while (node = walker.nextNode()) {
                if (node.shadowRoot) { const r = findInShadow(node.shadowRoot); if (r) return r; }

                // Strategy: find a label with "Lead Score" text, then find sibling/child combobox
                if (node.tagName === 'LABEL' && node.textContent.trim() === 'Lead Score') {
                    // Get the parent form element
                    let parent = node.parentElement;
                    for (let i = 0; i < 5; i++) {
                        if (!parent) break;
                        const combo = parent.querySelector('button[role="combobox"]');
                        if (combo) {
                            combo.scrollIntoView({ block: 'center' });
                            combo.click();
                            return 'found_via_label';
                        }
                        const select = parent.querySelector('select');
                        if (select) {
                            select.scrollIntoView({ block: 'center' });
                            select.focus();
                            select.click();
                            return 'found_select';
                        }
                        parent = parent.parentElement;
                    }
                }

                // Also look for combobox with aria-label containing Lead Score
                if (node.tagName === 'BUTTON' && node.getAttribute('role') === 'combobox') {
                    const ariaLabel = node.getAttribute('aria-label') || '';
                    if (ariaLabel.includes('Lead Score')) {
                        node.scrollIntoView({ block: 'center' });
                        node.click();
                        return 'found_via_aria: ' + ariaLabel;
                    }
                }
            }
            return null;
        }
        return findInShadow(document);
    });
    console.log('Combobox result:', comboResult);

    if (!comboResult) {
        // The inline edit might use a different structure. Let's look for the picklist
        // by finding all comboboxes and checking which one has Lead Score values (1-5)
        console.log('Trying alternative: find Lead Score select by its options...');
        const altResult = await page.evaluate(() => {
            // In full-page edit mode, picklists are <select> elements
            const selects = document.querySelectorAll('select');
            for (const sel of selects) {
                const options = Array.from(sel.options).map(o => o.value);
                // Lead Score has values 1,2,3,4,5
                if (options.includes('1') && options.includes('2') && options.includes('5') && options.length <= 7) {
                    sel.scrollIntoView({ block: 'center' });
                    // Change value directly
                    sel.value = '4';
                    sel.dispatchEvent(new Event('change', { bubbles: true }));
                    return 'select_changed_to_4';
                }
            }

            // Try comboboxes in shadow DOM
            function findInShadow(root) {
                const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
                let n;
                while (n = walker.nextNode()) {
                    if (n.shadowRoot) { const r = findInShadow(n.shadowRoot); if (r) return r; }
                    // Look for lightning-picklist specifically
                    if (n.tagName === 'LIGHTNING-PICKLIST' || n.tagName === 'LIGHTNING-COMBOBOX') {
                        const label = n.getAttribute('label') || n.getAttribute('field-label') || '';
                        if (label.includes('Lead Score') || label.includes('Lead_Score')) {
                            const btn = n.querySelector('button[role="combobox"]') || n.shadowRoot?.querySelector('button[role="combobox"]');
                            if (btn) {
                                btn.scrollIntoView({ block: 'center' });
                                btn.click();
                                return 'lightning_picklist_clicked';
                            }
                        }
                    }
                }
                return null;
            }
            return findInShadow(document);
        });
        console.log('Alt result:', altResult);
    }

    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: 'step5_ok.png' });

    // Step 6: Select value "4" from the dropdown
    console.log('Step 6: Select value 4...');
    const selectResult = await page.evaluate(() => {
        function findInShadow(root) {
            const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
            let n;
            while (n = walker.nextNode()) {
                if (n.shadowRoot) { const r = findInShadow(n.shadowRoot); if (r) return r; }
                // Check for option with data-value="4"
                if (n.getAttribute('data-value') === '4' && (n.getAttribute('role') === 'option' || n.tagName === 'LIGHTNING-BASE-COMBOBOX-ITEM')) {
                    n.click();
                    return 'clicked_option_4';
                }
                // Check for li with role option containing text "4"
                if (n.getAttribute('role') === 'option' && n.textContent.trim() === '4') {
                    n.click();
                    return 'clicked_text_4';
                }
            }
            return null;
        }
        return findInShadow(document);
    });
    console.log('Select result:', selectResult);

    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: 'step6_ok.png' });

    // Step 7: Save
    console.log('Step 7: Save...');
    await page.evaluate(() => {
        function f(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT); let n; while(n=w.nextNode()) { if(n.shadowRoot && f(n.shadowRoot)) return true; if(n.tagName==='BUTTON'&&n.textContent.trim()==='Save'&&n.offsetParent!==null){n.click();return true;} } return false; }
        return f(document);
    });
    await new Promise(r => setTimeout(r, 5000));
    await removeModals();
    await page.screenshot({ path: 'step7_ok.png' });

    console.log('ALL DONE');
    await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
