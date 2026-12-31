const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'wasly.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL');
try { db.exec('ALTER TABLE orders ADD COLUMN service_fee REAL DEFAULT 2.5'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN public_token TEXT'); } catch (e) {}

db.exec(`
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT UNIQUE NOT NULL, name TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'customer', address TEXT DEFAULT '', coins INTEGER DEFAULT 0, online INTEGER DEFAULT 0, lat REAL, lng REAL, loc_at INTEGER, created_at INTEGER);
CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER);
CREATE TABLE IF NOT EXISTS sections (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT NOT NULL, sort INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS shops (id INTEGER PRIMARY KEY AUTOINCREMENT, section_id INTEGER NOT NULL, name TEXT NOT NULL, tagline TEXT DEFAULT '', rating REAL DEFAULT 4.7, reviews INTEGER DEFAULT 40, minutes INTEGER DEFAULT 25, distance_km REAL DEFAULT 1.0, badge TEXT DEFAULT '', open INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, phone TEXT DEFAULT '', img TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS items (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, name TEXT NOT NULL, price REAL NOT NULL, unit TEXT DEFAULT '', available INTEGER DEFAULT 1, sort INTEGER DEFAULT 0, options TEXT DEFAULT '', img TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, user_id INTEGER, shop_id INTEGER, courier_id INTEGER, status TEXT DEFAULT 'new', subtotal REAL DEFAULT 0, delivery_fee REAL DEFAULT 10, discount REAL DEFAULT 0, total REAL DEFAULT 0, address TEXT, notes TEXT DEFAULT '', payment TEXT DEFAULT 'cash', created_by TEXT DEFAULT 'customer', approval TEXT DEFAULT 'none', rating INTEGER, created_at INTEGER, accepted_at INTEGER, picked_at INTEGER, delivered_at INTEGER, cancelled_at INTEGER, service_fee REAL DEFAULT 2.5, public_token TEXT);
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER, item_id INTEGER, name TEXT, price REAL, qty INTEGER);
CREATE TABLE IF NOT EXISTS trips (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, user_id INTEGER, driver_id INTEGER, from_label TEXT, to_label TEXT, km REAL DEFAULT 2.4, fare REAL DEFAULT 10, status TEXT DEFAULT 'searching', rating INTEGER, created_at INTEGER, started_at INTEGER, ended_at INTEGER, cancelled_at INTEGER);
CREATE TABLE IF NOT EXISTS coin_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, amount INTEGER, reason TEXT, ref TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS invites (token TEXT PRIMARY KEY, user_id INTEGER, expires_at INTEGER, used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS plays (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, game TEXT, coins INTEGER, day TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS order_chat (id INTEGER PRIMARY KEY AUTOINCREMENT, order_id INTEGER NOT NULL, user_id INTEGER, role TEXT, text TEXT, created_at INTEGER);
`);

try { db.exec('ALTER TABLE order_items ADD COLUMN img TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN shop_id INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN photo TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN must_set INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN demo INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN quote_status TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN quote_total REAL'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN quote_lines TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN quote_note TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN voice_audio TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN voice_mime TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN voice_summary TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN addr_audio TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN addr_mime TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE order_items ADD COLUMN note TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE order_items ADD COLUMN shop_id INTEGER'); } catch (e) {}
try { db.exec("ALTER TABLE items ADD COLUMN category TEXT DEFAULT ''"); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN multi_fee REAL DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN shops_count INTEGER DEFAULT 1'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN area TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN daily_no INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE orders ADD COLUMN day_key TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE users ADD COLUMN wallet REAL DEFAULT 0'); } catch (e) {}
db.exec("CREATE TABLE IF NOT EXISTS wallet_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, amount REAL NOT NULL, kind TEXT NOT NULL, reason TEXT DEFAULT '', ref TEXT DEFAULT '', created_at INTEGER)");
db.exec("CREATE TABLE IF NOT EXISTS recharge_codes (code TEXT PRIMARY KEY, amount REAL NOT NULL, used_by INTEGER, used_at INTEGER, created_at INTEGER)");
db.exec(`CREATE TABLE IF NOT EXISTS requests (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, user_id INTEGER NOT NULL, shop_id INTEGER, text TEXT NOT NULL, qty INTEGER DEFAULT 1, img TEXT DEFAULT '', status TEXT DEFAULT 'new', price REAL, admin_note TEXT DEFAULT '', order_id INTEGER, created_at INTEGER, quoted_at INTEGER, decided_at INTEGER)`);
const FEE_DEFAULTS = { delivery_fee: '10', service_fee: '2.5', multi_shop_fee: '10' };
for (const [k, v] of Object.entries(FEE_DEFAULTS)) db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?,?)').run(k, v);
db.prepare("UPDATE settings SET value='2.5' WHERE key='service_fee' AND value IN ('2','2.0')").run();
const setting = (k) => { const r = db.prepare('SELECT value FROM settings WHERE key=?').get(k); return Number(r ? r.value : FEE_DEFAULTS[k]); };
const DEFAULT_TIERS = [{ max: 2, fee: 10 }, { max: 4, fee: 14 }, { max: 7, fee: 20 }, { max: 12, fee: 28 }];
db.prepare('INSERT OR IGNORE INTO settings (key,value) VALUES (?,?)').run('delivery_tiers', JSON.stringify(DEFAULT_TIERS));
const deliveryTiers = () => {
  const r = db.prepare("SELECT value FROM settings WHERE key='delivery_tiers'").get();
  try {
    const a = JSON.parse(r ? r.value : '[]');
    if (!Array.isArray(a) || !a.length) return DEFAULT_TIERS;
    return a.map((x) => ({ max: Math.max(0, Number(x.max) || 0), fee: Math.max(0, Number(x.fee) || 0) })).sort((x, y) => x.max - y.max);
  } catch (e) { return DEFAULT_TIERS; }
};
const feeForKm = (km) => { const k = Math.max(0, Number(km) || 0); for (const t of deliveryTiers()) if (k <= t.max) return t.fee; return null; };
const maxDeliveryKm = () => deliveryTiers().reduce((a, t) => Math.max(a, t.max), 0);
const kmOf = (shopId) => { const s = db.prepare('SELECT distance_km FROM shops WHERE id=?').get(Number(shopId)); return s ? Number(s.distance_km) || 0 : 0; };
const now = () => Date.now();
const day = () => new Date().toISOString().slice(0, 10);
const hash = (p) => crypto.scryptSync(String(p), 'wasly', 32).toString('hex');
const code = (p) => p + '-' + String(Math.floor(1000 + Math.random() * 9000));
const ptoken = () => crypto.randomBytes(12).toString('base64url');
db.prepare('SELECT id FROM orders WHERE public_token IS NULL').all().forEach((r) => db.prepare('UPDATE orders SET public_token=? WHERE id=?').run(ptoken(), r.id));

// ---------- seed catalog ----------
const SEED = [
  ['قسم الفطار', 'breakfast', ['بشندي', 'علي مجدي', 'سر', 'مصطفي ابو عمر', 'احمد قدام المزلقان', 'ديعه', 'المجانين', 'أيوب', 'كشري الشيخ']],
  ['مطاعم', 'grill', ['المتوكل', 'مطعم حمزة', 'بيتزا العمدة', 'بيتزا المصري', 'Matio']],
  ['سوبر ماركت', 'market', ['ماركت عبدالعظيم', 'ماركت معتز', 'ماركت التحرير', 'ماركت خالد هنيدي', 'ماركت يحي', 'ماركت هيثم', 'ماركت عم هاني', 'ماركت مينا', 'ماركت بكري', 'ماركت اولاد خاطر']],
  ['قسم المجمدات', 'frozen', ['مجمدات الحراق', 'مجمدات ابو شامه', 'مجمدات مكه']],
  ['قسم الجزاره', 'butcher', ['ياسر عبدالكريم', 'مصطفي عبدالكريم', 'احمد سيف عبدالكريم', 'احمد عبدالكريم', 'ابو ياسين فراخ', 'المدينه المنوره', 'ام عبدالله', 'محمود الاكشه', 'ام جومانه', 'ام يوسف']],
  ['قسم الفطير', 'fateer', ['ام ابراهيم', 'ام سجده']],
  ['قسم المشويات', 'grill', ['ابو يوسف', 'ابو زين', 'الديب', 'الرشيدي', 'المصري']],
  ['قسم الحلويات', 'sweets', ['مكس بوم', 'لادوريه', 'مونجيني']],
  ['قسم التسالي', 'snacks', ['مقله العبد', 'مقله الفردوس', 'مقله الطيب']],
  ['قسم الادوات المنزلية', 'home', ['فريده']],
  ['قسم المفروشات', 'furniture', ['البدايه هوس']],
  ['قسم التكاتك', 'tuktuk', ['هايبر', 'بنده', 'بيم', 'كزيون']],
  ['صيدليات', 'pharmacy', ['صيدليه قها', 'صيدليه سامح خليل', 'صيدليه عبدالوادود']],
];

const MENUS = {
  breakfast: [['فول مدمس', 15, 'foul'], ['فول بالزيت الحار', 18, 'foul'], ['طعمية 3 حبات', 10, 'falafel'], ['ساندوتش طعمية', 12, 'falafel'], ['بسطرمة', 25, 'pastirma'], ['سجق', 30, 'sausage'], ['بيض مقلي', 15, 'eggs'], ['بيض بالبسطرمة', 30, 'eggs'], ['شكشوكة', 20, 'shakshuka'], ['بطاطس محمرة', 20, 'fries'], ['جبنة بيضاء', 20, 'cheese'], ['جبنة رومي', 30, 'cheese'], ['سلطة خضراء', 15, 'salad'], ['سلطة طحينة', 10, 'tahini'], ['عيش بلدي', 3, 'bread'], ['شاي', 5, 'tea'], ['شاي بلبن', 8, 'tea'], ['قهوة تركي', 10, 'coffee'], ['نسكافيه', 12, 'coffee'], ['عصير مانجا', 15, 'juice'], ['مياه', 5, 'water'], ['بيبسي', 10, 'soda'], ['حلاوة طحينية', 15, 'halva'], ['عسل', 25, 'honey']],
  market: [['أرز 1 كيلو', 32, 'rice'], ['أرز 5 كيلو', 155, 'rice'], ['سكر 1 كيلو', 38, 'sugar'], ['زيت 1 لتر', 75, 'oil'], ['زيت 2.5 لتر', 180, 'oil'], ['لبن 1 لتر', 35, 'milk'], ['لبن بودرة 400 جم', 95, 'milk'], ['مكرونة 500 جم', 18, 'pasta'], ['مكرونة 1 كيلو', 30, 'pasta'], ['مياه 1.5 لتر', 7, 'water'], ['مياه 6×1.5', 30, 'water'], ['بيض 15 حبة', 95, 'eggcarton'], ['بيض 30 حبة', 185, 'eggcarton'], ['جبنة رومي 250 جم', 90, 'cheese'], ['جبنة بيضاء 500 جم', 60, 'cheese'], ['جبنة شيدر 200 جم', 75, 'cheese'], ['زبدة 250 جم', 85, 'butter'], ['سمنة 500 جم', 120, 'ghee'], ['دقيق 1 كيلو', 22, 'flour'], ['شاي 250 جم', 65, 'tea'], ['قهوة 200 جم', 90, 'coffee'], ['صابون 3 قطع', 45, 'soap'], ['مسحوق غسيل 3 كيلو', 180, 'detergent'], ['مناديل 5 علب', 60, 'tissues'], ['طماطم 1 كيلو', 15, 'tomato'], ['بطاطس 1 كيلو', 18, 'potato'], ['بصل 1 كيلو', 12, 'onion'], ['خيار 1 كيلو', 15, 'cucumber'], ['ليمون 1 كيلو', 25, 'lemon'], ['تفاح 1 كيلو', 45, 'apple'], ['موز 1 كيلو', 30, 'banana'], ['برتقال 1 كيلو', 20, 'orange']],
  frozen: [['كفتة مجمدة 500 جم', 120, 'kofta'], ['بسلة مجمدة 400 جم', 35, 'peas'], ['بطاطس شيبسي مجمدة', 45, 'frozenfries'], ['ورق عنب مجمد', 60, 'vineleaves'], ['ملوخية مجمدة', 40, 'molokhia'], ['بامية مجمدة', 45, 'okra'], ['فراولة مجمدة', 70, 'strawberry'], ['سمك فيليه مجمد 1 كيلو', 190, 'fish'], ['جمبري مجمد 500 جم', 220, 'shrimp'], ['رقاق مجمد', 35, 'flatbread'], ['جلاش مجمد', 40, 'kunafa'], ['ايس كريم 1 لتر', 85, 'icecream']],
  butcher: [['لحمة بقري 1 كيلو', 380, 'beef'], ['لحمة كندوز 1 كيلو', 350, 'beef'], ['كفتة 1 كيلو', 320, 'mince'], ['فراخ بلدي 1 كيلو', 160, 'chicken'], ['فراخ بيضاء 1 كيلو', 120, 'chicken'], ['سجق 500 جم', 140, 'sausage'], ['ريش ضاني 1 كيلو', 450, 'lambshops'], ['كبدة 1 كيلو', 220, 'liver'], ['مفروم 1 كيلو', 300, 'mince'], ['حمام زوج', 90, 'pigeon'], ['بط 1 كيلو', 180, 'duck'], ['تنظيف وتقطيع', 10, 'knife']],
  fateer: [['فطيرة مشلتت', 25, 'flatbread'], ['فطيرة جبنة', 30, 'cheesepie'], ['فطيرة لحمة', 40, 'meatpie'], ['فطيرة سجق', 35, 'sausage'], ['فطيرة بسطرمة', 45, 'pastirma'], ['مشلتت بالعسل', 35, 'honey'], ['فطيرة سبانخ', 30, 'spinach'], ['فطيرة كفتة', 45, 'kofta'], ['رقاق باللحمة', 60, 'meatpie'], ['جلاش باللبن', 50, 'kunafa']],
  grill: [['ربع فرخة مشوي', 90, 'roastchicken'], ['نصف فرخة مشوي', 160, 'roastchicken'], ['فرخة كاملة مشوية', 300, 'roastchicken'], ['كفتة مشوية 100 جم', 45, 'grillkofta'], ['ريش مشوية', 150, 'lambshops'], ['حمام مشوي', 120, 'pigeon'], ['سجق مشوي', 60, 'sausage'], ['طرب مشوي', 80, 'kofta'], ['كبدة مشوية', 70, 'liver'], ['عيش بلدي', 3, 'bread'], ['سلطة خضراء', 15, 'salad'], ['طحينة', 10, 'tahini']],
  sweets: [['بسبوسة 1 كيلو', 110, 'basbousa'], ['كنافة 1 كيلو', 140, 'kunafa'], ['كنافة بالقشطة 1 كيلو', 180, 'kunafa'], ['بقلاوة 1 كيلو', 220, 'baklava'], ['بتي فور 1 كيلو', 180, 'cookies'], ['حلاوة جبن 1 كيلو', 130, 'halva'], ['رز بلبن', 15, 'ricepudding'], ['ام علي', 35, 'ommali'], ['قطايف 1 كيلو', 120, 'qatayef'], ['دوناتس', 25, 'donuts']],
  snacks: [['لب سوري 100 جم', 25, 'seeds'], ['سوداني مملح 100 جم', 20, 'peanuts'], ['فصفص 100 جم', 15, 'sunflower'], ['مكسرات مشكلة 250 جم', 90, 'nuts'], ['كاجو 100 جم', 120, 'cashew'], ['بندق 100 جم', 110, 'hazelnut'], ['فشار 100 جم', 10, 'popcorn'], ['شيبسي', 20, 'chips'], ['بسكويت', 15, 'biscuit'], ['شوكولاتة', 25, 'chocolate']],
  home: [['طقم كوبايات 6', 120, 'glasses'], ['مقلاة 24 سم', 180, 'pan'], ['طقم أطباق 12', 250, 'plate'], ['كوب شاي', 25, 'glasses'], ['صحن تقديم', 90, 'plate'], ['طقم ملاعق 12', 75, 'cutlery'], ['حلة 5 لتر', 320, 'pot'], ['كاتيل', 150, 'kettle']],
  furniture: [['طقم ملايات', 200, 'sheets'], ['مرتبة قطن', 350, 'mattress'], ['بطانية صوف', 400, 'blanket'], ['وسادة', 80, 'pillow'], ['طقم فوط', 150, 'towel'], ['كوفرتة', 250, 'blanket'], ['ستارة', 300, 'curtain']],
  tuktuk: [['مشوار قصير', 10, 'cover-tuktuk'], ['مشوار للسوق', 15, 'cover-tuktuk'], ['مشوار للقليوب', 25, 'cover-tuktuk']],
  pharmacy: [['بنادول 24 قرص', 25, 'pills'], ['فيتامين سي', 60, 'vitamin'], ['كمامات 5 حبات', 20, 'masks'], ['مطهر 1 لتر', 70, 'disinfectant'], ['بانادول اكسترا', 35, 'pills'], ['شراب كحة', 45, 'syrup'], ['لاصق جروح', 15, 'bandage'], ['قطن طبي', 20, 'cotton'], ['ميزان حرارة', 90, 'thermometer'], ['كريم حروق', 40, 'cream']],
};

// each shop gets its own selection + prices so no two shops look identical
function shopMenu(icon, shopIndex) {
  const pool = MENUS[icon] || [];
  if (!pool.length) return [];
  const start = (shopIndex * 3) % pool.length;
  const count = Math.min(pool.length, 8 + (shopIndex % 4) * 2);
  const out = [];
  for (let i = 0; i < count; i++) {
    const [name, base, img] = pool[(start + i) % pool.length];
    const jitter = 0.92 + (((shopIndex * 7 + i * 3) % 6) * 0.03);
    const price = Math.max(3, Math.round(base * jitter / 5) * 5);
    out.push([name, price, img]);
  }
  return out;
}

// مرة واحدة: منيو الأصناف الوهمية اللي كانت في المحلات اللي مبعتتش صور منيو
try {
  const flag = db.prepare("SELECT value FROM settings WHERE key='menus_cleaned_v1'").get();
  if (!flag) {
    db.exec("DELETE FROM items WHERE shop_id NOT IN (SELECT id FROM shops WHERE name='الديب')");
    db.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('menus_cleaned_v1','1')").run();
  }
} catch (e) {}
if (!db.prepare('SELECT COUNT(*) c FROM sections').get().c) {
  const insSec = db.prepare('INSERT INTO sections (name, icon, sort) VALUES (?,?,?)');
  const insShop = db.prepare('INSERT INTO shops (section_id, name, tagline, rating, reviews, minutes, distance_km, badge, sort, img) VALUES (?,?,?,?,?,?,?,?,?,?)');
  const insItem = db.prepare('INSERT INTO items (shop_id, name, price, sort, img) VALUES (?,?,?,?,?)');
  SEED.forEach(([name, icon, shops], si) => {
    const r = insSec.run(name, icon, si);
    const sid = Number(r.lastInsertRowid);
    shops.forEach((shop, i) => {
      const tag = { breakfast: 'فطار بلدي طازة', market: 'بقالة وطلبات البيت', butcher: 'لحوم وفراخ طازة', grill: 'مشويات على الفحم', sweets: 'حلويات شرقية وغربية', pharmacy: 'دوا وصيدلية', frozen: 'مجمدات', fateer: 'فطير مشلتت', snacks: 'تسالي ومكسرات', home: 'أدوات منزلية', furniture: 'مفروشات', tuktuk: 'مشاوير توكتوك' }[icon] || '';
      const sr = insShop.run(sid, shop, tag, (4.5 + Math.random() * 0.5).toFixed(1), 20 + Math.floor(Math.random() * 300), 15 + Math.floor(Math.random() * 25), (0.4 + Math.random() * 3).toFixed(1), i === 0 ? 'الأكثر طلباً' : '', i, '/img/cover-' + icon + '.jpg');
      const shopId = Number(sr.lastInsertRowid);
      // المطاعم اللي مبعتتش صور منيو بتفضل من غير منيو خالص — العميل بيكتب طلبه أو بيسجله بالصوت
      if (shop === 'الديب') shopMenu(icon, i).forEach(([n, p, im], k) => insItem.run(shopId, n, p, k, '/img/' + im + '.jpg'));
    });
  });
}

// demo couriers (opt-in only: needs a password from the environment, no credential in code)
const DEMO_PASSWORD = process.env.WASLY_DEMO_PASSWORD || '';
if (DEMO_PASSWORD && !db.prepare('SELECT COUNT(*) c FROM users').get().c) {
  const ins = db.prepare('INSERT INTO users (phone, name, password_hash, role, address, coins, online, lat, lng, loc_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
  ins.run('01111111111', 'أحمد صابر', hash(DEMO_PASSWORD), 'courier', '', 0, 1, 30.2851, 31.2011, now());
  ins.run('01222222222', 'محمد عبد الله', hash(DEMO_PASSWORD), 'courier', '', 0, 1, 30.2812, 31.2068, now());
  ins.run('01333333333', 'محمود السيد', hash(DEMO_PASSWORD), 'courier', '', 0, 0, 30.2799, 31.1993, now());
}

// ---------- app ----------
const app = express();
app.use(express.json({ limit: '8mb' }));
app.use(express.static(path.join(__dirname, 'public'), { maxAge: 0, etag: true }));

const COIN = { order: 50, toktok: 30, game: 5 };
const DISCOUNT_CAP = 15;

function auth(req, res, next) {
  const t = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('w_token='));
  const token = t ? decodeURIComponent(t.slice(8)) : null;
  if (token) {
    const row = db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?').get(token);
    if (row) { req.user = row; req.token = token; }
  }
  next();
}
// ----- live updates (SSE) -----
const sseClients = new Set();
const lastLocPush = new Map();
function sseSend(c, event, data) { try { c.res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n'); } catch (e) {} }
function sseTo(userId, event, data) { for (const c of sseClients) if (c.userId === Number(userId)) sseSend(c, event, data); }
function sseRole(role, event, data) { for (const c of sseClients) if (c.role === role) sseSend(c, event, data); }
function notifyOrder(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(orderId));
  if (!o) return;
  const payload = { id: o.id, status: o.status, courier_id: o.courier_id, no: o.daily_no, total: o.total };
  sseTo(o.user_id, 'order:update', payload);
  if (o.courier_id) sseTo(o.courier_id, 'order:update', payload);
  sseRole('admin', 'order:update', payload);
}

// ----- FCM push (HTTP v1) — يعمل فقط لو FCM_SERVICE_ACCOUNT موجود في البيئة -----
const FCM_SA = (() => { try { return JSON.parse(process.env.FCM_SERVICE_ACCOUNT || 'null'); } catch (e) { return null; } })();
let FCM_CACHE = { token: null, exp: 0 };
function b64url(x) { return Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
async function fcmAccessToken() {
  if (!FCM_SA) return null;
  if (FCM_CACHE.token && Date.now() < FCM_CACHE.exp - 60000) return FCM_CACHE.token;
  const iat = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = b64url(JSON.stringify({ iss: FCM_SA.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: FCM_SA.token_uri || 'https://oauth2.googleapis.com/token', iat, exp: iat + 3600 }));
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(header + '.' + claim);
  const sig = signer.sign(FCM_SA.private_key).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: header + '.' + claim + '.' + sig });
  const r = await fetch(FCM_SA.token_uri || 'https://oauth2.googleapis.com/token', { method: 'POST', body });
  if (!r.ok) return null;
  const d = await r.json();
  FCM_CACHE = { token: d.access_token, exp: Date.now() + (d.expires_in || 3600) * 1000 };
  return FCM_CACHE.token;
}
async function sendPush(userIds, title, body, data) {
  try {
    if (!FCM_SA) return { sent: 0, reason: 'no service account' };
    const ids = (userIds && userIds.length) ? userIds : null;
    const rows = ids
      ? db.prepare('SELECT token FROM push_tokens WHERE user_id IN (' + ids.map(() => '?').join(',') + ')').all(...ids)
      : db.prepare('SELECT token FROM push_tokens').all();
    if (!rows.length) return { sent: 0, reason: 'no tokens' };
    const at = await fcmAccessToken();
    if (!at) return { sent: 0, reason: 'no access token' };
    let sent = 0;
    for (const row of rows) {
      const msg = { message: { token: row.token, notification: { title, body }, data: Object.fromEntries(Object.entries(data || {}).map(([k, v]) => [k, String(v)])) } };
      const r = await fetch('https://fcm.googleapis.com/v1/projects/' + FCM_SA.project_id + '/messages:send', { method: 'POST', headers: { Authorization: 'Bearer ' + at, 'Content-Type': 'application/json' }, body: JSON.stringify(msg) });
      if (r.ok) sent++;
      else if (r.status === 404 || r.status === 400) { try { db.prepare('DELETE FROM push_tokens WHERE token=?').run(row.token); } catch (e) {} }
    }
    return { sent };
  } catch (e) { return { sent: 0, reason: String(e).slice(0, 80) }; }
}

function notifyNewOrder(orderId) {
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(orderId));
  if (!o) return;
  const shop = o.shop_id ? db.prepare('SELECT name FROM shops WHERE id=?').get(o.shop_id) : null;
  const payload = { id: o.id, no: o.daily_no, shop_name: shop ? shop.name : 'طلب خاص', total: o.total, area: o.area || '', address: o.address, shops_count: o.shops_count || 1, at: now() };
  sseRole('courier', 'order:new', payload);
  sseRole('admin', 'order:new', payload);
  sseTo(o.user_id, 'order:update', { id: o.id, status: o.status, no: o.daily_no });
  const couriers = db.prepare("SELECT id FROM users WHERE role='courier'").all().map((x) => x.id);
  const admins = db.prepare("SELECT id FROM users WHERE role='admin'").all().map((x) => x.id);
  sendPush([...couriers, ...admins], 'وصلي · طلب جديد #' + (o.daily_no || ''), (payload.shop_name || '') + ' · ' + Math.round(o.total) + ' ج' + (o.area ? ' · ' + o.area : ''), { orderId: o.id, kind: 'order' });
}

// ----- daily order number: 1,2,3 ... resets at midnight (Cairo) -----
const CAIRO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' });
const dayKey = () => CAIRO_DAY.format(new Date());
function stampDailyNo(id) {
  const k = dayKey();
  db.prepare('UPDATE orders SET day_key=?, daily_no=(SELECT COALESCE(MAX(daily_no),0)+1 FROM orders WHERE day_key=?) WHERE id=?').run(k, k, Number(id));
  const row = db.prepare('SELECT daily_no FROM orders WHERE id=?').get(Number(id));
  return row ? row.daily_no : null;
}

app.use(auth);

// live updates: needs a signed-in user, so it is registered after the auth middleware
app.get('/api/events', (req, res) => {
  if (!req.user) return res.status(401).end();
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 2000\n\n');
  const client = { res, userId: req.user.id, role: req.user.role };
  sseClients.add(client);
  const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) {} }, 20000);
  req.on('close', () => { clearInterval(hb); sseClients.delete(client); });
});


function need(req, res, roles) {
  if (!req.user) { res.status(401).json({ error: 'سجّل الدخول الأول' }); return false; }
  if (roles && !roles.includes(req.user.role)) { res.status(403).json({ error: 'مش مسموح' }); return false; }
  if (roles && roles.includes('admin') && req.user.role === 'admin' && !isAdminPhone(req.user.phone)) {
    res.status(403).json({ error: 'الرقم ده مش من أرقام الإدارة' });
    return false;
  }
  return true;
}
const publicUser = (u) => ({ id: u.id, phone: u.phone, name: u.name, role: u.role, address: u.address, coins: u.coins, wallet: Math.round((Number(u.wallet) || 0) * 100) / 100, shop_id: u.shop_id || null, photo: u.photo || '' });
const masked = (phone) => phone ? phone.slice(0, 3) + '*****' + phone.slice(-2) : '';

// ----- auth -----
const loginHits = new Map();
app.post('/api/auth/signup', (req, res) => {
  const { phone, password, name } = req.body || {};
  if (!/^01\d{9}$/.test(String(phone || ''))) return res.status(400).json({ error: 'اكتب رقم موبايل مصري صحيح' });
  const pwBad = passwordProblem(password, phone);
  if (pwBad) return res.status(400).json({ error: pwBad });
  if (db.prepare('SELECT id FROM users WHERE phone=?').get(phone)) return res.status(409).json({ error: 'الرقم مسجل قبل كده' });
  const r = db.prepare('INSERT INTO users (phone, name, password_hash, role, created_at) VALUES (?,?,?,?,?)')
    .run(String(phone), name || 'عميل', hash(password), 'customer', now());
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, Number(r.lastInsertRowid), now());
  res.setHeader('Set-Cookie', `w_token=${token}; Path=/; Max-Age=31536000; SameSite=Lax`);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid))) });
});


// ----- سياسة الباسورد: 8 حروف على الأقل، ومش رقم الموبايل ولا باسورد شائع -----
const WEAK_PW = new Set(['12345678','123456789','1234567890','22222222','11111111','00000000','password','pass1234','wasly123','qwerty123','admin123','12341234','87654321']);
function passwordProblem(pw, phone) {
  const v = String(pw || '');
  if (v.length < 8) return 'الباسورد 8 حروف على الأقل';
  if (v.length > 72) return 'الباسورد طويل أوي';
  if (WEAK_PW.has(v.toLowerCase())) return 'الباسورد ده سهل جدًا — اختار حاجة تانية';
  if (phone && v === String(phone)) return 'مينفعش الباسورد يكون رقم الموبايل نفسه';
  if (/^(\d)\1{7,}$/.test(v)) return 'مينفعش الباسورد يكون رقم مكرر';
  return null;
}

app.post('/api/auth/login', (req, res) => {
  const { phone, password } = req.body || {};
  const k = String(phone || '');
  const h = loginHits.get(k) || { n: 0, until: 0 };
  if (h.until > now()) return res.status(429).json({ error: 'حاول تاني بعد شوية' });
  const u = db.prepare('SELECT * FROM users WHERE phone=?').get(k);
  if (u && u.must_set) return res.status(409).json({ error: 'حدد باسوردك الأول', must_set: true, phone: u.phone });
  if (!u || u.password_hash !== hash(password)) {
    h.n++; if (h.n >= 8) { h.until = now() + 15 * 60 * 1000; h.n = 0; }
    loginHits.set(k, h);
    return res.status(401).json({ error: 'الرقم أو الباسورد غلط' });
  }
  loginHits.delete(k);
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, u.id, now());
  res.setHeader('Set-Cookie', `w_token=${token}; Path=/; Max-Age=31536000; SameSite=Lax`);
  res.json({ user: publicUser(u) });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.token) db.prepare('DELETE FROM sessions WHERE token=?').run(req.token);
  res.setHeader('Set-Cookie', 'w_token=; Path=/; Max-Age=0');
  res.json({ ok: true });
});

// set a password for an account that was created without one (first login)
app.post('/api/auth/setpass', (req, res) => {
  const { phone, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE phone=?').get(String(phone || '').trim());
  if (!u || !u.must_set) return res.status(400).json({ error: 'الحساب ده مش محتاج تحديد باسورد' });
  if (now() - Number(u.created_at || 0) > 7 * 24 * 60 * 60 * 1000) return res.status(400).json({ error: 'انتهت مدة تحديد الباسورد — اطلب من الإدارة مساعدة' });
  const pwBad = passwordProblem(password, phone);
  if (pwBad) return res.status(400).json({ error: pwBad });
  db.prepare('UPDATE users SET password_hash=?, must_set=0 WHERE id=?').run(hash(String(password)), u.id);
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, u.id, now());
  res.setHeader('Set-Cookie', `w_token=${token}; Path=/; Max-Age=31536000; SameSite=Lax`);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(u.id)) });
});

// change your own password any time
app.post('/api/me/password', (req, res) => {
  if (!need(req, res)) return;
  const { old, next } = req.body || {};
  if (!next || String(next).length < 6) return res.status(400).json({ error: 'الباسورد الجديد 6 حروف على الأقل' });
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id);
  if (u.password_hash !== hash(String(old || ''))) return res.status(400).json({ error: 'الباسورد الحالي غلط' });
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hash(String(next)), u.id);
  res.json({ ok: true });
});

app.get('/api/me', (req, res) => res.json({ user: req.user ? publicUser(req.user) : null }));
app.post('/api/me/photo', (req, res) => {
  if (!need(req, res)) return;
  const img = String((req.body || {}).img || '');
  if (img && !/^data:image\/(jpeg|png|webp);base64,/.test(img)) return res.status(400).json({ error: 'الصورة مش مقروءة' });
  if (img.length > 900000) return res.status(400).json({ error: 'الصورة كبيرة — جرّب صورة أصغر' });
  db.prepare('UPDATE users SET photo=? WHERE id=?').run(img, req.user.id);
  res.json({ ok: true, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});
app.post('/api/me/address', (req, res) => {
  if (!need(req, res)) return;
  db.prepare('UPDATE users SET address=? WHERE id=?').run(String(req.body.address || ''), req.user.id);
  res.json({ ok: true });
});

// ----- posts (feed, 24h auto-expire) -----
db.exec(`CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, body TEXT DEFAULT '', img TEXT DEFAULT '', created_at INTEGER);
CREATE TABLE IF NOT EXISTS post_likes (post_id INTEGER, user_id INTEGER, kind TEXT, created_at INTEGER, PRIMARY KEY(post_id,user_id));
CREATE TABLE IF NOT EXISTS post_comments (id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, user_id INTEGER, body TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS reports (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, target_id INTEGER, user_id INTEGER, reason TEXT, created_at INTEGER);
CREATE TABLE IF NOT EXISTS blocks (blocker_id INTEGER, blocked_id INTEGER, created_at INTEGER, PRIMARY KEY(blocker_id,blocked_id));`);
const POST_TTL = 24 * 60 * 60 * 1000;
const REACTS = ['like', 'love', 'haha', 'wow'];
const noPhone = (t) => String(t || '').replace(/(\+?2?0?1\d{9})/g, '•••••');
function purgePosts() {
  const cut = now() - POST_TTL;
  const dead = db.prepare('SELECT id FROM posts WHERE created_at < ?').all(cut).map((r) => r.id);
  for (const id of dead) {
    db.prepare('DELETE FROM post_comments WHERE post_id=?').run(id);
    db.prepare('DELETE FROM post_likes WHERE post_id=?').run(id);
    db.prepare('DELETE FROM posts WHERE id=?').run(id);
  }
  return dead.length;
}
setInterval(() => { try { purgePosts(); } catch (e) {} }, 10 * 60 * 1000);
const postAuthor = (id) => { const u = db.prepare('SELECT id,name,photo FROM users WHERE id=?').get(id); return { id, name: (u && u.name) || 'مستخدم', photo: (u && u.photo) || '' }; };
function postView(p, me) {
  const counts = {}; REACTS.forEach((k) => (counts[k] = 0));
  db.prepare('SELECT kind, COUNT(*) c FROM post_likes WHERE post_id=? GROUP BY kind').all(p.id).forEach((r) => { if (counts[r.kind] !== undefined) counts[r.kind] = r.c; });
  const mine = db.prepare('SELECT kind FROM post_likes WHERE post_id=? AND user_id=?').get(p.id, me);
  const cc = db.prepare('SELECT COUNT(*) c FROM post_comments WHERE post_id=?').get(p.id).c;
  return { id: p.id, body: p.body, img: p.img, created_at: p.created_at, left_ms: Math.max(0, p.created_at + POST_TTL - now()), mine: p.user_id === me, author: postAuthor(p.user_id), counts, my_reaction: mine ? mine.kind : null, comments_count: cc };
}
const hiddenIds = (me) => {
  const a = db.prepare('SELECT blocked_id id FROM blocks WHERE blocker_id=?').all(me).map((r) => r.id);
  const b = db.prepare('SELECT blocker_id id FROM blocks WHERE blocked_id=?').all(me).map((r) => r.id);
  return new Set([...a, ...b]);
};
// ----- stories: 24h photos and text, seen by anyone, deleted by the owner -----
db.exec(`CREATE TABLE IF NOT EXISTS stories (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT DEFAULT 'text', media TEXT DEFAULT '', text TEXT DEFAULT '', bg TEXT DEFAULT 'a', created_at INTEGER, expires_at INTEGER);
CREATE TABLE IF NOT EXISTS story_views (story_id INTEGER NOT NULL, viewer_id INTEGER NOT NULL, created_at INTEGER, PRIMARY KEY (story_id, viewer_id))`);
const STORY_TTL = 24 * 60 * 60 * 1000;
function purgeStories() {
  const dead = db.prepare('SELECT id FROM stories WHERE expires_at < ?').all(now()).map((r) => r.id);
  for (const id of dead) {
    db.prepare('DELETE FROM story_views WHERE story_id=?').run(id);
    db.prepare('DELETE FROM stories WHERE id=?').run(id);
  }
  return dead.length;
}
setInterval(() => { try { purgeStories(); } catch (e) {} }, 10 * 60 * 1000);
function storyView(s, me) {
  return {
    id: s.id, kind: s.kind, media: s.media, text: s.text, bg: s.bg, created_at: s.created_at,
    left_ms: Math.max(0, s.expires_at - now()), mine: s.user_id === me,
    seen: !!db.prepare('SELECT 1 x FROM story_views WHERE story_id=? AND viewer_id=?').get(s.id, me),
  };
}
app.get('/api/stories', (req, res) => {
  if (!need(req, res)) return;
  purgeStories();
  const hide = hiddenIds(req.user.id);
  const rows = db.prepare('SELECT * FROM stories WHERE expires_at > ? ORDER BY created_at ASC').all(now()).filter((s) => !hide.has(s.user_id));
  const groups = [];
  const byUser = new Map();
  for (const s of rows) {
    if (!byUser.has(s.user_id)) { const g = { user: postAuthor(s.user_id), items: [] }; byUser.set(s.user_id, g); groups.push(g); }
    byUser.get(s.user_id).items.push(storyView(s, req.user.id));
  }
  groups.forEach((g) => { g.unseen = g.items.some((i) => !i.seen && !i.mine); g.count = g.items.length; });
  groups.sort((a, b) => (b.unseen ? 1 : 0) - (a.unseen ? 1 : 0) || b.items[b.items.length - 1].created_at - a.items[a.items.length - 1].created_at);
  res.json({ groups, mine_count: rows.filter((s) => s.user_id === req.user.id).length });
});
app.post('/api/stories', (req, res) => {
  if (!need(req, res)) return;
  const b = req.body || {};
  const kind = b.kind === 'photo' ? 'photo' : 'text';
  const media = String(b.media || '');
  const text = noPhone(String(b.text || '').trim()).slice(0, 140);
  const bg = /^[a-e]$/.test(String(b.bg || '')) ? String(b.bg) : 'a';
  if (kind === 'photo' && !/^data:image\/(jpeg|png|webp);base64,/.test(media)) return res.status(400).json({ error: 'الصورة مش مقروءة' });
  if (kind === 'photo' && media.length > 1400000) return res.status(400).json({ error: 'الصورة كبيرة — جرّب صورة أصغر' });
  if (kind === 'text' && !text) return res.status(400).json({ error: 'اكتب حاجة في الستوري' });
  const n = db.prepare('SELECT COUNT(*) c FROM stories WHERE user_id=? AND expires_at > ?').get(req.user.id, now()).c;
  if (n >= 10) return res.status(429).json({ error: 'عندك ١٠ ستوريهات — استنى واحدة تخلص' });
  const t = now();
  const r = db.prepare('INSERT INTO stories (user_id, kind, media, text, bg, created_at, expires_at) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, kind, kind === 'photo' ? media : '', text, bg, t, t + STORY_TTL);
  res.json({ ok: true, story: storyView(db.prepare('SELECT * FROM stories WHERE id=?').get(Number(r.lastInsertRowid)), req.user.id) });
});
app.post('/api/stories/:id/view', (req, res) => {
  if (!need(req, res)) return;
  const s = db.prepare('SELECT * FROM stories WHERE id=?').get(Number(req.params.id));
  if (!s || s.expires_at < now()) return res.status(404).json({ error: 'الستوري مش موجود' });
  db.prepare('INSERT OR IGNORE INTO story_views (story_id, viewer_id, created_at) VALUES (?,?,?)').run(s.id, req.user.id, now());
  res.json({ ok: true, views: db.prepare('SELECT COUNT(*) c FROM story_views WHERE story_id=?').get(s.id).c });
});
app.get('/api/stories/mine', (req, res) => {
  if (!need(req, res)) return;
  purgeStories();
  const rows = db.prepare('SELECT * FROM stories WHERE user_id=? AND expires_at > ? ORDER BY created_at DESC').all(req.user.id, now());
  const stories = rows.map((s) => ({
    ...storyView(s, req.user.id),
    views: db.prepare('SELECT COUNT(*) c FROM story_views WHERE story_id=?').get(s.id).c,
    viewers: db.prepare('SELECT viewer_id, created_at FROM story_views WHERE story_id=? ORDER BY created_at DESC LIMIT 30').all(s.id)
      .map((v) => ({ ...postAuthor(v.viewer_id), at: v.created_at })),
  }));
  res.json({ stories });
});
app.post('/api/stories/:id/delete', (req, res) => {
  if (!need(req, res)) return;
  const s = db.prepare('SELECT * FROM stories WHERE id=?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'الستوري مش موجود' });
  if (s.user_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'مش مسموح' });
  db.prepare('DELETE FROM story_views WHERE story_id=?').run(s.id);
  db.prepare('DELETE FROM stories WHERE id=?').run(s.id);
  res.json({ ok: true });
});

app.get('/api/posts', (req, res) => {
  if (!need(req, res)) return;
  purgePosts();
  const limit = Math.min(10, Math.max(1, Number(req.query.limit) || 6));
  const before = Number(req.query.before) || 0;
  const hide = hiddenIds(req.user.id);
  const rows = before
    ? db.prepare('SELECT * FROM posts WHERE created_at < ? AND created_at > ? ORDER BY created_at DESC LIMIT 40').all(before, now() - POST_TTL)
    : db.prepare('SELECT * FROM posts WHERE created_at > ? ORDER BY created_at DESC LIMIT 40').all(now() - POST_TTL);
  const list = rows.filter((p) => !hide.has(p.user_id)).slice(0, limit).map((p) => postView(p, req.user.id));
  res.json({ posts: list, more: rows.filter((p) => !hide.has(p.user_id)).length > limit });
});
app.post('/api/posts', (req, res) => {
  if (!need(req, res)) return;
  const b = req.body || {};
  const body = noPhone(String(b.body || '').trim()).slice(0, 1000);
  const img = String(b.img || '');
  if (!body && !img) return res.status(400).json({ error: 'اكتب حاجة أو حط صورة' });
  if (img && !/^data:image\/(jpeg|png|webp);base64,/.test(img)) return res.status(400).json({ error: 'الصورة مش مقروءة' });
  if (img.length > 1200000) return res.status(400).json({ error: 'الصورة كبيرة — جرّب صورة أصغر' });
  const mine = db.prepare('SELECT COUNT(*) c FROM posts WHERE user_id=? AND created_at > ?').get(req.user.id, now() - 60 * 1000).c;
  if (mine >= 3) return res.status(429).json({ error: 'استنى شوية قبل ما تنشر تاني' });
  const r = db.prepare('INSERT INTO posts (user_id, body, img, created_at) VALUES (?,?,?,?)').run(req.user.id, body, img, now());
  const newPost = db.prepare('SELECT * FROM posts WHERE id=?').get(Number(r.lastInsertRowid));
  try { const author = db.prepare('SELECT name FROM users WHERE id=?').get(req.user.id); sendPush(null, 'وصلي · منشور جديد', (author ? author.name + ': ' : '') + (body ? body.slice(0, 80) : 'صورة جديدة'), { postId: newPost.id, kind: 'post' }); } catch (e) {}
  res.json({ post: postView(newPost, req.user.id) });
});
app.post('/api/posts/:id/react', (req, res) => {
  if (!need(req, res)) return;
  const id = Number(req.params.id);
  const kind = String((req.body || {}).kind || 'like');
  if (!REACTS.includes(kind)) return res.status(400).json({ error: 'تفاعل غير معروف' });
  const p = db.prepare('SELECT * FROM posts WHERE id=?').get(id);
  if (!p) return res.status(404).json({ error: 'البوست مش موجود' });
  const cur = db.prepare('SELECT kind FROM post_likes WHERE post_id=? AND user_id=?').get(id, req.user.id);
  if (cur && cur.kind === kind) db.prepare('DELETE FROM post_likes WHERE post_id=? AND user_id=?').run(id, req.user.id);
  else db.prepare('INSERT INTO post_likes (post_id,user_id,kind,created_at) VALUES (?,?,?,?) ON CONFLICT(post_id,user_id) DO UPDATE SET kind=excluded.kind').run(id, req.user.id, kind, now());
  res.json({ post: postView(p, req.user.id) });
});
app.get('/api/posts/:id/comments', (req, res) => {
  if (!need(req, res)) return;
  const id = Number(req.params.id);
  const rows = db.prepare('SELECT * FROM post_comments WHERE post_id=? ORDER BY created_at ASC LIMIT 100').all(id);
  res.json({ comments: rows.map((c) => ({ id: c.id, body: c.body, created_at: c.created_at, mine: c.user_id === req.user.id, author: postAuthor(c.user_id) })) });
});
app.post('/api/posts/:id/comments', (req, res) => {
  if (!need(req, res)) return;
  const id = Number(req.params.id);
  const body = noPhone(String((req.body || {}).body || '').trim()).slice(0, 300);
  if (!body) return res.status(400).json({ error: 'اكتب تعليق' });
  if (!db.prepare('SELECT id FROM posts WHERE id=?').get(id)) return res.status(404).json({ error: 'البوست مش موجود' });
  db.prepare('INSERT INTO post_comments (post_id,user_id,body,created_at) VALUES (?,?,?,?)').run(id, req.user.id, body, now());
  res.json({ ok: true });
});
app.post('/api/posts/:id/report', (req, res) => {
  if (!need(req, res)) return;
  const id = Number(req.params.id);
  const reason = String((req.body || {}).reason || '').slice(0, 200);
  db.prepare('INSERT INTO reports (kind,target_id,user_id,reason,created_at) VALUES (?,?,?,?,?)').run('post', id, req.user.id, reason, now());
  db.prepare('DELETE FROM posts WHERE id=? AND user_id=?').run(id, req.user.id);
  res.json({ ok: true });
});
app.post('/api/users/:id/block', (req, res) => {
  if (!need(req, res)) return;
  const id = Number(req.params.id);
  if (!id || id === req.user.id) return res.status(400).json({ error: 'مش ممكن' });
  const cur = db.prepare('SELECT 1 FROM blocks WHERE blocker_id=? AND blocked_id=?').get(req.user.id, id);
  if (cur) db.prepare('DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?').run(req.user.id, id);
  else db.prepare('INSERT INTO blocks (blocker_id,blocked_id,created_at) VALUES (?,?,?)').run(req.user.id, id, now());
  res.json({ blocked: !cur });
});

// ----- catalog -----
app.get('/api/catalog', (req, res) => {
  const sections = db.prepare('SELECT * FROM sections ORDER BY sort').all();
  const shops = db.prepare('SELECT * FROM shops ORDER BY sort').all();
  const counts = db.prepare('SELECT section_id, COUNT(*) c FROM shops GROUP BY section_id').all();
  const cmap = Object.fromEntries(counts.map(c => [c.section_id, c.c]));
  const tiers = deliveryTiers();
  res.json({
    sections: sections.map(s => ({ ...s, count: cmap[s.id] || 0, shops: shops.filter(x => x.section_id === s.id) })),
    shops: shops.map(s => ({ ...s, delivery: feeForKm(s.distance_km), in_range: feeForKm(s.distance_km) !== null })),
    tiers,
    max_km: maxDeliveryKm(),
  });
});

const CAT_RULES = [
  ['ساندوتشات', ['ساندوتش', 'شاورما', 'برجر', 'توست']],
  ['فطير', ['فطير', 'مشلتت']],
  ['مشويات', ['مشوي', 'مشوية', 'كباب', 'كفتة', 'سجق', 'طرب', 'كبدة', 'ريش', 'شيش']],
  ['فراخ', ['فراخ', 'دجاج']],
  ['لحوم', ['لحمة', 'لحم', 'كندوز', 'بتلو', 'ضاني']],
  ['أسماك', ['سمك', 'بلطي', 'بوري', 'جمبري']],
  ['حلويات', ['حلو', 'كنافة', 'بسبوسة', 'كيك', 'تورتة', 'بسكويت', 'شوكولاتة']],
  ['مشروبات', ['عصير', 'مشروب', 'شاي', 'قهوة', 'نسكافيه', 'كولا', 'مياه', 'بيبسي']],
  ['فطار', ['فول', 'طعمية', 'بيض', 'بسطرمة', 'جبنة', 'عيش', 'فطار']],
  ['بقالة', ['أرز', 'سكر', 'زيت', 'مكرونة', 'دقيق', 'ملح', 'لبن', 'معلبات', 'صلصة']],
  ['منظفات', ['صابون', 'منظف', 'كلور', 'مسحوق', 'فيري', 'شامبو']],
  ['مجمدات', ['مجمد', 'بسلة', 'ملوخية', 'بامية']],
  ['تسالي', ['مكسرات', 'تسالي', 'لب', 'سوداني', 'فشار', 'شيبسي']],
  ['دوا', ['دوا', 'دواء', 'أقراص', 'شراب', 'فيتامين', 'كمامة', 'شاش']],
  ['أدوات منزلية', ['حلة', 'طاسة', 'كوب', 'طبق', 'معلقة', 'مقص', 'سكينة']],
];
const RESTAURANT_SECTIONS = ['مطاعم', 'قسم المشويات', 'قسم الفطار', 'قسم الفطير', 'قسم الحلويات'];
function catOf(name, section) {
  const n = String(name || '');
  if (section === 'مطاعم') {
    if (n.includes('بيتزا')) return 'بيتزا';
    if (n.includes('صاروخ')) return 'صاروخ';
    if (n.includes('فطير') || n.includes('فطيرة')) return 'فطير';
    if (n.includes('كريب')) return 'كريب';
    if (n.includes('حواوشي')) return 'حواوشي';
    if (n.includes('مكرونة')) return 'مكرونة';
    if (n.includes('بطاطس')) return 'بطاطس';
    if (n.includes('شيك') || n.includes('عصير') || n.includes('قهوة') || n.includes('مشروب')) return 'مشروبات';
    if (n.includes('حلو') || n.includes('نوتيلا') || n.includes('وافل') || n.includes('بان كيك') || n.includes('تشيز')) return 'حلويات';
    return 'المنيو';
  }
  for (const [cat, keys] of CAT_RULES) if (keys.some((k) => n.includes(k))) return cat;
  return 'أصناف تانية';
}

// ----- delivery areas (fixed price per destination; price includes the 2.5 service) -----
db.exec("CREATE TABLE IF NOT EXISTS areas (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, price REAL NOT NULL, sort INTEGER DEFAULT 0)");
const SERVICE = () => setting('service_fee');
// ----- who may open the admin panel: the owner's number plus whoever he adds -----
const adminPhones = () => {
  const r = db.prepare("SELECT value FROM settings WHERE key='admin_phones'").get();
  try { const a = JSON.parse(r ? r.value : '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
};
const saveAdminPhones = (list) => db.prepare("INSERT INTO settings (key,value) VALUES ('admin_phones',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(list));
const isAdminPhone = (phone) => { const list = adminPhones(); return !list.length || list.includes(String(phone || '')); };
function addAdminPhone(phone) { const list = adminPhones(); if (!list.includes(String(phone))) { list.push(String(phone)); saveAdminPhones(list); } }
function removeAdminPhone(phone) { saveAdminPhones(adminPhones().filter((p) => p !== String(phone))); }
const AREAS = [['قها', 15], ['هايبر بندة', 15], ['هايبر كازيون', 15], ['هايبر بيم', 15], ['مول العابد', 100], ['ورا المزلقان', 20], ['ورا الكوبري', 20], ['توشكا القديمة', 20], ['توشكا الجديدة', 25], ['الحسانيه', 25], ['الزهار', 40], ['خلوة سنهورة', 60], ['عزبة سائم', 60], ['يناير', 30], ['عزبة حمدي', 35], ['سيدي عبد الله', 50], ['شرف الدين', 60], ['طنان', 90], ['الارنبطه', 40], ['كرنوب', 20], ['المرجوشي', 50], ['مصنع الاستالس', 30], ['عزبة علوي', 40], ['الأحداث', 40], ['سنهورة', 60], ['نامول', 60], ['سكة ترسا', 35], ['مزلقان زكي', 40], ['الفؤادية', 40], ['ترسا', 60], ['شبرا هارس', 60], ['دندنا', 70], ['كفر الجمال', 70], ['طوخ', 80], ['مشتهر', 90], ['سندهور', 100], ['بنها', 160], ['قرشندة', 80], ['أجهور الكبرى', 110], ['أجهور الصغرى', 80], ['المصنع الحربي', 30], ['أبوفت', 40], ['كوبري الصحارة', 50], ['شركة كمارا', 45], ['قرفيل', 60], ['القاعدة', 25], ['شركة بندة', 40], ['سندبيس', 60], ['البرادعة', 80], ['القناطر الخيرية', 180], ['سنديون', 60], ['شركة روستي', 60], ['قلها', 80], ['كفر أبو جمعة', 90], ['قليوب', 90], ['ميت حلفا', 150], ['أبو سنة', 120], ['ميت نما', 150], ['دائري', 150], ['شبرا الخيمة', 150], ['بهتيم', 200], ['منشاة العمار', 130], ['العمار', 140], ['شيبين القناطر', 160], ['السد', 110], ['جزيرة النجدي', 140], ['منشورة نامول', 70], ['خط12', 100], ['عزبة صلاح الصغيره', 80], ['عزبة صلاح الكبيره', 100]];
if (!db.prepare('SELECT COUNT(*) c FROM areas').get().c) {
  const ins = db.prepare('INSERT OR IGNORE INTO areas (name, price, sort) VALUES (?,?,?)');
  AREAS.forEach(([name, price], i) => ins.run(name, price, i));
}
const areaByName = (name) => db.prepare('SELECT * FROM areas WHERE name=?').get(String(name || ''));
const deliveryFromArea = (area) => Math.max(0, Math.round((Number(area.price) - SERVICE()) * 10) / 10);
app.get('/api/areas', (req, res) => {
  const list = db.prepare('SELECT * FROM areas ORDER BY sort').all().map((a) => ({ ...a, delivery: deliveryFromArea(a), service: SERVICE() }));
  res.json({ areas: list, service: SERVICE() });
});

app.get('/api/shops/:id', (req, res) => {
  const shop = db.prepare('SELECT s.*, sec.name section_name, sec.icon FROM shops s JOIN sections sec ON sec.id=s.section_id WHERE s.id=?').get(Number(req.params.id));
  if (!shop) return res.status(404).json({ error: 'المحل مش موجود' });
  const items = db.prepare('SELECT * FROM items WHERE shop_id=? AND available=1 ORDER BY sort').all(shop.id).map((it) => ({ ...it, cat: it.category || catOf(it.name, shop.section_name) }));
  res.json({ shop, items });
});

// ----- orders -----
const DEST = { lat: 30.2850, lng: 31.2050 };
function haversine(a, b) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function orderView(o, withItems = true, viewer = null) {
  const shop = o.shop_id ? db.prepare('SELECT name, img FROM shops WHERE id=?').get(o.shop_id) : null;
  const courier = o.courier_id ? db.prepare('SELECT id, name, phone, lat, lng, loc_at FROM users WHERE id=?').get(o.courier_id) : null;
  const active = ['accepted', 'picked', 'on_way'].includes(o.status);
  const allowLoc = !!viewer && (viewer.role === 'admin' || (active && (viewer.id === o.user_id || viewer.id === o.courier_id)));
  const live = allowLoc && courier && courier.lat && active;
  const km = live ? haversine({ lat: courier.lat, lng: courier.lng }, DEST) : null;
  const eta = live ? Math.max(1, Math.ceil((km / 20) * 60)) : null;
  const items = withItems ? db.prepare("SELECT oi.name, oi.price, oi.qty, COALESCE(NULLIF(oi.img,''), i.img) AS img, COALESCE(oi.note,'') AS note, oi.shop_id, sh.name AS shop_name FROM order_items oi LEFT JOIN items i ON i.id = oi.item_id LEFT JOIN shops sh ON sh.id = oi.shop_id WHERE oi.order_id=?").all(o.id) : [];
  const shopNames = [...new Set(items.map((i) => i.shop_name).filter(Boolean))];
  const customer = db.prepare('SELECT name, phone FROM users WHERE id=?').get(o.user_id);
  return {
    ...o, voice_audio: undefined, addr_audio: undefined, has_voice: !!o.voice_audio, has_addr_voice: !!o.addr_audio, voice_summary: o.voice_summary || '', no: o.daily_no || null, quote: o.quote_lines ? (() => { try { return JSON.parse(o.quote_lines); } catch (e) { return null; } })() : null, shop_name: (o.shops_count || 1) > 1 ? 'أكتر من محل' : (shop ? shop.name : 'طلب خاص'), shop_img: shop ? shop.img : '/img/cover-market.jpg', items, shops: shopNames,
    courier: courier ? { id: courier.id, name: courier.name, phone: courier.phone, photo: '/img/courier' + (courier.id % 3) + '.jpg', rating: 4.8, trips: 128, lat: allowLoc ? courier.lat : null, lng: allowLoc ? courier.lng : null, loc_at: allowLoc ? courier.loc_at : null } : null,
    tracking: allowLoc && active, eta, eta_km: km ? Math.round(km * 10) / 10 : null, server_now: now(), dest: DEST,
    customer_name: customer ? customer.name : '',
  };
}

function placeOrder(userId, body) {
  const { shopId, items, address, notes } = body || {};
  const addrAudio = String((body || {}).addrAudio || '');
  if (addrAudio && !/^data:audio\/(webm|ogg|mp4|mpeg|wav)/.test(addrAudio)) throw httpError(400, 'تسجيل العنوان مش مقروء');
  if (addrAudio.length > 2400000) throw httpError(413, 'تسجيل العنوان طويل — سجّل أقل من دقيقة');
  const payMethod = ['cash', 'electronic'].includes(String((body || {}).payment)) ? String(body.payment) : 'cash';
  const firstShopId = Number(shopId) || null;
  const firstShop = firstShopId ? db.prepare('SELECT * FROM shops WHERE id=?').get(firstShopId) : null;
  if (!Array.isArray(items) || !items.length) throw httpError(400, 'السلة فاضية');
  if ((!address || String(address).trim().length < 6) && !addrAudio) throw httpError(400, 'اكتب عنوان التوصيل أو سجّله بصوتك');

  let subtotal = 0;
  const rows = [];
  const shopIds = new Set();
  for (const it of items) {
    const sid = Number(it.shopId) || firstShopId;
    if (!sid) continue;
    const dbItem = db.prepare('SELECT * FROM items WHERE id=? AND shop_id=?').get(Number(it.id), sid);
    if (!dbItem) continue;
    const qty = Math.max(1, Math.min(50, Number(it.qty) || 1));
    const unit = priceOf(dbItem, it.size, it.addons);
    const label = dbItem.name + (it.size ? ' · ' + it.size : '') + ((it.addons || []).length ? ' + ' + it.addons.join(' + ') : '');
    subtotal += unit * qty;
    shopIds.add(sid);
    rows.push({ item: dbItem, qty, unit, label, note: String(it.note || '').slice(0, 140), shopId: sid });
  }
  if (!rows.length) throw httpError(400, 'مفيش أصناف صحيحة');
  const shopsCount = shopIds.size;
  const multiFee = shopsCount > 1 ? setting('multi_shop_fee') : 0;
  const area = areaByName((body || {}).area);
  if (!area) throw httpError(400, 'اختار منطقة التوصيل الأول');
  const delivery = deliveryFromArea(area) + multiFee;
  const service = setting('service_fee');
  const discount = 0;
  const total = subtotal + delivery + service;
  const r = db.prepare(`INSERT INTO orders (code,user_id,shop_id,status,subtotal,delivery_fee,service_fee,discount,total,address,notes,payment,created_by,approval,created_at,public_token,multi_fee,shops_count,area)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(code('W'), userId, rows[0].shopId, 'new', subtotal, delivery, service, discount, total, String(address || '').trim(), String(notes || ''), payMethod, 'customer', 'none', now(), ptoken(), multiFee, shopsCount, area.name);
  const oid = Number(r.lastInsertRowid);
  if (addrAudio) db.prepare('UPDATE orders SET addr_audio=?, addr_mime=? WHERE id=?').run(addrAudio, String((body || {}).addrMime || 'audio/webm'), oid);
  stampDailyNo(oid);
  for (const { item, qty, unit, label, note, shopId: sid } of rows) db.prepare('INSERT INTO order_items (order_id,item_id,name,price,qty,img,note,shop_id) VALUES (?,?,?,?,?,?,?,?)').run(oid, item.id, label, unit, qty, item.img || '', note || '', sid);
  notifyNewOrder(oid);
  return orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(oid));
}
function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
app.post('/api/orders', (req, res) => {
  if (!need(req, res)) return;
  try { res.json({ order: placeOrder(req.user.id, req.body || {}) }); }
  catch (e) { res.status(e.status || 400).json({ error: e.message }); }
});

// الطلب المتكرر اتشال — العميل بس بيشوف اختيار «اطلب نفس الأوردر السابق» وقت ما يطلب
try { db.exec('DROP TABLE IF EXISTS recurring'); } catch (e) {}

app.get('/api/orders', (req, res) => {
  if (!need(req, res)) return;
  const rows = db.prepare('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 50').all(req.user.id);
  res.json({ orders: rows.map(o => orderView(o)) });
});

app.get('/api/orders/:id', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (req.user.role !== 'admin' && o.user_id !== req.user.id && o.courier_id !== req.user.id) return res.status(403).json({ error: 'مش مسموح' });
  res.json({ order: orderView(o, true, req.user), me: publicUser(req.user) });
});

app.post('/api/orders/:id/approve', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || o.user_id !== req.user.id) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (o.approval !== 'pending') return res.status(400).json({ error: 'الطلب مش مستني موافقة' });
  if (req.body.approve === false) {
    db.prepare("UPDATE orders SET status='cancelled', cancelled_at=? WHERE id=?").run(now(), o.id);
    return res.json({ ok: true, cancelled: true });
  }
  db.prepare("UPDATE orders SET approval='approved', status='new' WHERE id=?").run(o.id);
  res.json({ ok: true });
});

app.post('/api/orders/:id/cancel', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || (o.user_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (['delivered', 'cancelled'].includes(o.status)) return res.status(400).json({ error: 'الطلب خلص' });
  db.prepare("UPDATE orders SET status='cancelled', cancelled_at=? WHERE id=?").run(now(), o.id);
  res.json({ ok: true });
});

app.post('/api/orders/:id/rate', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || o.user_id !== req.user.id) return res.status(404).json({ error: 'الطلب مش موجود' });
  db.prepare('UPDATE orders SET rating=? WHERE id=?').run(Math.max(1, Math.min(5, Number(req.body.rating) || 5)), o.id);
  res.json({ ok: true });
});

// ----- coins & leaderboard -----
function addCoins(userId, amount, reason, ref) {
  db.prepare('UPDATE users SET coins = coins + ? WHERE id=?').run(amount, userId);
  db.prepare('INSERT INTO coin_log (user_id, amount, reason, ref, created_at) VALUES (?,?,?,?,?)').run(userId, amount, reason, ref || '', now());
}
// ----- daily reward (keeps people coming back) -----
const DAY_MS = 24 * 60 * 60 * 1000;
const cairoDay = (t) => new Date(t).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
function dailyState(userId) {
  const rows = db.prepare("SELECT created_at FROM coin_log WHERE user_id=? AND reason='daily' ORDER BY id DESC LIMIT 30").all(userId);
  const today = cairoDay(Date.now());
  const claimedToday = rows.length ? cairoDay(rows[0].created_at) === today : false;
  let streak = 0;
  if (rows.length) {
    let cursor = rows[0].created_at;
    for (const r of rows) {
      if (cairoDay(r.created_at) === cairoDay(cursor)) { streak++; cursor = cursor - DAY_MS; }
      else if (cairoDay(r.created_at) < cairoDay(cursor)) break;
    }
  }
  if (!claimedToday && rows.length && cairoDay(rows[0].created_at) !== cairoDay(Date.now() - DAY_MS)) streak = 0;
  const nextStreak = claimedToday ? streak : streak + 1;
  const amount = 10 + Math.min(nextStreak - 1, 5) * 2;
  return { can_claim: !claimedToday, streak, next_streak: nextStreak, amount, claimed_today: claimedToday };
}
app.get('/api/daily', (req, res) => {
  if (!need(req, res)) return;
  res.json(dailyState(req.user.id));
});
app.post('/api/daily', (req, res) => {
  if (!need(req, res)) return;
  const st = dailyState(req.user.id);
  if (!st.can_claim) return res.status(400).json({ error: 'خدت مكافأة النهاردة — ارجع بكرة' });
  addCoins(req.user.id, st.amount, 'daily', 'streak:' + st.next_streak);
  res.json({ ok: true, amount: st.amount, streak: st.next_streak, user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});

app.get('/api/coins', (req, res) => {
  if (!need(req, res)) return;
  const log = db.prepare('SELECT amount, reason, ref, created_at FROM coin_log WHERE user_id=? ORDER BY id DESC LIMIT 40').all(req.user.id);
  const earned = db.prepare('SELECT COALESCE(SUM(amount),0) s FROM coin_log WHERE user_id=?').get(req.user.id).s;
  res.json({ balance: req.user.coins, earned, log, rates: COIN, cap: DISCOUNT_CAP });
});
app.get('/api/leaderboard', (req, res) => {
  if (!need(req, res)) return;
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const ms = monthStart.getTime();
  const rows = db.prepare(`SELECT u.id, u.name, COALESCE(SUM(c.amount),0) pts FROM users u LEFT JOIN coin_log c ON c.user_id=u.id AND c.amount>0 AND c.created_at>=?
    WHERE u.role='customer' GROUP BY u.id ORDER BY pts DESC LIMIT 20`).all(ms);
  const idx = rows.findIndex(r => r.id === req.user.id);
  const mine = rows[idx] || { pts: 0 };
  const above = idx > 0 ? rows[idx - 1] : null;
  res.json({ rows, rank: idx + 1, mine: mine.pts, gap: above ? above.pts - mine.pts : 0, month_start: ms, players: rows.length });
});

// ----- wallet: real balance kept inside the app, cash only, no online gateway -----
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const COINS_PER_EGP = 10;      // كل 10 كوينز = 1 جنيه
const MIN_CONVERT = 50;        // أقل تحويل 50 كوينز
function walletBalance(userId) {
  const r = db.prepare('SELECT wallet FROM users WHERE id=?').get(userId);
  return r ? round2(r.wallet) : 0;
}
function addWallet(userId, amount, kind, reason, ref) {
  const amt = round2(amount);
  if (!amt) return 0;
  db.prepare('UPDATE users SET wallet = ROUND(COALESCE(wallet,0) + ?, 2) WHERE id=?').run(amt, userId);
  db.prepare('INSERT INTO wallet_log (user_id, amount, kind, reason, ref, created_at) VALUES (?,?,?,?,?,?)').run(userId, amt, kind, reason || '', ref || '', now());
  return amt;
}
const WALLET_LABEL = { topup: 'شحن رصيد', convert: 'تحويل كوينز', spend: 'دفع من الرصيد', refund: 'استرجاع', withdraw: 'سحب' };
app.get('/api/wallet', (req, res) => {
  if (!need(req, res)) return;
  const log = db.prepare('SELECT amount, kind, reason, ref, created_at FROM wallet_log WHERE user_id=? ORDER BY id DESC LIMIT 60').all(req.user.id)
    .map((l) => ({ ...l, kind_label: WALLET_LABEL[l.kind] || l.kind }));
  const sums = db.prepare("SELECT COALESCE(SUM(CASE WHEN amount>0 THEN amount END),0) inn, COALESCE(SUM(CASE WHEN amount<0 THEN amount END),0) out FROM wallet_log WHERE user_id=?").get(req.user.id);
  res.json({
    balance: walletBalance(req.user.id), log,
    total_in: round2(sums.inn), total_out: round2(sums.out),
    coins: req.user.coins, coins_per_egp: COINS_PER_EGP, min_convert: MIN_CONVERT,
  });
});
app.post('/api/wallet/redeem', (req, res) => {
  if (!need(req, res)) return;
  const code = String((req.body || {}).code || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!code) return res.status(400).json({ error: 'اكتب كود الشحن' });
  const c = db.prepare('SELECT * FROM recharge_codes WHERE code=?').get(code);
  if (!c) return res.status(404).json({ error: 'الكود غلط أو مش موجود' });
  if (c.used_by) return res.status(409).json({ error: 'الكود ده اتستخدم قبل كده' });
  const claim = db.prepare('UPDATE recharge_codes SET used_by=?, used_at=? WHERE code=? AND used_by IS NULL').run(req.user.id, now(), code);
  if (!claim.changes) return res.status(409).json({ error: 'الكود ده اتستخدم قبل كده' });
  addWallet(req.user.id, c.amount, 'topup', 'كود شحن', code);
  res.json({ ok: true, amount: round2(c.amount), balance: walletBalance(req.user.id) });
});
app.post('/api/wallet/convert', (req, res) => {
  if (!need(req, res)) return;
  const coins = Math.floor(Number((req.body || {}).coins) || 0);
  if (coins < MIN_CONVERT) return res.status(400).json({ error: 'أقل تحويل ' + MIN_CONVERT + ' كوينز' });
  const u = db.prepare('SELECT coins FROM users WHERE id=?').get(req.user.id);
  if ((Number(u.coins) || 0) < coins) return res.status(400).json({ error: 'كوينزك مش كفاية' });
  const egp = round2(coins / COINS_PER_EGP);
  db.prepare('UPDATE users SET coins = coins - ? WHERE id=?').run(coins, req.user.id);
  db.prepare('INSERT INTO coin_log (user_id, amount, reason, ref, created_at) VALUES (?,?,?,?,?)').run(req.user.id, -coins, 'تحويل لرصيد المحفظة', egp + ' ج', now());
  addWallet(req.user.id, egp, 'convert', 'تحويل ' + coins + ' كوينز', 'coins');
  res.json({ ok: true, egp, coins, wallet: walletBalance(req.user.id), user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(req.user.id)) });
});

// ----- custom requests: the customer writes what he wants, the shop/admin prices it -----
const REQ_LABEL = { new: 'محتاج تسعير', quoted: 'مستني موافقة العميل', accepted: 'اتحول لأوردر', rejected: 'مرفوض', cancelled: 'ملغي' };
function requestView(r, viewer) {
  const shop = r.shop_id ? db.prepare('SELECT name, img FROM shops WHERE id=?').get(r.shop_id) : null;
  const u = db.prepare('SELECT name, phone FROM users WHERE id=?').get(r.user_id);
  return {
    ...r, status_label: REQ_LABEL[r.status] || r.status,
    shop_name: shop ? shop.name : 'أي محل',
    shop_img: shop ? shop.img : '/img/cover-market.jpg',
    customer_name: u ? u.name : '',
    customer_phone: viewer && viewer.role === 'admin' && u ? masked(u.phone) : '',
  };
}
app.post('/api/requests', (req, res) => {
  if (!need(req, res)) return;
  const { shopId, text, qty, img } = req.body || {};
  const body = String(text || '').trim();
  if (body.length < 4) return res.status(400).json({ error: 'اكتب طلبك بالتفصيل' });
  if (body.length > 400) return res.status(400).json({ error: 'الوصف طويل أوي — اختصره شوية' });
  const image = String(img || '');
  if (image && !/^data:image\/(jpeg|png|webp);base64,/.test(image)) return res.status(400).json({ error: 'الصورة مش مقروءة' });
  if (image.length > 1400000) return res.status(400).json({ error: 'الصورة كبيرة — جرّب صورة أصغر' });
  let sid = Number(shopId) || null;
  if (sid && !db.prepare('SELECT id FROM shops WHERE id=?').get(sid)) sid = null;
  const r = db.prepare('INSERT INTO requests (code,user_id,shop_id,text,qty,img,status,created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(code('R'), req.user.id, sid, body, Math.max(1, Math.min(50, Number(qty) || 1)), image, 'new', now());
  res.json({ request: requestView(db.prepare('SELECT * FROM requests WHERE id=?').get(Number(r.lastInsertRowid)), req.user) });
});
app.get('/api/requests', (req, res) => {
  if (!need(req, res)) return;
  const rows = req.user.role === 'admin'
    ? db.prepare("SELECT * FROM requests ORDER BY CASE status WHEN 'new' THEN 0 WHEN 'quoted' THEN 1 ELSE 2 END, id DESC LIMIT 60").all()
    : db.prepare('SELECT * FROM requests WHERE user_id=? ORDER BY id DESC LIMIT 30').all(req.user.id);
  res.json({ requests: rows.map((x) => requestView(x, req.user)) });
});
app.post('/api/requests/:id/quote', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (!['new', 'quoted'].includes(r.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  const price = Math.round((Number(req.body.price) || 0) * 100) / 100;
  if (!(price > 0)) return res.status(400).json({ error: 'اكتب سعر صحيح' });
  db.prepare("UPDATE requests SET status='quoted', price=?, admin_note=?, quoted_at=? WHERE id=?")
    .run(price, String((req.body.note || '')).slice(0, 200), now(), r.id);
  res.json({ request: requestView(db.prepare('SELECT * FROM requests WHERE id=?').get(r.id), req.user) });
});
app.post('/api/requests/:id/reject', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (!['new', 'quoted'].includes(r.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  db.prepare("UPDATE requests SET status='rejected', admin_note=?, decided_at=? WHERE id=?")
    .run(String((req.body.note || 'مش متوفر دلوقتي')).slice(0, 200), now(), r.id);
  res.json({ request: requestView(db.prepare('SELECT * FROM requests WHERE id=?').get(r.id), req.user) });
});
app.post('/api/requests/:id/cancel', (req, res) => {
  if (!need(req, res)) return;
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r || (r.user_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (['accepted', 'rejected', 'cancelled'].includes(r.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  db.prepare("UPDATE requests SET status='cancelled', decided_at=? WHERE id=?").run(now(), r.id);
  res.json({ ok: true });
});
app.post('/api/requests/:id/confirm', (req, res) => {
  if (!need(req, res)) return;
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r || r.user_id !== req.user.id) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (r.status !== 'quoted') return res.status(400).json({ error: 'الطلب مش مستني موافقة' });
  const address = String((req.body.address || req.user.address || '')).trim();
  if (address.length < 6) return res.status(400).json({ error: 'اكتب عنوان التوصيل بالتفصيل' });
  const areaReq = areaByName((req.body || {}).area) || db.prepare('SELECT * FROM areas ORDER BY sort LIMIT 1').get();
  const delivery = deliveryFromArea(areaReq), service = setting('service_fee');
  const subtotal = Math.round(r.price * 100) / 100;
  const total = Math.round((subtotal + delivery + service) * 100) / 100;
  const label = r.text.length > 70 ? r.text.slice(0, 70) + '…' : r.text;
  const o = db.prepare(`INSERT INTO orders (code,user_id,shop_id,status,subtotal,delivery_fee,service_fee,discount,total,address,notes,payment,created_by,approval,created_at,public_token)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(code('W'), req.user.id, r.shop_id || null, 'new', subtotal, delivery, service, 0, total, address, 'طلب خاص: ' + r.text.slice(0, 180), 'cash', 'request', 'none', now(), ptoken());
  const oid = Number(o.lastInsertRowid);
  stampDailyNo(oid);
  db.prepare('INSERT INTO order_items (order_id,item_id,name,price,qty,img,shop_id) VALUES (?,?,?,?,?,?,?)')
    .run(oid, null, label, subtotal, Math.max(1, Number(r.qty) || 1), r.img || '', r.shop_id || null);
  notifyNewOrder(oid);
  db.prepare("UPDATE requests SET status='accepted', order_id=?, decided_at=? WHERE id=?").run(oid, now(), r.id);
  res.json({ order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(oid), true, req.user), request_id: r.id });
});

// ----- toktok -----

const PLACES = ['السوق', 'المستشفى', 'المدرسة', 'البيت', 'المزلقان', 'محطة القطار'];
app.post('/api/toktok/quote', (req, res) => {
  if (!need(req, res)) return;
  const to = String((req.body || {}).to || '').trim();
  if (!to) return res.status(400).json({ error: 'اكتب رايح فين' });
  const fixed = { 'القليوبية': 25, 'قليوب': 25, 'بنها': 35, 'السوق': 12, 'المستشفى': 15, 'المدرسة': 10 };
  const key = Object.keys(fixed).find(k => to.includes(k));
  const base = 8;
  const km = key ? Number((fixed[key] / 10).toFixed(1)) : 2.4;
  const fare = key ? fixed[key] : base + Math.round(km * 2.5);
  res.json({ to, km, base, fare, wait: 3, eta: 4, breakdown: [{ label: 'أجرة أساسية', value: base }, { label: 'مسافة ' + km + ' كم', value: fare - base }] });
});

app.post('/api/toktok', (req, res) => {
  if (!need(req, res)) return;
  const { to, fare, km } = req.body || {};
  if (!to) return res.status(400).json({ error: 'اكتب رايح فين' });
  const driver = db.prepare("SELECT id, name, lat, lng FROM users WHERE role='courier' AND online=1 ORDER BY RANDOM() LIMIT 1").get();
  const r = db.prepare('INSERT INTO trips (code,user_id,driver_id,from_label,to_label,km,fare,status,created_at,started_at) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(code('T'), req.user.id, driver ? driver.id : null, 'موقعك الحالي', String(to), Number(km) || 2.4, Number(fare) || 10, driver ? 'on_trip' : 'searching', now(), now());
  const trip = db.prepare('SELECT * FROM trips WHERE id=?').get(Number(r.lastInsertRowid));
  res.json({ trip: tripView(trip) });
});

function tripView(t) {
  const d = t.driver_id ? db.prepare('SELECT id, name, phone, lat, lng, loc_at FROM users WHERE id=?').get(t.driver_id) : null;
  return { ...t, driver: d ? { name: d.name, phone: d.phone, photo: '/img/courier' + (d.id % 3) + '.jpg', lat: d.lat, lng: d.lng, loc_at: d.loc_at, rating: 4.8, trips: 640 } : null };
}
app.get('/api/toktok/:id', (req, res) => {
  if (!need(req, res)) return;
  const t = db.prepare('SELECT * FROM trips WHERE id=?').get(Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'المشوار مش موجود' });
  if (t.user_id !== req.user.id && req.user.role !== 'admin' && t.driver_id !== req.user.id) return res.status(403).json({ error: 'مش مسموح' });
  res.json({ trip: tripView(t) });
});
app.get('/api/toktok', (req, res) => {
  if (!need(req, res)) return;
  const rows = db.prepare('SELECT * FROM trips WHERE user_id=? ORDER BY id DESC LIMIT 20').all(req.user.id);
  res.json({ trips: rows.map(tripView) });
});
app.post('/api/toktok/:id/cancel', (req, res) => {
  if (!need(req, res)) return;
  const t = db.prepare('SELECT * FROM trips WHERE id=?').get(Number(req.params.id));
  if (!t || (t.user_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'المشوار مش موجود' });
  db.prepare("UPDATE trips SET status='cancelled', cancelled_at=? WHERE id=?").run(now(), t.id);
  res.json({ ok: true });
});
app.post('/api/toktok/:id/finish', (req, res) => {
  if (!need(req, res)) return;
  const t = db.prepare('SELECT * FROM trips WHERE id=?').get(Number(req.params.id));
  if (!t) return res.status(404).json({ error: 'المشوار مش موجود' });
  db.prepare("UPDATE trips SET status='completed', ended_at=?, rating=? WHERE id=?").run(now(), Math.max(1, Math.min(5, Number(req.body.rating) || 5)), t.id);
  addCoins(t.user_id, COIN.toktok, 'مشوار توكتوك', t.code);
  res.json({ ok: true, coins: COIN.toktok });
});

// ----- courier -----
db.exec("CREATE TABLE IF NOT EXISTS push_tokens (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE, platform TEXT DEFAULT 'android', created_at INTEGER)");
app.post('/api/push/token', (req, res) => {
  if (!need(req, res)) return;
  const token = String((req.body || {}).token || '').trim();
  if (!token || token.length > 400) return res.status(400).json({ error: 'توكن غير صالح' });
  db.prepare('INSERT INTO push_tokens (user_id, token, platform, created_at) VALUES (?,?,?,?) ON CONFLICT(token) DO UPDATE SET user_id=excluded.user_id, platform=excluded.platform')
    .run(req.user.id, token, String((req.body || {}).platform || 'android').slice(0, 20), now());
  res.json({ ok: true });
});
app.get('/api/push/tokens', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const rows = db.prepare('SELECT user_id, platform, created_at FROM push_tokens ORDER BY created_at DESC LIMIT 100').all();
  res.json({ tokens: rows });
});

app.post('/api/courier/ping', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const { lat, lng, online } = req.body || {};
  db.prepare('UPDATE users SET lat=?, lng=?, loc_at=?, online=? WHERE id=?')
    .run(Number(lat) || req.user.lat, Number(lng) || req.user.lng, now(), online ? 1 : 0, req.user.id);
  const act = db.prepare("SELECT id, user_id FROM orders WHERE courier_id=? AND status IN ('accepted','picked','on_way') ORDER BY id DESC LIMIT 1").get(req.user.id);
  if (act) {
    const t = lastLocPush.get(act.id) || 0;
    if (now() - t > 1500) {
      lastLocPush.set(act.id, now());
      const u = db.prepare('SELECT lat, lng, loc_at FROM users WHERE id=?').get(req.user.id);
      sseTo(act.user_id, 'courier:loc', { id: act.id, lat: u.lat, lng: u.lng, at: u.loc_at });
    }
  }
  res.json({ ok: true });
});
app.get('/api/courier/tasks', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const rows = db.prepare("SELECT * FROM orders WHERE courier_id=? AND status NOT IN ('delivered','cancelled') ORDER BY id DESC").all(req.user.id);
  res.json({ tasks: rows.map(o => { const v = orderView(o, true, req.user); const cu = db.prepare('SELECT phone FROM users WHERE id=?').get(o.user_id); return { ...v, customer_phone: cu ? cu.phone : '', dest_lat: DEST.lat, dest_lng: DEST.lng }; }) });
});
app.post('/api/courier/orders/:id/status', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  const next = String(req.body.status || '');
  const allowed = ['accepted', 'picked', 'on_way', 'delivered'];
  if (!allowed.includes(next)) return res.status(400).json({ error: 'حالة غير معروفة' });
  const stamp = next === 'accepted' ? 'accepted_at' : next === 'picked' ? 'picked_at' : next === 'delivered' ? 'delivered_at' : null;
  db.prepare(`UPDATE orders SET status=?${stamp ? ', ' + stamp + '=?' : ''} WHERE id=?`).run(...(stamp ? [next, now(), o.id] : [next, o.id]));
  if (next === 'delivered') addCoins(o.user_id, COIN.order, 'طلب توصيل', o.code);
  notifyOrder(o.id);
  res.json({ ok: true, order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id)) });
});

// ----- restaurant owners: every query is scoped to the owner's own shop -----
function ownerShopId(req) {
  if (req.user.role === 'admin') return Number(req.query.shopId || (req.body && req.body.shopId) || 0) || null;
  return req.user.shop_id ? Number(req.user.shop_id) : null;
}
// ----- owner menu: photograph the menu, review the items, publish -----
db.exec("CREATE TABLE IF NOT EXISTS menu_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, shop_id INTEGER NOT NULL, owner_id INTEGER, img TEXT DEFAULT '', items TEXT DEFAULT '[]', status TEXT DEFAULT 'draft', created_at INTEGER, updated_at INTEGER, published_at INTEGER)");
function draftView(d) {
  let items = [];
  try { items = JSON.parse(d.items || '[]'); } catch (e) { items = []; }
  const shop = db.prepare('SELECT id, name, img FROM shops WHERE id=?').get(d.shop_id);
  return {
    id: d.id, shop_id: d.shop_id, shop_name: shop ? shop.name : '', shop_img: shop ? shop.img : '',
    img: d.img, items, status: d.status, created_at: d.created_at, updated_at: d.updated_at, count: items.length,
  };
}
const cleanDraftItems = (list) => (Array.isArray(list) ? list : []).map((it) => ({
  name: String(it.name || '').trim().slice(0, 60),
  price: Math.max(0, Math.round((Number(it.price) || 0) * 10) / 10),
  unit: String(it.unit || '').slice(0, 20),
  cat: String(it.cat || '').trim().slice(0, 40),
})).filter((it) => it.name);

app.get('/api/owner/menu', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  if (!shopId) return res.status(400).json({ error: 'الحساب ده مش مربوط بمحل' });
  const draft = db.prepare("SELECT * FROM menu_drafts WHERE shop_id=? AND status='draft' ORDER BY id DESC LIMIT 1").get(shopId);
  const items = db.prepare('SELECT id, name, price, unit, available FROM items WHERE shop_id=? ORDER BY sort LIMIT 400').all(shopId);
  res.json({ draft: draft ? draftView(draft) : null, items, shop: db.prepare('SELECT id, name, img FROM shops WHERE id=?').get(shopId) });
});
app.post('/api/owner/menu/draft', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  if (!shopId) return res.status(400).json({ error: 'الحساب ده مش مربوط بمحل' });
  const b = req.body || {};
  const img = String(b.img || '');
  if (img && !/^data:image\/(jpeg|png|webp);base64,/.test(img)) return res.status(400).json({ error: 'الصورة مش مقروءة' });
  if (img.length > 2500000) return res.status(400).json({ error: 'الصورة كبيرة — صوّرها أوضح وأصغر' });
  const items = Array.isArray(b.items) ? cleanDraftItems(b.items) : null;
  const t = now();
  let d = db.prepare("SELECT * FROM menu_drafts WHERE shop_id=? AND status='draft' ORDER BY id DESC LIMIT 1").get(shopId);
  if (!d) {
    const r = db.prepare('INSERT INTO menu_drafts (shop_id, owner_id, img, items, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(shopId, req.user.id, img, JSON.stringify(items || []), 'draft', t, t);
    d = db.prepare('SELECT * FROM menu_drafts WHERE id=?').get(Number(r.lastInsertRowid));
  } else {
    db.prepare('UPDATE menu_drafts SET img=?, items=?, updated_at=? WHERE id=?')
      .run(img || d.img, items ? JSON.stringify(items) : d.items, t, d.id);
    d = db.prepare('SELECT * FROM menu_drafts WHERE id=?').get(d.id);
  }
  res.json({ ok: true, draft: draftView(d) });
});
app.post('/api/owner/menu/publish', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  if (!shopId) return res.status(400).json({ error: 'الحساب ده مش مربوط بمحل' });
  const d = db.prepare("SELECT * FROM menu_drafts WHERE shop_id=? AND status='draft' ORDER BY id DESC LIMIT 1").get(shopId);
  if (!d) return res.status(400).json({ error: 'مفيش منيو مستني مراجعة' });
  let items = [];
  try { items = JSON.parse(d.items || '[]'); } catch (e) { items = []; }
  items = cleanDraftItems(items);
  if (!items.length) return res.status(400).json({ error: 'ضيف صنف واحد على الأقل' });
  const mode = (req.body || {}).mode === 'append' ? 'append' : 'replace';
  const baseSort = mode === 'append' ? db.prepare('SELECT COALESCE(MAX(sort),0) m FROM items WHERE shop_id=?').get(shopId).m : 0;
  if (mode === 'replace') db.prepare('DELETE FROM items WHERE shop_id=?').run(shopId);
  const ins = db.prepare('INSERT INTO items (shop_id, name, price, unit, available, sort, options, img, category) VALUES (?,?,?,?,1,?,?,?,?)');
  items.forEach((it, i) => ins.run(shopId, it.name, Number(it.price) || 0, it.unit || '', baseSort + i, '', imgFor(it.name), it.cat || ''));
  db.prepare("UPDATE menu_drafts SET status='published', published_at=?, updated_at=? WHERE id=?").run(now(), now(), d.id);
  res.json({ ok: true, added: items.length, mode, price_on_request: items.filter((i) => !i.price).length });
});
app.get('/api/admin/menu-drafts', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const rows = db.prepare("SELECT * FROM menu_drafts WHERE status='draft' ORDER BY updated_at DESC LIMIT 40").all();
  res.json({ drafts: rows.map(draftView) });
});

app.get('/api/owner/summary', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  if (!shopId) return res.status(400).json({ error: 'الحساب ده مش مربوط بمحل' });
  const shop = db.prepare('SELECT * FROM shops WHERE id=?').get(shopId);
  if (!shop) return res.status(404).json({ error: 'المحل مش موجود' });
  const orders = db.prepare('SELECT DISTINCT o.* FROM orders o JOIN order_items oi ON oi.order_id=o.id WHERE oi.shop_id=? ORDER BY o.id DESC LIMIT 40').all(shopId);
  const requests = db.prepare("SELECT * FROM requests WHERE shop_id=? AND status IN ('new','quoted') ORDER BY id DESC LIMIT 30").all(shopId);
  const stats = {
    new: db.prepare("SELECT COUNT(*) c FROM orders WHERE shop_id=? AND status='new'").get(shopId).c,
    active: db.prepare("SELECT COUNT(*) c FROM orders WHERE shop_id=? AND status IN ('accepted','picked','on_way')").get(shopId).c,
    deliveredToday: db.prepare("SELECT COUNT(*) c FROM orders WHERE shop_id=? AND status='delivered' AND delivered_at > ?").get(shopId, now() - 864e5).c,
    salesToday: db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE shop_id=? AND status='delivered' AND delivered_at > ?").get(shopId, now() - 864e5).s,
  };
  res.json({ shop, orders: orders.map((o) => orderView(o, true, req.user)), requests: requests.map((r) => requestView(r, req.user)), stats });
});
app.post('/api/owner/orders/:id/status', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  if (!shopId) return res.status(400).json({ error: 'الحساب ده مش مربوط بمحل' });
  const o = db.prepare('SELECT * FROM orders WHERE id=? AND shop_id=?').get(Number(req.params.id), shopId);
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود في محلك' });
  const next = String((req.body || {}).status || '');
  if (!['accepted', 'cancelled'].includes(next)) return res.status(400).json({ error: 'حالة غير معروفة' });
  if (['delivered', 'cancelled'].includes(o.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  if (next === 'accepted') db.prepare("UPDATE orders SET status='accepted', accepted_at=? WHERE id=? AND shop_id=?").run(now(), o.id, shopId);
  else db.prepare("UPDATE orders SET status='cancelled', cancelled_at=? WHERE id=? AND shop_id=?").run(now(), o.id, shopId);
  res.json({ ok: true, order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id), true, req.user) });
});
app.post('/api/owner/requests/:id/quote', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (req.user.role === 'owner' && (!shopId || r.shop_id !== shopId)) return res.status(403).json({ error: 'الطلب ده مش لمحلك' });
  if (!['new', 'quoted'].includes(r.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  const price = Math.round((Number((req.body || {}).price) || 0) * 100) / 100;
  if (!(price > 0)) return res.status(400).json({ error: 'اكتب سعر صحيح' });
  db.prepare("UPDATE requests SET status='quoted', price=?, admin_note=?, quoted_at=? WHERE id=?").run(price, String((req.body.note || '')).slice(0, 200), now(), r.id);
  res.json({ request: requestView(db.prepare('SELECT * FROM requests WHERE id=?').get(r.id), req.user) });
});
app.post('/api/owner/requests/:id/reject', (req, res) => {
  if (!need(req, res, ['owner', 'admin'])) return;
  const shopId = ownerShopId(req);
  const r = db.prepare('SELECT * FROM requests WHERE id=?').get(Number(req.params.id));
  if (!r) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (req.user.role === 'owner' && (!shopId || r.shop_id !== shopId)) return res.status(403).json({ error: 'الطلب ده مش لمحلك' });
  if (!['new', 'quoted'].includes(r.status)) return res.status(400).json({ error: 'الطلب اتقفل خلاص' });
  db.prepare("UPDATE requests SET status='rejected', admin_note=?, decided_at=? WHERE id=?").run(String((req.body.note || 'مش متوفر دلوقتي')).slice(0, 200), now(), r.id);
  res.json({ request: requestView(db.prepare('SELECT * FROM requests WHERE id=?').get(r.id), req.user) });
});

// ----- courier pool: a new order shows up for every courier the moment it is placed -----
app.get('/api/courier/pool', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const rows = db.prepare("SELECT * FROM orders WHERE courier_id IS NULL AND status IN ('new','accepted') ORDER BY id DESC LIMIT 30").all();
  res.json({ orders: rows.map((o) => { const v = orderView(o, true, req.user); return { ...v, customer_phone: '' }; }) });
});
app.post('/api/courier/orders/:id/claim', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (o.courier_id) return res.status(409).json({ error: 'حد تاني خد الطلب ده' });
  const upd = db.prepare("UPDATE orders SET courier_id=?, status=CASE WHEN status='new' THEN 'accepted' ELSE status END, accepted_at=COALESCE(accepted_at, ?) WHERE id=? AND courier_id IS NULL").run(req.user.id, now(), o.id);
  if (!upd.changes) return res.status(409).json({ error: 'حد تاني خد الطلب ده' });
  notifyOrder(o.id);
  res.json({ ok: true, order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id), true, req.user) });
});

// ----- السائق يبعت فاتورة (السعر النهائي شامل التوصيل) والعميل يوافق -----
app.post('/api/courier/orders/:id/quote', (req, res) => {
  if (!need(req, res, ['courier', 'admin'])) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (o.courier_id && o.courier_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'الطلب ده مش بتاعك' });
  const lines = Array.isArray((req.body || {}).lines) ? req.body.lines : [];
  const clean = lines.map((l) => ({ name: String(l.name || '').slice(0, 80), qty: Math.max(1, Math.min(99, Number(l.qty) || 1)), price: Math.max(0, Math.min(100000, Number(l.price) || 0)) })).filter((l) => l.name && l.price > 0);
  if (!clean.length) return res.status(400).json({ error: 'اكتب بنود الفاتورة الأول' });
  const delivery = Math.max(0, Math.min(100000, Number((req.body || {}).delivery) || 0));
  const total = Math.round((clean.reduce((a, l) => a + l.price * l.qty, 0) + delivery) * 100) / 100;
  const note = String((req.body || {}).note || '').slice(0, 200);
  db.prepare("UPDATE orders SET quote_status='pending', quote_total=?, quote_lines=?, quote_note=?, courier_id=COALESCE(courier_id, ?), status=CASE WHEN status='new' THEN 'accepted' ELSE status END, accepted_at=COALESCE(accepted_at, ?) WHERE id=?")
    .run(total, JSON.stringify({ lines: clean, delivery }), note, req.user.id, now(), o.id);
  notifyOrder(o.id);
  sseTo(o.user_id, 'order:quote', { id: o.id, total });
  res.json({ ok: true, order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id), true, req.user) });
});

app.post('/api/orders/:id/quote/approve', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || (o.user_id !== req.user.id && req.user.role !== 'admin')) return res.status(404).json({ error: 'الطلب مش موجود' });
  if (o.quote_status !== 'pending') return res.status(400).json({ error: 'مفيش فاتورة مستنية موافقتك' });
  const ok = (req.body || {}).ok !== false;
  db.prepare('UPDATE orders SET quote_status=?, total=CASE WHEN ? THEN COALESCE(quote_total, total) ELSE total END WHERE id=?').run(ok ? 'approved' : 'rejected', ok ? 1 : 0, o.id);
  notifyOrder(o.id);
  if (o.courier_id) sseTo(o.courier_id, 'order:quote', { id: o.id, approved: ok });
  res.json({ ok: true, approved: ok, order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(o.id), true, req.user) });
});

// ----- طلب بالصوت: العميل يسجل فويس، السائقين يسمعوه ويبعتوا السعر -----
const VOICE_LIMIT = 2400000; // ~1.8 ميجا base64
app.post('/api/orders/voice', (req, res) => {
  if (!need(req, res)) return;
  const { audio, mime, summary, address, area, notes, payment, secs } = req.body || {};
  const voiceShopId = Number((req.body || {}).shopId) || null;
  const voiceShop = voiceShopId ? db.prepare('SELECT id, name FROM shops WHERE id=?').get(voiceShopId) : null;
  const a = String(audio || '');
  if (!/^data:audio\/(webm|ogg|mp4|mpeg|wav)/.test(a)) return res.status(400).json({ error: 'التسجيل مش مقروء' });
  if (a.length > VOICE_LIMIT) return res.status(413).json({ error: 'التسجيل طويل أوي — سجّل أقل من دقيقة' });
  if (Number(secs) > 65) return res.status(400).json({ error: 'أقصى مدة ٦٠ ثانية' });
  if (!address || String(address).trim().length < 6) return res.status(400).json({ error: 'اكتب العنوان بالتفصيل' });
  const ar = areaByName(area);
  if (!ar) return res.status(400).json({ error: 'اختار منطقة التوصيل الأول' });
  const delivery = deliveryFromArea(ar);
  const service = setting('service_fee');
  const pay = ['cash', 'electronic'].includes(String(payment)) ? String(payment) : 'cash';
  const r = db.prepare(`INSERT INTO orders (code,user_id,shop_id,status,subtotal,delivery_fee,service_fee,discount,total,address,notes,payment,created_by,approval,created_at,public_token,area,voice_audio,voice_mime,voice_summary)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(code('V'), req.user.id, voiceShop ? voiceShop.id : null, 'new', 0, delivery, service, 0, delivery + service, String(address).trim(), String(notes || ''), pay, 'voice', 'none', now(), ptoken(), ar.name, a, String(mime || 'audio/webm'), String(summary || '').slice(0, 300));
  const oid = Number(r.lastInsertRowid);
  stampDailyNo(oid);
  notifyNewOrder(oid);
  res.json({ order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(oid), true, req.user) });
});

app.get('/api/orders/:id/addr/audio', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || !o.addr_audio) return res.status(404).end();
  const poolOrder = req.user.role === 'courier' && !o.courier_id && ['new', 'awaiting_approval'].includes(o.status);
  if (req.user.role !== 'admin' && o.user_id !== req.user.id && o.courier_id !== req.user.id && !poolOrder) return res.status(403).end();
  const m = /^data:(audio\/[a-z0-9.+-]+);base64,(.*)$/i.exec(o.addr_audio);
  if (!m) return res.status(404).end();
  const buf = Buffer.from(m[2], 'base64');
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.send(buf);
});

app.get('/api/orders/:id/voice/audio', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o || !o.voice_audio) return res.status(404).end();
  const allowed = req.user.role === 'admin' || req.user.id === o.user_id || req.user.id === o.courier_id;
  if (!allowed) return res.status(403).end();
  const m = /^data:([^;]+);base64,(.*)$/.exec(o.voice_audio);
  if (!m) return res.status(400).end();
  res.setHeader('Content-Type', m[1]);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.send(Buffer.from(m[2], 'base64'));
});

app.get('/api/orders/:id/voice', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  const allowed = req.user.role === 'admin' || req.user.id === o.user_id || req.user.id === o.courier_id;
  if (!allowed) return res.status(403).json({ error: 'الفويس ده مش متاح لك' });
  if (!o.voice_audio) return res.status(404).json({ error: 'مفيش فويس على الطلب ده' });
  res.json({ audio: o.voice_audio, mime: o.voice_mime || 'audio/webm', summary: o.voice_summary || '' });
});

// ----- صور الأصناف: مطابقة كلمة في اسم الصنف على صورة موجودة في /img -----
const IMG_RULES = [
  ['بيتزا', 'meatpie'], ['فطير', 'flatbread'], ['مشلتت', 'flatbread'], ['فينو', 'bread'], ['توست', 'bread'], ['عيش', 'bread'], ['خبز', 'bread'],
  ['سجق', 'sausage'], ['بسطرمة', 'pastirma'], ['بيض', 'eggs'], ['اومليت', 'eggs'], ['أومليت', 'eggs'],
  ['تونة', 'fish'], ['سمك', 'fish'], ['جمبري', 'shrimp'], ['بوري', 'fish'], ['بلطي', 'fish'],
  ['فراخ', 'chicken'], ['دجاج', 'chicken'], ['شيش', 'roastchicken'], ['شاورما', 'chicken'],
  ['لحمة', 'beef'], ['لحم', 'beef'], ['بفتيك', 'beef'], ['كفتة', 'kofta'], ['كبدة', 'liver'], ['ممبار', 'sausage'], ['حمام', 'pigeon'], ['بط', 'duck'], ['ضاني', 'lambshops'], ['ريش', 'lambshops'],
  ['برجر', 'mince'], ['مفروم', 'mince'], ['سوسيس', 'sausage'], ['هوت دوج', 'sausage'],
  ['بطاطس', 'fries'], ['شيبسي', 'chips'], ['فينجر', 'fries'],
  ['جبنة', 'cheese'], ['جبن', 'cheese'], ['مش', 'cheese'], ['رومي', 'cheese'],
  ['كشري', 'rice'], ['رز', 'rice'], ['أرز', 'rice'], ['مكرونة', 'pasta'], ['باستا', 'pasta'], ['نودلز', 'pasta'], ['اسباجتي', 'pasta'],
  ['ملوخية', 'molokhia'], ['بامية', 'okra'], ['بسلة', 'peas'], ['سلطة', 'salad'], ['طحينة', 'tahini'], ['بابا غنوج', 'salad'],
  ['فول', 'foul'], ['طعمية', 'falafel'], ['فلافل', 'falafel'], ['شكشوكة', 'shakshuka'],
  ['عصير', 'juice'], ['مياه', 'water'], ['ماء', 'water'], ['شاي', 'tea'], ['قهوة', 'coffee'], ['نسكافيه', 'coffee'],
  ['بيبسي', 'soda'], ['كولا', 'soda'], ['غازية', 'soda'], ['سفن', 'soda'],
  ['كنافة', 'kunafa'], ['بسبوسة', 'basbousa'], ['بسكوت', 'biscuit'], ['كيك', 'cheesepie'], ['تشيز', 'cheesepie'], ['دونات', 'donuts'], ['دوناتس', 'donuts'],
  ['آيس', 'icecream'], ['ايس كريم', 'icecream'], ['شيكولاتة', 'chocolate'], ['شوكولاتة', 'chocolate'], ['حلاوة', 'halva'], ['قطايف', 'qatayef'], ['أم علي', 'ommali'], ['رز بلبن', 'ricepudding'], ['بقلاوة', 'baklava'],
  ['مكسرات', 'nuts'], ['بندق', 'hazelnut'], ['فول سوداني', 'peanuts'], ['كاجو', 'cashew'], ['لب', 'seeds'], ['فشار', 'popcorn'], ['تمر', 'honey'],
  ['زبدة', 'butter'], ['سمنة', 'ghee'], ['عسل', 'honey'], ['زيت', 'oil'], ['سكر', 'sugar'], ['دقيق', 'flour'], ['لبن', 'milk'], ['حليب', 'milk'], ['زبادي', 'milk'], ['قشطة', 'cream'],
  ['طماطم', 'tomato'], ['خيار', 'cucumber'], ['ليمون', 'lemon'], ['بصل', 'onion'], ['تفاح', 'apple'], ['موز', 'banana'], ['فراولة', 'strawberry'], ['برتقال', 'orange'], ['ورق عنب', 'vineleaves'], ['محشي', 'vineleaves'],
  ['مناديل', 'tissues'], ['صابون', 'soap'], ['منظف', 'detergent'], ['مطهر', 'disinfectant'], ['كلور', 'disinfectant'], ['شامبو', 'soap'],
  ['دوا', 'pills'], ['أقراص', 'pills'], ['اقراص', 'pills'], ['كبسول', 'pills'], ['شراب', 'syrup'], ['فيتامين', 'vitamin'], ['مضاد', 'pills'], ['مرهم', 'cream'], ['بلاستر', 'bandage'], ['شاش', 'bandage'], ['كمامة', 'masks'], ['ترمومتر', 'thermometer'], ['نظارة', 'glasses'], ['عدسة', 'glasses'],
  ['مفرش', 'sheets'], ['ملاءة', 'sheets'], ['بطانية', 'blanket'], ['مخدة', 'pillow'], ['وسادة', 'pillow'], ['مرتبة', 'mattress'], ['ستارة', 'curtain'], ['سجادة', 'mattress'],
  ['حلة', 'pot'], ['طاسة', 'pan'], ['كوب', 'cutlery'], ['طقم', 'cutlery'], ['سكينة', 'knife'], ['كيس', 'cutlery'], ['طبق', 'plate'], ['كاتيل', 'kettle'], ['غلاية', 'kettle'], ['كوباية', 'glasses'],
];
function imgFor(name) {
  const n = String(name || '');
  for (const [k, f] of IMG_RULES) if (n.includes(k)) return '/img/' + f + '.jpg';
  return '';
}

// ----- شات الطلب بين العميل والسائق -----
function chatAccess(o, u) {
  if (!o || !u) return false;
  return u.role === 'admin' || u.id === o.user_id || u.id === o.courier_id;
}
app.get('/api/orders/:id/chat', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!chatAccess(o, req.user)) return res.status(403).json({ error: 'الشات ده مش بتاعك' });
  const rows = db.prepare('SELECT c.*, u.name AS user_name FROM order_chat c LEFT JOIN users u ON u.id=c.user_id WHERE c.order_id=? ORDER BY c.id LIMIT 200').all(o.id);
  res.json({ messages: rows, closed: ['delivered', 'cancelled'].includes(o.status) });
});
app.post('/api/orders/:id/chat', (req, res) => {
  if (!need(req, res)) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!chatAccess(o, req.user)) return res.status(403).json({ error: 'الشات ده مش بتاعك' });
  if (['delivered', 'cancelled'].includes(o.status)) return res.status(400).json({ error: 'الطلب اتقفل — الشات مقفول' });
  const text = String((req.body || {}).text || '').trim().slice(0, 500);
  if (!text) return res.status(400).json({ error: 'اكتب رسالة' });
  const role = req.user.id === o.courier_id ? 'courier' : (req.user.id === o.user_id ? 'customer' : 'admin');
  const r = db.prepare('INSERT INTO order_chat (order_id,user_id,role,text,created_at) VALUES (?,?,?,?,?)').run(o.id, req.user.id, role, text, now());
  const msg = db.prepare('SELECT c.*, u.name AS user_name FROM order_chat c LEFT JOIN users u ON u.id=c.user_id WHERE c.id=?').get(Number(r.lastInsertRowid));
  [o.user_id, o.courier_id].filter(Boolean).forEach((uid) => sseTo(uid, 'order:chat', { order_id: o.id, msg }));
  res.json({ message: msg });
});

// ----- admin -----
app.get('/api/admin/summary', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const orders = db.prepare("SELECT * FROM orders ORDER BY id DESC LIMIT 40").all();
  const couriers = db.prepare("SELECT id, name, phone, online, lat, lng, loc_at FROM users WHERE role='courier'").all()
    .map(c => ({ ...c, phone: masked(c.phone) }));
  const stats = {
    new: db.prepare("SELECT COUNT(*) c FROM orders WHERE status='new'").get().c,
    active: db.prepare("SELECT COUNT(*) c FROM orders WHERE status IN ('accepted','picked','on_way')").get().c,
    deliveredToday: db.prepare("SELECT COUNT(*) c FROM orders WHERE status='delivered' AND delivered_at > ?").get(now() - 864e5).c,
    online: couriers.filter(c => c.online).length,
    salesToday: db.prepare("SELECT COALESCE(SUM(total),0) s FROM orders WHERE status='delivered' AND delivered_at > ?").get(now() - 864e5).s,
  };
  const customers = db.prepare("SELECT id, name, phone FROM users WHERE role='customer' ORDER BY id DESC LIMIT 50").all();
  const requests = db.prepare("SELECT * FROM requests WHERE status IN ('new','quoted') ORDER BY id DESC LIMIT 40").all().map(r => requestView(r, req.user));
  const owners = db.prepare("SELECT u.id, u.name, u.phone, u.shop_id, s.name shop_name FROM users u LEFT JOIN shops s ON s.id=u.shop_id WHERE u.role='owner' ORDER BY u.id DESC LIMIT 30").all();
  const wallet = {
    total: round2(db.prepare('SELECT COALESCE(SUM(wallet),0) s FROM users').get().s),
    codes_unused: db.prepare('SELECT COUNT(*) c FROM recharge_codes WHERE used_by IS NULL').get().c,
  };
  const menuDrafts = db.prepare("SELECT * FROM menu_drafts WHERE status='draft' ORDER BY updated_at DESC LIMIT 20").all().map(draftView);
  res.json({ orders: orders.map(o => orderView(o, true, req.user)), couriers, stats, customers, requests, owners, wallet, menu_drafts: menuDrafts });
});

app.post('/api/admin/orders', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const { customerPhone, shopId, items, address, notes } = req.body || {};
  const cust = db.prepare("SELECT * FROM users WHERE phone=?").get(String(customerPhone || ''));
  if (!cust) return res.status(400).json({ error: 'العميل مش مسجل — لازم يكون عنده حساب' });
  const shop = db.prepare('SELECT * FROM shops WHERE id=?').get(Number(shopId));
  if (!shop) return res.status(400).json({ error: 'المحل مش موجود' });
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: 'ضيف أصناف' });
  let subtotal = 0; const rows = [];
  for (const it of items) {
    const d = db.prepare('SELECT * FROM items WHERE id=? AND shop_id=?').get(Number(it.id), shop.id);
    if (!d) continue;
    const qty = Math.max(1, Math.min(50, Number(it.qty) || 1));
    subtotal += d.price * qty; rows.push({ d, qty });
  }
  const areaAdmin = areaByName((req.body || {}).area) || db.prepare('SELECT * FROM areas ORDER BY sort LIMIT 1').get();
  const delivery = deliveryFromArea(areaAdmin);
  const service = setting('service_fee');
  const total = subtotal + delivery + service;
  const r = db.prepare(`INSERT INTO orders (code,user_id,shop_id,status,subtotal,delivery_fee,service_fee,discount,total,address,notes,payment,created_by,approval,created_at,public_token)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(code('W'), cust.id, shop.id, 'awaiting_approval', subtotal, delivery, service, 0, total, String(address || cust.address || '').trim(), String(notes || ''), 'cash', 'admin', 'pending', now(), ptoken());
  const oid = Number(r.lastInsertRowid);
  stampDailyNo(oid);
  for (const { d, qty } of rows) db.prepare('INSERT INTO order_items (order_id,item_id,name,price,qty) VALUES (?,?,?,?,?)').run(oid, d.id, d.name, d.price, qty);
  notifyNewOrder(oid);
  res.json({ order: orderView(db.prepare('SELECT * FROM orders WHERE id=?').get(oid)) });
});

app.post('/api/admin/orders/:id/assign', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const o = db.prepare('SELECT * FROM orders WHERE id=?').get(Number(req.params.id));
  if (!o) return res.status(404).json({ error: 'الطلب مش موجود' });
  db.prepare("UPDATE orders SET courier_id=?, status='accepted', accepted_at=? WHERE id=?").run(Number(req.body.courierId), now(), o.id);
  notifyOrder(o.id);
  res.json({ ok: true });
});

app.post('/api/admin/shops/:id/toggle', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const s = db.prepare('SELECT * FROM shops WHERE id=?').get(Number(req.params.id));
  if (!s) return res.status(404).json({ error: 'المحل مش موجود' });
  db.prepare('UPDATE shops SET open=? WHERE id=?').run(s.open ? 0 : 1, s.id);
  res.json({ ok: true, open: !s.open });
});

app.post('/api/admin/items', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const { shopId, name, price } = req.body || {};
  if (!shopId || !name || !(Number(price) > 0)) return res.status(400).json({ error: 'بيانات ناقصة' });
  const r = db.prepare('INSERT INTO items (shop_id, name, price, sort) VALUES (?,?,?,99)').run(Number(shopId), String(name), Number(price));
  res.json({ ok: true, id: Number(r.lastInsertRowid) });
});

// ----- games -----
app.post('/api/games/play', (req, res) => {
  if (!need(req, res)) return;
  const game = String((req.body || {}).game || 'game').slice(0, 20);
  const played = db.prepare('SELECT COUNT(*) c FROM plays WHERE user_id=? AND game=? AND day=?').get(req.user.id, game, day()).c;
  if (played >= 3) return res.json({ coins: 0, capped: true, message: 'خلصت لعب النهاردة في اللعبة دي — تعال بكرة' });
  db.prepare('INSERT INTO plays (user_id, game, coins, day, created_at) VALUES (?,?,?,?,?)').run(req.user.id, game, COIN.game, day(), now());
  addCoins(req.user.id, COIN.game, 'لعبة ' + game, day());
  res.json({ coins: COIN.game });
});

app.get('/api/games/today', (req, res) => {
  if (!need(req, res)) return;
  const rows = db.prepare('SELECT game, COUNT(*) c FROM plays WHERE user_id=? AND day=? GROUP BY game').all(req.user.id, day());
  const counts = {};
  for (const r of rows) counts[r.game] = r.c;
  res.json({ counts, limit: 3, coins: req.user.coins, rates: COIN, cap: DISCOUNT_CAP });
});

// ----- first run: create the first admin -----
// No credentials live in the code. The first admin is created once, from the app,
// and only while no admin account exists.
const adminCount = () => db.prepare("SELECT COUNT(*) c FROM users WHERE role='admin'").get().c;
app.get('/api/setup/state', (req, res) => res.json({ needs_admin: adminCount() === 0 }));
app.post('/api/setup/admin', (req, res) => {
  if (adminCount() > 0) return res.status(409).json({ error: 'الإعداد خلص خلاص' });
  const { phone, password, name, address } = req.body || {};
  if (!/^01\d{9}$/.test(String(phone || ''))) return res.status(400).json({ error: 'اكتب رقم موبايل مصري صحيح' });
  const setupPwBad = passwordProblem(password, phone);
  if (setupPwBad) return res.status(400).json({ error: setupPwBad });
  const r = db.prepare('INSERT INTO users (phone, name, password_hash, role, address, created_at) VALUES (?,?,?,?,?,?)')
    .run(String(phone), String(name || 'الإدارة'), hash(String(password)), 'admin', String(address || ''), now());
  addAdminPhone(String(phone));
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, Number(r.lastInsertRowid), now());
  res.setHeader('Set-Cookie', `w_token=${token}; Path=/; Max-Age=31536000; SameSite=Lax`);
  res.json({ user: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(Number(r.lastInsertRowid))) });
});

const BOOTED_AT = Date.now();
const storageInfo = () => {
  let writable = false;
  try { fs.accessSync(path.dirname(DB_PATH), fs.constants.W_OK); writable = true; } catch (e) {}
  let bytes = 0;
  try { bytes = fs.statSync(DB_PATH).size; } catch (e) {}
  return { engine: 'sqlite (node:sqlite)', durable: !!process.env.DATABASE_URL, path: DB_PATH, dir_writable: writable, bytes, booted_at: BOOTED_AT };
};
app.get('/api/healthz', (req, res) => res.json({
  ok: true, store: 'sqlite', users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
  orders: db.prepare('SELECT COUNT(*) c FROM orders').get().c, storage: storageInfo(),
  mirror: mirror.info,
}));

// ----- portable data export / import (admin) -----
// Render's free plan wipes the database file on every deploy and every restart.
// Export the whole database to a JSON file before a deploy, import it back after.
const TABLES = ['users', 'sections', 'shops', 'items', 'orders', 'order_items', 'trips', 'coin_log', 'settings', 'invites', 'plays'];
app.get('/api/admin/export', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const tables = {};
  for (const t of TABLES) tables[t] = db.prepare('SELECT * FROM ' + t).all();
  const counts = {}; for (const t of TABLES) counts[t] = tables[t].length;
  res.json({ taken_at: Date.now(), counts, tables });
});
app.post('/api/admin/import', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const data = (req.body || {}).tables;
  if (!data || typeof data !== 'object') return res.status(400).json({ error: 'مفيش بيانات' });
  const counts = {};
  db.exec('BEGIN');
  try {
    for (const t of TABLES.slice().reverse()) db.exec('DELETE FROM ' + t);
    for (const t of TABLES) {
      const rows = Array.isArray(data[t]) ? data[t] : [];
      counts[t] = rows.length;
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]);
      const st = db.prepare(`INSERT INTO ${t} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`);
      for (const r of rows) st.run(...cols.map((c) => (r[c] === undefined ? null : r[c])));
    }
    db.exec('COMMIT');
  } catch (e) {
    try { db.exec('ROLLBACK'); } catch (e2) {}
    return res.status(500).json({ error: 'فشل الاستيراد: ' + e.message });
  }
  res.json({ ok: true, counts });
});

// ----- manual backup / restore (admin) -----
// Render's free plan has no persistent disk: the database file is wiped on every
// deploy or restart. These two endpoints let the admin take the database out
// before a deploy and put it back after one.
const BACKUP_LIMIT = 40 * 1024 * 1024;
function checkpoint() {
  try { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); } catch (e) {}
  try { db.exec('PRAGMA journal_mode = DELETE'); db.exec('PRAGMA journal_mode = WAL'); } catch (e) {}
}
app.get('/api/admin/backup', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  checkpoint();
  const buf = fs.readFileSync(DB_PATH);
  if (buf.length > BACKUP_LIMIT) return res.status(413).json({ error: 'الملف كبير أوي' });
  res.json({
    file: path.basename(DB_PATH), bytes: buf.length, taken_at: Date.now(),
    counts: {
      users: db.prepare('SELECT COUNT(*) c FROM users').get().c,
      orders: db.prepare('SELECT COUNT(*) c FROM orders').get().c,
      coin_log: db.prepare('SELECT COUNT(*) c FROM coin_log').get().c,
    },
    data: buf.toString('base64'),
  });
});
app.post('/api/admin/restore', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const raw = String((req.body || {}).data || '').replace(/^data:.*;base64,/, '');
  if (!raw) return res.status(400).json({ error: 'مفيش بيانات' });
  let buf;
  try { buf = Buffer.from(raw, 'base64'); } catch (e) { return res.status(400).json({ error: 'الملف مش صالح' }); }
  if (buf.slice(0, 15).toString() !== 'SQLite format 3') return res.status(400).json({ error: 'ده مش ملف قاعدة بيانات' });
  if (buf.length > BACKUP_LIMIT) return res.status(413).json({ error: 'الملف كبير أوي' });
  try { db.close(); } catch (e) {}
  fs.writeFileSync(DB_PATH, buf);
  for (const f of [DB_PATH + '-wal', DB_PATH + '-shm']) { try { fs.unlinkSync(f); } catch (e) {} }
  res.json({ ok: true, bytes: buf.length, restarting: true });
  setTimeout(() => process.exit(0), 400);
});


// ----- item options -----
const ADDONS = {
  breakfast: [{ name: 'جبنة زيادة', price: 5 }, { name: 'بصل مقلي', price: 3 }],
  grill: [{ name: 'عيش إضافي', price: 5 }, { name: 'صوص حار', price: 3 }],
  sweets: [{ name: 'مكسرات زيادة', price: 15 }],
  fateer: [{ name: 'جبنة زيادة', price: 8 }],
  butcher: [{ name: 'تنظيف وتقطيع', price: 10 }],
};
if (!db.prepare("SELECT COUNT(*) c FROM items WHERE options<>''").get().c) {
  const secs = db.prepare('SELECT id, icon FROM sections').all();
  for (const sec of secs) {
    const addons = ADDONS[sec.icon] || [];
    const opts = JSON.stringify({ addons });
    db.prepare('UPDATE items SET options=? WHERE shop_id IN (SELECT id FROM shops WHERE section_id=?)').run(opts, sec.id);
  }
}
const parseOpts = (s) => { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } };
function priceOf(item, size, addons) {
  const o = parseOpts(item.options);
  let p = Number(item.price) || 0;
  if (!p) return 0; // السعر عند الطلب
  const sz = (o.sizes || []).find((x) => x.name === size);
  if (sz) p += sz.delta;
  for (const a of addons || []) {
    const ad = (o.addons || []).find((x) => x.name === a);
    if (ad) p += ad.price;
  }
  return p;
}

app.get('/api/search', (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ items: [], shops: [] });
  const items = db.prepare(`SELECT i.id, i.name, i.price, s.id shop_id, s.name shop_name FROM items i JOIN shops s ON s.id=i.shop_id
    WHERE i.name LIKE ? LIMIT 20`).all('%' + q + '%');
  const shops = db.prepare('SELECT id, name FROM shops WHERE name LIKE ? LIMIT 10').all('%' + q + '%');
  res.json({ items, shops });
});

app.get('/api/reorder', (req, res) => {
  if (!need(req, res)) return;
  const last = db.prepare("SELECT * FROM orders WHERE user_id=? AND status='delivered' ORDER BY id DESC LIMIT 1").get(req.user.id);
  if (!last) return res.json({ order: null });
  res.json({ order: orderView(last) });
});


app.get('/api/fees', (req, res) => res.json({ delivery: feeForKm(0) ?? setting('delivery_fee'), service: setting('service_fee'), multi: setting('multi_shop_fee'), tiers: deliveryTiers(), maxKm: maxDeliveryKm() }));
app.post('/api/admin/items/bulk', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const { shopId, text } = req.body || {};
  const shop = db.prepare('SELECT * FROM shops WHERE id=?').get(Number(shopId));
  if (!shop) return res.status(400).json({ error: 'اختار محل' });
  const lines = String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return res.status(400).json({ error: 'الصق الأصناف الأول' });
  let added = 0, skipped = 0;
  const sortStart = db.prepare('SELECT COALESCE(MAX(sort),0) m FROM items WHERE shop_id=?').get(shop.id).m;
  lines.forEach((line, i) => {
    const parts = line.split(/[,،\t]+/).map((x) => x.trim()).filter(Boolean);
    const name = parts[0];
    const price = Number(String(parts[1] || '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (!name || !(price > 0)) { skipped++; return; }
    db.prepare('INSERT INTO items (shop_id,name,price,sort,img) VALUES (?,?,?,?,?)').run(shop.id, name.slice(0, 80), price, sortStart + i, '');
    added++;
  });
  res.json({ added, skipped, shop: shop.name });
});

app.get('/api/admin/settings', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  res.json({ delivery: feeForKm(0) ?? setting('delivery_fee'), service: setting('service_fee'), multi: setting('multi_shop_fee'), tiers: deliveryTiers(), maxKm: maxDeliveryKm() });
});
app.post('/api/admin/settings', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const b = req.body || {};
  const d = Number(b.delivery), s = Number(b.service);
  const m = b.multi === undefined ? setting('multi_shop_fee') : Number(b.multi);
  if (!(d >= 0) || !(s >= 0) || !(m >= 0)) return res.status(400).json({ error: 'أرقام غير صحيحة' });
  db.prepare("INSERT INTO settings (key,value) VALUES ('delivery_fee',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(d));
  db.prepare("INSERT INTO settings (key,value) VALUES ('service_fee',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(s));
  db.prepare("INSERT INTO settings (key,value) VALUES ('multi_shop_fee',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(m));
  if (Array.isArray(b.tiers) && b.tiers.length) {
    const clean = b.tiers.map((t) => ({ max: Math.max(0, Number(t.max) || 0), fee: Math.max(0, Number(t.fee) || 0) }))
      .filter((t) => t.max > 0).sort((x, y) => x.max - y.max).slice(0, 8);
    if (!clean.length) return res.status(400).json({ error: 'شرائح المسافة غير صحيحة' });
    db.prepare("INSERT INTO settings (key,value) VALUES ('delivery_tiers',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(clean));
  }
  res.json({ delivery: feeForKm(0) ?? d, service: s, multi: m, tiers: deliveryTiers(), maxKm: maxDeliveryKm() });
});

// ----- admin: cash top-ups and recharge codes (no card gateway anywhere) -----
app.post('/api/admin/wallet/topup', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const b = req.body || {};
  const amt = round2(b.amount);
  if (!(amt > 0)) return res.status(400).json({ error: 'اكتب مبلغ صحيح' });
  if (amt > 5000) return res.status(400).json({ error: 'المبلغ كبير — أقصى شحنة 5000 ج' });
  const u = db.prepare('SELECT id, phone, name FROM users WHERE phone=?').get(String(b.phone || '').trim());
  if (!u) return res.status(404).json({ error: 'مفيش حساب بالرقم ده' });
  addWallet(u.id, amt, 'topup', String(b.reason || '').trim() || 'شحن كاش من الإدارة', 'admin:' + req.user.id);
  res.json({ ok: true, user_id: u.id, balance: walletBalance(u.id) });
});
app.post('/api/admin/wallet/codes', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const b = req.body || {};
  const amount = round2(b.amount);
  const count = Math.max(1, Math.min(30, Number(b.count) || 1));
  if (!(amount > 0)) return res.status(400).json({ error: 'اكتب قيمة الكود' });
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const ins = db.prepare('INSERT INTO recharge_codes (code, amount, created_at) VALUES (?,?,?)');
  const made = [];
  for (let i = 0; i < count; i++) {
    let full = null;
    for (let tries = 0; tries < 25 && !full; tries++) {
      let c = '';
      for (let k = 0; k < 8; k++) c += alpha[crypto.randomInt(alpha.length)];
      const cand = 'WSLY-' + c.slice(0, 4) + '-' + c.slice(4);
      if (!db.prepare('SELECT code FROM recharge_codes WHERE code=?').get(cand)) full = cand;
    }
    if (full) { ins.run(full, amount, now()); made.push(full); }
  }
  res.json({ ok: true, codes: made, amount });
});
app.get('/api/admin/wallet/codes', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const rows = db.prepare(`SELECT c.code, c.amount, c.created_at, c.used_at, u.phone used_phone, u.name used_name
    FROM recharge_codes c LEFT JOIN users u ON u.id=c.used_by ORDER BY c.created_at DESC LIMIT 60`).all()
    .map((r) => ({ ...r, used_phone: r.used_phone ? masked(r.used_phone) : '' }));
  res.json({ codes: rows });
});
app.get('/api/admin/wallet', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const phone = String(req.query.phone || '').trim();
  if (!phone) {
    const rows = db.prepare("SELECT u.id, u.name, u.phone, u.wallet FROM users u WHERE COALESCE(u.wallet,0) <> 0 ORDER BY u.wallet DESC LIMIT 40").all()
      .map((u) => ({ ...u, phone: masked(u.phone) }));
    return res.json({ users: rows, total: round2(db.prepare('SELECT COALESCE(SUM(wallet),0) s FROM users').get().s) });
  }
  const u = db.prepare('SELECT id, name, phone, wallet FROM users WHERE phone=?').get(phone);
  if (!u) return res.status(404).json({ error: 'مفيش حساب بالرقم ده' });
  const log = db.prepare('SELECT amount, kind, reason, ref, created_at FROM wallet_log WHERE user_id=? ORDER BY id DESC LIMIT 40').all(u.id);
  res.json({ user: { ...u, phone: masked(u.phone) }, log });
});

app.get('/r/:code', (req, res) => {
  const o = db.prepare('SELECT * FROM orders WHERE public_token=?').get(String(req.params.code));
  const gone = '<body style="font-family:sans-serif;padding:40px;text-align:center;color:#5A6660"><h3>الفاتورة دي مش متاحة</h3><div style="margin-top:8px;font-size:13px">الرابط انتهت صلاحيته أو الأوردر اتقفل.</div></body>';
  if (!o) return res.status(404).send(gone);
  const closedAt = o.delivered_at || o.cancelled_at;
  const expired = (now() - o.created_at) > 7 * 864e5 || (closedAt && (now() - closedAt) > 864e5);
  if (expired) return res.status(410).send(gone);
  const items = db.prepare('SELECT oi.name, oi.price, oi.qty, i.img FROM order_items oi LEFT JOIN items i ON i.id = oi.item_id WHERE oi.order_id=?').all(o.id);
  const shop = db.prepare('SELECT name, img, rating, minutes FROM shops WHERE id=?').get(o.shop_id);
  const dt = new Date(o.created_at).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', dateStyle: 'full', timeStyle: 'short' });
  const n = (x) => String(x).replace(/\d/g, (d) => '0123456789'[d]);
  const m = (x) => { const v = Math.round((Number(x) || 0) * 10) / 10; return n(Number.isInteger(v) ? String(v) : v.toFixed(1)) + ' ج'; };
  const done = o.status === 'delivered';
  const st = { new: 'تم الإرسال', assigned: 'مع المندوب', accepted: 'المندوب قبل', on_way: 'في الطريق', delivered: 'تم التسليم' }[o.status] || 'جاري';
  res.send(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1"><title>فاتورة ${o.code} · وصلي</title>
  <link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Tajawal:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
  *{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:'Tajawal',system-ui,sans-serif;background:#F5F3EC;color:#15211C;margin:0;padding:16px 14px 34px}
  .rc{max-width:430px;margin:0 auto;background:#fff;border-radius:22px;overflow:hidden;box-shadow:0 14px 40px rgba(24,40,32,.10)}
  .hero{position:relative;height:132px;background:#14553C}
  .hero img{width:100%;height:100%;object-fit:cover;display:block}
  .hero:after{content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,20,16,.15),rgba(10,20,16,.82))}
  .hero .txt{position:absolute;inset:auto 16px 12px 16px;color:#fff;z-index:2}
  .hero h2{font-family:'Cairo',sans-serif;font-size:19px;margin:0 0 3px;font-weight:800}
  .hero .meta{font-size:11.5px;opacity:.92}
  .bar{display:flex;align-items:center;justify-content:space-between;padding:14px 18px 0}
  .brand{display:flex;align-items:center;gap:9px}
  .logo{width:34px;height:34px;border-radius:11px;background:#14553C;color:#fff;display:grid;place-items:center;font-family:'Cairo';font-weight:800;font-size:15px}
  .bn{font-family:'Cairo';font-weight:800;font-size:15px;line-height:1.1}
  .bs{font-size:10.5px;color:#8A948E}
  .badge{background:#E4EFE8;color:#14553C;border-radius:9px;padding:4px 10px;font-size:11px;font-weight:700}
  .badge.ok{background:#14553C;color:#fff}
  .meta2{display:flex;justify-content:space-between;font-size:11.5px;color:#8A948E;padding:12px 18px 0}
  .items{padding:6px 18px 0}
  .it{display:flex;align-items:center;gap:11px;padding:11px 0;border-bottom:1px solid #F0EDE3}
  .it:last-child{border-bottom:0}
  .th{width:44px;height:44px;border-radius:12px;object-fit:cover;flex:none;background:#F0EDE3}
  .nm{flex:1;font-size:13.5px;font-weight:500}
  .nm i{font-style:normal;color:#8A948E;font-size:11.5px}
  .pr{font-size:13.5px;font-weight:700;white-space:nowrap}
  .totals{margin:6px 18px 0;padding:12px 0 4px;border-top:1.5px dashed #E3DED0}
  .row{display:flex;justify-content:space-between;gap:10px;padding:5px 0;font-size:13px;color:#5A6660}
  .row b{color:#15211C;font-weight:600}
  .grand{display:flex;justify-content:space-between;align-items:center;margin:10px 18px 0;padding:13px 15px;border-radius:15px;background:#14553C;color:#fff}
  .grand .l{font-size:13px;opacity:.9}
  .grand .v{font-family:'Cairo';font-weight:800;font-size:21px}
  .foot{padding:13px 18px 18px}
  .addr{font-size:11.5px;color:#8A948E;line-height:1.7}
  .addr b{color:#5A6660;font-weight:600}
  .ty{text-align:center;font-size:12px;color:#14553C;font-weight:700;padding:4px 0 12px}
  .btns{max-width:430px;margin:14px auto 0;display:flex;gap:9px}
  .btn{flex:1;border:0;border-radius:14px;padding:14px;font-family:'Cairo';font-weight:700;font-size:13.5px;background:#14553C;color:#fff}
  .btn.alt{background:#fff;color:#14553C;border:1px solid #DCD8CB}
  @media print{body{background:#fff;padding:0}.rc{box-shadow:none;border-radius:0}.btns{display:none}}
  </style></head><body>
  <div class="rc">
    <div class="hero">${shop && shop.img ? `<img src="${shop.img}" alt="">` : ''}
      <div class="txt"><h2>${shop ? shop.name : ''}</h2>
      <div class="meta">${shop ? `★ ${shop.rating} · ${n(shop.minutes)} دقيقة توصيل` : ''}</div></div>
    </div>
    <div class="bar"><div class="brand"><div class="logo">و</div><div><div class="bn">وصلي</div><div class="bs">قها، القليوبية</div></div></div>
      <div class="badge${done ? ' ok' : ''}">${st}</div></div>
    <div class="meta2"><span>فاتورة ${o.code}</span><span>${dt}</span></div>
    <div class="items">
      ${items.map((i) => `<div class="it">${i.img ? `<img class="th" src="${i.img}" alt="">` : '<div class="th"></div>'}
        <div class="nm">${i.name}<br><i>الكمية ${n(i.qty)}</i></div><div class="pr">${m(i.price * i.qty)}</div></div>`).join('')}
    </div>
    <div class="totals">
      <div class="row"><span>الأصناف</span><b>${m(o.subtotal)}</b></div>
      <div class="row"><span>التوصيل</span><b>${m(o.delivery_fee)}</b></div>
      <div class="row"><span>خدمة التطبيق</span><b>${m(o.service_fee ?? 2.5)}</b></div>
    </div>
    <div class="grand"><span class="l">الإجمالي · كاش</span><span class="v">${m(o.total)}</span></div>
    <div class="foot">
      <div class="ty"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#14553C" stroke-width="2" style="vertical-align:-2px;margin-left:4px"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>شكرًا لطلبك من وصلي</div>
    </div>
  </div>
  <div class="btns"><button class="btn" onclick="window.print()">اطبع الفاتورة</button>
  <button class="btn alt" onclick="navigator.share?navigator.share({title:'فاتورة ${o.code}',url:location.href}):navigator.clipboard.writeText(location.href)">شارك الفاتورة</button></div>
  </body></html>`);
});

// admin assigns roles (customers can no longer pick a role at signup)
app.post('/api/admin/role', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const { phone, role, shopId } = req.body || {};
  if (!['courier', 'customer', 'admin', 'owner'].includes(String(role))) return res.status(400).json({ error: 'الدور غلط' });
  const u = db.prepare('SELECT id, role, shop_id FROM users WHERE phone=?').get(String(phone || '').trim());
  if (!u) return res.status(404).json({ error: 'مفيش حساب بالرقم ده — خلّيه يعمل حساب عادي الأول' });
  if (u.role === 'admin' && role !== 'admin' && u.id === req.user.id) return res.status(400).json({ error: 'مش تقدر تشيل صلاحية نفسك' });
  if (role === 'admin') addAdminPhone(String(phone).trim());
  if (role !== 'admin' && u.role === 'admin') removeAdminPhone(String(phone).trim());
  let sid = null;
  if (role === 'owner') {
    sid = Number(shopId) || 0;
    if (!sid || !db.prepare('SELECT id FROM shops WHERE id=?').get(sid)) return res.status(400).json({ error: 'اختار المحل اللي هيتحكم فيه' });
  }
  if ((req.body || {}).mustSet) {
    // حساب بيتسلم من غير باسورد: أول دخول بيطلب منه يحدد باسورده بنفسه
    db.prepare('UPDATE users SET role=?, shop_id=?, must_set=1, password_hash=? WHERE id=?').run(String(role), sid, hash(crypto.randomBytes(18).toString('hex')), u.id);
    return res.json({ ok: true, user_id: u.id, role, shop_id: sid, must_set: true });
  }
  db.prepare('UPDATE users SET role=?, shop_id=? WHERE id=?').run(String(role), sid, u.id);
  res.json({ ok: true, user_id: u.id, role, shop_id: sid });
});

app.post('/api/admin/demo/purge', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const rows = db.prepare('SELECT id FROM users WHERE demo=1').all();
  const ids = rows.map((r) => r.id);
  if (!ids.length) return res.json({ ok: true, removed: 0 });
  const ph = ids.map(() => '?').join(',');
  db.prepare('DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE user_id IN (' + ph + '))').run(...ids);
  db.prepare('DELETE FROM orders WHERE user_id IN (' + ph + ')').run(...ids);
  db.prepare('DELETE FROM requests WHERE user_id IN (' + ph + ')').run(...ids);
  db.prepare('DELETE FROM posts WHERE user_id IN (' + ph + ')').run(...ids);
  db.prepare('DELETE FROM push_tokens WHERE user_id IN (' + ph + ')').run(...ids);
  db.prepare('DELETE FROM sessions WHERE user_id IN (' + ph + ')').run(...ids);
  db.prepare('DELETE FROM users WHERE id IN (' + ph + ')').run(...ids);
  res.json({ ok: true, removed: ids.length });
});
app.post('/api/admin/demo/mark', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  const phone = String((req.body || {}).phone || '').trim();
  const flag = (req.body || {}).demo === false ? 0 : 1;
  const u = db.prepare('SELECT id FROM users WHERE phone=?').get(phone);
  if (!u) return res.status(404).json({ error: 'مفيش حساب بالرقم ده' });
  db.prepare('UPDATE users SET demo=? WHERE id=?').run(flag, u.id);
  res.json({ ok: true, user_id: u.id, demo: flag });
});

app.post('/api/admin/secure', (req, res) => {
  if (!need(req, res, ['admin'])) return;
  db.prepare("UPDATE users SET role='admin' WHERE id=?").run(req.user.id);
  const token = crypto.randomBytes(18).toString('base64url');
  db.prepare('INSERT INTO invites (token, user_id, expires_at, used) VALUES (?,?,?,0)').run(token, req.user.id, now() + 7 * 864e5);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(req.user.id);
  res.json({ ok: true, invite: '/admin/invite/' + token, expires_in_days: 7 });
});

app.get('/admin/invite/:token', (req, res) => {
  const inv = db.prepare('SELECT * FROM invites WHERE token=?').get(String(req.params.token));
  if (!inv || inv.expires_at < now()) return res.status(410).send('<body style="font-family:sans-serif;padding:40px;text-align:center">الرابط ده انتهت صلاحيته. اطلب رابط جديد من داخل لوحة الإدارة.</body>');
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(inv.user_id);
  if (!u) return res.status(410).send('<body style="font-family:sans-serif;padding:40px;text-align:center">الحساب مش موجود.</body>');
  const token = crypto.randomBytes(24).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?,?,?)').run(token, u.id, now());
  res.setHeader('Set-Cookie', `w_token=${token}; Path=/; Max-Age=604800; HttpOnly; SameSite=Lax`);
  res.redirect('/admin');
});

app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/courier', (req, res) => res.sendFile(path.join(__dirname, 'public', 'courier.html')));
app.get('/owner', (req, res) => res.redirect('/#/owner'));
// ----- app icon (PNG served from base64 so it survives the deploy pipeline) -----
const ICONS = require('./icons-data');
const iconCache = new Map();
app.get('/icon/:name', (req, res) => {
  const raw = String(req.params.name);
  const isJpg = /\.jpe?g$/i.test(raw);
  const name = raw.replace(/\.(png|jpe?g)$/i, '');
  const b64 = ICONS[raw] || ICONS[name];
  if (!b64) return res.status(404).type('text/plain').send('not found');
  if (!iconCache.has(name)) iconCache.set(name, Buffer.from(b64, 'base64'));
  res.setHeader('Content-Type', isJpg ? 'image/jpeg' : 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
  res.send(iconCache.get(name));
});
app.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json');
  res.sendFile(path.join(__dirname, 'public', 'manifest.webmanifest'));
});

app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

const mirror = require('./durable').startMirror({ dbPath: DB_PATH, checkpoint: () => db.exec('PRAGMA wal_checkpoint(TRUNCATE)') });
app.listen(PORT, () => console.log('Wasly on ' + PORT + (mirror.enabled ? ' · mirroring to Postgres' : ' · local sqlite only')));
