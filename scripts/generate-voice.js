const https = require('https');
const fs = require('fs');
const { execSync } = require('child_process');

const FFMPEG = require('ffmpeg-static');
const API_KEY = 'sk_c11478e99a8e5677af0108b0a5b9c4b7ec29d977941c585e';

// Script with timestamps (video is ~35 seconds)
const narrationText = `
The Lead Score field is a critical component of any modern sales process.
It allows sales teams to quickly prioritize leads on a scale from one to five,
based on their likelihood to convert.

Here we open a Lead record in Salesforce and navigate to the Details tab.
The Lead Score field is visible in the Lead Information section.

Now we click the edit button to change the score.
We select a new value from the picklist — moving this lead from score three to score four,
indicating increased engagement and readiness to buy.

After saving, Salesforce automatically triggers an email notification to the sales manager,
including who made the change, the old and new values, and the exact timestamp.

This ensures complete visibility and accountability across the sales pipeline.
`.trim();

// Generate voice using ElevenLabs
function generateVoice() {
    return new Promise((resolve, reject) => {
        const body = JSON.stringify({
            text: narrationText,
            model_id: 'eleven_monolingual_v1',
            voice_settings: {
                stability: 0.65,
                similarity_boost: 0.75,
                style: 0.3,
                use_speaker_boost: true
            }
        });

        // Using "Daniel" voice - confident male British voice
        const voiceId = 'onwK4e9ZLuTAKqWW03F9'; // Daniel

        const options = {
            hostname: 'api.elevenlabs.io',
            path: `/v1/text-to-speech/${voiceId}`,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'xi-api-key': API_KEY,
                'Accept': 'audio/mpeg'
            }
        };

        console.log('Generating voice narration...');
        const req = https.request(options, (res) => {
            if (res.statusCode !== 200) {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    console.log('ElevenLabs error:', res.statusCode, data);
                    reject(new Error(`ElevenLabs API error: ${res.statusCode}`));
                });
                return;
            }

            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => {
                const buffer = Buffer.concat(chunks);
                fs.writeFileSync('narration.mp3', buffer);
                console.log(`Narration saved: ${buffer.length} bytes`);
                resolve();
            });
        });

        req.on('error', reject);
        req.write(body);
        req.end();
    });
}

// Create SRT subtitles
function createSubtitles() {
    const srt = `1
00:00:00,500 --> 00:00:04,500
The Lead Score field is a critical component
of any modern sales process.

2
00:00:04,500 --> 00:00:09,000
It allows sales teams to quickly prioritize leads
on a scale from 1 to 5.

3
00:00:09,000 --> 00:00:13,000
Here we open a Lead record in Salesforce
and navigate to the Details tab.

4
00:00:13,000 --> 00:00:17,500
The Lead Score field is visible
in the Lead Information section.

5
00:00:17,500 --> 00:00:21,000
Now we click the edit button
to change the score.

6
00:00:21,000 --> 00:00:26,500
We select a new value — moving this lead
from score 3 to score 4.

7
00:00:26,500 --> 00:00:30,500
After saving, Salesforce automatically triggers
an email notification to the sales manager.

8
00:00:30,500 --> 00:00:35,000
This ensures complete visibility and accountability
across the sales pipeline.
`;
    fs.writeFileSync('subtitles.srt', srt);
    console.log('Subtitles created');
}

async function main() {
    // Step 1: Generate voice
    await generateVoice();

    // Step 2: Create subtitles
    createSubtitles();

    // Step 3: Get audio duration
    const audioDuration = execSync(`"${FFMPEG}" -i narration.mp3 2>&1 | grep Duration`).toString().trim();
    console.log('Audio duration:', audioDuration);

    // Step 4: Get video duration
    const videoDuration = execSync(`"${FFMPEG}" -i lead_score_demo.mp4 2>&1 | grep Duration`).toString().trim();
    console.log('Video duration:', videoDuration);

    // Step 5: Combine video + audio + subtitles
    // First, adjust video speed to match audio if needed, then overlay
    console.log('Combining video + audio + subtitles...');

    // Burn subtitles and add audio
    execSync(`"${FFMPEG}" -y -i lead_score_demo.mp4 -i narration.mp3 -vf "subtitles=subtitles.srt:force_style='FontName=Arial,FontSize=22,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Shadow=1,MarginV=40'" -c:v libx264 -preset fast -crf 23 -c:a aac -b:a 128k -shortest -movflags +faststart lead_score_final.mp4 2>&1`);

    const finalSize = fs.statSync('lead_score_final.mp4').size;
    console.log(`Final video: ${(finalSize / 1024 / 1024).toFixed(1)} MB`);
}

main().catch(e => { console.error(e); process.exit(1); });
