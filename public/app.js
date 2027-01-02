/* Wasly */
const $ = (s, r = document) => r.querySelector(s);
const AR = '0123456789';
const num = (n) => String(n ?? '').replace(/\d/g, (d) => AR[+d]);
const money = (n) => { const v = Math.round((Number(n) || 0) * 10) / 10; return num(Number.isInteger(v) ? String(v) : v.toFixed(1)) + ' ج'; };
const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><use href="#i-${name}"/></svg>`;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const timeAgo = (ts) => {
  if (!ts) return '';
  const s = Math.max(1, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return 'دلوقتي';
  if (s < 3600) return 'من ' + num(Math.round(s / 60)) + ' دقيقة';
  return 'من ' + num(Math.round(s / 3600)) + ' ساعة';
};
const ICON_OF = { breakfast: 'breakfast', market: 'market', frozen: 'frozen', butcher: 'butcher', fateer: 'fateer', grill: 'grill', sweets: 'sweets', snacks: 'snacks', home: 'pot', furniture: 'sofa', tuktuk: 'tuktuk', pharmacy: 'pharmacy' };
const HUE = { breakfast: 38, market: 150, frozen: 195, butcher: 5, fateer: 30, grill: 15, sweets: 330, snacks: 45, home: 265, furniture: 210, tuktuk: 42, pharmacy: 165 };
const SEC_COLOR = { breakfast: 34, market: 152, frozen: 197, butcher: 6, fateer: 26, grill: 14, sweets: 330, snacks: 46, home: 262, furniture: 206, tuktuk: 42, pharmacy: 168 };
const secHue = (ic) => SEC_COLOR[ic] || 150;
function avatarHTML(u, cls = '', go = '') {
  const name = (u && u.name) || 'و';
  const initials = name.trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('');
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const style = `background:linear-gradient(140deg,hsl(${h} 42% 44%),hsl(${(h + 28) % 360} 44% 30%))`;
  const inner = u && u.photo ? `<img src="${u.photo}" alt="">` : esc(initials);
  return `<div class="avatar ${cls}" style="${style}" ${go ? `data-go="${go}"` : ''}>${inner}</div>`;
}
const thumbStyle = (seed, hue) => {
  const h = hue ?? (String(seed).split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 360);
  return `background:linear-gradient(140deg,hsl(${h} 42% 42%),hsl(${(h + 26) % 360} 46% 28%))`;
};

/* ---------- safe storage ----------
   Safari can refuse localStorage (blocked cookies / private mode) and can hold a
   half-written value. One bad value must never stop the app from opening. */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};
function readJSON(k, d) {
  const raw = store.get(k, null);
  if (raw == null || raw === '') return d;
  try { const v = JSON.parse(raw); return v == null ? d : v; } catch (e) { store.del(k); return d; }
}
function readCart() {
  const c = readJSON('wasly_cart', {});
  return (c && typeof c === 'object' && !Array.isArray(c)) ? c : {};
}

/* ---------- theme ---------- */
function applyTheme() {
  const saved = store.get('wasly_theme', 'dark') || 'dark';
  const dark = saved === 'dark' || (saved === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = dark ? '#0C1110' : '#14553C';
  return saved;
}
applyTheme();
const savedTheme = () => (store.get('wasly_theme', 'dark') === 'light' ? 'light' : 'dark');
function setTheme(t) { store.set('wasly_theme', t); applyTheme(); render(); }
function cycleTheme() {
  const next = savedTheme() === 'light' ? 'dark' : 'light';
  setTheme(next);
  toast(next === 'dark' ? 'الوضع الليلي (حبر)' : 'الوضع النهاري (ندى)');
}
const themeIcon = () => icon(savedTheme() === 'light' ? 'sun' : 'moon', 19);

/* ---------- state ---------- */
const S = { me: null, catalog: null, areas: null, area: store.get('wasly_area', 'قها') || 'قها', cart: readCart(), route: '#/home', data: {}, quote: null, fees: { delivery: 10, service: 2.5, multi: 10, tiers: [{ max: 2, fee: 10 }, { max: 5, fee: 15 }, { max: 10, fee: 25 }, { max: 15, fee: 35 }], maxKm: 15 } };
const feeForKm = (km) => { const k = Math.max(0, Number(km) || 0); const t = (S.fees.tiers || []).slice().sort((a, b) => Number(a.max) - Number(b.max)); for (const x of t) if (k <= Number(x.max)) return Number(x.fee); return null; };
const shopFee = (s) => (s && s.delivery !== undefined && s.delivery !== null) ? Number(s.delivery) : feeForKm(s ? s.distance_km : 0);
const feeText = (f) => (f === null || f === undefined) ? 'بره النطاق' : money(f);
const saveCart = () => store.set('wasly_cart', JSON.stringify(S.cart));
const cartCount = () => Object.values(S.cart).reduce((a, arr) => a + arr.reduce((x, y) => x + y.qty, 0), 0);

async function api(path, opts = {}) {
  const isGet = !opts.method || opts.method === 'GET';
  const once = async () => {
    const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => { try { ctl.abort(); } catch (e) {} }, 15000) : null;
    try {
      const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts, signal: ctl ? ctl.signal : undefined, body: opts.body ? JSON.stringify(opts.body) : undefined });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(data.error || 'حصل خطأ'), { status: r.status });
      return data;
    } finally { if (timer) clearTimeout(timer); }
  };
  try { return await once(); }
  catch (e) {
    const retryable = e && (e.name === 'AbortError' || (e instanceof TypeError));
    if (retryable && isGet) { try { return await once(); } catch (e2) { e = e2; } }
    if (e && e.name === 'AbortError') throw Object.assign(new Error('الاتصال واخد وقت — جرّب تاني'), { status: 0 });
    throw e;
  }
}
function toast(msg, ms = 2400) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const d = document.createElement('div');
  d.className = 'toast';
  d.textContent = msg;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), ms);
}
function notify(title, body) {
  try { if (window.Notification && Notification.permission === 'granted') new Notification(title, { body }); } catch (e) {}
}

/* ---------- shell ---------- */
function nav(route) {
  const items = [['#/home', 'home', 'الرئيسية'], ['#/posts', 'feed', 'بوستات'], ['#/toktok', 'tuktuk', 'توكتوك'], ['#/games', 'game', 'ألعاب'], ['#/orders', 'orders', 'طلباتي'], ['#/coins', 'coins', 'كوينزي'], ['#/account', 'user', 'حسابي']];
  const active = (r) => r === route || (r === '#/orders' && route.startsWith('#/order')) || (r === '#/toktok' && route.startsWith('#/toktok'));
  return `<nav class="nav">${items.map(([r, ic, label]) => `<button data-go="${r}" class="${active(r) ? 'on' : ''}">${icon(ic, 21)}<span>${label}</span></button>`).join('')}</nav>`;
}
function shopName(id) { const s = (S.catalog?.shops || []).find((x) => String(x.id) === String(id)); return s ? s.name : 'السلة'; }
function cartBar() {
  const n = cartCount();
  if (!n) return '';
  const cl = cartLines();
  const label = cl.shops.length > 1 ? num(cl.shops.length) + ' محلات' : esc(shopName(Object.keys(S.cart)[0]));
  return `<div class="cartbar" data-go="#/cart"><div class="l">${icon('bag', 19)}<span class="cnt">${num(n)}</span><span>${label}</span></div><div class="r">${money(cl.subtotal)} ${icon('chev', 15)}</div></div>`;
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
addEventListener('hashchange', () => { S.route = location.hash || '#/home'; render(); });

function bootError(e) {
  const el = document.getElementById('app');
  if (!el) return;
  const msg = (e && (e.message || e)) || '';
  el.innerHTML = `<div style="padding:44px 22px;text-align:center;font-family:system-ui,-apple-system,sans-serif">
    <div style="font-size:46px;font-weight:800;color:#e2c36a;line-height:1">و</div>
    <div style="margin:16px 0 6px;font-size:17px;font-weight:700;color:#f4efe2">الصفحة ما فتحتش</div>
    <div style="font-size:12px;color:#94a098;direction:ltr;word-break:break-word;max-width:300px;margin:0 auto">${esc(msg)}</div>
    <button onclick="location.reload()" style="margin-top:18px;padding:12px 24px;border-radius:14px;border:0;background:#d9b24c;color:#0c1009;font-weight:700;font-size:15px">حاول تاني</button>
    <div style="margin-top:12px"><button onclick="try{localStorage.clear()}catch(x){};location.reload()" style="background:none;border:0;color:#94a098;font-size:13px;text-decoration:underline">امسح بيانات التطبيق وحاول تاني</button></div>
  </div>`;
  document.documentElement.dataset.theme = 'dark';
}
async function boot() {
  S.route = location.hash || '#/home';
  try { S.me = (await api('/api/me')).user; } catch (e) { S.me = null; }
  try { S.setup = await api('/api/setup/state'); } catch (e) { S.setup = { needs_admin: false }; }
  if (S.me) {
    try { S.catalog = await api('/api/catalog'); } catch (e) {}
    if (S.me.role === 'owner' && !location.hash) location.hash = '#/owner';
    if (S.me.role === 'courier' && !location.hash) location.hash = '#/courier';
    S.online = true;
    connectLive();
  }
  try { S.fees = await api('/api/fees'); } catch (e) {}
  try { S.areas = (await api('/api/areas')).areas; } catch (e) { S.areas = []; }
  try { render(); } catch (e) { bootError(e); }
}
// ----- live updates: order status and the courier's position arrive instantly -----
let LIVE = null;
function connectLive() {
  if (LIVE || !window.EventSource) return;
  LIVE = new EventSource('/api/events');
  const refresh = (d) => {
    const id = String((d && d.id) || '');
    if (!id) return;
    if (S.route === '#/orders') { ensureData('#/orders').catch(() => {}); return; }
    if (S.route.startsWith('#/order/') && S.route.split('/')[2] === id) ensureData(S.route).catch(() => {});
  };
  LIVE.addEventListener('order:update', (e) => { let d = {}; try { d = JSON.parse(e.data); } catch (x) {} refresh(d); });
  LIVE.addEventListener('courier:loc', (e) => { let d = {}; try { d = JSON.parse(e.data); } catch (x) {} refresh(d); });
}
function render() {
  const r = S.route;
  let html = '';
  if (!S.me) html = (S.setup && S.setup.needs_admin) ? viewSetup() : viewAuth();
  else if (r.startsWith('#/owner')) html = viewOwner(r);
  else if (r.startsWith('#/courier')) html = viewCourier(r);
  else if (r.startsWith('#/shop/')) html = viewShop(r.split('/')[2]);
  else if (r.startsWith('#/section/')) html = viewSection(r.split('/')[2]);
  else if (r === '#/sections') html = viewSections();
  else if (r === '#/posts') html = viewPosts();
  else if (r === '#/cart') html = viewCart();
  else if (r.startsWith('#/order/')) html = viewOrder(r.split('/')[2]);
  else if (r === '#/orders') html = viewOrders();
  else if (r === '#/toktok') html = viewToktok();
  else if (r.startsWith('#/toktok/')) html = viewTrip(r.split('/')[2]);
  else if (r === '#/coins') html = viewCoins();
  else if (r === '#/wallet') html = viewWallet();
  else if (r === '#/leaderboard') html = viewLeaderboard();
  else if (r === '#/games') html = viewGames();
  else if (r === '#/account') html = viewAccount();
  else html = viewHome();
  const hideBar = r === '#/cart' || r.startsWith('#/order/') || r.startsWith('#/toktok/');
  const appEl = $('#app');
  appEl.innerHTML = html + (S.me ? roleNav(r) : '') + (S.me && !hideBar && S.me.role === 'customer' ? cartBar() : '');
  appEl.classList.toggle('has-cart', !!(S.me && !hideBar && cartCount()));
  appEl.classList.toggle('vfull', r === '#/coins' || r === '#/wallet' || r === '#/leaderboard');
  afterRender(r);
}

/* ---------- posts (feed) ---------- */
const REACT_EMOJI = { like: '👍', love: '❤️', haha: '😂', wow: '😮' };
const leftText = (ms) => {
  const h = Math.floor(ms / 3600000), m = Math.max(1, Math.floor((ms % 3600000) / 60000));
  return h ? 'فاضل ' + num(h) + ' ساعة' : 'فاضل ' + num(m) + ' دقيقة';
};
function postCard(p) {
  return `<div class="post" data-post="${p.id}">
    <div class="ph">
      ${avatarHTML({ name: p.author.name, photo: p.author.photo })}
      <div class="pmeta"><div class="pn">${esc(p.author.name)}</div>
        <div class="pt">${timeAgo(p.created_at)} · ${leftText(p.left_ms)}</div></div>
      <button class="menu-btn" data-pact="menu" data-id="${p.id}">⋮</button>
    </div>
    ${p.body ? `<div class="pbody">${esc(p.body).replace(/\n/g, '<br>')}</div>` : ''}
    ${p.img ? `<img class="pimg" src="${p.img}" alt="" loading="lazy">` : ''}
    <div class="preacts">
      ${Object.entries(REACT_EMOJI).map(([k, e]) => `<button class="react ${p.my_reaction === k ? 'on' : ''}" data-pact="react" data-id="${p.id}" data-k="${k}">${e}${p.counts[k] ? `<span>${num(p.counts[k])}</span>` : ''}</button>`).join('')}
      <button class="react" data-pact="comments" data-id="${p.id}">💬${p.comments_count ? `<span>${num(p.comments_count)}</span>` : ''}</button>
    </div>
    <div class="pcomments" id="pc-${p.id}"></div>
  </div>`;
}
function viewPosts() {
  const f = S.feed;
  const list = (f && f.list) || [];
  const body = list.length
    ? list.map(postCard).join('')
    : f ? `<div class="emptybox" style="--sec:150"><div class="ico">${icon('feed', 30)}</div><div class="t">مفيش بوستات لسه</div><div class="s">كون أول واحد ينشر حاجة للناس في قها. البوست بيتمسح لوحده بعد ٢٤ ساعة.</div><button class="btn btn-primary btn-sm" data-pact="compose">${icon('plus', 16)} انشر بوست</button></div>`
      : '<div class="skeleton" style="height:120px;margin:0 18px 12px"></div>'.repeat(2);
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">بوستات</div><div class="hello">بوستات الناس · بتتشال بعد ٢٤ ساعة</div></div>
    <button class="icon-btn solid" data-pact="compose">${icon('plus', 18)}</button></div>
    ${body}
    ${f && f.more ? `<div style="margin:0 18px 16px"><button class="btn btn-ghost" data-pact="more">حمّل بوستات أقدم</button></div>` : ''}
    <div style="height:12px"></div>`;
}
async function loadFeed(more) {
  if (S.feedLoading) return;
  S.feedLoading = true;
  try {
    const cur = S.feed;
    const before = more && cur && cur.list.length ? cur.list[cur.list.length - 1].created_at : 0;
    const d = await api('/api/posts?limit=6' + (before ? '&before=' + before : ''));
    S.feed = { list: more ? [...(cur?.list || []), ...d.posts] : d.posts, more: d.more };
  } catch (e) { toast(e.message); S.feed = S.feed || { list: [], more: false }; }
  S.feedLoading = false;
  if (S.route === '#/posts') render();
}
function softRender() { const y = window.scrollY; render(); window.scrollTo(0, y); }
async function reactPost(id, kind) {
  try {
    const d = await api('/api/posts/' + id + '/react', { method: 'POST', body: { kind } });
    const i = ((S.feed && S.feed.list) || []).findIndex((x) => x.id === id);
    if (i >= 0) { S.feed.list[i] = d.post; softRender(); }
  } catch (e) { toast(e.message); }
}
async function toggleComments(id) {
  const box = document.getElementById('pc-' + id);
  if (!box) return;
  if (box.innerHTML.trim()) { box.innerHTML = ''; return; }
  try {
    const d = await api('/api/posts/' + id + '/comments');
    box.innerHTML = `<div class="cmlist">${d.comments.map((c) => `<div class="cmrow"><b>${esc(c.author.name)}</b> ${esc(c.body)}</div>`).join('') || '<div class="tiny muted">مفيش تعليقات — اكتب أول واحد</div>'}</div>
      <div class="cmadd"><input class="input" id="ci-${id}" maxlength="300" placeholder="اكتب تعليق…"><button class="btn btn-primary btn-sm" data-pact="send-comment" data-id="${id}">إرسال</button></div>`;
  } catch (e) { toast(e.message); }
}
async function sendComment(id) {
  const inp = document.getElementById('ci-' + id);
  if (!inp || !inp.value.trim()) return;
  try {
    await api('/api/posts/' + id + '/comments', { method: 'POST', body: { body: inp.value.trim() } });
    const p = ((S.feed && S.feed.list) || []).find((x) => x.id === id);
    if (p) p.comments_count = (p.comments_count || 0) + 1;
    const box = document.getElementById('pc-' + id);
    if (box) box.innerHTML = '';
    await toggleComments(id);
    const r = document.querySelector(`[data-post="${id}"] .preacts`);
    if (r && p) { const b = [...r.querySelectorAll('.react')].pop(); b.innerHTML = '💬<span>' + num(p.comments_count) + '</span>'; }
  } catch (e) { toast(e.message); }
}
function openCompose() {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'compose';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div><h3>بوست جديد</h3>
    <textarea class="input" id="post-body" maxlength="1000" rows="5" placeholder="اكتب اللي في دماغك… (ممنوع أرقام تليفونات)"></textarea>
    <div class="row" style="margin:6px 0 10px"><span class="tiny muted" id="post-count">٠ / ١٠٠٠</span></div>
    <label class="upload">${icon('camera', 18)}<span id="post-fname">صورة (اختياري)</span><input type="file" accept="image/*" id="post-file" hidden></label>
    <img id="post-prev" class="pimg hide" alt="">
    <div class="row" style="gap:8px;margin-top:12px"><button class="btn btn-ghost" data-close>إلغاء</button><button class="btn btn-primary" id="post-send">انشر</button></div>
  </div>`;
  document.body.appendChild(wrap);
  let imgData = '';
  const ta = wrap.querySelector('#post-body');
  ta.addEventListener('input', () => { wrap.querySelector('#post-count').textContent = num(ta.value.length) + ' / ١٠٠٠'; });
  wrap.querySelector('#post-file').onchange = () => {
    const file = wrap.querySelector('#post-file').files && wrap.querySelector('#post-file').files[0];
    if (!file) return;
    const im = new Image();
    const url = URL.createObjectURL(file);
    im.onload = () => {
      const max = 900;
      let w = im.width, h = im.height;
      if (w > max || h > max) { const k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(im, 0, 0, w, h);
      imgData = c.toDataURL('image/jpeg', 0.78);
      URL.revokeObjectURL(url);
      const prev = wrap.querySelector('#post-prev');
      prev.src = imgData; prev.classList.remove('hide');
      wrap.querySelector('#post-fname').textContent = 'اتحطت صورة';
    };
    im.src = url;
  };
  wrap.querySelector('#post-send').onclick = async () => {
    const body = ta.value.trim();
    if (!body && !imgData) return toast('اكتب حاجة أو حط صورة');
    try {
      await api('/api/posts', { method: 'POST', body: { body, img: imgData } });
      wrap.remove();
      S.feed = null;
      loadFeed();
      toast('اتنشر البوست');
    } catch (e) { toast(e.message); }
  };
  wrap.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target === wrap) wrap.remove(); });
}
async function reportPost(id) {
  if (!confirm('تبلّغ عن البوست ده؟')) return;
  try { await api('/api/posts/' + id + '/report', { method: 'POST', body: { reason: 'بلاغ من المستخدم' } }); toast('وصلنا البلاغ — شكراً'); S.feed = null; loadFeed(); }
  catch (e) { toast(e.message); }
}
async function blockUser(id) {
  if (!confirm('تحظر صاحب البوست ده؟ مش هتشوف بوستاته تاني.')) return;
  try { await api('/api/users/' + id + '/block', { method: 'POST', body: {} }); toast('اتحظر'); S.feed = null; loadFeed(); }
  catch (e) { toast(e.message); }
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-pact]');
  if (!el) return;
  e.preventDefault();
  const a = el.dataset.pact, id = Number(el.dataset.id), k = el.dataset.k;
  if (a === 'compose') return openCompose();
  if (a === 'react') return reactPost(id, k);
  if (a === 'comments') return toggleComments(id);
  if (a === 'more') return loadFeed(true);
  if (a === 'report') return reportPost(id);
  if (a === 'block') return blockUser(id);
  if (a === 'send-comment') return sendComment(id);
  if (a === 'menu') {
    const p = ((S.feed && S.feed.list) || []).find((x) => x.id === id);
    const wrap = document.createElement('div');
    wrap.className = 'sheet-wrap';
    wrap.innerHTML = `<div class="sheet"><div class="grab"></div><h3>خيارات البوست</h3>
      <button class="btn btn-ghost" style="margin-bottom:8px" data-pact="report" data-id="${id}">${icon('shield', 17)} إبلاغ عن البوست</button>
      <button class="btn btn-ghost" style="color:var(--danger);margin-bottom:8px" data-pact="block" data-id="${p ? p.author.id : 0}">${icon('close', 17)} حظر صاحب البوست</button>
      <button class="btn btn-primary" data-close>إغلاق</button></div>`;
    document.body.appendChild(wrap);
    wrap.addEventListener('click', (ev) => { if (ev.target.closest('[data-close]') || ev.target === wrap) wrap.remove(); });
  }
});

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) { e.preventDefault(); go(g.dataset.go); return; }
  if (e.target.closest('[data-theme-toggle]')) { cycleTheme(); return; }
  const a = e.target.closest('[data-act]');
  if (a) { e.preventDefault(); handleAct(a.dataset.act, a.dataset, e); }
});

/* ---------- first run ---------- */
function viewSetup() {
  return `<div style="padding:38px 22px">
    <div style="width:64px;height:64px;border-radius:20px;background:var(--brand);color:var(--brand-ink);display:grid;place-items:center;font-weight:700;font-size:26px;margin-bottom:18px">و</div>
    <h1 style="margin:0 0 6px;font-size:26px">إعداد أول مرة</h1>
    <p class="muted" style="margin:0 0 22px;font-size:14px">اعمل حساب الإدارة بتاعك. الحساب ده بيتعمل مرة واحدة بس، وبعده الشاشة دي بتتقفل لوحدها.</p>
    <div class="card" style="margin:0">
      <div class="field"><label>اسمك</label><input class="input" id="s-name" placeholder="الاسم"></div>
      <div class="field"><label>رقم الموبايل</label><input class="input" id="s-phone" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label>الباسورد</label><input class="input" id="s-pass" type="password" placeholder="8 حروف على الأقل"></div>
      <div class="field"><label>باسورد تاني للتأكيد</label><input class="input" id="s-pass2" type="password" placeholder="نفس الباسورد"></div>
      <button class="btn btn-primary" data-act="setup">اعمل حساب الإدارة</button>
    </div>
  </div>`;
}

/* ---------- auth ---------- */
function viewAuth() {
  if (S.mustSet) {
    return `<div class="authwrap">
      <button class="icon-btn auth-theme" data-theme-toggle>${themeIcon()}</button>
      <img class="authlogo logo-dark" src="/icon/logo.png" alt="وصلي"><img class="authlogo logo-light" src="/icon/logo-copper.png" alt="وصلي">
      <div class="authcard">
        <h2 class="authh">حدد باسوردك</h2>
        <div class="small muted" style="margin:0 0 16px">أول دخول لحسابك — اختار باسورد تعرفه، وتقدر تغيّره وقت ما تحب من «حسابي».</div>
        <div class="field"><label>الباسورد الجديد</label><input class="input" id="sp-pass" type="password" placeholder="6 حروف على الأقل"></div>
        <div class="field"><label>تأكيد الباسورد</label><input class="input" id="sp-pass2" type="password" placeholder="نفس الباسورد"></div>
        <button class="btn btn-primary" data-act="setpass">احفظ وادخل</button>
      </div>
    </div>`;
  }
  const signup = (S.authTab || 'login') === 'signup';
  return `<div class="authwrap">
    <button class="icon-btn auth-theme" data-theme-toggle>${themeIcon()}</button>
    <img class="authlogo logo-dark" src="/icon/logo.png" alt="وصلي"><img class="authlogo logo-light" src="/icon/logo-copper.png" alt="وصلي">
    <div class="authcard">
      <div class="seg" style="margin:0 0 16px" id="authtabs">
        <button class="${signup ? '' : 'on'}" data-act="authtab" data-tab="login">دخول</button>
        <button class="${signup ? 'on' : ''}" data-act="authtab" data-tab="signup">حساب جديد</button>
      </div>
      <div class="field"><label>رقم الموبايل</label><input class="input" id="a-phone" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label>الباسورد</label><input class="input" id="a-pass" type="password" placeholder="6 حروف على الأقل"></div>
      <button class="btn btn-primary" data-act="auth">${signup ? 'اعمل حساب' : 'دخول'}</button>
      <div class="tiny muted" style="text-align:center;margin-top:14px">${signup ? 'رقمك وباسورد وبس — من غير أي خطوة زيادة' : 'لو أول مرة تدخل بحسابك، هنطلب منك تحدد باسوردك'}</div>
    </div>
  </div>`;
}

/* ---------- home ---------- */
const greeting = () => (new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير');
function shopCard(s) {
  const sec = (S.catalog?.sections || []).find((x) => x.id === s.section_id);
  return `<div class="shop" data-go="#/shop/${s.id}" style="--sec:${secHue(sec?.icon)}">
    <div class="sico">${icon(ICON_OF[sec?.icon] || 'market', 21)}</div>
    <div class="body">
      <div class="nm">${esc(s.name)} ${s.badge && s.open ? `<span class="badge">${esc(s.badge)}</span>` : ''}</div>
      <div class="meta" style="margin-top:5px">
        <span>${num(s.minutes)} دقيقة</span><span>التوصيل حسب المنطقة</span>
        ${s.open ? '' : '<span class="badge closed">مقفول</span>'}
      </div>
    </div>${icon('chev', 18)}
  </div>`;
}
function activeOrder() { return (S.data['orders']?.orders || []).find((o) => ['new', 'accepted', 'picked', 'on_way'].includes(o.status)); }
function statusBar() {
  const o = activeOrder();
  if (!o) return '';
  const t = { new: 'المحل بيستلم طلبك', accepted: 'المحل بيجهّز طلبك', picked: 'المندوب استلم طلبك', on_way: 'المندوب في الطريق إليك' }[o.status] || '';
  return `<div class="statusbar" data-go="#/order/${o.id}">
    <div style="width:34px;height:34px;border-radius:12px;background:rgba(255,255,255,.18);display:grid;place-items:center">${icon('tuktuk', 19)}</div>
    <div style="flex:1"><div class="t">${esc(o.shop_name)} · ${t}</div><div class="s">${esc(o.code)} · تابع المندوب</div></div>${icon('chev', 16)}</div>`;
}
function reorderCard() {
  const last = S.data['last'];
  if (!last) return '';
  return `<div class="card" style="cursor:pointer" data-act="reorder">
    <div class="row"><div style="display:flex;align-items:center;gap:12px">
      <div style="width:44px;height:44px;border-radius:14px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center">${icon('orders', 21)}</div>
      <div><div style="font-weight:600">اطلب نفس الأوردر السابق</div><div class="small muted" style="margin-top:2px">${esc(last.shop_name)} · ${num(last.items.reduce((a, b) => a + b.qty, 0))} صنف · ${money(last.total)}</div></div>
    </div>${icon('chev', 16)}</div></div>`;
}
function dailyCard() {
  const d = S.daily;
  if (!d) return '';
  if (d.claimed_today) return `<div class="daily done" data-go="#/coins">
    <div class="d-ico">${icon('coins', 20)}</div>
    <div style="flex:1"><div class="d-t">مكافأة النهاردة اتلمت</div><div class="d-s">${d.streak ? num(d.streak) + ' يوم ورا بعض — ارجع بكرة تاخد أكتر' : 'ارجع بكرة تاخد مكافأة تانية'}</div></div>
    ${icon('chev', 16)}</div>`;
  return `<div class="daily">
    <div class="d-ico">${icon('coins', 22)}</div>
    <div style="flex:1;min-width:0"><div class="d-t">مكافأتك اليومية</div><div class="d-s">${d.next_streak > 1 ? num(d.next_streak) + ' يوم ورا بعض · ' : ''}خد ${num(d.amount)} كوينز دلوقتي</div></div>
    <button class="d-btn" data-act="claim-daily">استلم</button>
  </div>`;
}
async function claimDaily() {
  try {
    const r = await api('/api/daily', { method: 'POST', body: {} });
    if (r.user) S.me = r.user;
    S.daily = await api('/api/daily');
    toast('+' + num(r.amount) + ' كوينز · ' + num(r.streak) + ' يوم ورا بعض');
    render();
  } catch (e) { toast(e.message); }
}
function viewHome() {
  const c = S.catalog || { sections: [], shops: [] };
  const near = [...c.shops].sort((a, b) => a.distance_km - b.distance_km).slice(0, 3);
  const open = c.shops.filter((s) => s.open).slice(3, 6);
  const top = [...c.shops].sort((a, b) => (b.reviews || 0) - (a.reviews || 0)).slice(0, 8);
  return `
  <div class="hero">
    <div class="row" style="gap:10px">
      <div class="who" style="flex:1;min-width:0">
        <div class="hello">${greeting()} يا ${esc((S.me?.name || '').split(' ')[0])}</div>
        <div class="addr">${icon('pin', 15)}<span>${esc(S.me?.address || 'قها، القليوبية')}</span>${icon('chev', 13)}</div>
      </div>
      <div class="hero-actions">
        <button class="icon-btn" data-theme-toggle>${themeIcon()}</button>
        ${avatarHTML(S.me, '', '#/account')}
      </div>
    </div>
    <div class="search">
      <span class="muted">${icon('search', 19)}</span>
      <input id="q" placeholder="دوّر بالعامية: فول، لحمة، دوا…">
      <span class="sep"></span>
      <button class="mini" data-act="voice">${icon('mic', 19)}</button>
    </div>
  </div>
  ${storyStrip()}
  <div id="qres"></div>
  <div class="chips">${(c.sections || []).map((s) => `<button class="chip" style="--sec:${secHue(s.icon)}" data-go="#/section/${s.id}"><span class="ch-ico">${icon(ICON_OF[s.icon] || 'market', 14)}</span>${esc(s.name.replace('قسم ', ''))}</button>`).join('')}</div>
  ${statusBar()}
  <div class="seg">
    <button class="on" data-go="#/home">${icon('bag', 17)} توصيل</button>
    <button data-go="#/toktok">${icon('tuktuk', 18)} مشوار توكتوك</button>
  </div>
  <div class="banner" data-go="#/toktok">
    <div class="b-ico">${icon('tuktuk', 26)}</div>
    <div style="flex:1"><h4>مشوار توكتوك</h4><p>أجرة مقفولة قبل ما تركب · من غير ما تقف في الشارع</p></div>
    <button class="go" data-go="#/toktok">احجز</button>
  </div>
  ${reorderCard()}
  ${dailyCard()}
  <div class="qa">
    <button class="qa-card primary" data-go="#/sections">
      <span class="qa-ic">${icon('bag', 21)}</span>
      <span class="qa-t"><b>اطلب أوردر</b><span>اختار من منيوهات المحلات والأقسام</span></span>
    </button>
    <button class="qa-card" data-act="req-open">
      <span class="qa-ic">${icon('plus', 21)}</span>
      <span class="qa-t"><b>اكتب طلبك</b><span>مش لاقي حاجة؟ اكتبها وإحنا نجيبهالك</span></span>
    </button>
  </div>
  <div class="card" style="border-color:var(--accent)">
    <div class="row"><div style="display:flex;align-items:center;gap:10px">
      <div style="width:42px;height:42px;border-radius:14px;background:var(--brand);color:var(--brand-ink);display:grid;place-items:center">${icon('mic', 20)}</div>
      <div><div style="font-weight:700">اطلب بصوتك</div><div class="tiny muted" style="margin-top:2px">سجّل طلبك بالكلام — السائق يسمعه ويبعتلك السعر</div></div>
    </div></div>
    <button class="btn btn-primary" style="margin-top:12px" data-act="voice-open">${icon('mic', 17)} ابدأ التسجيل</button>
  </div>
  <div class="sec-title"><h3>الأقسام</h3><a data-go="#/sections">كل الأقسام ${icon('chev', 13)}</a></div>
  <div class="grid">
    ${c.sections.slice(0, 8).map((s) => `<div class="tile" style="--sec:${secHue(s.icon)}" data-go="#/section/${s.id}">
      <div class="ico">${icon(ICON_OF[s.icon] || 'market', 22)}</div><span>${esc(s.name.replace('قسم ', ''))}</span><span class="n">${num(s.count)} محل</span></div>`).join('')}
  </div>
  <div class="sec-title"><h3>الأكثر طلباً في قها</h3><a data-go="#/sections">الكل ${icon('chev', 13)}</a></div>
  <div class="rail">
    ${top.map((s) => {
      const sec = (c.sections || []).find((x) => x.id === s.section_id);
      return `<div class="railcard" style="--sec:${secHue(sec?.icon)}" data-go="#/shop/${s.id}">
        <div class="r-ico">${icon(ICON_OF[sec?.icon] || 'market', 22)}</div>
        <div class="r-n">${esc(s.name)}</div>
        <div class="r-m">${num(s.minutes)} دقيقة · ${feeText(shopFee(s))}</div>
      </div>`;
    }).join('')}
  </div>
  <div class="sec-title"><h3>الأقرب ليك</h3><a data-go="#/sections">الكل ${icon('chev', 13)}</a></div>
  ${near.map(shopCard).join('')}
  <div class="sec-title"><h3>المفتوح دلوقتي</h3><span class="small muted">${num(c.shops.filter((s) => s.open).length)} محل</span></div>
  ${open.map(shopCard).join('')}
  <div style="height:8px"></div>`;
}
function viewSections() {
  const c = S.catalog || { sections: [] };
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">منيوهات المحلات</div><div class="hello">${num(c.sections.length)} قسم · ${num((S.catalog?.shops || []).length)} محل</div></div></div>
    ${c.sections.map((s) => `<div class="shop" data-go="#/section/${s.id}" style="--sec:${secHue(s.icon)}">
      <div class="thumb"><img src="/img/cover-${s.icon}.jpg" alt="${esc(s.name)}" loading="lazy"><span class="mini-ico">${icon(ICON_OF[s.icon] || 'market', 13)}</span></div>
      <div class="body"><div class="nm">${esc(s.name)}</div><div class="meta" style="margin-top:5px"><span>${num(s.count)} محل</span></div></div>${icon('chev', 18)}
    </div>`).join('')}<div style="height:10px"></div>`;
}
function viewSection(id) {
  const sec = (S.catalog?.sections || []).find((s) => String(s.id) === String(id));
  if (!sec) return `<div class="empty"><div class="big">القسم مش موجود</div></div>`;
  const h = secHue(sec.icon);
  const icn = ICON_OF[sec.icon] || 'market';
  const openCount = sec.shops.filter((x) => x.open).length;
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">${esc(sec.name)}</div><div class="hello">${num(sec.count)} محل · ${num(openCount)} مفتوح دلوقتي</div></div></div>
    <div class="sechead" style="--sec:${h}">
      <div class="ico">${icon(icn, 27)}</div>
      <div style="flex:1;min-width:0"><div class="t">${esc(sec.name.replace('قسم ', ''))}</div><div class="s">${num(sec.count)} محل جوه القسم ده</div></div>
    </div>
    ${sec.shops.length ? sec.shops.map(shopCard).join('') : `<div class="emptybox" style="--sec:${h}">
      <div class="ico">${icon(icn, 30)}</div>
      <div class="t">القسم ده لسه فاضي</div>
      <div class="s">أصحاب المحلات يقدروا يضيفوا منتجاتهم هنا، وكل محل بيظهر لعملائه في القسم بتاعه.</div>
      <button class="btn btn-primary btn-sm" data-go="#/account">${icon('plus', 16)} ضيف محلك في القسم ده</button>
    </div>`}
    <div style="height:10px"></div>`;
}

/* ---------- shop ---------- */
function viewShop(id) {
  const d = S.data['shop:' + id];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
  const { shop } = d;
  const items = (d.items || []).map((it) => ({ ...it, cat: it.cat || catOf(it.name) }));
  const sec = (S.catalog?.sections || []).find((x) => x.id === shop.section_id);
  return `
  <div class="topbar"><button class="icon-btn" data-go="#/section/${shop.section_id}">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">${esc(shop.name)}</div>
      <div class="hello">${num(shop.minutes)} دقيقة · التوصيل حسب المنطقة · ${num(shop.rating)} ★</div></div>
    <button class="icon-btn" data-theme-toggle>${themeIcon()}</button>
  </div>
  <div class="cover">
    <img src="${shop.img || '/img/cover-' + (sec?.icon || 'market') + '.jpg'}" alt="${esc(shop.name)}">
    <div class="ov">
      <div class="n">${esc(shop.name)}</div>
      <div class="m"><span>${shop.open ? 'مفتوح دلوقتي' : 'مقفول دلوقتي'}</span><span>${num(shop.rating)} ★</span><span>${num(shop.minutes)} دقيقة</span><span>التوصيل حسب المنطقة</span></div>
    </div>
  </div>
  ${(items.length && items.some((i) => i.img)) ? `<button class="reqbtn" data-act="req-open" data-shop="${shop.id}">${icon('plus', 17)} مش لاقي طلبك في ${esc(shop.name)}؟ اكتبه وإحنا نجيبهولك</button>` : ''}
  ${items.length ? `<div class="shopbar">
    <div class="ssearch">${icon('search', 18)}<input id="sq" placeholder="دوّر في ${esc(shop.name)}…" value="${esc(S.shopQ || '')}"></div>
    <div class="sortchips cats">
      ${['الكل', ...new Set(items.map((it) => it.cat).filter(Boolean))].map((c) => `<button class="schip ${((S.shopCat || 'الكل') === c) ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
    </div>
    <div class="sortchips">
      ${[['default', 'الأرخص'], ['pricey', 'الأغلى']].map(([k, l]) => `<button class="schip ${(S.shopSort || 'default') === k ? 'on' : ''}" data-sort="${k}">${l}</button>`).join('')}
      <span class="tag" style="margin-inline-start:auto">${num(items.length)} صنف</span>
    </div>
  </div>` : ''}
  ${!items.length ? `<div class="card" style="border-color:var(--accent)">
    <h4>${icon('chat', 17)} ${esc(shop.name)} من غير منيو مصوّر</h4>
    <div class="small muted" style="margin:4px 0 12px">اكتب طلبك أو سجّله بالصوت — السائق بيشوف إنه من ${esc(shop.name)} ويجيبلك اللي عايزه.</div>
    <textarea class="input" id="free-txt" rows="4" maxlength="400" placeholder="مثال: ٢ كيلو طماطم + كيلو بطاطس + نص كيلو بصل، وكيس أرز ٥ كيلو"></textarea>
    <div class="row" style="gap:8px;margin-top:12px">
      <button class="btn btn-primary" style="flex:1" data-act="req-free" data-shop="${shop.id}">${icon('plus', 16)} ابعت الطلب كتابة</button>
      <button class="btn btn-ghost" style="flex:1" data-act="voice-shop" data-shop="${shop.id}">${icon('mic', 16)} اطلب بصوتك</button>
    </div>
  </div>` : ''}
  ${items.length ? `<div class="card" id="sitems">${shopItemsHTML(shop, items)}</div>` : ''}
  <div style="height:8px"></div>`;
}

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
const catOf = (name) => { const n = String(name || ''); for (const [cat, keys] of CAT_RULES) if (keys.some((k) => n.includes(k))) return cat; return 'أصناف تانية'; };
function shopItemsHTML(shop, items) {
  const q = (S.shopQ || '').trim();
  let list = items.map((it) => ({ ...it, cat: it.cat || catOf(it.name) }));
  if (S.shopCat && S.shopCat !== 'الكل') list = list.filter((it) => (it.cat || '') === S.shopCat);
  if (q) list = list.filter((it) => (it.name + ' ' + (it.unit || '')).includes(q) || it.name.replace(/[أإآ]/g, 'ا').includes(q.replace(/[أإآ]/g, 'ا')));
  if (S.shopSort === 'cheap') list.sort((a, b) => a.price - b.price);
  if (S.shopSort === 'pricey') list.sort((a, b) => b.price - a.price);
  if (!list.length) return `<div class="empty" style="margin:22px 0"><div class="big">${q ? 'مفيش صنف بالاسم ده' : 'مفيش أصناف في التصنيف ده'}</div><div class="small">${q ? 'جرّب كلمة تانية أو شيل البحث' : 'اختار تصنيف تاني'}</div></div>`;
  return list.map((it) => `<button class="itemrow" data-act="open-item" data-shop="${shop.id}" data-item="${it.id}">
      ${it.img ? `<img class="it" src="${it.img}" alt="${esc(it.name)}" loading="lazy">` : `<span class="it" style="display:grid;place-items:center;background:var(--surface-3);color:var(--muted);font-weight:700">${esc((it.name || '؟').trim()[0] || '؟')}</span>`}
      <div style="flex:1"><div class="nm">${esc(it.name)}</div><div class="pr">${it.price > 0 ? money(it.price) : 'السعر عند الطلب'}</div></div>
      <div class="plus">${icon('plus', 17)}</div>
    </button>`).join('');
}
/* ---------- item sheet ---------- */
function openItem(shopId, itemId) {
  const d = S.data['shop:' + shopId];
  const it = d?.items.find((x) => String(x.id) === String(itemId));
  if (!it) return;
  let opts = {};
  try { opts = JSON.parse(it.options || '{}'); } catch (e) {}
  const st = { qty: 1, size: (opts.sizes || [])[0]?.name || '', addons: [], note: '' };
  const total = () => {
    let p = it.price;
    const sz = (opts.sizes || []).find((x) => x.name === st.size);
    if (sz) p += sz.delta;
    for (const a of st.addons) { const ad = (opts.addons || []).find((x) => x.name === a); if (ad) p += ad.price; }
    return p * st.qty;
  };
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'item-sheet';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div>
    ${it.img ? `<img class="sheet-img" src="${it.img}" alt="${esc(it.name)}">` : ''}
    <h3>${esc(it.name)}</h3>
    ${(opts.sizes || []).length ? `<div class="small muted">الحجم</div><div class="chips" id="sizes">
      ${opts.sizes.map((s) => `<button class="chip ${s.name === st.size ? 'on' : ''}" data-size="${esc(s.name)}">${esc(s.name)}${s.delta ? `<span class="p">(${money(s.delta)})</span>` : ''}</button>`).join('')}
    </div>` : ''}
    ${(opts.addons || []).length ? `<div class="small muted" style="margin-top:10px">إضافات</div><div class="chips" id="addons">
      ${opts.addons.map((a) => `<button class="chip" data-addon="${esc(a.name)}">${esc(a.name)}<span class="p">(${money(a.price)})</span></button>`).join('')}
    </div>` : ''}
    <div class="field" style="margin-top:12px"><label>ملاحظة على الصنف (اختياري)</label><input class="input" id="i-note" maxlength="140" placeholder="مثال: من غير بصل / زيادة شطة"></div>
    <div class="sheet-qty" style="margin-top:14px">
      <button data-q="-1">−</button><b id="qty">${num(st.qty)}</b><button data-q="1">+</button>
    </div>
    <button class="btn btn-primary" id="addbtn">أضف · ${money(total())}</button>
    <div class="note">${esc(it.name)} · ${money(it.price)} قبل الإضافات</div>
  </div>`;
  document.body.appendChild(wrap);
  const refresh = () => {
    $('#qty').textContent = num(st.qty);
    $('#addbtn').textContent = 'أضف · ' + money(total());
  };
  wrap.addEventListener('click', (e) => {
    const q = e.target.closest('[data-q]');
    if (q) { st.qty = Math.max(1, st.qty + +q.dataset.q); refresh(); return; }
    const sz = e.target.closest('[data-size]');
    if (sz) { st.size = sz.dataset.size; wrap.querySelectorAll('[data-size]').forEach((b) => b.classList.toggle('on', b === sz)); refresh(); return; }
    const ad = e.target.closest('[data-addon]');
    if (ad) {
      const n = ad.dataset.addon;
      st.addons = st.addons.includes(n) ? st.addons.filter((x) => x !== n) : [...st.addons, n];
      ad.classList.toggle('on'); refresh(); return;
    }
    if (e.target.id === 'addbtn') { st.note = ($('#i-note')?.value || '').trim(); addToCart(shopId, it, st, total()); wrap.remove(); }
    if (e.target === wrap) wrap.remove();
  });
}
function addToCart(shopId, item, st, lineTotal) {
  const unit = lineTotal / st.qty;
  const sig = item.id + '|' + st.size + '|' + [...st.addons].sort().join(',') + '|' + (st.note || '');
  if (!S.cart[shopId]) S.cart[shopId] = [];
  const arr = S.cart[shopId];
  const found = arr.find((x) => x.sig === sig);
  if (found) found.qty += st.qty;
  else arr.push({ sig, id: item.id, img: item.img || '', name: item.name + (st.size ? ' · ' + st.size : '') + (st.addons.length ? ' + ' + st.addons.join(' + ') : ''), price: unit, qty: st.qty, size: st.size, addons: st.addons, note: st.note || '' });
  saveCart();
  toast('اتضاف للسلة');
  render();
}

/* ---------- cart / checkout (one screen) ---------- */
function cartLines() {
  const ids = Object.keys(S.cart).filter((k) => (S.cart[k] || []).length);
  const lines = [];
  ids.forEach((sid) => (S.cart[sid] || []).forEach((l) => lines.push({ ...l, shopId: sid, shopName: shopName(sid) })));
  const subtotal = lines.reduce((a, i) => a + i.price * i.qty, 0);
  const shops = [...new Set(lines.map((l) => l.shopId))];
  const multiFee = shops.length > 1 ? (Number(S.fees.multi) || 10) : 0;
  const areaObj = (S.areas || []).find((a) => a.name === S.area) || null;
  const baseDelivery = areaObj ? Number(areaObj.delivery) : 0;
  return { shopId: ids[0], lines, subtotal, shops, multiFee, areaObj, baseDelivery, outOfRange: !areaObj };
}
let ARec = null, AChunks = [], ABlob = null, ATimer = null, ASec = 0, AURL = '';
async function toggleAddrRec() {
  if (ARec && ARec.state === 'recording') { ARec.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) return toast('التسجيل مش مدعوم على الجهاز ده');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    AChunks = []; ASec = 0;
    ARec = new MediaRecorder(stream);
    ARec.ondataavailable = (e) => { if (e.data && e.data.size) AChunks.push(e.data); };
    ARec.onstop = () => {
      clearInterval(ATimer);
      try { stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      ABlob = new Blob(AChunks, { type: (ARec && ARec.mimeType) || 'audio/webm' });
      try { AURL = URL.createObjectURL(ABlob); } catch (e) { AURL = ''; }
      const box = document.getElementById('addr-audio');
      if (box) { box.src = AURL; box.style.display = 'block'; }
      const lbl = document.getElementById('addr-lbl'); if (lbl) lbl.textContent = 'سجّل العنوان تاني';
      const t = document.getElementById('addr-t'); if (t) t.textContent = 'التسجيل جاهز · ' + num(ASec) + ' ثانية';
    };
    ARec.start();
    const lbl = document.getElementById('addr-lbl'); if (lbl) lbl.textContent = 'وقف التسجيل';
    ATimer = setInterval(() => {
      ASec++;
      const t = document.getElementById('addr-t'); if (t) t.textContent = 'بيسجل… ' + num(ASec) + ' ثانية';
      if (ASec >= 20 && ARec && ARec.state === 'recording') ARec.stop();
    }, 1000);
  } catch (e) { toast('محتاج إذن المايك عشان تسجل العنوان'); }
}
function reorderPrompt() {
  const last = S.data['last'];
  if (!last || S.reorderSkip) return '';
  return `<div class="card" style="border-color:var(--accent)">
    <div class="row"><div style="display:flex;gap:10px;align-items:center;min-width:0">
      <div style="width:40px;height:40px;border-radius:13px;background:var(--brand-soft);color:var(--brand);display:grid;place-items:center;flex:none">${icon('orders', 18)}</div>
      <div style="min-width:0"><div style="font-weight:700">تحب تطلب نفس الأوردر السابق؟</div>
        <div class="tiny muted" style="margin-top:2px">${esc(last.shop_name)} · ${num(last.items.reduce((a, b) => a + b.qty, 0))} صنف · ${money(last.total)}</div></div>
    </div></div>
    <div class="row" style="gap:8px;margin-top:10px">
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="reorder">حطها في السلة</button>
      <button class="btn btn-ghost btn-sm" data-act="reorder-skip">لأ شكرًا</button>
    </div></div>`;
}
function viewCart() {
  const { shopId, lines, subtotal, shops, multiFee, areaObj, baseDelivery, outOfRange } = cartLines();
  if (!shopId || !lines.length) return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button><div class="who"><div class="addr" style="font-size:17px">السلة</div></div></div>
    <div class="empty"><div class="big">السلة فاضية</div><div class="small">اختار محل وابدأ تضيف</div><div style="margin-top:16px"><button class="btn btn-primary" data-go="#/home">اتفرج على المحلات</button></div></div>`;
  const delivery = baseDelivery ?? 0, service = S.fees.service;
  const total = subtotal + delivery + service + multiFee;
  const noPrice = lines.some((l) => !(l.price > 0));
  const open = S.summaryOpen;
  return `
  <div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">السلة</div><div class="hello">${shops.length > 1 ? num(shops.length) + ' محلات في أوردر واحد' : esc(shopName(shopId))}</div></div>
    <button class="menu-btn" data-act="cart-menu">⋮</button></div>
  ${reorderPrompt()}
  <div class="card">
    <div class="sumline" data-act="toggle-summary">
      <div class="sumthumbs">${lines.slice(0, 3).map((l) => `<img src="${l.img || ''}" alt="">`).join('')}${lines.length > 3 ? `<span class="more">+${num(lines.length - 3)}</span>` : ''}</div>
      <div class="sumbody"><b>${num(lines.reduce((a, b) => a + b.qty, 0))} صنف</b> <span class="muted small">· ${esc(shopName(shopId))}</span></div>
      <div class="sumtot"><b>${noPrice ? 'السعر عند الطلب' : money(subtotal)}</b>${icon(open ? 'chev' : 'back', 15)}</div>
    </div>
    ${open ? `<div class="line"></div>${lines.map((l) => `<div class="cartline">
      <img src="${l.img || ''}" alt="">
      <div class="b"><div class="n">${esc(l.name)}</div><div class="p">${l.price > 0 ? money(l.price) : 'السعر عند الطلب'} · الكمية ${num(l.qty)} · ${esc(l.shopName)}</div>${l.note ? `<div class="tiny" style="color:var(--accent)">ملاحظة: ${esc(l.note)}</div>` : ''}</div>
      <b style="font-size:13px">${l.price > 0 ? money(l.price * l.qty) : '—'}</b></div>`).join('')}` : ''}
  </div>
  <div class="card">
    <h4>التوصيل</h4>
    <div class="field"><label>المنطقة (سعر التوصيل ثابت حسب الوجهة)</label>
      <select class="input" id="c-area">${(S.areas || []).map((a) => `<option value="${esc(a.name)}" ${a.name === S.area ? 'selected' : ''}>${esc(a.name)} — ${money(a.price)} إجمالي</option>`).join('')}</select></div>
    <div class="field"><label>العنوان بالتفصيل (مطلوب)</label><input class="input" id="c-addr" value="${esc(S.addrDraft || '')}" placeholder="اكتب الشارع ورقم العمارة والدور بنفسك"></div>
    <div class="row" style="gap:8px;align-items:center;margin:-6px 0 10px">
      <button class="btn btn-ghost btn-sm" id="addr-rec" data-act="addr-rec">${icon('mic', 15)} <span id="addr-lbl">${ABlob ? 'سجّل العنوان تاني' : 'سجّل العنوان بالصوت'}</span></button>
      <span class="tiny muted" id="addr-t">${ABlob ? 'التسجيل جاهز' : 'أو سجّل العنوان بصوتك — السائق يسمعه'}</span>
    </div>
    <audio id="addr-audio" controls style="width:100%;display:${ABlob ? 'block' : 'none'};margin:-4px 0 10px" src="${ABlob ? (AURL || '') : ''}"></audio>
    <div class="field"><label>ملاحظة على الطلب (اختياري)</label><input class="input" id="c-notes" maxlength="200" placeholder="مثال: الجرس بايظ، كلمني قبل ما توصل"></div>
    <div class="row" style="background:var(--surface-2);border-radius:14px;padding:12px">
      <div><div style="font-weight:600;font-size:13.5px">${esc(S.me?.phone || '')}</div><div class="tiny muted">هنكلمك على الرقم ده</div></div>
      ${icon('phone', 18)}
    </div>
    <div class="field" style="margin-top:14px;margin-bottom:0"><label>طريقة الدفع</label>
      <div class="seg payseg" style="margin:0">
        <button class="${(S.pay || 'cash') === 'cash' ? 'on' : ''}" data-act="pay" data-v="cash">${icon('bag', 16)} كاش</button>
        <button class="${(S.pay || 'cash') === 'electronic' ? 'on' : ''}" data-act="pay" data-v="electronic">${icon('card', 16)} دفع إلكتروني</button>
      </div>
      <div class="tiny muted" style="margin-top:8px">${(S.pay || 'cash') === 'electronic' ? 'هتدفع إلكتروني للمندوب لما يوصلك بالطلب.' : 'هتدفع كاش للمندوب عند التسليم.'}</div>
    </div>
  </div>
  <div class="card">
    <div class="row small"><span class="muted">الأصناف</span><span>${noPrice ? 'السعر عند الطلب' : money(subtotal)}</span></div>
    <div class="row small" style="margin-top:8px"><span class="muted">التوصيل${areaObj ? ' — ' + esc(areaObj.name) : ''}</span><span>${money(delivery)}</span></div>
    <div class="row small" style="margin-top:8px"><span class="muted">خدمة التطبيق</span><span>${money(service)}</span></div>
    ${multiFee ? `<div class="row small" style="margin-top:8px"><span class="muted">زيادة أكتر من محل (${num(shops.length)} محلات)</span><span>${money(multiFee)}</span></div>` : ''}
    <div class="line"></div>
    <div class="row"><b>الإجمالي</b><b style="font-size:18px">${noPrice ? 'السعر عند الطلب' : money(total)}</b></div>
    ${noPrice ? `<div class="tiny muted" style="margin-top:8px">الأسعار دي مش من منيو مصوّر — السائق هيبعتلك الفاتورة بالسعر النهائي شامل التوصيل، وتوافق عليها قبل ما يشتري.</div>` : ''}
  </div>
  ${outOfRange ? `<div class="card" style="border-color:var(--danger)"><div style="font-weight:600;color:var(--danger)">${icon('pin', 16)} اختار منطقتك الأول</div><div class="small muted" style="margin-top:6px">سعر التوصيل بيتحدد حسب المنطقة.</div></div>` : ''}
  <div style="margin:0 18px"><button class="btn btn-primary" data-act="place" ${outOfRange ? 'disabled' : ''}>${outOfRange ? 'اختار منطقتك الأول' : (noPrice ? 'ابعت الطلب — السعر عند الطلب' : 'أكد الأوردر · ' + ((S.pay || 'cash') === 'electronic' ? 'دفع إلكتروني · ' : 'كاش · ') + money(total))}</button></div>
  <div style="height:20px"></div>`;
}
function cartMenu() {
  const { shopId, lines } = cartLines();
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'cart-menu';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div><h3>تعديل السلة</h3>
    ${lines.map((l) => `<div class="cartline">
      <img src="${l.img || ''}" alt="">
      <div class="b"><div class="n">${esc(l.name)}</div><div class="p">${money(l.price)} · الكمية ${num(l.qty)}</div></div>
      <button class="menu-btn" style="color:var(--danger)" data-del="${esc(l.sig)}">حذف</button></div>`).join('')}
    <button class="btn btn-ghost" style="margin-top:14px" data-close>إغلاق</button></div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || e.target === wrap) wrap.remove();
    const del = e.target.closest('[data-del]');
    if (del) {
      if (!confirm('تحذف الصنف ده من السلة؟')) return;
      S.cart[shopId] = S.cart[shopId].filter((x) => x.sig !== del.dataset.del);
      if (!S.cart[shopId].length) delete S.cart[shopId];
      saveCart(); wrap.remove(); render();
    }
  });
}

/* ---------- custom request: the customer writes his own order ---------- */
let RQ = { qty: 1, img: '' };
function reqCard(r) {
  const st = r.status;
  return `<div class="card reqcard">
    <div class="row" style="align-items:flex-start"><div style="display:flex;align-items:center;gap:10px;min-width:0">
      ${r.img ? `<img class="reqimg" src="${r.img}" alt="">` : `<div class="reqimg ph">${icon('bag', 18)}</div>`}
      <div style="min-width:0"><div style="font-weight:600;line-height:1.5">${esc(r.text)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(r.code)} · ${esc(r.shop_name)} · الكمية ${num(r.qty)}</div></div></div>
      <span class="tag" style="flex:none">${esc(r.status_label)}</span></div>
    ${st === 'quoted' ? `<div class="reqquote">
      <div><div class="tiny muted">السعر من المحل</div><b style="font-size:19px">${money(r.price)}</b></div>
      <div class="row" style="gap:8px;flex:none">
        <button class="btn btn-ghost btn-sm" data-act="req-cancel" data-id="${r.id}">إلغاء</button>
        <button class="btn btn-primary btn-sm" data-act="req-confirm" data-id="${r.id}">أكد الطلب</button></div></div>
      ${r.admin_note ? `<div class="small muted" style="margin-top:8px">ملاحظة المحل: ${esc(r.admin_note)}</div>` : ''}
      <div class="tiny muted" style="margin-top:6px">بعد التأكيد: ${money(r.price)} + توصيل ${money(((S.areas || []).find((a) => a.name === S.area) || {}).delivery || 0)} (${esc(S.area)}) + خدمة ${money(S.fees.service)}</div>` : ''}
    ${st === 'rejected' ? `<div class="reqno">${icon('close', 15)} الطلب مش متاح${r.admin_note ? ' — ' + esc(r.admin_note) : ''}</div>` : ''}
    ${st === 'new' ? `<div class="small muted" style="margin-top:8px">مستني المحل يحدد السعر — هيوصلك إشعار أول ما يرد.</div>` : ''}
    ${st === 'cancelled' ? `<div class="small muted" style="margin-top:8px">إنت لغيت الطلب ده.</div>` : ''}
    ${st === 'accepted' && r.order_id ? `<button class="btn btn-ghost btn-sm" style="margin-top:10px;width:100%" data-go="#/order/${r.order_id}">افتح الأوردر</button>` : ''}
  </div>`;
}
function openRequestSheet(shopId) {
  RQ = { qty: 1, img: '' };
  const shops = (S.catalog?.shops || []).filter((s) => s.open);
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'req-sheet';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div>
    <h3>مش لاقي طلبك؟ اكتبه</h3>
    <div class="small muted" style="margin-bottom:12px">اكتب اللي عايزه بالتفصيل. المحل يشوفه ويحدد السعر، وإنت توافق قبل ما يتحوّل لأوردر — مفيش أي فلوس قبل موافقتك.</div>
    <div class="field"><label>طلبك</label><textarea class="input" id="rq-text" rows="3" maxlength="400" placeholder="مثال: ٢ كيلو لحمة مفرومة + نص كيلو سجق بلدي"></textarea></div>
    <div class="field"><label>المحل</label><select class="input" id="rq-shop"><option value="">أي محل — الإدارة تختار</option>${shops.map((s) => `<option value="${s.id}" ${String(s.id) === String(shopId) ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
    <div class="row" style="align-items:flex-end;gap:10px">
      <div style="flex:1"><div class="tiny muted" style="margin-bottom:6px">الكمية</div>
        <div class="qty"><button type="button" data-rq="-1">−</button><b id="rq-qty">${num(1)}</b><button type="button" data-rq="1">+</button></div></div>
      <label class="upload">${icon('camera', 18)}<span id="rq-fname">صورة (اختياري)</span><input type="file" accept="image/*" id="rq-file" hidden></label>
    </div>
    <div id="rq-prev"></div>
    <button class="btn btn-primary" style="margin-top:14px" data-act="req-send">ابعت الطلب للمحل</button>
    <button class="btn btn-ghost" style="margin-top:8px" data-act="req-close">إلغاء</button>
  </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => {
    const q = e.target.closest('[data-rq]');
    if (q) { RQ.qty = Math.max(1, Math.min(50, RQ.qty + Number(q.dataset.rq))); $('#rq-qty').textContent = num(RQ.qty); }
    if (e.target === wrap) wrap.remove();
  });
  const f = $('#rq-file');
  f.onchange = () => {
    const file = f.files && f.files[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 900;
      let w = img.width, h = img.height;
      if (w > max || h > max) { const k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      RQ.img = c.toDataURL('image/jpeg', 0.72);
      URL.revokeObjectURL(url);
      $('#rq-prev').innerHTML = `<img class="reqpreview" src="${RQ.img}" alt=""><span class="small muted">الصورة هتتبعت مع الطلب</span>`;
      $('#rq-fname').textContent = 'غيّر الصورة';
    };
    img.src = url;
  };
}

/* ---------- orders ---------- */
const STEPS = [['new', 'الأوردر وصل للمحل', 'المحل بيستلم طلبك'], ['accepted', 'المحل بيجهّز', 'بيحضروا طلبك دلوقتي'], ['picked', 'المندوب استلم', 'الطلب مع المندوب'], ['on_way', 'في الطريق إليك', 'المندوب جاي عليك'], ['delivered', 'تم التسليم', 'بالهنا والشفا']];
const ORDER_LABEL = { awaiting_approval: 'مستني موافقتك', new: 'عند المحل', accepted: 'بيتجهّز', picked: 'مع المندوب', on_way: 'في الطريق', delivered: 'تم التسليم', cancelled: 'ملغي' };
const ETA = { new: 25, accepted: 18, picked: 12, on_way: 6, delivered: 0 };
function viewOrders() {
  const d = S.data['orders'];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  const list = d.orders;
  return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">طلباتي</div><div class="hello">${num(list.length)} طلب</div></div>
    <button class="icon-btn" data-act="reload">${icon('clock', 18)}</button></div>
  ${(() => { const rq = S.data['requests']?.requests || []; return rq.length ? `<div class="sec-title"><h3>طلباتي الخاصة</h3><span class="small muted">${num(rq.length)}</span></div>` + rq.map(reqCard).join('') : ''; })()}
  ${list.length ? list.map((o) => `<div class="card" data-go="#/order/${o.id}" style="cursor:pointer">
    <div class="row"><div class="ordhead">
      <img class="shopthumb" src="${o.shop_img || ''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${esc(o.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(o.code)} · ${num(o.items.reduce((a, b) => a + b.qty, 0))} صنف · ${timeAgo(o.created_at)}</div></div></div>
      <div style="text-align:left;flex:none"><div class="tag">${ORDER_LABEL[o.status] || o.status}</div><div style="font-weight:700;margin-top:6px">${money(o.total)}</div></div></div>
    ${o.items.length ? `<div class="ordthumbs">${o.items.slice(0, 4).map((i) => `<img src="${i.img || ''}" alt="${esc(i.name)}">`).join('')}${o.items.length > 4 ? `<span class="more">+${num(o.items.length - 4)}</span>` : ''}</div>` : ''}
  </div>`).join('') : `<div class="empty"><div class="big">مفيش طلبات لسه</div><div class="small">أول طلب من أي محل هيظهر هنا</div><div style="margin-top:16px"><button class="btn btn-primary" data-go="#/home">اطلب حاجة</button></div></div>`}
  <div style="height:10px"></div>`;
}
function viewOrder(id) {
  const d = S.data['order:' + id];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  const o = d.order;
  const idx = STEPS.findIndex((s) => s[0] === o.status);
  const done = ['delivered', 'cancelled'].includes(o.status);
  const eta = ETA[o.status];
  const wa = o.courier?.phone ? 'https://wa.me/2' + String(o.courier.phone).replace(/^0/, '') : '';
  return `
  <div class="topbar"><button class="icon-btn" data-go="#/orders">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">${esc(o.shop_name)}</div><div class="hello">${o.no ? 'طلب رقم ' + num(o.no) + ' · ' : ''}${esc(o.code)} · ${money(o.total)}</div></div>
    <button class="icon-btn" data-act="reload">${icon('clock', 18)}</button></div>
  <div class="ohero">
    <div class="ico">${icon(done ? 'check' : 'tuktuk', 25)}</div>
    <div style="flex:1;min-width:0"><div class="t">${ORDER_LABEL[o.status] || o.status}</div>
      <div class="s">${done ? 'الأوردر اتقفل — شكراً ليك' : (o.eta || eta) ? 'هيوصل بعد ' + num(o.eta || eta) + ' دقيقة' : 'جاري التتبع'}</div></div>
    <span class="chip">${esc(o.code)}</span>
  </div>
  ${o.quote_status === 'pending' && o.quote ? `<div class="card" style="border-color:var(--accent)">
    <h4>فاتورة السائق — محتاجة موافقتك</h4>
    <div class="small muted" style="margin:0 0 10px">السائق بعتلك السعر النهائي شامل التوصيل. وافق قبل ما يشتري.</div>
    ${o.quote.lines.map((l) => `<div class="row small"><span>${esc(l.name)} × ${num(l.qty)}</span><span>${money(l.price * l.qty)}</span></div>`).join('')}
    <div class="row small" style="margin-top:6px"><span class="muted">التوصيل</span><span>${money(o.quote.delivery || 0)}</span></div>
    <div class="line"></div>
    <div class="row"><b>الإجمالي</b><b style="font-size:17px">${money(o.quote_total)}</b></div>
    ${o.quote_note ? `<div class="tiny muted" style="margin-top:6px">${esc(o.quote_note)}</div>` : ''}
    <div class="row" style="gap:10px;margin-top:12px"><button class="btn btn-primary btn-sm" style="flex:1" data-act="q-ok" data-id="${o.id}">موافق على السعر</button>
    <button class="btn btn-ghost btn-sm" style="flex:1" data-act="q-no" data-id="${o.id}">رفض</button></div>
  </div>` : ''}
  ${o.quote_status === 'rejected' ? `<div class="card" style="border-color:var(--danger)"><div class="small">رفضت الفاتورة — السائق مش هيشتري. تقدر تكلمه أو تلغي الطلب.</div></div>` : ''}
  ${o.approval === 'pending' ? `<div class="card" style="border-color:var(--accent)">
    <h4>الأدمن طلب لك بالنيابة</h4>
    <div class="small muted" style="margin-bottom:12px">${o.items.map((i) => esc(i.name) + ' (' + num(i.qty) + ')').join(' · ')}</div>
    <div class="row" style="gap:10px"><button class="btn btn-primary btn-sm" style="flex:1" data-act="approve" data-id="${o.id}">موافق</button>
    <button class="btn btn-ghost btn-sm" style="flex:1" data-act="reject" data-id="${o.id}">رفض</button></div></div>` : ''}
  ${o.status === 'new' ? `<div class="card" style="border-color:var(--ok)"><div class="row">
    <div><div style="font-weight:600">${icon('check', 16)} الأوردر وصل للمحل</div><div class="small muted" style="margin-top:4px">${esc(o.shop_name)} بيجهّز طلبك</div></div></div></div>` : ''}
  ${!done && o.tracking !== false ? `<div style="margin:0 18px 10px;position:relative"><div id="map"></div>
    <div id="eta-badge" style="position:absolute;top:12px;right:12px;background:var(--surface);border-radius:14px;padding:8px 12px;box-shadow:var(--shadow-sm);font-size:13px;font-weight:600">
      ${(o.eta || eta) ? `هيوصل بعد ${num(o.eta || eta)} دقيقة` : 'جاري التتبع'}</div></div>
    <div id="loc-fresh" class="small muted" style="margin:0 22px 12px">${freshText(o)}</div>` : ''}
  ${o.courier ? `<div class="card">
    <div class="row"><div style="display:flex;align-items:center;gap:12px">
      <img class="courier-photo" src="${o.courier.photo || ''}" alt="${esc(o.courier.name)}">
      <div><div style="font-weight:600">${esc(o.courier.name)}</div><div class="small muted" style="margin-top:2px">مندوب وصلي · ${num(o.courier.rating || 4.8)} ★ · ${num(o.courier.trips || 128)} توصيل</div>${o.courier.phone?`<div class="small" style="margin-top:4px">📞 <a href="tel:${esc(o.courier.phone)}" dir="ltr" style="color:var(--brand);font-weight:700;text-decoration:none">${esc(o.courier.phone)}</a></div>`:''}</div>
    </div></div>
    <div class="row" style="margin-top:12px;gap:8px">
      <a class="btn btn-ghost btn-sm" style="flex:1" href="tel:${esc(o.courier.phone)}">${icon('phone', 16)} اتصل</a>
      <a class="btn btn-ghost btn-sm" style="flex:1" href="${wa}" target="_blank" rel="noopener">${icon('chat', 16)} واتساب</a>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="chat" data-id="${o.id}">${icon('chat', 16)} شات الطلب</button>
    </div>
  </div>` : ''}
  <div class="card">
    <div class="row" style="margin-bottom:14px"><h4 style="margin:0">${ORDER_LABEL[o.status] || o.status}</h4></div>
    <ul class="steps">
      ${STEPS.map((s, i) => `<li class="${i < idx || o.status === 'delivered' ? 'done' : i === idx ? 'now' : ''}">
        <span class="dot2">${i < idx || o.status === 'delivered' ? '✓' : num(i + 1)}</span>
        <div><div class="t">${s[1]}</div><div class="s">${s[2]}</div></div></li>`).join('')}
    </ul>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:6px"><h4 style="margin:0">الفاتورة</h4><span class="tag">${esc(o.code)}</span></div>
    <div class="tiny muted" style="margin-bottom:10px">${new Date(o.created_at).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'full', timeStyle: 'short' })}</div>
    ${o.items.map((i) => `<div class="cartline">
      <img src="${i.img || ''}" alt="">
      <div class="b"><div class="n">${esc(i.name)}</div><div class="p">${money(i.price)} · الكمية ${num(i.qty)}</div>${i.note ? `<div class="tiny" style="color:var(--accent)">${esc(i.note)}</div>` : ''}</div>
      <b style="font-size:13px">${money(i.price * i.qty)}</b></div>`).join('')}
    <div class="line"></div>
    <div class="row small"><span class="muted">الأصناف</span><span>${money(o.subtotal)}</span></div>
    <div class="row small" style="margin-top:6px"><span class="muted">التوصيل${o.area ? ' — ' + esc(o.area) : ''}</span><span>${money(Math.round((o.delivery_fee - (o.multi_fee || 0)) * 10) / 10)}</span></div>
    <div class="row small" style="margin-top:6px"><span class="muted">خدمة التطبيق</span><span>${money(o.service_fee ?? 2.5)}</span></div>
    ${o.multi_fee ? `<div class="row small" style="margin-top:6px"><span class="muted">زيادة أكتر من محل (${num(o.shops_count || 2)} محلات)</span><span>${money(o.multi_fee)}</span></div>` : ''}
    <div class="line"></div>
    <div class="row"><b>الإجمالي</b><b style="font-size:17px">${money(o.total)}</b></div>
    <div class="row small" style="margin-top:8px"><span class="muted">الدفع</span><span>${o.payment === 'electronic' ? 'دفع إلكتروني عند الوصول' : 'كاش'}</span></div>
    <div class="line"></div>
    <div class="small muted">${esc(o.address)}</div>
    ${o.notes ? `<div class="reqquote" style="margin-top:10px"><div><div class="tiny muted">ملاحظة الطلب</div><div class="small">${esc(o.notes)}</div></div></div>` : ''}
    <div class="row" style="margin-top:12px;gap:8px">
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="share-receipt" data-code="${esc(o.code)}">${icon('share', 16)} شارك الفاتورة</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="print-receipt" data-code="${esc(o.code)}">فاتورة PDF</button>
    </div>
    ${!done ? `<button class="btn btn-ghost btn-sm" style="width:100%;margin-top:8px" data-act="cancel" data-id="${o.id}">إلغاء الطلب</button>` : ''}
  </div>
  ${o.status === 'delivered' && !o.rating ? `<div class="card"><h4>قيّم الطلب</h4><div class="row" style="gap:8px;justify-content:flex-start">
    ${[1, 2, 3, 4, 5].map((n) => `<button class="icon-btn" data-act="rate" data-id="${o.id}" data-n="${n}" style="color:var(--accent)">${icon('star', 18)}</button>`).join('')}
  </div></div>` : ''}
  <div style="height:12px"></div>`;
}

/* ---------- toktok ---------- */
function viewToktok() {
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:19px">مشوار توكتوك</div><div class="hello">أجرة مقفولة قبل ما تركب</div></div>
    <button class="icon-btn" data-theme-toggle>${themeIcon()}</button></div>
  <div style="margin:0 18px 14px"><div id="map" style="height:280px"></div></div>
  <div class="card">
    <h4>رايح فين؟</h4>
    <input class="input" id="t-to" placeholder="اكتب المكان (السوق، المستشفى، القليوبية…)">
    <div class="chips" style="margin-top:10px">${['السوق', 'المستشفى', 'المدرسة', 'القليوبية'].map((p) => `<button class="chip" data-act="place-pick" data-p="${p}">${p}</button>`).join('')}</div>
    <div id="t-quote" style="margin-top:14px"></div>
    <button class="btn btn-accent" style="margin-top:14px" data-act="tquote">احسب الأجرة</button>
  </div>
  <div style="height:12px"></div>`;
}
function viewTrip(id) {
  const d = S.data['trip:' + id];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  const t = d.trip;
  const live = !['completed', 'cancelled'].includes(t.status);
  const wa = t.driver?.phone ? 'https://wa.me/2' + String(t.driver.phone).replace(/^0/, '') : '';
  return `<div class="topbar"><button class="icon-btn" data-go="#/toktok">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">مشوارك مع ${esc(t.driver?.name || 'السواق')}</div><div class="hello">${esc(t.to_label)} · ${money(t.fare)}</div></div></div>
  ${live ? `<div style="margin:0 18px 14px"><div id="map" style="height:300px"></div></div>` : ''}
  <div class="card">
    <div class="row"><div><div style="font-weight:600">${t.status === 'completed' ? 'المشوار خلص' : 'التوكتوك في الطريق'}</div>
      <div class="small muted" style="margin-top:3px">من ${esc(t.from_label)} إلى ${esc(t.to_label)}</div></div>
      <div class="avatar" style="background:var(--accent)">${icon('tuktuk', 20)}</div></div>
    <div class="line"></div>
    <div class="row small"><span class="muted">المسافة</span><span>${num(t.km)} كم</span></div>
    <div class="row small" style="margin-top:6px"><span class="muted">الأجرة</span><b>${money(t.fare)}</b></div>
    ${t.driver ? `<div class="row small" style="margin-top:6px"><span class="muted">السواق</span><span>${esc(t.driver.name)} · ${num(t.driver.rating)} ★</span></div>` : ''}
    <div class="row" style="margin-top:14px;gap:8px">
      <a class="btn btn-ghost btn-sm" style="flex:1" href="tel:${esc(t.driver?.phone || '')}">${icon('phone', 16)} اتصل</a>
      <a class="btn btn-ghost btn-sm" style="flex:1" href="${wa}" target="_blank" rel="noopener">${icon('chat', 16)} واتساب</a>
    </div>
    ${live ? `<div class="row" style="margin-top:8px;gap:8px">
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="trip-cancel" data-id="${t.id}">إلغاء</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="trip-finish" data-id="${t.id}">وصلت</button></div>`
      : `<button class="btn btn-primary" style="margin-top:10px" data-act="trip-again">مشوار تاني</button>`}
  </div>
  <div style="height:12px"></div>`;
}

/* ---------- coins / leaderboard ---------- */
const COIN_RATES = { order: 50, toktok: 30, game: 5 };
function viewCoins() {
  const d = S.data['coins'];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  return `<div class="vpage"><div class="topbar"><div class="who"><div class="addr" style="font-size:19px">كوينزي</div><div class="hello">اكسب من الطلبات والمشاوير</div></div>
    <button class="icon-btn" data-go="#/leaderboard">${icon('trophy', 19)}</button></div>
  <div class="card" style="background:linear-gradient(140deg,var(--accent-soft),var(--surface))">
    <div class="row"><div><div class="small muted">رصيدك</div><div style="font-size:34px;font-weight:700;margin-top:2px">${num(d.balance)}</div></div>
      <div style="width:54px;height:54px;border-radius:18px;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center">${icon('coins', 26)}</div></div>
    <div class="small muted" style="margin-top:8px">الكوينز مكافآت بتجمعها من الطلبات والمشاوير والألعاب — رصيدك بيكبر ومكانك في المتصدرين بيطلع.</div>
    <div class="row" style="margin-top:12px;gap:8px"><button class="btn btn-primary btn-sm" style="flex:1" data-go="#/wallet">${icon('wallet', 16)} حوّل كوينزك لرصيد</button></div>
  </div>
  <div class="card"><h4>بتكسب كام؟</h4>
    <div class="row small" style="padding:7px 0"><span>${icon('bag', 16)} طلب توصيل</span><b><span dir="ltr">+${num(d.rates.order)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('tuktuk', 16)} مشوار توكتوك</span><b><span dir="ltr">+${num(d.rates.toktok)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('game', 16)} اللعبة اليومية</span><b><span dir="ltr">+${num(d.rates.game)}</span></b></div>
  </div>
  <div class="card" style="background:linear-gradient(140deg,var(--surface),var(--accent-soft));padding:13px 16px">
    <div class="row"><h4 style="margin:0;font-size:14px">جوائز آخر الشهر</h4>${icon('trophy', 17)}</div>
    <div class="small" style="margin-top:6px;line-height:1.6"><b>#1</b> هدية + توصيل مجاني · <b>#2</b> هدية · <b>#3</b> هدية</div>
    <div class="tiny muted" style="margin-top:4px">الترتيب بيتصفّر أول كل شهر — فرصة جديدة تتصدّر.</div>
  </div>
  <div class="card grow">
    <div class="row" style="margin-bottom:10px"><h4 style="margin:0">السجل</h4><button class="pill" data-go="#/games">${icon('game', 15)} العب واكسب</button></div>
    ${d.log.length ? d.log.map((l) => `<div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)">
      <div><div>${esc(l.reason)}</div><div class="tiny muted">${timeAgo(l.created_at)}${l.ref ? ' · ' + esc(l.ref) : ''}</div></div>
      <b style="color:var(--ok)">+ ${num(l.amount)}</b></div>`).join('') : `<div class="fill-empty"><div class="ic">${icon('coins', 26)}</div><b>لسه مفيش كوينز</b><div class="small">أول طلب يوصلك = +50 كوينز</div><button class="pill" data-go="#/home" style="margin-top:4px">${icon('bag', 15)} اطلب دلوقتي</button></div>`}
  </div></div>`;
}
function viewWallet() {
  const d = S.data['wallet'];
  if (!d) return `<div class="vpage"><div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div></div>`;
  const rate = num(d.coins_per_egp);
  const canAll = (d.coins || 0) >= d.min_convert;
  const WK = { topup: 'شحن', convert: 'تحويل', spend: 'دفع', refund: 'استرجاع', withdraw: 'سحب' };
  return `<div class="vpage"><div class="topbar"><button class="icon-btn" data-go="#/account">${icon('back', 18)}</button>
      <div class="who"><div class="addr" style="font-size:19px">محفظتي</div><div class="hello">رصيدك جوه وصلي — كاش بس</div></div></div>
  <div class="card" style="background:linear-gradient(140deg,var(--accent-soft),var(--surface))">
    <div class="row"><div><div class="small muted">الرصيد المتاح</div><div style="font-size:34px;font-weight:700;margin-top:2px;white-space:nowrap">${num(d.balance)} ج</div></div>
      <div style="width:54px;height:54px;border-radius:18px;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;flex:none">${icon('wallet', 26)}</div></div>
    <div class="row" style="margin-top:12px"><span class="tiny muted">دخل ${num(d.total_in)} ج · خارج ${num(Math.abs(d.total_out))} ج</span>
      <span class="tiny muted">بيتشحن بكود أو بتحويل كوينز</span></div>
  </div>
  <div class="card"><h4>${icon('plus', 16)} كود شحن</h4>
    <div class="tiny muted" style="margin-bottom:8px">الكود بيجي من الإدارة بعد ما تدفع كاش — اكتبه هنا ويتحول رصيد على طول.</div>
    <div class="field"><input class="input" id="wl-code" placeholder="WSLY-XXXX-XXXX" style="text-transform:uppercase;letter-spacing:1px" autocomplete="off"></div>
    <button class="btn btn-primary btn-sm" style="width:100%" data-act="redeem">${icon('wallet', 16)} اشحن الرصيد</button>
  </div>
  <div class="card"><h4>${icon('coins', 16)} حوّل كوينزك لرصيد</h4>
    <div class="row" style="margin-top:2px"><span class="small">عندك <b>${num(d.coins)}</b> كوينز</span><span class="tiny muted">كل ${rate} كوينز = 1 ج · أقل تحويل ${num(d.min_convert)}</span></div>
    <div class="row" style="margin-top:10px;gap:8px">
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="convert" data-c="${d.min_convert}">حوّل ${num(d.min_convert)}</button>
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="convert" data-c="100">حوّل 100</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="convert" data-c="all" ${canAll ? '' : 'disabled'}>الكل</button>
    </div>
    ${canAll ? '' : `<div class="tiny muted" style="margin-top:8px">لسه محتاج ${num(Math.max(0, d.min_convert - (d.coins || 0)))} كوينز عشان تحوّل.</div>`}
  </div>
  <div class="card grow"><h4>سجل الحركات</h4>
    ${d.log.length ? d.log.map((l) => `<div class="row small" style="padding:8px 0;border-bottom:1px solid var(--line)">
      <div><div>${esc(l.reason || l.kind_label || WK[l.kind] || l.kind)}</div><div class="tiny muted">${timeAgo(l.created_at)}${l.ref ? ' · ' + esc(l.ref) : ''}</div></div>
      <b style="color:${l.amount >= 0 ? 'var(--ok)' : 'var(--muted)'}">${l.amount >= 0 ? '+' : '−'} ${num(Math.abs(l.amount))} ج</b></div>`).join('')
      : `<div class="fill-empty"><div class="ic">${icon('wallet', 26)}</div><b>المحفظة فاضية</b><div class="small">اشحن بكود من الإدارة، أو حوّل كوينزك لرصيد.</div></div>`}
  </div></div>`;
}
function viewLeaderboard() {
  const d = S.data['board'];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(3)}</div>`;
  return `<div class="vpage"><div class="topbar"><button class="icon-btn" data-go="#/coins">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:19px">لوحة المتصدرين</div><div class="hello">ترتيب الشهر بالنقاط</div></div></div>
  <div class="card" style="background:linear-gradient(140deg,var(--accent-soft),var(--surface))">
    <div class="row"><div><div class="small muted">مكانك</div><div style="font-size:26px;font-weight:700">#${num(d.rank)}</div></div>
      <div style="text-align:left"><div class="small muted">نقاطك</div><div style="font-size:22px;font-weight:700">${num(d.mine)}</div></div></div>
    <div class="small muted" style="margin-top:8px">${d.gap ? `فاضلك ${num(d.gap)} نقطة تسبق اللي قبلك` : 'إنت في المقدمة'}</div>
  </div>
  <div class="card">${d.rows.map((r, i) => `<div class="row" style="padding:9px 0;border-bottom:1px solid var(--line)">
    <div style="display:flex;align-items:center;gap:10px"><div class="avatar" style="width:32px;height:32px;font-size:13px;background:${i < 3 ? 'var(--accent)' : 'var(--surface-3)'};color:${i < 3 ? 'var(--accent-ink)' : 'var(--text)'}">${num(i + 1)}</div>
    <span style="font-weight:${r.id === S.me.id ? 700 : 500}">${esc(r.name)}${r.id === S.me.id ? ' (إنت)' : ''}</span></div><b>${num(r.pts)}</b></div>`).join('')}</div>
  <div class="card"><h4>إزاي بتتقدم؟</h4>
    <div class="row small" style="padding:7px 0"><span>${icon('bag', 16)} طلب توصيل</span><b><span dir="ltr">+${num(COIN_RATES.order)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('tuktuk', 16)} مشوار توكتوك</span><b><span dir="ltr">+${num(COIN_RATES.toktok)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('game', 16)} اللعبة اليومية</span><b><span dir="ltr">+${num(COIN_RATES.game)}</span></b></div>
    <div class="small muted" style="margin-top:8px">كل نقطة بتتجمع من أول الشهر لحد آخره، وبعدها الترتيب بيبدأ من جديد.</div>
  </div>
  <div class="card grow" style="background:linear-gradient(140deg,var(--surface),var(--accent-soft))">
    <div class="row" style="margin-bottom:6px"><h4 style="margin:0">جوائز آخر الشهر</h4>${icon('trophy', 18)}</div>
    <div class="prize-rows">
    <div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)"><span><b>#1</b> المركز الأول</span><b>هدية + توصيل مجاني</b></div>
    <div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)"><span><b>#2</b> المركز التاني</span><b>هدية</b></div>
    <div class="row small" style="padding:7px 0"><span><b>#3</b> المركز التالت</span><b>هدية</b></div>
    </div>
    <div class="pin-bottom"><button class="btn" data-go="#/games" style="width:100%">${icon('game', 17)} العب واكسب نقاط</button></div>
  </div></div>`;
}

/* ---------- games ---------- */
const GAMES = [{ id: 'wasalni', name: 'وصّلني', desc: 'اضغط على التوكتوك 8 مرات في 15 ثانية', icon: 'tuktuk' }, { id: 'kelma', name: 'كلمة وكيلو', desc: 'اختار المعنى الصح', icon: 'game' }, { id: 'khammen', name: 'خمّن الأوردر', desc: 'خمّن دقايق وصول الطلب', icon: 'clock' }, { id: 'dakka', name: 'دقّة في النص', desc: 'اضغط والمؤشر جوّه المنطقة الذهبية — ٣ مرات', icon: 'star' }];
function viewGames() {
  const d = S.data['games'] || {};
  const today = d.today || null;
  const board = d.board || null;
  const counts = (today && today.counts) || {};
  const coins = today ? today.coins : (S.me ? S.me.coins : 0);
  const top = board ? board.rows.slice(0, 3) : [];
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:19px">ألعاب الوقت الضايع</div><div class="hello">كل لعبة +5 كوينز · 3 مرات في اليوم</div></div></div>

  <div class="card" style="background:linear-gradient(140deg,var(--accent-soft),var(--surface));margin:0 18px 14px">
    <div class="row" style="align-items:flex-start">
      <div><div class="small muted">كوينزك</div>
        <div style="font-size:26px;font-weight:700;margin-top:2px;line-height:1.2;white-space:nowrap">${num(coins)} كوينز</div></div>
      <div style="width:54px;height:54px;border-radius:18px;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;flex:none">${icon('coins', 26)}</div>
    </div>
    <div class="small muted" style="margin-top:8px">إضافة كوينز لحسابك — بتكسبها من الطلبات والمشاوير والألعاب، ورصيدك بيظهر في المتصدرين.</div>
    <button class="pill" style="margin-top:10px" data-go="#/coins">اعرف أكتر</button>
  </div>

  ${GAMES.map((g) => {
    const n = counts[g.id] || 0;
    return `<div class="gamecard" data-act="game-open" data-g="${g.id}">
    <div class="ic">${icon(g.icon, 28)}</div>
    <div style="flex:1"><div class="nm">${g.name}</div><div class="ds">${g.desc}</div>
      <div style="display:flex;gap:9px;align-items:center;margin-top:8px">
        <span class="tag">+${num(5)} كوينز</span>
        <span style="display:flex;gap:4px;align-items:center">${[0, 1, 2].map((i) => `<span class="gdot${i < n ? ' on' : ''}"></span>`).join('')}</span>
        <span class="small muted">${num(n)}/${num(3)}</span>
      </div></div>
    <button class="play">${n >= 3 ? 'بكرة' : 'العب'}</button></div>`;
  }).join('')}

  <div class="card"><div class="row" style="margin-bottom:6px"><h4 style="margin:0">متصدري الأسبوع</h4>
    <button class="pill" data-go="#/leaderboard">${icon('trophy', 15)} الكل</button></div>
    ${top.length ? top.map((r, i) => `<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)">
      <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1"><div class="avatar" style="width:30px;height:30px;font-size:12px;flex:none;background:${i === 0 ? 'var(--accent)' : 'var(--surface-3)'};color:${i === 0 ? 'var(--accent-ink)' : 'var(--text)'}">${num(i + 1)}</div>
      <span style="white-space:nowrap;font-weight:${S.me && r.id === S.me.id ? 700 : 500}">${esc(r.name)}${S.me && r.id === S.me.id ? ' (إنت)' : ''}</span></div>
      <b style="flex:none">${num(r.pts)}</b></div>`).join('') : '<div class="small muted">لسه محدش كسب — كن أول واحد</div>'}
    ${board ? `<div class="small muted" style="margin-top:10px">مكانك #${num(board.rank)} · نقاطك ${num(board.mine)}${board.gap ? ` · فاضلك ${num(board.gap)} نقطة تسبق اللي قبلك` : ''}</div>` : ''}
  </div>
  <div class="card"><h4 style="margin:0 0 4px">تكسب كوينز من إيه؟</h4>
    <div class="row small" style="padding:7px 0"><span>${icon('bag', 16)} طلب توصيل</span><b><span dir="ltr">+${num(today ? today.rates.order : 50)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('tuktuk', 16)} مشوار توكتوك</span><b><span dir="ltr">+${num(today ? today.rates.toktok : 30)}</span></b></div>
    <div class="row small" style="padding:7px 0"><span>${icon('game', 16)} اللعبة اليومية</span><b><span dir="ltr">+${num(today ? today.rates.game : 5)}</span></b></div>
  </div>
  <div style="height:64px"></div>`;
}
function openGame(id) {
  const g = GAMES.find((x) => x.id === id);
  if (!g) return;
  let body = '';
  if (id === 'wasalni') body = `<div class="small muted" style="margin-bottom:12px">اضغط على التوكتوك اللي يظهر في مكان عشوائي — 8 ضغطات في 15 ثانية.</div>
    <div id="g-arena" style="position:relative;height:260px;border-radius:18px;background:var(--surface-3);overflow:hidden">
      <button id="g-target" class="icon-btn solid" style="position:absolute;width:52px;height:52px;border-radius:16px">${icon('tuktuk', 24)}</button></div>
    <div class="row" style="margin-top:12px"><span id="g-score" class="pill">0 / 8</span><span id="g-time" class="pill">15 ث</span></div>`;
  if (id === 'kelma') body = `<div class="small muted" style="margin-bottom:12px">اختار معنى الكلمة الصح.</div><div id="g-word" style="font-size:24px;font-weight:700;text-align:center;margin:18px 0"></div><div id="g-opts" style="display:grid;gap:8px"></div>`;
  if (id === 'dakka') body = `<div class="small muted" style="margin-bottom:12px">المؤشر ماشي على الشريط — اضغط «دوس» وهو جوّه المنطقة الذهبية. ٣ مرات وتكسب.</div>
    <div id="d-track" style="position:relative;height:66px;border-radius:16px;background:var(--surface-3);overflow:hidden">
      <div id="d-zone" style="position:absolute;top:0;bottom:0;background:linear-gradient(180deg,var(--accent),#8a6510);opacity:.85;border-radius:12px"></div>
      <div id="d-mark" style="position:absolute;top:6px;bottom:6px;width:6px;border-radius:4px;background:#fff;box-shadow:0 0 12px rgba(255,255,255,.85)"></div>
    </div>
    <div class="row" style="margin-top:12px"><span id="d-score" class="pill">٠ / ٣</span><span id="d-msg" class="pill">دوس</span></div>
    <button class="btn btn-primary" style="width:100%;margin-top:12px" id="d-btn">دوس</button>`;
  if (id === 'khammen') body = `<div class="small muted" style="margin-bottom:12px">خمّن هيوصل بعد كام دقيقة — لو قربت دقيقتين تكسب.</div>
    <input type="range" id="g-range" min="5" max="45" value="20" style="width:100%;accent-color:var(--brand)">
    <div style="text-align:center;font-size:26px;font-weight:700;margin:10px 0" id="g-val">20 دقيقة</div>
    <button class="btn btn-primary" data-act="game-submit" data-g="khammen">خمّن</button>`;
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap'; wrap.id = 'game-sheet';
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div><h3>${g.name}</h3>${body}<button class="btn btn-ghost" style="margin-top:14px" data-act="game-close">إغلاق</button></div>`;
  document.body.appendChild(wrap);
  if (id === 'wasalni') startWasalni();
  if (id === 'kelma') startKelma();
  if (id === 'khammen') { const r = $('#g-range'); r.oninput = () => { $('#g-val').textContent = num(r.value) + ' دقيقة'; }; }
  if (id === 'dakka') startDakka();
}
function startDakka() {
  const track = $('#d-track'), zone = $('#d-zone'), mark = $('#d-mark'), btn = $('#d-btn');
  if (!track || !btn) return;
  let hits = 0, pos = 0, dir = 1, raf = null, zoneStart = 0, zoneW = 0;
  const width = () => track.clientWidth || 260;
  const placeZone = () => {
    const w = width();
    zoneW = Math.max(56, Math.round(w * 0.24));
    zoneStart = 16 + Math.random() * Math.max(1, w - zoneW - 32);
    zone.style.left = zoneStart + 'px';
    zone.style.width = zoneW + 'px';
  };
  placeZone();
  const step = () => {
    if (!document.getElementById('d-btn')) return; // الشيت اتقفل
    const w = width();
    pos += dir * Math.max(2.4, w / 62);
    if (pos <= 0) { pos = 0; dir = 1; }
    if (pos >= w - 6) { pos = w - 6; dir = -1; }
    mark.style.left = pos + 'px';
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  btn.onclick = () => {
    const hit = pos + 3 >= zoneStart && pos + 3 <= zoneStart + zoneW;
    if (hit) {
      hits++;
      const sc = $('#d-score'); if (sc) sc.textContent = num(hits) + ' / ٣';
      const ms = $('#d-msg'); if (ms) ms.textContent = 'تمام!';
      zone.style.opacity = '1';
      if (hits >= 3) { cancelAnimationFrame(raf); $('#game-sheet')?.remove(); winGame('dakka'); return; }
      placeZone();
    } else {
      hits = Math.max(0, hits - 1);
      const sc = $('#d-score'); if (sc) sc.textContent = num(hits) + ' / ٣';
      const ms = $('#d-msg'); if (ms) ms.textContent = 'برّه — تاني';
      zone.style.opacity = '.5';
      setTimeout(() => { zone.style.opacity = '.85'; }, 260);
    }
  };
}
function startWasalni() {
  let score = 0, left = 15;
  const arena = $('#g-arena'), t = $('#g-target');
  const move = () => { t.style.left = Math.random() * (arena.clientWidth - 60) + 'px'; t.style.top = Math.random() * (arena.clientHeight - 60) + 'px'; };
  move();
  t.onclick = () => { score++; $('#g-score').textContent = num(score) + ' / 8'; move(); if (score >= 8) { clearInterval(timer); $('#game-sheet')?.remove(); winGame('wasalni'); } };
  const timer = setInterval(() => { left--; $('#g-time').textContent = num(left) + ' ث'; if (left <= 0) { clearInterval(timer); if (score < 8) toast('خلص الوقت — جرّب تاني'); } }, 1000);
}
const WORDS = [['مشوار', ['رحلة', 'أكلة', 'لعبة']], ['سلة', ['شنطة', 'عربية', 'باب']], ['مندوب', ['اللي بيوصل الطلب', 'صاحب المحل', 'السواق']], ['أجرة', ['تمن المشوار', 'تمن الأكل', 'خصم']]];
function startKelma() {
  const [w, opts] = WORDS[Math.floor(Math.random() * WORDS.length)];
  $('#g-word').textContent = w;
  const shuffled = [...opts].sort(() => Math.random() - 0.5);
  $('#g-opts').innerHTML = shuffled.map((o) => `<button class="btn btn-ghost" data-act="game-pick" data-ok="${o === opts[0]}" data-g="kelma">${esc(o)}</button>`).join('');
}
async function winGame(game) {
  try {
    const r = await api('/api/games/play', { method: 'POST', body: { game } });
    if (r.capped) return toast(r.message);
    toast('+ ' + num(r.coins) + ' كوينز');
    S.me = (await api('/api/me')).user;
  } catch (e) { toast(e.message); }
}

/* ---------- location permission: asked at the moment it is needed ---------- */
function locPanel(kind, onAllow) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap';
  wrap.id = 'loc-sheet';
  const denied = !!S.locDenied;
  wrap.innerHTML = `<div class="sheet"><div class="grab"></div>
    <div class="loc-ic">${icon('pin', 26)}</div>
    <h3 style="text-align:center">${kind === 'trip' ? 'محتاجين موقعك نلاقيلك توكتوك' : kind === 'task' ? 'محتاجين موقعك تبدأ تستلم' : 'محتاجين موقعك نوصل الطلب'}</h3>
    <div class="small muted" style="margin:10px 0 14px;line-height:1.8">${kind === 'trip'
      ? 'بنستخدم موقعك نحدد أقرب توكتوك وأجرة المشوار. موقعك بيتبعت لحظة الحجز وبس، ومش بيظهر لحد.'
      : kind === 'task'
        ? 'موقعك بيظهر للعميل بعد ما تقبل الطلب بس، عشان يعرف توصل له فين.'
        : 'بنستخدم موقعك نوصّل الطلب لعنوانك بالظبط. الموقع بيتبعت للمندوب بعد ما يقبل طلبك بس.'}</div>
    ${denied ? `<div class="loc-warn">${icon('close', 15)}<div>الموقع مقفول من إعدادات التليفون. افتحه من: <b>الإعدادات › الخصوصية › خدمات الموقع › المتصفح</b> (أو <b>الإعدادات › التطبيقات › الأذونات</b>) واختار «أثناء الاستخدام»، وبعدين جرّب تاني.</div></div>` : ''}
    <button class="btn btn-primary" data-loc="allow">${denied ? 'جرّب تاني بعد ما تفتحه' : 'اسمح بالموقع'}</button>
    <button class="btn btn-ghost" style="margin-top:8px" data-loc="close">مش دلوقتي</button>
  </div>`;
  document.body.appendChild(wrap);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-loc="close"]')) return wrap.remove();
    if (!e.target.closest('[data-loc="allow"]')) return;
    if (!navigator.geolocation) { S.locOk = true; wrap.remove(); onAllow && onAllow(); return; }
    navigator.geolocation.getCurrentPosition(
      () => { S.locDenied = false; S.locOk = true; wrap.remove(); onAllow && onAllow(); },
      (err) => { S.locDenied = !!(err && err.code === 1); wrap.remove(); locPanel(kind, onAllow); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  });
}
function tryGeo() {
  try {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (p) => { S.locOk = true; S.geo = { lat: p.coords.latitude, lng: p.coords.longitude }; },
      () => {}, { enableHighAccuracy: false, timeout: 4000, maximumAge: 120000 }
    );
  } catch (e) {}
}
function needLocation(kind, onOk) {
  if (!navigator.geolocation) { S.locOk = true; return onOk && onOk(); }
  if (!navigator.permissions || !navigator.permissions.query) return locPanel(kind, onOk);
  navigator.permissions.query({ name: 'geolocation' }).then((st) => {
    if (st.state === 'granted') { S.locDenied = false; S.locOk = true; onOk && onOk(); }
    else { S.locDenied = st.state === 'denied'; locPanel(kind, onOk); }
  }).catch(() => locPanel(kind, onOk));
}

/* ---------- role views: owner and courier live inside the same app ---------- */
let CGPS = null, CLAST = 0;
function courierPing() {
  if (!S.me || S.me.role !== 'courier') return;
  const body = { online: !!S.online };
  const send = (pos) => {
    if (pos) { body.lat = pos.coords.latitude; body.lng = pos.coords.longitude; CLAST = Date.now(); }
    api('/api/courier/ping', { method: 'POST', body }).catch(() => {});
  };
  if (!navigator.geolocation) return send(null);
  navigator.geolocation.getCurrentPosition(send, () => send(null), { enableHighAccuracy: true, maximumAge: 3000, timeout: 12000 });
}
function startCourierGps() {
  if (!S.me || S.me.role !== 'courier') return;
  if (S.online === undefined) S.online = true;
  if (CGPS === null && navigator.geolocation) {
    CGPS = navigator.geolocation.watchPosition(() => { if (Date.now() - CLAST > 4000) courierPing(); }, () => {}, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
  }
  courierPing();
}
const ROLE_NAV = {
  owner: [['#/owner', 'orders', 'طلبات المحل'], ['#/owner/req', 'bag', 'تسعير الطلبات'], ['#/account', 'user', 'حسابي']],
  courier: [['#/courier', 'tuktuk', 'الطلبات المتاحة'], ['#/courier/mine', 'orders', 'شغالي'], ['#/account', 'user', 'حسابي']],
};
function roleNav(route) {
  const items = ROLE_NAV[S.me?.role] || [];
  if (!items.length) return nav(route);
  const active = (r) => r === route || (r === '#/owner' && route === '#/owner/orders');
  return `<nav class="nav">${items.map(([r, ic, label]) => `<button data-go="${r}" class="${active(r) ? 'on' : ''}">${icon(ic, 21)}<span>${label}</span></button>`).join('')}</nav>`;
}
const OSTAT = { new: 'مستني قبولك', accepted: 'بيتجهّز', picked: 'مع المندوب', on_way: 'في الطريق', delivered: 'اتسلّم', cancelled: 'ملغي' };

/* ----- restaurant owner ----- */
function ownerOrderCard(o) {
  return `<div class="card">
    <div class="row"><div class="ordhead"><img class="shopthumb" src="${o.items[0]?.img || ''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${esc(o.code)} · ${esc(o.customer_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${timeAgo(o.created_at)} · ${num(o.items.reduce((a, b) => a + b.qty, 0))} صنف</div></div></div>
      <div class="tag">${OSTAT[o.status] || o.status}</div></div>
    ${o.items.length ? `<div class="ordthumbs">${o.items.slice(0, 5).map((i) => `<img src="${i.img || ''}" alt="${esc(i.name)}">`).join('')}</div>` : ''}
    <div class="small" style="margin:8px 0">${o.items.map((i) => esc(i.name) + ' (' + num(i.qty) + ')' + (i.note ? ' — ' + esc(i.note) : '')).join(' · ')}</div>
    ${o.notes ? `<div class="tiny" style="color:var(--accent);margin-bottom:6px">ملاحظة العميل: ${esc(o.notes)}</div>` : ''}
    <div class="row small"><span class="muted">${esc(o.address)}</span><b>${money(o.total)}</b></div>
    ${o.status === 'new' ? `<div class="row" style="margin-top:10px;gap:8px">
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="o-cancel" data-id="${o.id}">رفض</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="o-accept" data-id="${o.id}">اقبل الطلب</button></div>` : ''}
  </div>`;
}
function ownerReqCard(r) {
  return `<div class="card">
    <div class="row" style="align-items:flex-start"><div style="display:flex;gap:10px;min-width:0">
      ${r.img ? `<img class="reqimg" src="${r.img}" alt="">` : ''}
      <div style="min-width:0"><div style="font-weight:600;line-height:1.6">${esc(r.text)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(r.code)} · ${esc(r.customer_name)} · الكمية ${num(r.qty)}</div></div></div>
      <span class="tag" style="flex:none">${esc(r.status_label)}</span></div>
    <div class="fees" style="margin-top:10px">
      <div><div class="tiny muted">السعر (ج)</div><input class="input" id="orp-${r.id}" inputmode="decimal" value="${r.price ? num(r.price) : ''}" placeholder="0"></div>
      <button class="btn btn-primary btn-sm" data-act="o-quote" data-id="${r.id}">${r.status === 'quoted' ? 'عدّل السعر' : 'حدد السعر'}</button>
      <button class="btn btn-ghost btn-sm" data-act="o-reject" data-id="${r.id}">رفض</button>
    </div></div>`;
}
function readMenuRows() {
  const rows = [];
  document.querySelectorAll('[data-mrow]').forEach((el) => {
    const i = el.dataset.mrow;
    const name = (document.getElementById('mn-' + i) || {}).value || '';
    const price = (document.getElementById('mp-' + i) || {}).value || '';
    rows.push({ name: name.trim(), price: String(price).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim() });
  });
  return rows.filter((r) => r.name || r.price);
}
function viewOwnerMenu() {
  const d = S.data['menu'];
  if (!d) return `<div class="card">${'<div class="skeleton"></div>'.repeat(2)}</div>`;
  const dr = d.draft;
  const rows = (dr && dr.items && dr.items.length) ? dr.items : (S.menuRows || [{ name: '', price: '' }]);
  const live = d.items || [];
  return `<div class="card" style="border-color:var(--accent)">
    <h4 style="margin:0 0 4px">${icon('camera', 16)} صوّر المنيو</h4>
    <div class="tiny muted">صوّر ورقة المنيو من المحل — الصورة بتتحفظ معاك وإنت بتكتب الأصناف جنبها في جدول سريع، وبعد المراجعة بتنشرها.</div>
    <input type="file" id="menu-file" accept="image/*" capture="environment" hidden>
    <button class="btn btn-primary btn-sm" style="width:100%;margin-top:10px" data-act="menu-photo">${icon('camera', 16)} ${dr && dr.img ? 'غيّر صورة المنيو' : 'صوّر أو ارفع صورة المنيو'}</button>
    ${dr && dr.img ? `<img src="${dr.img}" style="width:100%;border-radius:14px;margin-top:10px;max-height:230px;object-fit:contain;background:var(--surface-3)">` : ''}
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:8px"><h4 style="margin:0">أصناف المنيو</h4>
      <button class="pill" data-act="menu-add-row">${icon('plus', 14)} ضيف سطر</button></div>
    <div class="tiny muted" style="margin-bottom:8px">اكتب الاسم والسعر. سيب السعر فاضي لو «السعر عند الطلب».</div>
    <div id="menu-rows">${rows.map((it, i) => `<div class="fees" data-mrow="${i}" style="margin-bottom:8px;grid-template-columns:1fr 90px">
      <input class="input" id="mn-${i}" value="${esc(it.name || '')}" placeholder="اسم الصنف">
      <input class="input" id="mp-${i}" value="${it.price ? num(it.price) : ''}" inputmode="decimal" placeholder="السعر">
    </div>`).join('')}</div>
    <div class="row" style="gap:8px;margin-top:10px">
      <button class="btn btn-ghost btn-sm" style="flex:1" data-act="menu-save">حفظ المراجعة</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-act="menu-publish">انشر المنيو</button>
    </div>
    <div class="tiny muted" style="margin-top:8px">«انشر» بيحوّل الجدول ده لمنيو المحل الرسمي — الأصناف اللي من غير سعر بتظهر «السعر عند الطلب».</div>
  </div>
  <div class="card"><div class="row"><h4 style="margin:0">المنيو المنشور دلوقتي</h4><span class="tag">${num(live.length)} صنف</span></div>
    <div class="tiny muted" style="margin-top:8px">${live.slice(0, 6).map((i) => esc(i.name) + (i.price ? ' · ' + money(i.price) : ' · السعر عند الطلب')).join(' • ') || 'مفيش أصناف لسه'}</div>
  </div>`;
}
async function saveMenuDraft(publish) {
  const rows = readMenuRows().filter((r) => r.name);
  if (!rows.length) return toast('اكتب صنف واحد على الأقل');
  if (publish && !confirm('هنستبدل منيو المحل بالأصناف دي. متأكد؟')) return;
  try {
    const body = { items: rows.map((r) => ({ name: r.name, price: Number(r.price) || 0 })) };
    if (publish) {
      await api('/api/owner/menu/draft', { method: 'POST', body });
      const r = await api('/api/owner/menu/publish', { method: 'POST', body: { mode: 'replace' } });
      S.menuRows = null;
      S.data['menu'] = await api('/api/owner/menu');
      render();
      toast('نشرت ' + num(r.added) + ' صنف' + (r.price_on_request ? ' · ' + num(r.price_on_request) + ' عند الطلب' : ''));
      return;
    }
    S.data['menu'] = await api('/api/owner/menu/draft', { method: 'POST', body });
    S.menuRows = null;
    render();
    toast('اتحفظت المراجعة');
  } catch (e) { toast(e.message); }
}
function bindMenuFile() {
  const f = document.getElementById('menu-file');
  if (!f) return;
  f.onchange = async () => {
    const file = f.files && f.files[0];
    if (!file) return;
    const rows = readMenuRows().filter((r) => r.name).map((r) => ({ name: r.name, price: Number(r.price) || 0 }));
    const rd = new FileReader();
    rd.onload = () => {
      const raw = String(rd.result || '');
      const im = new Image();
      im.onload = async () => {
        let w = im.width, h = im.height, data = raw;
        const max = 1280;
        if (w > max || h > max) {
          const k = Math.min(max / w, max / h);
          w = Math.round(w * k); h = Math.round(h * k);
          const cv = document.createElement('canvas');
          cv.width = w; cv.height = h;
          cv.getContext('2d').drawImage(im, 0, 0, w, h);
          data = cv.toDataURL('image/jpeg', 0.82);
        }
        try {
          S.data['menu'] = await api('/api/owner/menu/draft', { method: 'POST', body: { img: data, items: rows } });
          S.menuRows = null;
          render();
          toast('اتحفظت الصورة — كمّل الأصناف وانشر');
        } catch (e) { toast(e.message); }
      };
      im.src = raw;
    };
    rd.readAsDataURL(file);
  };
}
function viewOwner(route) {
  const d = S.data['owner'];
  if (!d) return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">محلي</div></div></div>${'<div class="skeleton"></div>'.repeat(3)}`;
  const tab = route === '#/owner/req' ? 'req' : route === '#/owner/menu' ? 'menu' : 'orders';
  return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">${esc(d.shop.name)}</div>
    <div class="hello">صاحب المحل · ${esc(S.me.name)}</div></div>
    <button class="icon-btn" data-act="reload-owner">${icon('clock', 18)}</button></div>
  <div class="statgrid">${[['new', 'مستني قبول', d.stats.new], ['active', 'شغال', d.stats.active], ['salesToday', 'مبيعات اليوم', Math.round(d.stats.salesToday)]].map(([k, l, v]) => `<div class="stat"><b>${num(v)}</b><span>${l}</span></div>`).join('')}</div>
  <div class="tabbar">
    <button class="${tab === 'orders' ? 'on' : ''}" data-go="#/owner">طلبات المحل (${num(d.orders.length)})</button>
    <button class="${tab === 'req' ? 'on' : ''}" data-go="#/owner/req">محتاج تسعير (${num(d.requests.length)})</button>
    <button class="${tab === 'menu' ? 'on' : ''}" data-go="#/owner/menu">منيو المحل</button>
  </div>
  ${tab === 'menu' ? viewOwnerMenu()
    : tab === 'orders'
    ? (d.orders.length ? d.orders.map(ownerOrderCard).join('') : `<div class="empty"><div class="big">مفيش طلبات لسه</div><div class="small">أول ما يجيلك طلب هيظهر هنا على طول</div></div>`)
    : (d.requests.length ? d.requests.map(ownerReqCard).join('') : `<div class="empty"><div class="big">مفيش طلبات محتاجة تسعير</div><div class="small">لما عميل يكتب طلب مش موجود في المنيو هيظهر هنا</div></div>`)}
  <div style="height:14px"></div>`;
}

/* ----- courier ----- */
function poolCard(o) {
  return `<div class="card">
    <div class="row"><div class="ordhead"><img class="shopthumb" src="${o.shop_img || ''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${esc(o.code)} · ${esc(o.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${timeAgo(o.created_at)} · ${esc(o.customer_name)}</div></div></div>
      <div class="tag">${money(o.total)}</div></div>
    ${o.items.length ? `<div class="ordthumbs">${o.items.slice(0, 5).map((i) => `<img src="${i.img || ''}" alt="${esc(i.name)}">`).join('')}</div>` : ''}
    <div class="small" style="margin:8px 0">${o.items.map((i) => esc(i.name) + ' (' + num(i.qty) + ')').join(' · ')}</div>
    <div class="small muted">${icon('pin', 14)} ${esc(o.address)}</div>
    <button class="btn btn-primary btn-sm" style="margin-top:10px;width:100%" data-act="c-claim" data-id="${o.id}">خد الطلب ده</button>
  </div>`;
}
function courierTaskCard(t) {
  const next = t.status === 'accepted' ? 'picked' : t.status === 'picked' ? 'on_way' : 'delivered';
  const label = t.status === 'accepted' ? 'استلمت من المحل' : t.status === 'picked' ? 'في الطريق للعميل' : 'تم التسليم';
  return `<div class="card">
    <div class="row"><div class="ordhead"><img class="shopthumb" src="${t.shop_img || ''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${esc(t.code)} · ${esc(t.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(t.customer_name)} · ${esc(t.address)}</div></div></div>
      <div class="tag">${OSTAT[t.status] || t.status}</div></div>
    ${t.items.length ? `<div class="ordthumbs">${t.items.slice(0, 5).map((i) => `<img src="${i.img || ''}" alt="${esc(i.name)}">`).join('')}</div>` : ''}
    ${t.items.some((i) => i.note) ? `<div class="small" style="margin-top:6px">${t.items.filter((i) => i.note).map((i) => esc(i.name) + ': ' + esc(i.note)).join(' · ')}</div>` : ''}
    ${t.notes ? `<div class="tiny" style="color:var(--accent);margin-top:4px">ملاحظة العميل: ${esc(t.notes)}</div>` : ''}
    <div class="row" style="margin-top:10px"><span class="pill">${money(t.total)} كاش</span>
      <a class="btn btn-ghost btn-sm" href="tel:${esc(t.customer_phone || '')}">${icon('phone', 15)} العميل</a></div>
    <button class="btn btn-primary btn-sm" style="margin-top:8px;width:100%" data-act="c-next" data-id="${t.id}" data-st="${next}">${label}</button>
  </div>`;
}
function viewCourier(route) {
  const pool = S.data['pool']?.orders || [];
  const mine = S.data['tasks']?.tasks || [];
  const tab = route === '#/courier/mine' ? 'mine' : 'pool';
  return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">شاشة المندوب</div>
    <div class="hello">${esc(S.me.name)} · ${S.me.phone}</div></div>
    <div class="switch ${S.online ? 'on' : ''}" data-act="c-toggle"><i></i></div></div>
  <div class="card"><div class="row"><div><div style="font-weight:600">${S.online ? 'إنت متاح' : 'إنت أوفلاين'}</div>
    <div class="small muted" style="margin-top:3px">${S.online ? 'الطلبات الجديدة بتوصلك هنا على طول' : 'شغّل «متاح» عشان توصلك طلبات'}</div></div></div></div>
  <div class="tabbar">
    <button class="${tab === 'pool' ? 'on' : ''}" data-go="#/courier">متاح (${num(pool.length)})</button>
    <button class="${tab === 'mine' ? 'on' : ''}" data-go="#/courier/mine">شغالي (${num(mine.length)})</button>
  </div>
  ${tab === 'pool'
    ? (pool.length ? pool.map(poolCard).join('') : `<div class="empty"><div class="big">مفيش طلبات متاحة دلوقتي</div><div class="small">أول ما عميل يطلب حاجة هتلاقيها هنا</div></div>`)
    : (mine.length ? mine.map(courierTaskCard).join('') : `<div class="empty"><div class="big">مفيش طلبات معاك</div><div class="small">خد طلب من «متاح» وهتلاقيه هنا</div></div>`)}
  <div style="height:14px"></div>`;
}

/* ---------- account ---------- */
function viewAccount() {
  const t = store.get('wasly_theme', 'auto') || 'auto';
  return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">حسابي</div><div class="hello">${S.me.role === 'owner' ? 'صاحب محل' : S.me.role === 'courier' ? 'مندوب' : S.me.role === 'admin' ? 'إدارة' : 'عميل'} · ${esc(S.me.phone)}</div></div></div>
  <div class="card" style="text-align:center;background:linear-gradient(160deg,var(--brand-soft),var(--surface))">
    <div style="display:flex;justify-content:center">${avatarHTML(S.me, 'lg')}</div>
    <div style="font-family:'Cairo';font-weight:700;font-size:18px;margin-top:12px">${esc(S.me.name)}</div>
    <div class="small muted" style="margin-top:3px">${esc(S.me.phone)}</div>
    <label class="upload" style="margin-top:14px;display:inline-flex">${icon('camera', 17)}<span id="ph-lbl">${S.me.photo ? 'غيّر الصورة' : 'ارفع صورة'}</span><input type="file" accept="image/*" id="ac-photo" hidden></label>
  </div>
  <div class="card">
    <div class="field"><label>الاسم</label><input class="input" id="ac-name" value="${esc(S.me.name)}"></div>
    <div class="field"><label>العنوان الافتراضي</label><input class="input" id="ac-addr" value="${esc(S.me.address || '')}" placeholder="الشارع، رقم العمارة، الدور"></div>
    <button class="btn btn-primary btn-sm" style="width:100%" data-act="save-profile">حفظ</button>
  </div>
  <div class="card"><h4>المظهر</h4>
    <div class="seg" style="margin:0">
      <button class="${t === 'light' ? 'on' : ''}" data-act="set-theme" data-t="light">${icon('sun', 16)} نهاري</button>
      <button class="${t === 'dark' ? 'on' : ''}" data-act="set-theme" data-t="dark">${icon('moon', 16)} ليلي</button>
      <button class="${t === 'auto' ? 'on' : ''}" data-act="set-theme" data-t="auto">${icon('auto', 16)} تلقائي</button>
    </div>
    <div class="tiny muted" style="margin-top:10px">اختيارك محفوظ على جهازك — التطبيق بيفتح على نفس الوضع.</div>
  </div>
  <div class="card"><h4>${icon('shield', 16)} الباسورد</h4>
    <div class="field"><label>الباسورد الحالي</label><input class="input" id="cp-old" type="password" placeholder="الباسورد اللي بتدخل بيه"></div>
    <div class="field"><label>الباسورد الجديد</label><input class="input" id="cp-new" type="password" placeholder="6 حروف على الأقل"></div>
    <div class="field"><label>تأكيد الباسورد الجديد</label><input class="input" id="cp-new2" type="password" placeholder="نفس الباسورد"></div>
    <button class="btn btn-primary btn-sm" style="width:100%" data-act="chpass">غيّر الباسورد</button>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:6px"><h4 style="margin:0">${icon('feed', 16)} ستوريهاتي</h4>
      <button class="pill" data-act="story-compose">${icon('plus', 15)} ضيف ستوري</button></div>
    ${myStoriesHTML()}
  </div>
  <div class="card" data-go="#/wallet" style="background:linear-gradient(140deg,var(--accent-soft),var(--surface))">
    <div class="row"><div><div class="small muted">محفظتي</div><div style="font-size:26px;font-weight:700;margin-top:2px;white-space:nowrap">${num(S.me.wallet || 0)} ج</div></div>
      <div style="width:48px;height:48px;border-radius:16px;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;flex:none">${icon('wallet', 24)}</div></div>
    <div class="tiny muted" style="margin-top:8px">كود شحن · تحويل كوينز · سجل الحركات — اضغط للتفاصيل</div>
  </div>
  <div class="card">
    <div class="row" style="padding:9px 0" data-go="#/coins"><span>${icon('coins', 17)} كوينزي</span><b>${num(S.me.coins)}</b></div>
    <div class="row" style="padding:9px 0" data-go="#/orders"><span>${icon('orders', 17)} طلباتي</span>${icon('chev', 16)}</div>
    <div class="row" style="padding:9px 0" data-go="#/leaderboard"><span>${icon('trophy', 17)} لوحة المتصدرين</span>${icon('chev', 16)}</div>
    ${S.me.role === 'admin' ? `<div class="row" style="padding:9px 0" data-go="/admin"><span>${icon('shield', 17)} لوحة الإدارة</span>${icon('chev', 16)}</div>` : ''}
    ${S.me.role === 'owner' ? `<div class="row" style="padding:9px 0" data-go="#/owner"><span>${icon('bag', 17)} طلبات محلي</span>${icon('chev', 16)}</div>` : ''}
    ${S.me.role === 'courier' ? `<div class="row" style="padding:9px 0" data-go="#/courier"><span>${icon('tuktuk', 17)} الطلبات المتاحة</span>${icon('chev', 16)}</div>` : ''}
  </div>
  <div style="margin:0 18px"><button class="btn btn-ghost" data-act="logout">${icon('logout', 17)} خروج</button></div>
  <div style="height:20px"></div>`;
}

/* ---------- actions ---------- */
async function handleAct(act, d, e) {
  if (e) e.preventDefault();
  try {
    if (act === 'authtab') {
      document.querySelectorAll('#authtabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === d.tab));
      S.authTab = d.tab;
      const authBtn = $('.authcard .btn-primary') || $('.card .btn-primary');
      if (authBtn) authBtn.textContent = d.tab === 'signup' ? 'اعمل حساب' : 'دخول';
      return;
    }
    if (act === 'setup') {
      const p1 = $('#s-pass').value, p2 = $('#s-pass2').value;
      if (p1.length < 8) return toast('الباسورد 8 حروف على الأقل');
      if (p1 !== p2) return toast('الباسوردين مش زي بعض');
      const body = { name: $('#s-name').value.trim() || 'الإدارة', phone: $('#s-phone').value.trim(), password: p1 };
      S.me = (await api('/api/setup/admin', { method: 'POST', body })).user;
      S.setup = { needs_admin: false };
      S.catalog = await api('/api/catalog');
      go('#/home');
      return;
    }
    if (act === 'auth') {
      const signup = (S.authTab || 'login') === 'signup';
      const body = { phone: $('#a-phone').value.trim(), password: $('#a-pass').value };
      if (signup) body.name = 'عميل';
      const r = await fetch('/api/auth/' + (signup ? 'signup' : 'login'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (data.must_set) { S.mustSet = data.phone || body.phone; render(); return; }
        throw new Error(data.error || 'حصل خطأ');
      }
      S.me = data.user;
      S.catalog = await api('/api/catalog');
      go('#/home');
      return;
    }
    if (act === 'setpass') {
      const p1 = ($('#sp-pass')?.value || '').trim(), p2 = ($('#sp-pass2')?.value || '').trim();
      if (p1.length < 6) return toast('الباسورد 6 حروف على الأقل');
      if (p1 !== p2) return toast('الباسوردين مش زي بعض');
      const data = await api('/api/auth/setpass', { method: 'POST', body: { phone: S.mustSet, password: p1 } });
      S.mustSet = null;
      S.me = data.user;
      S.catalog = await api('/api/catalog');
      go('#/home');
      toast('تم — باسوردك جاهز');
      return;
    }
    if (act === 'chpass') {
      const o = ($('#cp-old')?.value || '').trim(), n1 = ($('#cp-new')?.value || '').trim(), n2 = ($('#cp-new2')?.value || '').trim();
      if (n1.length < 6) return toast('الباسورد الجديد 6 حروف على الأقل');
      if (n1 !== n2) return toast('الباسوردين مش زي بعض');
      await api('/api/me/password', { method: 'POST', body: { old: o, next: n1 } });
      $('#cp-old').value = ''; $('#cp-new').value = ''; $('#cp-new2').value = '';
      toast('اتغير الباسورد');
      return;
    }
    if (act === 'open-item') return openItem(d.shop, d.item);
    if (act === 'toggle-summary') { S.summaryOpen = !S.summaryOpen; render(); return; }
    if (act === 'cart-menu') return cartMenu();
    if (act === 'claim-daily') { claimDaily(); return; }
    if (act === 'addr-rec') { await toggleAddrRec(); return; }
    if (act === 'place') {
      // الموقع اختياري: بنحاول نجيبه في الخلفية، ولو العميل رافض الطلب بيكمّل بالعنوان المكتوب
      tryGeo();
      const clx = cartLines();
      if (clx.outOfRange) return toast('اختار منطقة التوصيل الأول');
      const { shopId, lines } = cartLines();
      const address = $('#c-addr').value.trim();
      if (address.length < 6 && !ABlob) return toast('اكتب عنوان التوصيل أو سجّله بصوتك');
      const items = lines.map((l) => ({ id: l.id, qty: l.qty, size: l.size, addons: l.addons, note: l.note || '', shopId: l.shopId }));
      const notes = ($('#c-notes')?.value || '').trim();
      let addrAudio = '', addrMime = '';
      if (ABlob) {
        addrAudio = await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result || '')); fr.readAsDataURL(ABlob); });
        addrMime = ABlob.type || 'audio/webm';
      }
      const r = await api('/api/orders', { method: 'POST', body: { shopId, items, address, notes, area: S.area, payment: S.pay || 'cash', addrAudio, addrMime } });
      try { if (window.Notification && Notification.permission === 'default') await Notification.requestPermission(); } catch (e) {}
      S.cart = {}; saveCart();
      S.me = (await api('/api/me')).user;
      go('#/order/' + r.order.id);
      toast('الأوردر وصل للمحل');
      return;
    }
    if (act === 'reorder-skip') { S.reorderSkip = true; render(); return; }
    if (act === 'reorder') {
      const last = S.data['last'];
      if (!last) return;
      S.cart = { [last.shop_id]: last.items.map((i) => ({ sig: i.item_id + '|re', id: i.item_id, img: i.img || '', name: i.name, price: i.price, qty: i.qty, size: '', addons: [] })) };
      saveCart(); go('#/cart');
      return;
    }
    if (act === 'reload-owner') { S.data['owner'] = null; render(); return; }
    if (act === 'o-accept' || act === 'o-cancel') {
      await api('/api/owner/orders/' + d.id + '/status', { method: 'POST', body: { status: act === 'o-accept' ? 'accepted' : 'cancelled' } });
      S.data['owner'] = null; render(); toast(act === 'o-accept' ? 'الطلب اتقبل' : 'الطلب اترفض'); return;
    }
    if (act === 'o-quote') {
      const toLatin = (v) => String(v).replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x));
      const price = +toLatin($('#orp-' + d.id).value || '');
      if (!(price > 0)) return toast('اكتب السعر');
      await api('/api/owner/requests/' + d.id + '/quote', { method: 'POST', body: { price } });
      S.data['owner'] = null; render(); toast('السعر اتبعت للعميل'); return;
    }
    if (act === 'o-reject') {
      const note = prompt('سبب الرفض (هيظهر للعميل)', 'مش متوفر دلوقتي');
      if (note === null) return;
      await api('/api/owner/requests/' + d.id + '/reject', { method: 'POST', body: { note } });
      S.data['owner'] = null; render(); toast('الطلب اترفض'); return;
    }
    if (act === 'c-toggle') { S.online = !S.online; courierPing(); render(); return; }
    if (act === 'c-claim') {
      if (!S.locOk) return needLocation('task', () => handleAct('c-claim', d));
      await api('/api/courier/orders/' + d.id + '/claim', { method: 'POST' });
      S.data['pool'] = null; S.data['tasks'] = null; courierPing(); render(); toast('الطلب بقى معاك'); return;
    }
    if (act === 'c-next') {
      await api('/api/courier/orders/' + d.id + '/status', { method: 'POST', body: { status: d.st } });
      S.data['tasks'] = null; S.data['pool'] = null; courierPing(); render(); toast('تم'); return;
    }
    if (act === 'req-open') { openRequestSheet(d.shop || ''); return; }
    if (act === 'req-close') { $('#req-sheet')?.remove(); return; }
    if (act === 'req-free') {
      const text = ($('#free-txt')?.value || '').trim();
      if (text.length < 4) return toast('اكتب طلبك بالتفصيل');
      await api('/api/requests', { method: 'POST', body: { shopId: Number(d.shop) || null, text, qty: 1, img: '' } });
      toast('وصل طلبك للمحل — هيرد عليك بالسعر');
      S.data['requests'] = null;
      go('#/orders');
      return;
    }
    if (act === 'req-send') {
      const text = $('#rq-text').value.trim();
      if (text.length < 4) return toast('اكتب طلبك بالتفصيل');
      const shopVal = $('#rq-shop').value;
      await api('/api/requests', { method: 'POST', body: { shopId: shopVal || null, text, qty: RQ.qty, img: RQ.img } });
      $('#req-sheet')?.remove();
      S.data['orders'] = null; S.data['requests'] = null; S.data['ordersReady'] = false;
      toast('الطلب اتبعت للمحل — هيوصلك السعر هنا');
      go('#/orders');
      return;
    }
    if (act === 'req-confirm') {
      if (!S.me.address || S.me.address.trim().length < 6) { toast('اكتب عنوانك في «حسابي» الأول'); return go('#/account'); }
      const r = await api('/api/requests/' + d.id + '/confirm', { method: 'POST', body: { address: S.me.address, area: S.area } });
      S.data['orders'] = null; S.data['requests'] = null; S.data['ordersReady'] = false;
      toast('تمام — الأوردر اتفتح');
      go('#/order/' + r.order.id);
      return;
    }
    if (act === 'req-cancel') {
      await api('/api/requests/' + d.id + '/cancel', { method: 'POST' });
      S.data['requests'] = null; S.data['orders'] = null; S.data['ordersReady'] = false;
      render(); toast('اتلغى');
      return;
    }
    if (act === 'reload') { S.data = {}; render(); return; }
    if (act === 'approve' || act === 'reject') {
      await api('/api/orders/' + d.id + '/approve', { method: 'POST', body: { approve: act === 'approve' } });
      S.data = {}; render(); toast(act === 'approve' ? 'تم تأكيد الطلب' : 'تم رفض الطلب');
      return;
    }
    if (act === 'cancel') {
      if (!confirm('متأكد إنك عايز تلغي الطلب؟')) return;
      await api('/api/orders/' + d.id + '/cancel', { method: 'POST' });
      S.data = {}; render(); toast('تم إلغاء الطلب');
      return;
    }
    if (act === 'rate') {
      await api('/api/orders/' + d.id + '/rate', { method: 'POST', body: { rating: +d.n } });
      S.data = {}; render(); toast('شكرًا على التقييم');
      return;
    }
    if (act === 'place-pick') { $('#t-to').value = d.p; return; }
    if (act === 'tquote') {
      if (!S.locOk) return needLocation('trip', () => handleAct('tquote', d));
      const to = $('#t-to').value.trim();
      if (!to) return toast('اكتب رايح فين');
      const q = await api('/api/toktok/quote', { method: 'POST', body: { to } });
      S.quote = q;
      $('#t-quote').innerHTML = `<div style="background:var(--surface-2);border-radius:16px;padding:12px">
        <div class="row small"><span class="muted">من موقعك الحالي</span><span>${esc(q.to)}</span></div>
        <div class="row small" style="margin-top:6px"><span class="muted">المسافة</span><span>${num(q.km)} كم · ${num(q.wait)} د انتظار</span></div>
        ${q.breakdown.map((b) => `<div class="row small" style="margin-top:6px"><span class="muted">${esc(b.label)}</span><span>${money(b.value)}</span></div>`).join('')}
        <div class="line"></div><div class="row"><b>الإجمالي</b><b>${money(q.fare)}</b></div></div>
        <button class="btn btn-primary" style="margin-top:12px" data-act="trequest">اطلب توكتوك · ${money(q.fare)}</button>`;
      return;
    }
    if (act === 'trequest') {
      const q = S.quote; if (!q) return;
      const r = await api('/api/toktok', { method: 'POST', body: { to: q.to, fare: q.fare, km: q.km } });
      go('#/toktok/' + r.trip.id);
      return;
    }
    if (act === 'trip-cancel') { if (!confirm('تلغي المشوار؟')) return; await api('/api/toktok/' + d.id + '/cancel', { method: 'POST' }); S.data = {}; render(); toast('تم إلغاء المشوار'); return; }
    if (act === 'trip-finish') {
      const r = await api('/api/toktok/' + d.id + '/finish', { method: 'POST', body: { rating: 5 } });
      S.me = (await api('/api/me')).user; S.data = {}; render(); toast('+ ' + num(r.coins) + ' كوينز');
      return;
    }
    if (act === 'share-receipt') {
      const url = location.origin + '/r/' + (S.data['order:' + S.route.split('/')[2]]?.order?.public_token || '');
      if (navigator.share) { try { await navigator.share({ title: 'فاتورة ' + d.code, url }); } catch (e) {} }
      else { try { await navigator.clipboard.writeText(url); toast('اتنسخ لينك الفاتورة'); } catch (e) { toast(url); } }
      return;
    }
    if (act === 'print-receipt') { window.open('/r/' + (S.data['order:' + S.route.split('/')[2]]?.order?.public_token || ''), '_blank'); return; }
    if (act === 'trip-again') return go('#/toktok');
    if (act === 'voice') return toast('الصوت هيشتغل بعد إذن المايك');
    if (act === 'save-profile') {
      await api('/api/me/address', { method: 'POST', body: { address: $('#ac-addr').value.trim() } });
      S.me = (await api('/api/me')).user; toast('تم الحفظ'); render();
      return;
    }
    if (act === 'set-theme') { setTheme(d.t); return; }
    if (act === 'menu-photo') { const f = document.getElementById('menu-file'); if (f) f.click(); return; }
    if (act === 'menu-add-row') { S.menuRows = readMenuRows(); S.menuRows.push({ name: '', price: '' }); S.data['menu'] = { ...(S.data['menu'] || {}), draft: { ...((S.data['menu'] || {}).draft || {}), items: S.menuRows } }; render(); return; }
    if (act === 'menu-save') { await saveMenuDraft(false); return; }
    if (act === 'menu-publish') { await saveMenuDraft(true); return; }
    if (act === 'story-compose') { openStorySheet(); return; }
    if (act === 'story-kind') { S.storyKind = d.k; const b = $('#story-sheet'); if (b) { $('#st-body').innerHTML = storySheetBody(); } return; }
    if (act === 'story-post') { await postStory(); return; }
    if (act === 'story-del') { await deleteStory(d.id); return; }
    if (act === 'story-bg') { S.storyBg = d.b; const b2 = $('#st-body'); if (b2) b2.innerHTML = storySheetBody(); return; }
    if (act === 'story-close') { document.getElementById('story-sheet')?.remove(); return; }
    if (act === 'story-open') { openStories(d.u); return; }
    if (act === 'redeem') {
      const el = $('#wl-code');
      const code = (el ? el.value : '').trim().toUpperCase();
      if (!code) return toast('اكتب كود الشحن');
      const r = await api('/api/wallet/redeem', { method: 'POST', body: { code } });
      S.data['wallet'] = await api('/api/wallet'); S.me = (await api('/api/me')).user;
      render(); toast('اتشحن ' + num(r.amount) + ' ج — رصيدك ' + num(r.balance) + ' ج');
      return;
    }
    if (act === 'convert') {
      const have = S.data['wallet'] ? S.data['wallet'].coins : S.me.coins;
      const n = d.c === 'all' ? Math.floor((have || 0) / 10) * 10 : Number(d.c);
      if (!(n > 0)) return toast('كوينزك مش كفاية');
      const r = await api('/api/wallet/convert', { method: 'POST', body: { coins: n } });
      S.data['wallet'] = await api('/api/wallet'); S.data['coins'] = null; S.me = (await api('/api/me')).user;
      render(); toast('اتحول ' + num(n) + ' كوينز = ' + num(r.egp) + ' ج');
      return;
    }
    if (act === 'voice-open') { S.voiceShop = null; openVoiceSheet(); return; }
    if (act === 'voice-shop') { S.voiceShop = Number(d.shop) || null; openVoiceSheet(); return; }
    if (act === 'voice-rec') { toggleVoiceRec(); return; }
    if (act === 'voice-send') { await sendVoiceOrder(); return; }
    if (act === 'voice-close') { closeVoiceSheet(); return; }
    if (act === 'chat') { openOrderChat(d.id); return; }
    if (act === 'chat-send') { await sendOrderChat(); return; }
    if (act === 'chat-close') { const sh = $('#chat-sheet'); if (sh) sh.remove(); if (window.__chatTimer) clearInterval(window.__chatTimer); return; }
    if (act === 'q-ok' || act === 'q-no') {
      await api('/api/orders/' + d.id + '/quote/approve', { method: 'POST', body: { ok: act === 'q-ok' } });
      S.data['order:' + d.id] = null;
      go('#/order/' + d.id);
      toast(act === 'q-ok' ? 'تمت الموافقة على السعر' : 'رفضت الفاتورة');
      return;
    }
    if (act === 'pay') { S.pay = d.v === 'electronic' ? 'electronic' : 'cash'; render(); return; }
    if (act === 'logout') { await api('/api/auth/logout', { method: 'POST' }); S.me = null; S.cart = {}; saveCart(); go('#/home'); return; }
    if (act === 'game-open') return openGame(d.g);
    if (act === 'game-close') { $('#game-sheet')?.remove(); return; }
    if (act === 'game-pick') { if (d.ok === 'true') { $('#game-sheet')?.remove(); winGame(d.g); } else toast('غلط — جرّب تاني'); return; }
    if (act === 'game-submit') {
      const v = +$('#g-range').value, target = 5 + Math.floor(Math.random() * 40);
      $('#game-sheet')?.remove();
      if (Math.abs(v - target) <= 2) winGame('khammen'); else toast('وصل بعد ' + num(target) + ' دقيقة');
      return;
    }
  } catch (err) { toast(err.message || 'حصل خطأ'); }
}

/* ---------- order by voice ---------- */
let VREC = null, VCHUNKS = [], VTIMER = null, VSEC = 0, VBLOB = null;
function openVoiceSheet() {
  document.getElementById('voice-sheet')?.remove();
  const w = document.createElement('div');
  w.id = 'voice-sheet';
  w.className = 'sheet-wrap';
  w.innerHTML = `<div class="sheet" style="max-height:86vh;overflow:auto">
    <div class="row" style="margin-bottom:10px"><h4 style="margin:0">${icon('mic', 17)} اطلب بصوتك</h4>
      <button class="icon-btn" data-act="voice-close">${icon('close', 16)}</button></div>
    ${S.voiceShop ? `<div class="tiny" style="margin-bottom:10px;color:var(--accent)">${icon('bag', 13)} طلبك هيتحسب على ${esc(shopName(S.voiceShop))}</div>` : ''}
    <div class="small muted" style="margin-bottom:12px">اضغط وسجّل طلبك بالكلام (لحد ٦٠ ثانية). السائق بيسمع التسجيل ويبعتلك السعر النهائي، وتوافق عليه قبل ما يشتري.</div>
    <button class="btn btn-primary" id="vrec" data-act="voice-rec">${icon('mic', 17)} <span id="vrec-lbl">ابدأ التسجيل</span></button>
    <div class="tiny muted" id="vtime" style="text-align:center;margin-top:8px">٠ / ٦٠ ثانية</div>
    <audio id="vaudio" controls style="width:100%;margin-top:10px;display:none"></audio>
    <div class="field" style="margin-top:14px"><label>ملخص الأصناف (اختياري — بيساعد السائق)</label>
      <textarea class="input" id="vsum" rows="2" maxlength="300" placeholder="مثال: ٢ كشري وكبدة من عند عم أحمد"></textarea></div>
    <div class="field"><label>المنطقة</label>
      <select class="input" id="varea">${(S.areas || []).map((a) => `<option value="${esc(a.name)}" ${a.name === S.area ? 'selected' : ''}>${esc(a.name)} — ${money(a.price)} إجمالي</option>`).join('')}</select></div>
    <div class="field"><label>العنوان بالتفصيل (مطلوب)</label><input class="input" id="vaddr" value="" placeholder="اكتب الشارع ورقم العمارة والدور بنفسك"></div>
    <div class="field"><label>طريقة الدفع</label>
      <div class="seg payseg" style="margin:0">
        <button class="${(S.pay || 'cash') === 'cash' ? 'on' : ''}" data-act="pay" data-v="cash">${icon('bag', 16)} كاش</button>
        <button class="${(S.pay || 'cash') === 'electronic' ? 'on' : ''}" data-act="pay" data-v="electronic">${icon('card', 16)} دفع إلكتروني</button>
      </div></div>
    <button class="btn btn-primary" style="margin-top:6px" data-act="voice-send" id="vsend" disabled>ابعت الطلب للسائقين</button>
  </div>`;
  document.body.appendChild(w);
}
function closeVoiceSheet() {
  if (VREC && VREC.state === 'recording') { try { VREC.stop(); } catch (e) {} }
  if (VTIMER) clearInterval(VTIMER);
  document.getElementById('voice-sheet')?.remove();
  VREC = null; VCHUNKS = []; VBLOB = null; VSEC = 0;
}
async function toggleVoiceRec() {
  const lbl = document.getElementById('vrec-lbl');
  if (VREC && VREC.state === 'recording') { VREC.stop(); return; }
  if (!navigator.mediaDevices || !window.MediaRecorder) { toast('التسجيل مش مدعوم على المتصفح ده'); return; }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    VCHUNKS = []; VSEC = 0;
    VREC = new MediaRecorder(stream);
    VREC.ondataavailable = (e) => { if (e.data && e.data.size) VCHUNKS.push(e.data); };
    VREC.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      if (VTIMER) clearInterval(VTIMER);
      VBLOB = new Blob(VCHUNKS, { type: VREC.mimeType || 'audio/webm' });
      const a = document.getElementById('vaudio');
      if (a) { a.src = URL.createObjectURL(VBLOB); a.style.display = 'block'; }
      if (lbl) lbl.textContent = 'سجّل تاني';
      const send = document.getElementById('vsend');
      if (send) send.disabled = false;
      const vt = document.getElementById('vtime');
      if (vt) vt.textContent = 'التسجيل جاهز · ' + num(VSEC) + ' ثانية';
    };
    VREC.start();
    if (lbl) lbl.textContent = 'وقّف التسجيل';
    VTIMER = setInterval(() => {
      VSEC += 1;
      const vt = document.getElementById('vtime');
      if (vt) vt.textContent = num(VSEC) + ' / ٦٠ ثانية';
      if (VSEC >= 60) { try { VREC.stop(); } catch (e) {} }
    }, 1000);
  } catch (e) { toast('محتاج إذن المايك عشان تسجل'); }
}
async function sendVoiceOrder() {
  if (!VBLOB) return toast('سجّل طلبك الأول');
  const area = document.getElementById('varea')?.value || S.area;
  const address = (document.getElementById('vaddr')?.value || '').trim();
  const summary = (document.getElementById('vsum')?.value || '').trim();
  if (address.length < 6) return toast('اكتب العنوان بالتفصيل');
  const btn = document.getElementById('vsend');
  if (btn) { btn.disabled = true; btn.textContent = 'بيبعت…'; }
  try {
    const dataUrl = await new Promise((resolve) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.readAsDataURL(VBLOB); });
    const r = await api('/api/orders/voice', { method: 'POST', body: { audio: dataUrl, mime: VBLOB.type, secs: VSEC, summary, address, area, payment: S.pay || 'cash', shopId: S.voiceShop || null } });
    closeVoiceSheet();
    go('#/order/' + r.order.id);
    toast('طلبك بالصوت وصل للسائقين');
  } catch (e) { toast(e.message); if (btn) { btn.disabled = false; btn.textContent = 'ابعت الطلب للسائقين'; } }
}

/* ---------- order chat ---------- */
let CHAT_ORDER = null;
async function openOrderChat(orderId) {
  CHAT_ORDER = orderId;
  const old = document.getElementById('chat-sheet');
  if (old) old.remove();
  const wrap = document.createElement('div');
  wrap.id = 'chat-sheet';
  wrap.className = 'sheet-wrap';
  wrap.innerHTML = `<div class="sheet" style="max-height:78vh;display:flex;flex-direction:column">
    <div class="row" style="margin-bottom:10px"><h4 style="margin:0">${icon('chat', 17)} شات الطلب</h4>
      <button class="icon-btn" data-act="chat-close">${icon('close', 16)}</button></div>
    <div id="chat-list" style="flex:1;overflow:auto;min-height:120px"></div>
    <div class="row" style="gap:8px;margin-top:10px"><input class="input" id="chat-in" placeholder="اكتب رسالة…" style="flex:1">
      <button class="btn btn-primary btn-sm" data-act="chat-send">إرسال</button></div>
  </div>`;
  document.body.appendChild(wrap);
  await loadOrderChat();
  if (window.__chatTimer) clearInterval(window.__chatTimer);
  window.__chatTimer = setInterval(loadOrderChat, 4000);
}
async function loadOrderChat() {
  if (!CHAT_ORDER) return;
  const box = document.getElementById('chat-list');
  if (!box) { if (window.__chatTimer) clearInterval(window.__chatTimer); return; }
  try {
    const d = await api('/api/orders/' + CHAT_ORDER + '/chat');
    const me = S.me ? S.me.id : 0;
    box.innerHTML = (d.messages || []).length ? d.messages.map((m) => `<div style="display:flex;justify-content:${m.user_id === me ? 'flex-start' : 'flex-end'};margin:6px 0">
      <div style="max-width:80%;background:${m.user_id === me ? 'var(--brand)' : 'var(--surface-3)'};color:${m.user_id === me ? 'var(--brand-ink)' : 'var(--text)'};padding:9px 12px;border-radius:14px;font-size:13.5px">
        <div style="font-size:11px;opacity:.75;margin-bottom:3px">${esc(m.role === 'courier' ? 'السائق' : m.role === 'admin' ? 'الإدارة' : 'العميل')}</div>${esc(m.text)}</div></div>`).join('')
      : `<div class="small muted" style="text-align:center;margin-top:20px">${d.closed ? 'الشات اتقفل بعد التسليم' : 'مفيش رسايل لسه — ابدأ الكلام'}</div>`;
    box.scrollTop = box.scrollHeight;
  } catch (e) {}
}
async function sendOrderChat() {
  const inp = document.getElementById('chat-in');
  const text = (inp && inp.value || '').trim();
  if (!text || !CHAT_ORDER) return;
  inp.value = '';
  try { await api('/api/orders/' + CHAT_ORDER + '/chat', { method: 'POST', body: { text } }); await loadOrderChat(); } catch (e) { toast(e.message); }
}

/* ---------- data / maps ---------- */
let MAP = null, POLL = null;
async function ensureData(r) {
  const k = () => r.split('/')[2];
  if (r === '#/home' && S.me && !S.daily) { api('/api/daily').then((d) => { S.daily = d; render(); }).catch(() => {}); }
  if (r.startsWith('#/shop/')) { const id = k(); if (S.shopKey !== id) { S.shopKey = id; S.shopQ = ''; S.shopSort = 'default'; S.shopCat = 'الكل'; } if (!S.data['shop:' + id]) { S.data['shop:' + id] = await api('/api/shops/' + id); render(); } return; }
  if (r === '#/cart') {
    const shopId = Object.keys(S.cart)[0];
    if (shopId && !S.data['shop:' + shopId]) { S.data['shop:' + shopId] = await api('/api/shops/' + shopId); render(); }
    if (!S.data['last']) { try { S.data['last'] = (await api('/api/reorder')).order; render(); } catch (e) { S.data['last'] = null; } }
    return;
  }
  if (r === '#/orders') {
    const prev = S.data['requests']?.requests || [];
    const [ord, reqs] = await Promise.all([api('/api/orders'), api('/api/requests')]);
    const changed = JSON.stringify(reqs) !== JSON.stringify(S.data['requests']);
    S.data['orders'] = ord;
    S.data['requests'] = reqs;
    const newly = reqs.requests.find((x) => x.status === 'quoted' && !prev.some((p) => p.id === x.id && p.status === 'quoted'));
    if (newly && prev.length) { toast('عرض سعر جديد: ' + money(newly.price), 4000); notify('وصلي · عرض سعر', 'المحل حدد ' + money(newly.price) + ' لطلبك'); }
    const no = reqs.requests.find((x) => x.status === 'rejected' && !prev.some((p) => p.id === x.id && p.status === 'rejected'));
    if (no && prev.length) { toast('الطلب مش متاح: ' + no.text.slice(0, 28), 4500); notify('وصلي', 'الطلب مش متاح دلوقتي'); }
    if (changed || !S.data['ordersReady']) { S.data['ordersReady'] = true; render(); }
    return;
  }
  if (r.startsWith('#/order/')) {
    const id = k();
    const prev = S.data['order:' + id]?.order;
    const next = await api('/api/orders/' + id);
    S.data['order:' + id] = next;
    const cur = next.order;
    if (prev && prev.status === cur.status && prev.courier_id === cur.courier_id) {
      const moved = cur.courier && prev.courier && (prev.courier.lat !== cur.courier.lat || prev.courier.lng !== cur.courier.lng);
      if (moved) updateTrack(cur); else updateFresh(cur);
      return;
    }
    if (prev && prev.status !== cur.status && ['accepted', 'picked', 'on_way', 'delivered'].includes(cur.status)) {
      const t = { accepted: 'المحل بدأ يجهّز طلبك', picked: 'المندوب استلم طلبك', on_way: 'المندوب في الطريق إليك', delivered: 'طلبك وصل' }[cur.status];
      notify('وصلي · ' + cur.shop_name, t); toast(t, 3000);
    }
    render(); return;
  }
  if (r.startsWith('#/toktok/')) {
    const id = k();
    const prev = S.data['trip:' + id]?.trip;
    const next = await api('/api/toktok/' + id);
    S.data['trip:' + id] = next;
    if (prev && prev.status === next.trip.status && prev.driver?.lat === next.trip.driver?.lat) return;
    render(); return;
  }
  if (r === '#/owner/menu') {
    if (!S.data['menu']) { try { S.data['menu'] = await api('/api/owner/menu'); render(); } catch (e) {} }
    return;
  }
  if (r === '#/owner' || r === '#/owner/req') {
    const prev = JSON.stringify(S.data['owner'] || {});
    S.data['owner'] = await api('/api/owner/summary');
    if (JSON.stringify(S.data['owner']) !== prev) render();
    return;
  }
  if (r === '#/courier' || r === '#/courier/mine') {
    const [pool, tasks] = await Promise.all([api('/api/courier/pool'), api('/api/courier/tasks')]);
    const prev = JSON.stringify([S.data['pool'], S.data['tasks']]);
    S.data['pool'] = pool; S.data['tasks'] = tasks;
    if (JSON.stringify([pool, tasks]) !== prev) render();
    return;
  }
  if (r === '#/coins') { if (!S.data['coins']) { S.data['coins'] = await api('/api/coins'); render(); } return; }
  if (r === '#/wallet') { if (!S.data['wallet']) { S.data['wallet'] = await api('/api/wallet'); render(); } return; }
  if (r === '#/account') { if (!S.data['my-stories']) { try { S.data['my-stories'] = await api('/api/stories/mine'); render(); } catch (e) {} } return; }
  if (r === '#/leaderboard') { if (!S.data['board']) { S.data['board'] = await api('/api/leaderboard'); render(); } return; }
  if (r === '#/games') { if (!S.data['games']) { S.data['games'] = { today: await api('/api/games/today'), board: await api('/api/leaderboard') }; render(); } return; }
  if (r === '#/home') {
    if (!S.data['stories']) { try { S.data['stories'] = await api('/api/stories'); render(); } catch (e) {} }
    if (!S.data['orders']) S.data['orders'] = await api('/api/orders');
    if (!S.data['last']) { try { S.data['last'] = (await api('/api/reorder')).order; } catch (e) { S.data['last'] = null; } }
    if (!S.data['homeReady']) { S.data['homeReady'] = true; render(); }
    return;
  }
}
let MK = {}, LAYER = null;
function drawMap(el, pts, zoom = 14) {
  if (!window.L || !el) return;
  if (MAP && (!document.body.contains(MAP.getContainer()) || MAP.getContainer() !== el)) { MAP.remove(); MAP = null; }
  if (!MAP) {
    MAP = L.map(el, { zoomControl: false, attributionControl: false }).setView([30.2836, 31.2036], zoom);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(MAP);
    LAYER = L.layerGroup().addTo(MAP);
    MAP._fitted = false;
  }
  LAYER.clearLayers(); MK = {};
  if (pts.length > 1) L.polyline(pts.map((p) => [p.lat, p.lng]), { color: '#14553C', weight: 4, opacity: 0.7, dashArray: '6 8' }).addTo(LAYER);
  pts.forEach((p) => {
    const mk = L.circleMarker([p.lat, p.lng], { radius: p.r || 9, color: p.color || '#14553C', weight: 3, fillColor: p.color || '#14553C', fillOpacity: 0.95 }).addTo(LAYER);
    if (p.label) mk.bindTooltip(p.label, { direction: 'top' });
    if (p.key) MK[p.key] = mk;
  });
  if (pts.length > 1 && !MAP._fitted) {
    try { MAP.fitBounds(L.latLngBounds(pts.map((p) => [p.lat, p.lng])).pad(0.35)); MAP._fitted = true; } catch (e) {}
  }
  setTimeout(() => MAP && MAP.invalidateSize(), 120);
}
function freshText(o) {
  if (!o.courier || !o.courier.loc_at) return 'الموقع غير متاح دلوقتي';
  const age = Math.max(0, Math.round(((o.server_now || Date.now()) - o.courier.loc_at) / 1000));
  if (age <= 15) return 'موقع المندوب مباشر · آخر تحديث قبل ' + num(age) + ' ث';
  if (age <= 45) return 'آخر تحديث للموقع قبل ' + num(age) + ' ث';
  return 'الموقع غير متاح · آخر إشارة قبل ' + num(Math.max(1, Math.round(age / 60))) + ' دقيقة';
}
function updateFresh(o) { const el = $('#loc-fresh'); if (el) el.textContent = freshText(o); }
function updateTrack(o) {
  if (!MAP || !document.body.contains(MAP.getContainer()) || !MK.courier || !o.courier || !o.courier.lat) { render(); return; }
  MK.courier.setLatLng([o.courier.lat, o.courier.lng]);
  const b = $('#eta-badge');
  if (b && o.eta) b.textContent = 'هيوصل بعد ' + num(o.eta) + ' دقيقة';
  updateFresh(o);
}
function afterRender(r) {
  clearInterval(POLL);
  if (r === '#/owner/menu') bindMenuFile();
  if (r === '#/posts' && !S.feed && !S.feedLoading) loadFeed();
  const ph = $('#ac-photo');
  if (ph) ph.onchange = () => {
    const file = ph.files && ph.files[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = async () => {
      const max = 500;
      let w = img.width, h = img.height;
      if (w > max || h > max) { const k = Math.min(max / w, max / h); w = Math.round(w * k); h = Math.round(h * k); }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      const data = c.toDataURL('image/jpeg', 0.8);
      URL.revokeObjectURL(url);
      try { S.me = (await api('/api/me/photo', { method: 'POST', body: { img: data } })).user; render(); toast('اتحفظت صورتك'); }
      catch (e) { toast(e.message); }
    };
    img.src = url;
  };
  const sq = $('#sq');
  if (sq) {
    sq.oninput = () => {
      S.shopQ = sq.value;
      const d = S.data['shop:' + S.shopKey];
      const box = $('#sitems');
      if (d && box) box.innerHTML = shopItemsHTML(d.shop, d.items);
    };
  }
  document.querySelectorAll('[data-cat]').forEach((b) => {
    b.onclick = () => {
      S.shopCat = b.dataset.cat;
      const d = S.data['shop:' + S.shopKey];
      const box = $('#sitems');
      if (d && box) box.innerHTML = shopItemsHTML(d.shop, d.items);
      document.querySelectorAll('[data-cat]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  document.querySelectorAll('[data-sort]').forEach((b) => {
    b.onclick = () => {
      S.shopSort = b.dataset.sort;
      const d = S.data['shop:' + S.shopKey];
      const box = $('#sitems');
      if (d && box) box.innerHTML = shopItemsHTML(d.shop, d.items);
      document.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('on', x === b));
    };
  });
  const ar = $('#c-area');
  if (ar) ar.onchange = () => { S.area = ar.value; store.set('wasly_area', S.area); render(); };
  const ca = $('#c-addr');
  if (ca) ca.oninput = () => { S.addrDraft = ca.value; };
  const q = $('#q');
  if (q) q.oninput = async () => {
    const v = q.value.trim();
    const box = $('#qres');
    if (v.length < 2) { box.innerHTML = ''; return; }
    const res = await api('/api/search?q=' + encodeURIComponent(v));
    box.innerHTML = `<div class="searchres card"><h4 style="margin:0 0 6px">نتايج «${esc(v)}»</h4>
      ${res.items.map((i) => `<div class="it" data-go="#/shop/${i.shop_id}"><span>${esc(i.name)}</span><span class="muted small">${esc(i.shop_name)} · ${money(i.price)}</span></div>`).join('')}
      ${res.shops.map((s) => `<div class="it" data-go="#/shop/${s.id}"><span>${esc(s.name)}</span><span class="muted small">محل</span></div>`).join('')}
      ${!res.items.length && !res.shops.length ? '<div class="small muted">مفيش حاجة بالاسم ده</div>' : ''}</div>`;
  };
  if (r.startsWith('#/order/')) {
    const o = S.data['order:' + r.split('/')[2]]?.order;
    if (o && !['delivered', 'cancelled'].includes(o.status)) {
      const pts = [{ lat: 30.2836, lng: 31.2036, color: '#E1A23C', label: o.shop_name }];
      if (o.courier?.lat) pts.push({ lat: o.courier.lat, lng: o.courier.lng, color: '#14553C', key: 'courier', label: o.courier.name });
      pts.push({ lat: (o.dest?.lat || 30.2850), lng: (o.dest?.lng || 31.2050), color: '#14553C', r: 7, label: 'عنوانك' });
      drawMap($('#map'), pts);
    }
    POLL = setInterval(() => { if (S.route.startsWith('#/order/')) ensureData(S.route); }, 3000);
  }
  if (r.startsWith('#/owner')) POLL = setInterval(() => { if (S.route.startsWith('#/owner')) ensureData(S.route).catch(() => {}); }, 8000);
  if (r.startsWith('#/courier')) { POLL = setInterval(() => { if (S.route.startsWith('#/courier')) ensureData(S.route).catch(() => {}); }, 8000); startCourierGps(); }
  if (r === '#/orders') POLL = setInterval(() => { if (S.route === '#/orders') ensureData('#/orders').catch(() => {}); }, 10000);
  if (r === '#/toktok') drawMap($('#map'), [{ lat: 30.2836, lng: 31.2036, color: '#14553C', r: 11, label: 'إنت' }], 15);
  if (r.startsWith('#/toktok/')) {
    const t = S.data['trip:' + r.split('/')[2]]?.trip;
    if (t && !['completed', 'cancelled'].includes(t.status)) {
      const pts = [{ lat: 30.2836, lng: 31.2036, color: '#14553C', r: 11, label: 'إنت' }];
      if (t.driver?.lat) pts.push({ lat: t.driver.lat, lng: t.driver.lng, color: '#E1A23C', r: 10, label: t.driver.name });
      drawMap($('#map'), pts);
    }
    POLL = setInterval(() => { if (S.route.startsWith('#/toktok/')) ensureData(S.route); }, 6000);
  }
  ensureData(r).catch(() => {});
}
/* ---------- stories (24 ساعة) ---------- */
const STORY_BGS = ['linear-gradient(160deg,#2b1b00,#000)', 'linear-gradient(160deg,#00342a,#000)', 'linear-gradient(160deg,#2a0033,#000)', 'linear-gradient(160deg,#001b3a,#000)', 'linear-gradient(160deg,#3a1c00,#000)'];
function storyStrip() {
  const d = S.data['stories'];
  if (!d) return '';
  const groups = d.groups || [];
  const mineG = groups.find((g) => S.me && g.user.id === S.me.id);
  return `<div style="display:flex;gap:12px;overflow-x:auto;padding:12px 18px 2px;scrollbar-width:none">
    <button data-act="${mineG ? 'story-open' : 'story-compose'}" ${mineG ? `data-u="${S.me.id}"` : ''} style="border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;gap:6px;width:70px;flex:none">
      <span style="position:relative;width:62px;height:62px;border-radius:50%;padding:2.5px;display:block;background:${mineG ? (mineG.unseen ? 'linear-gradient(135deg,var(--accent),#8a6510)' : 'var(--line)') : 'transparent'};border:${mineG ? '0' : '1.5px dashed var(--line)'}">
        <span style="display:block;width:100%;height:100%;border-radius:50%;padding:2px;background:var(--bg);display:grid;place-items:center;color:var(--muted)">${mineG ? avatarHTML(S.me, '') : icon('plus', 20)}</span>
        ${mineG ? '' : `<span style="position:absolute;right:-2px;bottom:-2px;width:22px;height:22px;border-radius:50%;background:var(--accent);color:var(--accent-ink);display:grid;place-items:center;border:2px solid var(--bg)">${icon('plus', 12)}</span>`}
      </span>
    </button>
    ${groups.filter((g) => !S.me || g.user.id !== S.me.id).map((g) => `<button data-act="story-open" data-u="${g.user.id}" style="border:0;background:none;padding:0;display:flex;flex-direction:column;align-items:center;gap:6px;width:70px;flex:none">
      <span style="width:62px;height:62px;border-radius:50%;padding:2.5px;display:block;background:${g.unseen ? 'linear-gradient(135deg,var(--accent),#8a6510)' : 'var(--line)'}">
        <span style="display:block;width:100%;height:100%;border-radius:50%;padding:2px;background:var(--bg)">${avatarHTML(g.user, '')}</span>
      </span>
      <span class="tiny" style="max-width:66px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:${g.unseen ? 'var(--text)' : 'var(--muted)'}">${esc((g.user.name || 'مستخدم').split(' ')[0])}</span>
    </button>`).join('')}
  </div>`;
}
function myStoriesHTML() {
  const d = S.data['my-stories'];
  if (!d) return '<div class="skeleton" style="height:46px;border-radius:12px"></div>';
  if (!d.stories.length) return `<div class="tiny muted">لسه مفيش ستوري — اضغط «ضيف ستوري» ويظهر للناس ٢٤ ساعة وبعدها يختفي لوحده.</div>`;
  return d.stories.map((st) => `<div class="row small" style="padding:9px 0;border-bottom:1px solid var(--line)">
    <div style="min-width:0"><div>${st.kind === 'photo' ? 'صورة' : 'نص'}${st.text ? ' · ' + esc(st.text.slice(0, 30)) : ''}</div>
      <div class="tiny muted">${timeAgo(st.created_at)} · ${st.views ? num(st.views) + ' شاهدوه' : 'لسه محدش شافه'} · ${leftText(st.left_ms)}</div></div>
    <button class="pill" data-act="story-del" data-id="${st.id}" style="color:#e06c5a">${icon('close', 13)} حذف</button>
  </div>`).join('');
}
let SV = null, SVT = null;
function openStories(uid) {
  const d = S.data['stories'];
  if (!d || !d.groups || !d.groups.length) return toast('مفيش ستوريهات دلوقتي');
  let gi = d.groups.findIndex((g) => g.user.id === Number(uid));
  if (gi < 0) gi = 0;
  SV = { gi, si: 0 };
  drawStory();
}
function drawStory() {
  const d = S.data['stories'];
  const g = d && d.groups[SV.gi];
  if (!g) return closeStories();
  if (SV.si >= g.items.length) return storyNext(1);
  const it = g.items[SV.si];
  document.getElementById('story-view')?.remove();
  const w = document.createElement('div');
  w.id = 'story-view';
  w.style.cssText = 'position:fixed;inset:0;z-index:250;background:#000;display:flex;flex-direction:column';
  const bars = g.items.map((x, i) => `<span style="flex:1;height:3px;border-radius:3px;background:rgba(255,255,255,.25);overflow:hidden"><i style="display:block;height:100%;width:${i < SV.si ? '100%' : '0'};background:#fff;border-radius:3px"></i></span>`).join('');
  const bgi = Math.max(0, 'abcde'.indexOf(it.bg || 'a'));
  const media = it.kind === 'photo' && it.media
    ? `<img src="${it.media}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`
    : `<div style="position:absolute;inset:0;background:${STORY_BGS[bgi] || STORY_BGS[0]}"></div>`;
  w.innerHTML = `<div style="position:relative;flex:1;overflow:hidden">
      ${media}
      <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.55),rgba(0,0,0,.08) 34%,rgba(0,0,0,.6))"></div>
      <div style="position:absolute;top:12px;left:12px;right:12px;display:flex;gap:5px">${bars}</div>
      <div style="position:absolute;top:26px;left:12px;right:12px;display:flex;align-items:center;gap:10px;color:#fff">
        ${avatarHTML(g.user, '')}
        <div style="flex:1;min-width:0"><div style="font-weight:700;font-size:14px">${esc(g.user.name || 'مستخدم')}</div><div style="font-size:11px;opacity:.75">${timeAgo(it.created_at)}</div></div>
        <button id="story-x" style="border:0;background:rgba(0,0,0,.4);color:#fff;width:34px;height:34px;border-radius:50%;display:grid;place-items:center">${icon('close', 16)}</button>
      </div>
      ${it.text ? `<div style="position:absolute;left:26px;right:26px;top:50%;transform:translateY(-50%);color:#fff;text-align:center;font-family:'Cairo';font-weight:700;font-size:23px;line-height:1.55;text-shadow:0 2px 14px rgba(0,0,0,.55)">${esc(it.text)}</div>` : ''}
      <button id="story-prev" style="position:absolute;left:0;top:76px;bottom:0;width:32%;background:transparent;border:0"></button>
      <button id="story-next" style="position:absolute;right:0;top:76px;bottom:0;width:68%;background:transparent;border:0"></button>
    </div>`;
  document.body.appendChild(w);
  $('#story-x').onclick = closeStories;
  $('#story-prev').onclick = () => storyNext(-1);
  $('#story-next').onclick = () => storyNext(1);
  if (!it.seen && !it.mine) { it.seen = true; api('/api/stories/' + it.id + '/view', { method: 'POST' }).catch(() => {}); }
  const bar = w.querySelectorAll('span > i')[SV.si];
  if (bar) requestAnimationFrame(() => { bar.style.transition = 'width 5s linear'; bar.style.width = '100%'; });
  clearTimeout(SVT);
  SVT = setTimeout(() => storyNext(1), 5000);
}
function storyNext(step) {
  clearTimeout(SVT);
  const d = S.data['stories'];
  if (!d || !SV) return closeStories();
  const g = d.groups[SV.gi];
  if (!g) return closeStories();
  let si = SV.si + step;
  if (si < 0) {
    if (SV.gi === 0) { SV.si = 0; return drawStory(); }
    SV.gi--; SV.si = d.groups[SV.gi].items.length - 1; return drawStory();
  }
  if (si >= g.items.length) {
    if (SV.gi + 1 >= d.groups.length) return closeStories();
    SV.gi++; SV.si = 0; return drawStory();
  }
  SV.si = si; drawStory();
}
function closeStories() {
  clearTimeout(SVT);
  document.getElementById('story-view')?.remove();
  SV = null;
  if (S.route === '#/home' || S.route === '#/account') render();
}
function openStorySheet() {
  document.getElementById('story-sheet')?.remove();
  S.storyKind = S.storyKind || 'text';
  S.storyPhoto = S.storyPhoto || '';
  const w = document.createElement('div');
  w.id = 'story-sheet';
  w.className = 'sheet-wrap';
  w.innerHTML = `<div class="sheet" style="max-height:88vh;overflow:auto">
    <div class="row" style="margin-bottom:10px"><h4 style="margin:0">${icon('plus', 17)} ستوري جديد</h4>
      <button class="icon-btn" data-act="story-close">${icon('close', 16)}</button></div>
    <div id="st-body">${storySheetBody()}</div></div>`;
  document.body.appendChild(w);
  w.addEventListener('click', (e) => { if (e.target === w) w.remove(); });
  bindStoryFile();
}
function storySheetBody() {
  const k = S.storyKind || 'text';
  return `<div class="seg" style="margin:0 0 12px">
    <button class="${k === 'text' ? 'on' : ''}" data-act="story-kind" data-k="text">${icon('feed', 15)} نص</button>
    <button class="${k === 'photo' ? 'on' : ''}" data-act="story-kind" data-k="photo">${icon('camera', 15)} صورة</button>
  </div>
  ${k === 'photo'
    ? `<label class="upload" style="width:100%;justify-content:center">${icon('camera', 17)}<span>${S.storyPhoto ? 'غيّر الصورة' : 'اختار صورة'}</span><input type="file" accept="image/*" id="st-file" hidden></label>
       ${S.storyPhoto ? `<img src="${S.storyPhoto}" style="width:100%;border-radius:16px;margin-top:10px;max-height:250px;object-fit:cover">` : ''}
       <div class="field" style="margin-top:12px"><label>كلام على الصورة (اختياري)</label><input class="input" id="st-text" maxlength="140" placeholder="اكتب حاجة قصيرة"></div>`
    : `<div class="field"><label>اكتب ستوريك</label><textarea class="input" id="st-text" rows="3" maxlength="140" placeholder="حاجة تحصل النهاردة…"></textarea></div>
       <div class="row" style="gap:8px;margin-top:4px">${STORY_BGS.map((bg, i) => `<button data-act="story-bg" data-b="${'abcde'[i]}" style="width:38px;height:38px;border-radius:12px;border:2px solid ${(S.storyBg || 'a') === 'abcde'[i] ? 'var(--accent)' : 'transparent'};background:${bg}"></button>`).join('')}</div>`}
  <button class="btn btn-primary" style="width:100%;margin-top:14px" data-act="story-post">${icon('share', 16)} انشر الستوري</button>
  <div class="tiny muted" style="margin-top:8px;text-align:center">بيختفي لوحده بعد ٢٤ ساعة.</div>`;
}
function bindStoryFile() {
  const f = document.getElementById('st-file');
  if (!f) return;
  f.onchange = () => {
    const file = f.files && f.files[0];
    if (!file) return;
    const rd = new FileReader();
    rd.onload = () => { S.storyPhoto = String(rd.result || ''); const b = document.getElementById('st-body'); if (b) { b.innerHTML = storySheetBody(); bindStoryFile(); } };
    rd.readAsDataURL(file);
  };
}
async function postStory() {
  const k = S.storyKind || 'text';
  const el = document.getElementById('st-text');
  const text = el ? el.value.trim() : '';
  if (k === 'photo' && !S.storyPhoto) return toast('اختار صورة الأول');
  if (k === 'text' && !text) return toast('اكتب حاجة في الستوري');
  const body = k === 'photo' ? { kind: 'photo', media: S.storyPhoto, text } : { kind: 'text', text, bg: S.storyBg || 'a' };
  await api('/api/stories', { method: 'POST', body });
  document.getElementById('story-sheet')?.remove();
  S.storyPhoto = ''; S.storyBg = 'a';
  S.data['stories'] = await api('/api/stories');
  S.data['my-stories'] = null;
  render();
  toast('نزل الستوري — هيفضل ٢٤ ساعة');
}
async function deleteStory(id) {
  if (!confirm('تحذف الستوري ده؟')) return;
  await api('/api/stories/' + id + '/delete', { method: 'POST' });
  S.data['my-stories'] = null;
  S.data['stories'] = await api('/api/stories');
  render();
  toast('اتحذف');
}

boot();
