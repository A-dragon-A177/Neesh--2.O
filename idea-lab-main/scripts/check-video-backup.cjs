/**
 * Proves the video call backup works: two browser pages on this computer talk only through Cloudflare.
 * Run: node scripts/check-video-backup.cjs
 * Never prints the keys.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const BACKEND = path.join(ROOT, 'Neesh-AI-Backend-2026-02-01', 'ai-service');
const stop = (text) => {
  throw new Error(text);
};

async function main() {
  const env = require(path.join(BACKEND, 'node_modules', 'dotenv')).parse(fs.readFileSync(path.join(BACKEND, '.env')));
  const id = (env.CLOUDFLARE_TURN_KEY_ID || '').trim();
  const secret = (env.CLOUDFLARE_TURN_API_TOKEN || '').trim();
  if (!id || !secret) stop('One or both Cloudflare lines in ai-service/.env are still empty. Save the file after pasting.');

  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(id)}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 300 }),
  }).catch(() => stop('Could not reach Cloudflare. Check your internet.'));
  if (!res.ok) stop(`Cloudflare refused the keys (code ${res.status}). Check that the key ID and the secret are on the right lines.`);
  const { iceServers } = await res.json();
  console.log('[backup check] Cloudflare accepted the keys.');

  const { chromium } = require(path.join(ROOT, 'node_modules', 'playwright'));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    const ways = await page.evaluate(async (servers) => {
      // "relay" forbids the direct way, so a connection can only come from the backup.
      const make = () => new RTCPeerConnection({ iceServers: servers, iceTransportPolicy: 'relay' });
      const [a, b] = [make(), make()];
      a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
      b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
      const line = a.createDataChannel('check');
      const heard = new Promise((resolve, reject) => {
        setTimeout(() => reject(new Error('no connection in 20 seconds')), 20000);
        b.ondatachannel = ({ channel }) => (channel.onmessage = () => resolve());
        line.onopen = () => line.send('hello');
      });
      await a.setLocalDescription(await a.createOffer());
      await b.setRemoteDescription(a.localDescription);
      await b.setLocalDescription(await b.createAnswer());
      await a.setRemoteDescription(b.localDescription);
      await heard;
      const used = [];
      (await a.getStats()).forEach((s) => s.type === 'local-candidate' && used.push(s.candidateType));
      return [...new Set(used)];
    }, iceServers);
    if (ways.join() !== 'relay') stop('The test did not go through the backup.');
    console.log('[backup check] PASSED: two devices connected using only the Cloudflare backup.');
  } catch (err) {
    stop(`The keys are fine, but the backup did not connect: ${err.message.split('\n')[0]}`);
  } finally {
    await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 3000))]);
  }
}

main()
  .catch((err) => {
    console.error(`[backup check] FAILED: ${err.message}`);
    process.exitCode = 1;
  })
  // Windows needs a moment to close connections before the program ends.
  .finally(() => setTimeout(() => process.exit(), 500));
