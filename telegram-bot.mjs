import fs from 'fs';
import path from 'path';
import readline from 'readline';
import { instagramGetUrl } from 'instagram-url-direct';

// Initialize env variables
loadEnv();

const DB_FILE = path.join(process.cwd(), 'users.json');
const IG_RE = /(?:https?:\/\/)?(?:www\.)?(?:instagram\.com|instagr\.am)\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i;

/**
 * Parses and loads environment variables from a local .env file.
 */
function loadEnv() {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf8');
    const lines = content.split('\n');
    for (const line of lines) {
      const match = line.match(/^\s*([\w.\-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let value = match[2] || '';
        // Remove enclosing quotes if present
        if (value.startsWith('"') && value.endsWith('"')) {
          value = value.substring(1, value.length - 1);
        } else if (value.startsWith("'") && value.endsWith("'")) {
          value = value.substring(1, value.length - 1);
        }
        process.env[key] = value;
      }
    }
  }
}

/**
 * Appends or updates a key-value pair in the local .env file.
 */
function writeEnv(key, value) {
  const envPath = path.join(process.cwd(), '.env');
  let content = '';
  if (fs.existsSync(envPath)) {
    content = fs.readFileSync(envPath, 'utf8');
  }

  const lines = content.split('\n');
  let updated = false;
  const newLines = lines.map((line) => {
    const match = line.match(/^\s*([\w.\-]+)\s*=\s*(.*)?\s*$/);
    if (match && match[1] === key) {
      updated = true;
      return `${key}="${value}"`;
    }
    return line;
  });

  if (!updated) {
    newLines.push(`${key}="${value}"`);
  }

  fs.writeFileSync(envPath, newLines.join('\n').trim() + '\n', 'utf8');
}

/**
 * Prompts the developer in the console for their Telegram Bot Token.
 */
async function promptToken() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    console.log('\n\x1b[36m%s\x1b[0m', '🤖 Setup: Telegram Bot Daemon');
    console.log('\x1b[90m%s\x1b[0m', 'Create a bot with @BotFather on Telegram to obtain your developer token.');
    rl.question('\x1b[33m🔑 Enter your Telegram Bot Token: \x1b[0m', (token) => {
      rl.close();
      const cleanToken = token.trim();
      if (!cleanToken) {
        console.error('\x1b[31m❌ Error: Bot Token cannot be empty!\x1b[0m\n');
        process.exit(1);
      }
      resolve(cleanToken);
    });
  });
}

/**
 * Captures user details and stores them uniquely in users.json.
 */
async function saveUser(from) {
  if (!from || !from.id) return;

  let db = { users: [] };
  try {
    if (fs.existsSync(DB_FILE)) {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      db = JSON.parse(data);
    }
  } catch (err) {
    console.warn('\x1b[33m⚠️ Warning: Failed to parse users.json, recreating...\x1b[0m');
  }

  if (!db.users) {
    db.users = [];
  }

  const existingIdx = db.users.findIndex((u) => u.id === from.id);
  const userObj = {
    id: from.id,
    is_bot: from.is_bot || false,
    first_name: from.first_name || '',
    last_name: from.last_name || '',
    username: from.username || '',
    language_code: from.language_code || '',
    updated_at: new Date().toISOString(),
  };

  if (existingIdx === -1) {
    userObj.joined_at = new Date().toISOString();
    db.users.push(userObj);
    console.log('\x1b[32m%s\x1b[0m', `👤 [DATABASE] New User Registered: @${from.username || from.first_name} (ID: ${from.id})`);
  } else {
    userObj.joined_at = db.users[existingIdx].joined_at || new Date().toISOString();
    db.users[existingIdx] = userObj;
    console.log('\x1b[36m%s\x1b[0m', `👤 [DATABASE] User Active: @${from.username || from.first_name} (ID: ${from.id})`);
  }

  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8');
}

/**
 * Premium dependency-free Telegram Bot client using native fetch.
 */
class TelegramBot {
  constructor(token) {
    this.token = token;
    this.baseUrl = `https://api.telegram.org/bot${token}`;
  }

  async request(method, body = {}) {
    const url = `${this.baseUrl}/${method}`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const result = await response.json();
    if (!result.ok) {
      throw new Error(result.description || `Telegram API Error on ${method}`);
    }
    return result.result;
  }

  async getUpdates(offset = 0, timeout = 30) {
    try {
      return await this.request('getUpdates', { offset, timeout });
    } catch (err) {
      console.error('\x1b[31m📡 [Connection Error] Failed to fetch updates:\x1b[0m', err.message);
      // Wait a moment before returning empty to prevent infinite tight polling loops
      await new Promise((resolve) => setTimeout(resolve, 3000));
      return [];
    }
  }

  async sendMessage(chatId, text, options = {}) {
    return this.request('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: false,
      ...options,
    });
  }

  async sendChatAction(chatId, action = 'typing') {
    try {
      return await this.request('sendChatAction', {
        chat_id: chatId,
        action,
      });
    } catch (err) {
      // Gracefully ignore chat action errors
    }
  }

  async sendPhoto(chatId, photo, options = {}) {
    return this.request('sendPhoto', {
      chat_id: chatId,
      photo,
      parse_mode: 'HTML',
      ...options,
    });
  }

  async sendVideo(chatId, video, options = {}) {
    return this.request('sendVideo', {
      chat_id: chatId,
      video,
      parse_mode: 'HTML',
      ...options,
    });
  }

  async sendMediaGroup(chatId, media) {
    return this.request('sendMediaGroup', {
      chat_id: chatId,
      media,
    });
  }
}

/**
 * Core Telegram update message processor.
 */
async function processMessage(bot, message) {
  const chatId = message.chat.id;
  const text = message.text || '';
  const from = message.from;

  if (!from) return;

  // 1. Process Greeting / Welcome Command
  const isGreeting = /^(hi|hello|hey|start|\/start)/i.test(text.trim());
  if (isGreeting) {
    // Persist details in our JSON db
    await saveUser(from);

    const greetingMessage = `<b>👋 Hello ${from.first_name || 'there'}!</b>\n\n` +
      `Welcome to the <b>Premium Instagram Downloader Bot</b>! 🚀\n\n` +
      `I can extract public Instagram photos, videos, reels, and carousel albums directly in full quality!\n\n` +
      `<b>How to use:</b>\n` +
      `Simply paste any public Instagram link here, and I will instantly parse, fetch, and deliver the media files directly to your Telegram chat!\n\n` +
      `<i>Give it a try — send me an Instagram link below!</i> 👇`;

    const inlineKeyboard = [];
    if (process.env.WEB_APP_URL && process.env.WEB_APP_URL.startsWith('http') && !process.env.WEB_APP_URL.includes('localhost') && !process.env.WEB_APP_URL.includes('127.0.0.1')) {
      inlineKeyboard.push([
        { text: '🖥️ Try Web Viewer', url: process.env.WEB_APP_URL }
      ]);
    }

    await bot.sendMessage(chatId, greetingMessage, inlineKeyboard.length > 0 ? {
      reply_markup: {
        inline_keyboard: inlineKeyboard
      }
    } : {});
    return;
  }

  // 2. Process Instagram Links
  const match = text.match(IG_RE);
  if (match) {
    const shortcode = match[1];
    const cleanURL = `https://www.instagram.com/p/${shortcode}/`;
    const embedURL = `https://www.instagram.com/p/${shortcode}/embed/`;

    console.log(`\n\x1b[35m[Scraper]\x1b[0m Fetching media for @${from.username || from.first_name} | Link: ${cleanURL}`);

    // Trigger loading state indicator
    await bot.sendChatAction(chatId, 'typing');

    // Create tracking banner
    const statusMsg = await bot.sendMessage(chatId, `🔍 <b>Analyzing Instagram link...</b>\n\nResolving secure direct CDN download routes. Please wait a moment! ⚡`);

    try {
      // Scrape data using direct library function
      const data = await instagramGetUrl(cleanURL);

      if (!data || !data.media_details || data.media_details.length === 0) {
        throw new Error('No downloadable media found. Make sure the account is public and the post is active.');
      }

      const mediaItems = data.media_details.map((item) => ({
        type: item.type === 'video' ? 'video' : 'image',
        url: item.url,
        thumbnail: item.thumbnail || item.url
      }));

      console.log(`\x1b[32m[Scraper]\x1b[0m Successfully extracted ${mediaItems.length} media item(s)!`);

      // Determine correct upload action
      const action = mediaItems[0].type === 'video' ? 'upload_video' : 'upload_photo';
      await bot.sendChatAction(chatId, action);

      const username = data.post_info?.owner_username || 'unknown';
      const fullName = data.post_info?.owner_fullname || 'Instagram Creator';
      const likes = data.post_info?.likes || 0;
      const rawCaption = data.post_info?.caption || '';
      const truncatedCaption = rawCaption.length > 250 
        ? rawCaption.substring(0, 250) + '...' 
        : rawCaption;

      let inlineDeliverSuccess = false;

      // Attempt to deliver media inline in Telegram chat
      try {
        if (mediaItems.length === 1) {
          const item = mediaItems[0];
          const captionText = `👤 <b>@${username}</b>\n❤️ <b>Likes:</b> ${likes.toLocaleString()}\n\n📝 ${truncatedCaption}`;
          
          if (item.type === 'video') {
            await bot.sendVideo(chatId, item.url, { caption: captionText });
          } else {
            await bot.sendPhoto(chatId, item.url, { caption: captionText });
          }
          inlineDeliverSuccess = true;
        } else {
          // Send carousel in batches of 10 (Telegram's limit)
          for (let i = 0; i < mediaItems.length; i += 10) {
            const chunk = mediaItems.slice(i, i + 10).map((item) => ({
              type: item.type === 'video' ? 'video' : 'photo',
              media: item.url,
            }));
            await bot.sendMediaGroup(chatId, chunk);
          }
          inlineDeliverSuccess = true;
        }
      } catch (mediaErr) {
        console.warn(`\x1b[33m[Telegram]\x1b[0m Media stream delivery bypassed due to Telegram API limits. Sending links instead.`);
      }

      // Build premium HTML response with links
      let responseText = `<b>✅ Media Extracted Successfully!</b>\n\n`;
      responseText += `👤 <b>Creator:</b> <a href="https://instagram.com/${username}">@${username}</a> (${fullName})\n`;
      responseText += `❤️ <b>Likes:</b> ${likes.toLocaleString()}\n`;
      
      if (truncatedCaption) {
        responseText += `📝 <b>Caption:</b>\n<i>${truncatedCaption}</i>\n\n`;
      }

      responseText += `🔗 <b>High-Speed Direct Links:</b>\n`;
      mediaItems.forEach((item, index) => {
        const typeEmoji = item.type === 'video' ? '🎥' : '📷';
        responseText += `${typeEmoji} <a href="${item.url}">Direct CDN Link #${index + 1} (${item.type})</a>\n`;
      });

      responseText += `\n🖥️ <b>Embed API URL:</b>\n<code>${embedURL}</code>\n`;

      const inlineKeyboard = [
        [
          { text: '🖥️ View Embed Link', url: embedURL },
          { text: '📱 Instagram Post', url: cleanURL },
        ]
      ];

      // Add web app viewer link if configured and public
      if (process.env.WEB_APP_URL && process.env.WEB_APP_URL.startsWith('http') && !process.env.WEB_APP_URL.includes('localhost') && !process.env.WEB_APP_URL.includes('127.0.0.1')) {
        inlineKeyboard.push([
          { text: '🌐 View in Web Viewer', url: `${process.env.WEB_APP_URL}?url=${encodeURIComponent(cleanURL)}` }
        ]);
      }

      if (!inlineDeliverSuccess) {
        responseText += `\n⚠️ <i>Note: Inline player bypassed due to Telegram CDN restrictions. Use the direct high-speed CDN links above to download instantly!</i>`;
      }

      // Clean up the status message
      try {
        await bot.request('deleteMessage', { chat_id: chatId, message_id: statusMsg.message_id });
      } catch (err) {
        // Suppress deletion error
      }

      // Deliver final payload
      await bot.sendMessage(chatId, responseText, {
        reply_markup: { inline_keyboard: inlineKeyboard },
      });

    } catch (err) {
      console.error(`\x1b[31m[Scraper Error]\x1b[0m`, err);

      try {
        const errorText = `<b>❌ Media Extraction Failed</b>\n\n` +
          `Failed to extract media for the provided link:\n` +
          `<code>${cleanURL}</code>\n\n` +
          `<b>Reason:</b> ${err.message || 'Scraper failed to pull metadata.'}\n\n` +
          `💡 <i>Verify that the account is public (not private), the post has not been deleted, and the link matches public post structure!</i>`;

        const errKeyboard = [];
        if (process.env.WEB_APP_URL && process.env.WEB_APP_URL.startsWith('http') && !process.env.WEB_APP_URL.includes('localhost') && !process.env.WEB_APP_URL.includes('127.0.0.1')) {
          errKeyboard.push([
            { text: '🌐 Try Web Viewer', url: process.env.WEB_APP_URL }
          ]);
        }

        await bot.sendMessage(chatId, errorText, errKeyboard.length > 0 ? {
          reply_markup: {
            inline_keyboard: errKeyboard,
          },
        } : {});

        // Clean up status message
        await bot.request('deleteMessage', { chat_id: chatId, message_id: statusMsg.message_id });
      } catch (e) {
        // Ignore fallback errors
      }
    }
    return;
  }

  // 3. Unrecognized Text fallback
  const fallbackMessage = `⚠️ <b>Unrecognized message!</b>\n\n` +
    `To download public media, simply paste a valid public Instagram post, reel, or video link here.\n\n` +
    `<b>Supported Formats:</b>\n` +
    `• <code>https://www.instagram.com/p/XXXXXX/</code>\n` +
    `• <code>https://www.instagram.com/reel/XXXXXX/</code>\n` +
    `• <code>https://www.instagram.com/tv/XXXXXX/</code>\n\n` +
    `<i>Send <b>"hi"</b> to reprint instructions.</i>`;

  await bot.sendMessage(chatId, fallbackMessage);
}

/**
 * Main application execution entry point.
 */
async function startBot() {
  let token = process.env.TELEGRAM_BOT_TOKEN;

  if (!token) {
    // If not found in process environment, prompt the developer
    token = await promptToken();
    writeEnv('TELEGRAM_BOT_TOKEN', token);
    console.log('\x1b[32m%s\x1b[0m', '✅ Token successfully saved to .env file!\n');
    loadEnv();
  }

  console.log('\x1b[34m%s\x1b[0m', '📡 Connecting to Telegram API...');
  const bot = new TelegramBot(token);

  let botInfo;
  try {
    botInfo = await bot.request('getMe');
    console.log('\x1b[32m%s\x1b[0m', `🚀 Bot Authenticated successfully!`);
    console.log(`🤖 Bot Username: @${botInfo.username}`);
    console.log(`🆔 Bot ID: ${botInfo.id}\n`);
  } catch (err) {
    console.error('\x1b[31m❌ Authentication Failed! Invalid Telegram Bot Token.\x1b[0m');
    console.error(`Error details: ${err.message}`);
    console.log('\x1b[33m💡 Tip: Please check your token in the .env file or delete .env and run again to enter a new token.\x1b[0m\n');
    process.exit(1);
  }

  console.log('\x1b[36m%s\x1b[0m', '🔄 Starting Update Long-Polling Loop...');
  console.log('\x1b[90m%s\x1b[0m', 'Daemon is online. Press Ctrl+C to stop.');

  let offset = 0;

  // Polling loop
  while (true) {
    const updates = await bot.getUpdates(offset);
    for (const update of updates) {
      offset = update.update_id + 1;
      if (update.message) {
        try {
          await processMessage(bot, update.message);
        } catch (err) {
          console.error(`\x1b[31m❌ Error processing message [ID: ${update.message.message_id}]:\x1b[0m`, err);
        }
      }
    }
  }
}

// Start the daemon
startBot().catch((err) => {
  console.error('\x1b[31m💥 Fatal Daemon Crash:\x1b[0m', err);
  process.exit(1);
});
