/*
Telegram bot DISPERKIM untuk laporan pohon tumbang & taman rusak
Fitur: minta deskripsi, lokasi, dan foto — lalu simpan ke SQLite.
*/

require('dotenv').config();
const { Telegraf } = require('telegraf');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) throw new Error('Harap set BOT_TOKEN environment variable');
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID || null;
const DB_PATH = path.join(__dirname, 'disperkim_reports.db');

// Inisialisasi
const bot = new Telegraf(BOT_TOKEN);
const db = new sqlite3.Database(DB_PATH);
db.run(`CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  username TEXT,
  full_name TEXT,
  type TEXT,
  description TEXT,
  lat REAL,
  lon REAL,
  photo_file_id TEXT,
  created_at TEXT DEFAULT (datetime('now','localtime'))
)`);

const userState = new Map();

bot.start((ctx) => {
  ctx.reply('Halo! Pilih jenis laporan:', {
    reply_markup: {
      inline_keyboard: [
        [{ text: '📌 Pohon Tumbang', callback_data: 'tree' }],
        [{ text: '🌳 Taman Rusak', callback_data: 'park' }]
      ]
    }
  });
});

bot.action(['tree','park'], (ctx) => {
  const type = ctx.callbackQuery.data === 'tree' ? 'Pohon Tumbang' : 'Taman Rusak';
  userState.set(ctx.from.id, { step: 'description', type });
  ctx.reply(`Anda melapor: *${type}*\nSilakan kirim deskripsi singkat.`, { parse_mode: 'Markdown' });
});

bot.on('text', (ctx) => {
  const state = userState.get(ctx.from.id);
  if (!state) return;
  if (state.step === 'description') {
    state.description = ctx.message.text;
    state.step = 'location';
    ctx.reply('Terima kasih. Sekarang kirimkan lokasi kejadian (gunakan tombol 📎 > Lokasi).');
  }
});

bot.on('location', (ctx) => {
  const state = userState.get(ctx.from.id);
  if (!state || state.step !== 'location') return;
  state.lat = ctx.message.location.latitude;
  state.lon = ctx.message.location.longitude;
  state.step = 'photo';
  ctx.reply('Lokasi diterima. Sekarang kirimkan foto jika ada (atau ketik /skip).');
});

bot.command('skip', (ctx) => {
  const state = userState.get(ctx.from.id);
  if (!state) return ctx.reply('Tidak ada laporan yang aktif. Ketik /start untuk mulai.');
  saveReport(ctx, state);
});

bot.on('photo', (ctx) => {
  const state = userState.get(ctx.from.id);
  if (!state) return;
  const photos = ctx.message.photo;
  const best = photos[photos.length - 1];
  state.photo_file_id = best.file_id;
  saveReport(ctx, state);
});

function saveReport(ctx, s) {
  const stmt = db.prepare(`INSERT INTO reports
    (user_id, username, full_name, type, description, lat, lon, photo_file_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  stmt.run(
    ctx.from.id, ctx.from.username || '', `${ctx.from.first_name||''} ${ctx.from.last_name||''}`.trim(),
    s.type, s.description || '', s.lat || null, s.lon || null, s.photo_file_id || null,
    function(err){
      if (err) return ctx.reply('Terjadi kesalahan saat menyimpan laporan.');
      const id = this.lastID;
      ctx.reply(`Laporan Anda tersimpan dengan ID *${id}*. Terima kasih!`, { parse_mode: 'Markdown' });
      if (ADMIN_CHAT_ID) {
        bot.telegram.sendMessage(ADMIN_CHAT_ID, `🆕 Laporan baru ID ${id}: ${s.type}\n${s.description || '-'}\nhttps://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}`);
      }
    }
  );
  stmt.finalize();
  userState.delete(ctx.from.id);
}

bot.launch();
console.log('Bot DISPERKIM berjalan...');
