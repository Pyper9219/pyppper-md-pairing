// PYPPER MD - Runtime Banner Override + Local Commands
// Patches Baileys makeWASocket to intercept .imagine and other commands
// before the obfuscated index.js handlers run. Also loads local commands from ./commands.

const fs = require('fs');
const path = require('path');
const Module = require('module');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');

const BASE = path.join(__dirname, '..');
const BANNER_PATH = path.join(BASE, 'assets', 'custom-banner.png');
const COMMANDS_DIR = path.join(BASE, 'commands');
const MEDIA_DIR = path.join(BASE, 'media', 'view-once');
let bannerBuffer = null;
let baileysPatched = false;
let localCommands = {};
let patchCount = 0;

// ---------------------------------------------------------------------------
// View-Once Media Detection & Saving
// ---------------------------------------------------------------------------

function ensureMediaDir() {
  try {
    if (!fs.existsSync(MEDIA_DIR)) {
      fs.mkdirSync(MEDIA_DIR, { recursive: true });
      console.log(`[PYPPER-MD] Created view-once media directory: ${MEDIA_DIR}`);
    }
  } catch (e) {
    console.error('[PYPPER-MD] Failed to create view-once media directory:', e.message);
  }
}

function detectViewOnceMedia(message) {
  if (!message || typeof message !== 'object') return null;
  const mediaTypes = ['imageMessage', 'videoMessage', 'documentMessage', 'stickerMessage'];
  for (const type of mediaTypes) {
    const media = message[type];
    if (media && (media.viewOnce === true || media.viewOnce === 'true')) {
      return { type, media };
    }
  }
  return null;
}

async function saveViewOnceMedia(sock, jid, m) {
  try {
    const detected = detectViewOnceMedia(m.message);
    if (!detected) return false;

    const { type, media } = detected;

    const mediaKeyPresent = media && media.mediaKey;
    console.log(`[PYPPER-MD] View-once ${type} from ${jid}: mediaKey=${mediaKeyPresent ? 'present' : 'MISSING'} url=${media ? media.url || 'none' : 'none'}`);
    if (!mediaKeyPresent) {
      console.error(`[PYPPER-MD] View-once ${type} from ${jid} missing mediaKey — cannot decrypt`);
      return false;
    }

    const timestamp = Date.now();
    const ext = type === 'imageMessage' ? '.jpg' : type === 'videoMessage' ? '.mp4' : type === 'documentMessage' ? '.bin' : '.webp';
    const safeJid = jid.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `${safeJid}_${timestamp}${ext}`;
    const filepath = path.join(MEDIA_DIR, filename);

    const mediaContent = m.message[type];
    const baseType = type.split('Message')[0];
    const stream = await downloadContentFromMessage(mediaContent, baseType);

    let buffer = Buffer.from([]);
    for await (const chunk of stream) {
      buffer = Buffer.concat([buffer, chunk]);
    }

    if (buffer && buffer.length > 0) {
      fs.writeFileSync(filepath, buffer);
      console.log(`[PYPPER-MD] Saved view-once ${type} from ${jid}: ${filename} (${buffer.length} bytes)`);

      // Forward to your inbox
      if (sock && typeof sock.sendMessage === 'function') {
        const ownerNumber = process.env.OWNER_NUMBER || process.env.PHONE_NUMBER || '254740930555';
        const ownerJid = `${ownerNumber.replace(/\D/g, '')}@s.whatsapp.net`;

        try {
          if (type === 'imageMessage') {
            await sock.sendMessage(ownerJid, {
              image: buffer,
              caption: `🔒 *View-Once Media Saved*\n\nFrom: ${jid}\nType: Image\nSaved: ${filename}`,
            });
          } else if (type === 'videoMessage') {
            await sock.sendMessage(ownerJid, {
              video: buffer,
              caption: `🔒 *View-Once Media Saved*\n\nFrom: ${jid}\nType: Video\nSaved: ${filename}`,
            });
          } else if (type === 'documentMessage') {
            await sock.sendMessage(ownerJid, {
              document: buffer,
              fileName: filename,
              caption: `🔒 *View-Once Media Saved*\n\nFrom: ${jid}\nType: Document\nSaved: ${filename}`,
            });
          } else if (type === 'stickerMessage') {
            await sock.sendMessage(ownerJid, {
              sticker: buffer,
              caption: `🔒 *View-Once Media Saved*\n\nFrom: ${jid}\nType: Sticker\nSaved: ${filename}`,
            });
          }
          console.log(`[PYPPER-MD] Forwarded view-once ${type} to inbox ${ownerNumber}`);
        } catch (forwardErr) {
          console.error(`[PYPPER-MD] Failed to forward view-once ${type} to inbox:`, forwardErr.message);
        }
      } else {
        console.log(`[PYPPER-MD] Saved view-once ${type} to disk (no sock for forwarding): ${filename}`);
      }

      return true;
    } else {
      console.error(`[PYPPER-MD] downloadContentFromMessage returned empty buffer for view-once ${type} from ${jid}`);
    }
  } catch (e) {
    console.error('[PYPPER-MD] Failed to save view-once media:', e.message);
    if (e.message.includes('No valid media URL') || e.message.includes('directPath')) {
      console.error('[PYPPER-MD] View-once decryption failed — check session sync and mediaKey presence');
      console.error('[PYPPER-MD] Debug — raw message object:', JSON.stringify(m.message, null, 2));
    }
  }
  return false;
}

// ---------------------------------------------------------------------------
// Baileys makeWASocket patch
// ---------------------------------------------------------------------------

function patchSendMessage(originalSendMessage) {
  return async function patchedSendMessage(jid, message, options) {
    try {
      const text = (message.caption || message.text || message.content || '').toString();
      const menuKeywords = ['.menu', 'menu', 'MENU', '📋', '☰', 'DARKZONE-MD', 'PYPPER-MD'];
      if (menuKeywords.some(k => text.includes(k)) && bannerBuffer) {
        if (message.image) message.image = bannerBuffer;
        if (message.contextInfo && message.contextInfo.externalAdReply) {
          message.contextInfo.externalAdReply.thumbnail = bannerBuffer;
        }
        if (message.header && message.header.imageMessage) {
          message.header.imageMessage = bannerBuffer;
        }
      }
    } catch (e) {
      // Fail silently
    }
    return originalSendMessage.call(this, jid, message, options);
  };
}

function patchMakeWASocket(originalMakeWASocket) {
  return function patchedMakeWASocket(options) {
    patchCount++;
    console.log(`[PYPPER-MD] patchMakeWASOCKET called (#${patchCount})`);
    const sock = originalMakeWASocket.call(this, options);

    if (sock && typeof sock.sendMessage === 'function') {
      sock.sendMessage = patchSendMessage(sock.sendMessage.bind(sock));
    }

    // Listen for messages.upsert to auto-download view-once media
    if (sock && sock.ev && typeof sock.ev.on === 'function') {
      sock.ev.on('messages.upsert', async (event) => {
        try {
          if (event && event.messages && event.messages.length) {
            const msg = event.messages[0];
            if (msg && !msg.key.fromMe) {
              const jid = msg.key.remoteJid;
              console.log(`[PYPPER-MD] Intercepted messages.upsert from ${jid}`);
              await saveViewOnceMedia(sock, jid, msg);
            }
          }
        } catch (e) {
          console.error('[PYPPER-MD] messages.upsert handler error:', e.message);
        }
      });
      console.log(`[PYPPER-MD] Registered messages.upsert listener for view-once saving`);
    }

    return sock;
  };
}

function patchBaileysModule(baileys) {
  if (baileysPatched || !baileys || !baileys.makeWASocket) return baileys;
  baileys.makeWASocket = patchMakeWASocket(baileys.makeWASocket);
  baileysPatched = true;
  console.log('[PYPPER-MD] Baileys module patched');
  return baileys;
}

// Hook Module._load to auto-patch @whiskeysockets/baileys when required
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  const result = originalLoad.call(this, request, parent, isMain);
  if (request && request.includes('baileys')) {
    console.log(`[PYPPER-MD] Module load: ${request} -> has makeWASocket=${!!(result && result.makeWASocket)}`);
    if (result && result.makeWASocket) {
      patchBaileysModule(result);
    }
  }
  return result;
};

module.exports = {
  patchSendMessage,
  patchMakeWASocket,
  patchBaileysModule,
  autoPatch: function (baileys) {
    return patchBaileysModule(baileys);
  },
};

// ---------------------------------------------------------------------------
// Startup
// ---------------------------------------------------------------------------

(async () => {
  try {
    const sharp = require('sharp');
    if (fs.existsSync(BANNER_PATH)) {
      bannerBuffer = fs.readFileSync(BANNER_PATH);
    } else {
      bannerBuffer = await sharp({
        create: { width: 1200, height: 630, channels: 3, background: { r: 10, g: 10, b: 42 } }
      }).png().toBuffer();
    }
  } catch (e) {
    console.log('[PYPPER-MD] Banner load skipped:', e.message);
  }
})();

ensureMediaDir();

console.log('[PYPPER-MD] View-once media saving enabled — will auto-download and forward to inbox');
