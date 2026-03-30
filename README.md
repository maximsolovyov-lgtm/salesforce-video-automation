# Salesforce Video Automation

Automated Salesforce screen recording with AI voice narration, subtitles, popup removal, and Cloudflare deployment.

Built with **Claude Code** — a complete toolkit for creating professional Salesforce demo videos via CLI.

---

## Table of Contents

- [Overview](#overview)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Step-by-Step Guide](#step-by-step-guide)
  - [1. Salesforce Authentication](#1-salesforce-authentication)
  - [2. Removing Popups (Canvas Apps)](#2-removing-popups-canvas-apps)
  - [3. Screenshot Verification Pipeline](#3-screenshot-verification-pipeline)
  - [4. Screen Recording](#4-screen-recording)
  - [5. AI Voice Narration (ElevenLabs)](#5-ai-voice-narration-elevenlabs)
  - [6. Subtitles](#6-subtitles)
  - [7. Video Assembly (FFmpeg)](#7-video-assembly-ffmpeg)
  - [8. Deployment to Cloudflare Pages](#8-deployment-to-cloudflare-pages)
- [Salesforce Lightning Automation Tips](#salesforce-lightning-automation-tips)
- [Troubleshooting](#troubleshooting)
- [Project Structure](#project-structure)

---

## Overview

This project automates the entire workflow of creating Salesforce demo videos:

1. **Authenticate** to Salesforce org via SF CLI
2. **Remove popups** (Canvas apps like Q_Demo_Tracker) from utility bars
3. **Record screen** using Puppeteer with headless Chrome
4. **Verify each step** via screenshots before recording (computer vision approach)
5. **Generate AI voice** narration using ElevenLabs API
6. **Add subtitles** (SRT format burned into video)
7. **Assemble final video** with FFmpeg (video + audio + subtitles)
8. **Deploy** to Cloudflare Pages with HTML player

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌─────────────┐
│ SF CLI Auth  │────▶│  Puppeteer   │────▶│ Screenshots │
│ (SOAP/Web)   │     │ (Chrome)     │     │ (Verify)    │
└─────────────┘     └──────────────┘     └──────┬──────┘
                           │                      │
                           ▼                      ▼ OK?
                    ┌──────────────┐     ┌─────────────┐
                    │  Screen      │     │  Record     │
                    │  Recording   │◀────│  Final Video│
                    └──────┬───────┘     └─────────────┘
                           │
         ┌─────────────────┼─────────────────┐
         ▼                 ▼                 ▼
  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐
  │ ElevenLabs  │  │ Subtitles   │  │   FFmpeg    │
  │ (Voice AI)  │  │ (.srt)      │  │ (Combine)   │
  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘
         └────────────────┼────────────────┘
                          ▼
                   ┌─────────────┐
                   │  Cloudflare │
                   │  Pages      │
                   └─────────────┘
```

## Prerequisites

```bash
# Node.js (v18+)
node --version

# Salesforce CLI
npm install -g @salesforce/cli
sf --version

# Google Chrome (for Puppeteer)
# Must be installed at: C:\Program Files\Google\Chrome\Application\chrome.exe

# FFmpeg (via npm, no system install needed)
npm install ffmpeg-static
```

## Setup

```bash
git clone https://github.com/maximsolovyov-lgtm/salesforce-video-automation.git
cd salesforce-video-automation
npm install
```

### Environment Variables

```bash
# Salesforce (authenticate via web flow first)
sf org login web --alias my-org --set-default

# ElevenLabs API Key (for voice narration)
export ELEVENLABS_API_KEY=sk_your_key_here

# Cloudflare (for deployment)
export CLOUDFLARE_API_TOKEN=your_token_here
export CLOUDFLARE_ACCOUNT_ID=your_account_id
```

---

## Step-by-Step Guide

### 1. Salesforce Authentication

```bash
# Web flow (opens browser)
sf org login web --alias demo-org --set-default --instance-url https://login.salesforce.com

# Verify connection
sf org display --json --target-org demo-org
```

**For headless/CI environments**, use the frontdoor.jsp approach in Puppeteer:

```javascript
const orgInfo = JSON.parse(execSync('sf org display --json --target-org demo-org').toString());
const accessToken = orgInfo.result.accessToken;
const instanceUrl = orgInfo.result.instanceUrl;

// Login via frontdoor (no credentials in code)
await page.goto(`${instanceUrl}/secur/frontdoor.jsp?sid=${accessToken}`, {
    waitUntil: 'networkidle2', timeout: 60000
});
```

### 2. Removing Popups (Canvas Apps)

**Problem**: SDO orgs have Canvas apps (like `Q_Demo_Tracker_Prod`) in utility bars that show session-expired popups.

**Solution A — Remove from Salesforce metadata (permanent)**:

```bash
# 1. Find which utility bars contain the tracker
sf project retrieve start --metadata "FlexiPage:Salesforce_Maps_UtilityBar" --target-org demo-org
sf project retrieve start --metadata "FlexiPage:SDO_Sales_App_UtilityBar" --target-org demo-org

# 2. Search for the Canvas component
grep -r "Q_Demo_Tracker" force-app/main/default/flexipages/

# 3. Remove the <itemInstances> block containing:
#    <componentName>qbranch:Q_Demo_Tracker</componentName>
# from each utility bar flexipage XML

# 4. Deploy
sf project deploy start --source-dir force-app/main/default/flexipages/ --target-org demo-org
```

**Solution B — Remove at runtime in Puppeteer (temporary)**:

```javascript
async function removeModals() {
    for (let i = 0; i < 3; i++) {
        await page.evaluate(() => {
            // Remove all modal/backdrop elements
            document.querySelectorAll(
                '.slds-modal, .slds-backdrop, [role="dialog"], ' +
                '.modal-container, .forceModalContainer'
            ).forEach(el => el.remove());
            // Remove Canvas iframes that trigger popups
            document.querySelectorAll(
                'iframe[title*="Canvas"], iframe[src*="canvas"]'
            ).forEach(el => el.remove());
        });
        await new Promise(r => setTimeout(r, 200));
    }
}
```

**IMPORTANT**: Always call `removeModals()` after every navigation and before every screenshot. Canvas popups can reappear after page transitions.

### 3. Screenshot Verification Pipeline

**Never record a video without verifying each step first.** The pipeline:

```
Step 1: Take screenshot → Verify (no popups, correct page)
Step 2: Take screenshot → Verify (correct tab active)
Step 3: Take screenshot → Verify (target field visible)
Step 4: Take screenshot → Verify (edit mode, correct field)
Step 5: Take screenshot → Verify (dropdown shows correct values)
Step 6: Take screenshot → Verify (new value selected)
Step 7: Take screenshot → Verify (saved, new value displayed)
```

**Key verification checks**:

1. **No popups/modals** overlaying the screen
2. **Correct tab** is active (Details, not Activity)
3. **Target field** is visible and has expected value
4. **Correct dropdown** opened (not Salutation instead of Lead Score!)
5. **Save successful** — field shows new value in view mode

### 4. Screen Recording

```javascript
const { PuppeteerScreenRecorder } = require('puppeteer-screen-recorder');

const recorder = new PuppeteerScreenRecorder(page, {
    fps: 15,
    videoFrame: { width: 1280, height: 800 }
});

await recorder.start('./recording.mp4');
// ... perform actions with pauses between steps ...
await recorder.stop();
```

**Timing guide for natural-looking demos**:

| Action | Pause after |
|--------|-------------|
| Page navigation | 5-7 seconds |
| Tab click | 3-4 seconds |
| Scroll | 2-3 seconds |
| Edit button click | 3 seconds |
| Dropdown open | 3 seconds |
| Value selection | 3 seconds |
| Save | 5 seconds |

### 5. AI Voice Narration (ElevenLabs)

```javascript
const https = require('https');

function generateVoice(text, outputPath) {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            text: text,
            model_id: 'eleven_monolingual_v1',
            voice_settings: {
                stability: 0.65,
                similarity_boost: 0.75,
                style: 0.3,
                use_speaker_boost: true
            }
        });

        // Voice: "Daniel" (confident male) = onwK4e9ZLuTAKqWW03F9
        // Voice: "Rachel" (female)         = 21m00Tcm4TlvDq8ikWAM
        const voiceId = 'onwK4e9ZLuTAKqWW03F9';

        const options = {
            hostname: 'api.elevenlabs.io',
            path: `/v1/text-to-speech/${voiceId}`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'xi-api-key': process.env.ELEVENLABS_API_KEY,
                'Accept': 'audio/mpeg'
            }
        };

        const req = https.request(options, (res) => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                fs.writeFileSync(outputPath, Buffer.concat(chunks));
                resolve();
            });
        });

        req.write(body);
        req.end();
    });
}
```

**Tips**:
- Write narration text **after** recording the video so durations match
- Check audio duration vs video duration — use `--shortest` flag in FFmpeg
- `stability: 0.65` gives confident but natural tone
- `style: 0.3` adds slight expressiveness without being dramatic

### 6. Subtitles

Create an `.srt` file with timestamps matching your video:

```srt
1
00:00:01,000 --> 00:00:05,000
The Lead Score field is a critical component
of any modern sales process.

2
00:00:05,000 --> 00:00:09,500
It allows sales teams to quickly prioritize leads
on a scale from one to five.
```

**Rules**:
- Max 2 lines per subtitle
- Max ~40 characters per line
- 3-5 seconds per subtitle block
- Match timing to narration, not just video actions

### 7. Video Assembly (FFmpeg)

```bash
FFMPEG=$(node -e "console.log(require('ffmpeg-static'))")

# Combine video + audio + burned-in subtitles
"$FFMPEG" -y \
  -i recording.mp4 \
  -i narration.mp3 \
  -vf "subtitles=subtitles.srt:force_style='FontName=Arial,FontSize=20,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1,MarginV=30,Bold=1'" \
  -c:v libx264 -preset fast -crf 23 \
  -c:a aac -b:a 128k \
  -shortest -movflags +faststart \
  final_video.mp4
```

**FFmpeg flags explained**:

| Flag | Purpose |
|------|---------|
| `-shortest` | End when shortest stream ends (audio or video) |
| `-movflags +faststart` | Move metadata to start for web streaming |
| `-crf 23` | Quality (lower = better, 18-28 range) |
| `force_style` | Subtitle styling (white text, black outline) |
| `MarginV=30` | Distance from bottom edge |

### 8. Deployment to Cloudflare Pages

```bash
# Create project (one time)
curl -X POST "https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/pages/projects" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"my-demo","production_branch":"main"}'

# Deploy
npx wrangler pages deploy ./dist --project-name my-demo --branch main
```

**Required Cloudflare API Token permissions**:
- Account — Cloudflare Pages: Edit
- Account — Account Settings: Read
- Zone — Zone: Read

---

## Salesforce Lightning Automation Tips

### Clicking elements in Shadow DOM

Lightning Web Components use Shadow DOM. Standard `querySelector` won't find nested elements:

```javascript
// This WON'T work:
await page.click('button[title="Edit Lead Score"]');

// This WILL work — traverse Shadow DOM:
await page.evaluate(() => {
    function findInShadow(root, selector, text) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node;
        while (node = walker.nextNode()) {
            if (node.shadowRoot) {
                const r = findInShadow(node.shadowRoot, selector, text);
                if (r) return r;
            }
            if (node.tagName === 'BUTTON' && node.title === text) {
                node.click();
                return true;
            }
        }
        return false;
    }
    return findInShadow(document, 'BUTTON', 'Edit Lead Score');
});
```

### Clicking the correct picklist

**Problem**: Multiple comboboxes exist in edit mode. Clicking the first one opens Salutation instead of Lead Score.

**Solution**: Find the combobox by its `aria-label`:

```javascript
await page.evaluate(() => {
    function findInShadow(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node;
        while (node = walker.nextNode()) {
            if (node.shadowRoot) { const r = findInShadow(node.shadowRoot); if (r) return r; }
            if (node.tagName === 'BUTTON' &&
                node.getAttribute('role') === 'combobox' &&
                (node.getAttribute('aria-label') || '').includes('Lead Score')) {
                node.scrollIntoView({ block: 'center' });
                node.click();
                return true;
            }
        }
        return false;
    }
    return findInShadow(document);
});
```

### Clicking the Details tab

```javascript
await page.evaluate(() => {
    function findAndClick(root, text) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let node;
        while (node = walker.nextNode()) {
            if (node.shadowRoot) { if (findAndClick(node.shadowRoot, text)) return true; }
            if ((node.tagName === 'A' || node.getAttribute('role') === 'tab')
                && node.textContent.trim() === text) {
                node.click();
                return true;
            }
        }
        return false;
    }
    return findAndClick(document, 'Details');
});
```

### Selecting a picklist value

```javascript
// After opening the dropdown, select by data-value:
await page.evaluate((value) => {
    function findInShadow(root) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
        let n;
        while (n = walker.nextNode()) {
            if (n.shadowRoot) { const r = findInShadow(n.shadowRoot); if (r) return r; }
            if (n.getAttribute('data-value') === value && n.getAttribute('role') === 'option') {
                n.click();
                return true;
            }
        }
        return false;
    }
    return findInShadow(document);
}, '4');
```

### Adding a custom field to the correct Page Layout

SDO orgs have **multiple record types** with different layouts:

```bash
# Check record types
sf data query --query "SELECT Name, DeveloperName FROM RecordType WHERE SObjectType = 'Lead'"

# List all Lead layouts
sf org list metadata --metadata-type Layout --json | grep Lead

# Retrieve the CORRECT layout (not "Lead-Lead Layout" but "Lead-SDO - Lead")
sf project retrieve start --metadata "Layout:Lead-SDO - Lead" --target-org demo-org

# Edit the XML to add your field, then deploy
sf project deploy start --source-dir force-app/main/default/layouts/ --target-org demo-org
```

---

## Troubleshooting

| Problem | Cause | Solution |
|---------|-------|----------|
| Canvas popup appears | `qbranch:Q_Demo_Tracker` in utility bar | Remove from FlexiPage XML and deploy |
| Details tab won't click | Shadow DOM | Use recursive `findAndClick` through shadow roots |
| Wrong dropdown opens | Multiple comboboxes in edit mode | Find by `aria-label` containing field name |
| Field not visible on record | Wrong page layout | Check record types, edit the SDO layout |
| SOAP login disabled | Org security setting | Use `sf org login web` (browser flow) |
| Video has no audio | FFmpeg missing audio input | Ensure `-i narration.mp3` flag |
| Subtitles not showing | Wrong path or encoding | Use UTF-8, check SRT format |

---

## Project Structure

```
salesforce-video-automation/
├── README.md
├── package.json
├── scripts/
│   ├── record.js          # Main recording script
│   ├── verify-steps.js    # Screenshot verification pipeline
│   ├── generate-voice.js  # ElevenLabs narration
│   ├── assemble-video.js  # FFmpeg video assembly
│   └── deploy.js          # Cloudflare deployment
├── templates/
│   ├── subtitles.srt      # Subtitle template
│   └── player.html        # HTML video player for Cloudflare
├── salesforce/
│   ├── classes/            # Apex classes (triggers, handlers)
│   ├── triggers/           # Apex triggers
│   ├── layouts/            # Page layout modifications
│   ├── flexipages/         # Utility bar fixes (popup removal)
│   └── permissionsets/     # Field-level security
└── output/                 # Generated videos (gitignored)
```

---

## Lessons Learned

1. **Always verify screenshots before recording** — popups, wrong tabs, and incorrect dropdowns waste recording time
2. **Remove Canvas apps from utility bars** via metadata, not just DOM removal — they reappear on navigation
3. **SDO orgs use multiple record types** — the default "Lead Layout" is NOT what users see; check `SDO - Lead` layout
4. **Shadow DOM is everywhere in Lightning** — every Puppeteer interaction needs recursive shadow root traversal
5. **Match narration to video duration** — record video first, then write narration script to match timing
6. **Use `aria-label` to identify the correct picklist** — never click "first combobox found"
7. **FFmpeg `--shortest` flag is essential** — audio and video lengths rarely match exactly
8. **Cloudflare Pages needs project creation via API** — `wrangler pages deploy` fails if project doesn't exist

---

*Built with [Claude Code](https://claude.ai/claude-code) — Anthropic's CLI for AI-powered development*
