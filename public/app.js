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
const thumbStyle = (seed, hue) => {
  const h = hue ?? (String(seed).split('').reduce((a, c) => a + c.charCodeAt(0), 0) % 360);
  return `background:linear-gradient(140deg,hsl(${h} 42% 42%),hsl(${(h + 26) % 360} 46% 28%))`;
};

/* ---------- theme ---------- */
function applyTheme() {
  const saved = localStorage.getItem('wasly_theme') || 'auto';
  const dark = saved === 'dark' || (saved === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = dark ? '#0C1110' : '#14553C';
  return saved;
}
applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((localStorage.getItem('wasly_theme') || 'auto') === 'auto') applyTheme(); });
function setTheme(t) { localStorage.setItem('wasly_theme', t); applyTheme(); render(); }
function cycleTheme() {
  const cur = localStorage.getItem('wasly_theme') || 'auto';
  setTheme(cur === 'light' ? 'dark' : cur === 'dark' ? 'auto' : 'light');
  toast(cur === 'light' ? 'الوضع الليلي (حبر)' : cur === 'dark' ? 'تلقائي — يتبع الموبايل' : 'الوضع النهاري (ندى)');
}
const themeIcon = () => icon((localStorage.getItem('wasly_theme') || 'auto') === 'light' ? 'sun' : (localStorage.getItem('wasly_theme') || 'auto') === 'dark' ? 'moon' : 'auto', 19);

/* ---------- state ---------- */
const S = { me: null, catalog: null, cart: JSON.parse(localStorage.getItem('wasly_cart') || '{}'), route: '#/home', data: {}, quote: null, fees: { delivery: 10, service: 2 } };
const saveCart = () => localStorage.setItem('wasly_cart', JSON.stringify(S.cart));
const cartCount = () => Object.values(S.cart).reduce((a, arr) => a + arr.reduce((x, y) => x + y.qty, 0), 0);

async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', ...opts, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || 'حصل خطأ'), { status: r.status });
  return data;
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
  const items = [['#/home', 'home', 'الرئيسية'], ['#/toktok', 'tuktuk', 'توكتوك'], ['#/games', 'game', 'ألعاب'], ['#/orders', 'orders', 'طلباتي'], ['#/coins', 'coins', 'كوينزي'], ['#/account', 'user', 'حسابي']];
  const active = (r) => r === route || (r === '#/orders' && route.startsWith('#/order')) || (r === '#/toktok' && route.startsWith('#/toktok'));
  return `<nav class="nav">${items.map(([r, ic, label]) => `<button data-go="${r}" class="${active(r) ? 'on' : ''}">${icon(ic, 21)}<span>${label}</span></button>`).join('')}</nav>`;
}
function shopName(id) { const s = (S.catalog?.shops || []).find((x) => String(x.id) === String(id)); return s ? s.name : 'السلة'; }
function cartBar() {
  const n = cartCount();
  if (!n) return '';
  const shopId = Object.keys(S.cart)[0];
  const total = (S.cart[shopId] || []).reduce((a, i) => a + i.price * i.qty, 0);
  return `<div class="cartbar" data-go="#/cart"><div class="l">${icon('bag', 19)}<span class="cnt">${num(n)}</span><span>${esc(shopName(shopId))}</span></div><div class="r">${money(total)} ${icon('chev', 15)}</div></div>`;
}
function go(hash) { if (location.hash === hash) render(); else location.hash = hash; }
addEventListener('hashchange', () => { S.route = location.hash || '#/home'; render(); });

async function boot() {
  S.route = location.hash || '#/home';
  try { S.me = (await api('/api/me')).user; } catch (e) { S.me = null; }
  try { S.setup = await api('/api/setup/state'); } catch (e) { S.setup = { needs_admin: false }; }
  if (S.me) { try { S.catalog = await api('/api/catalog'); } catch (e) {} }
  try { S.fees = await api('/api/fees'); } catch (e) {}
  render();
}
function render() {
  const r = S.route;
  let html = '';
  if (!S.me) html = (S.setup && S.setup.needs_admin) ? viewSetup() : viewAuth();
  else if (r.startsWith('#/shop/')) html = viewShop(r.split('/')[2]);
  else if (r.startsWith('#/section/')) html = viewSection(r.split('/')[2]);
  else if (r === '#/sections') html = viewSections();
  else if (r === '#/cart') html = viewCart();
  else if (r.startsWith('#/order/')) html = viewOrder(r.split('/')[2]);
  else if (r === '#/orders') html = viewOrders();
  else if (r === '#/toktok') html = viewToktok();
  else if (r.startsWith('#/toktok/')) html = viewTrip(r.split('/')[2]);
  else if (r === '#/coins') html = viewCoins();
  else if (r === '#/leaderboard') html = viewLeaderboard();
  else if (r === '#/games') html = viewGames();
  else if (r === '#/account') html = viewAccount();
  else html = viewHome();
  const hideBar = r === '#/cart' || r.startsWith('#/order/') || r.startsWith('#/toktok/');
  const appEl = $('#app');
  appEl.innerHTML = html + (S.me ? nav(r) : '') + (S.me && !hideBar ? cartBar() : '');
  appEl.classList.toggle('has-cart', !!(S.me && !hideBar && cartCount()));
  appEl.classList.toggle('vfull', r === '#/coins' || r === '#/leaderboard');
  afterRender(r);
}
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
  return `<div style="padding:38px 22px">
    <div style="width:64px;height:64px;border-radius:20px;background:var(--brand);color:var(--brand-ink);display:grid;place-items:center;font-weight:700;font-size:26px;margin-bottom:18px">و</div>
    <h1 style="margin:0 0 6px;font-size:26px">وصلي</h1>
    <p class="muted" style="margin:0 0 26px;font-size:14px">كل حاجة في قها توصلك لحد الباب.</p>
    <div class="card" style="margin:0">
      <div class="seg" style="margin:0 0 16px" id="authtabs">
        <button class="on" data-act="authtab" data-tab="login">دخول</button>
        <button data-act="authtab" data-tab="signup">حساب جديد</button>
      </div>
      <div class="field"><label>رقم الموبايل</label><input class="input" id="a-phone" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
      <div class="field"><label>الباسورد</label><input class="input" id="a-pass" type="password" placeholder="6 حروف على الأقل"></div>
      <div class="field hide" id="a-name-wrap"><label>اسمك</label><input class="input" id="a-name" placeholder="الاسم"></div>
      <button class="btn btn-primary" data-act="auth">دخول</button>
    </div>
  </div>`;
}

/* ---------- home ---------- */
const greeting = () => (new Date().getHours() < 12 ? 'صباح الخير' : 'مساء الخير');
function shopCard(s) {
  const sec = (S.catalog?.sections || []).find((x) => x.id === s.section_id);
  return `<div class="shop" data-go="#/shop/${s.id}">
    <div class="thumb"><img src="${s.img || '/img/cover-' + (sec?.icon || 'market') + '.jpg'}" alt="${esc(s.name)}" loading="lazy"></div>
    <div class="body">
      <div class="nm">${esc(s.name)} ${s.badge && s.open ? `<span class="badge">${esc(s.badge)}</span>` : ''}</div>
      <div class="meta" style="margin-top:5px">
        <span style="display:flex;align-items:center;gap:3px;color:var(--accent)">${icon('star', 13)}<b style="color:var(--text)">${num(s.rating)}</b></span>
        <span>${num(s.minutes)} د</span><span>${money(S.fees.delivery)} توصيل</span><span>${num(s.distance_km)} كم</span>
        ${s.open ? '' : '<span class="badge closed">مقفول</span>'}
      </div>
    </div>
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
      <div><div style="font-weight:600">اطلب تاني بضغطة</div><div class="small muted" style="margin-top:2px">${esc(last.shop_name)} · ${num(last.items.reduce((a, b) => a + b.qty, 0))} صنف · ${money(last.total)}</div></div>
    </div>${icon('chev', 16)}</div></div>`;
}
function viewHome() {
  const c = S.catalog || { sections: [], shops: [] };
  const near = [...c.shops].sort((a, b) => a.distance_km - b.distance_km).slice(0, 3);
  const open = c.shops.filter((s) => s.open).slice(3, 6);
  return `
  <div class="topbar">
    <div class="who"><div class="hello">${greeting()} يا ${esc((S.me?.name || '').split(' ')[0])}</div>
      <div class="addr">${icon('pin', 16)}<span>التوصيل إلى البيت · ${esc(S.me?.address || 'قها، القليوبية')}</span>${icon('chev', 14)}</div></div>
    <button class="icon-btn" data-theme-toggle>${themeIcon()}</button>
    <div class="avatar" data-go="#/account">${esc((S.me?.name || 'و')[0])}</div>
  </div>
  <div class="search">
    <span class="muted">${icon('search', 19)}</span>
    <input id="q" placeholder="دوّر بالعامية: فول، لحمة، دوا…">
    <span class="sep"></span>
    <button class="mini" data-act="voice">${icon('mic', 19)}</button>
  </div>
  <div id="qres"></div>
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
  <div class="sec-title"><h3>الأقسام</h3><a data-go="#/sections">كل الأقسام ${icon('chev', 13)}</a></div>
  <div class="grid">
    ${c.sections.slice(0, 8).map((s) => `<div class="tile" data-go="#/section/${s.id}">
      <div class="ico">${icon(ICON_OF[s.icon] || 'market', 22)}</div><span>${esc(s.name.replace('قسم ', ''))}</span><span class="n">${num(s.count)} محل</span></div>`).join('')}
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
    <div class="who"><div class="addr" style="font-size:17px">كل الأقسام</div><div class="hello">${num(c.sections.length)} قسم · ${num((S.catalog?.shops || []).length)} محل</div></div></div>
    ${c.sections.map((s) => `<div class="shop" data-go="#/section/${s.id}">
      <div class="thumb"><img src="/img/cover-${s.icon}.jpg" alt="${esc(s.name)}" loading="lazy"></div>
      <div class="body"><div class="nm">${esc(s.name)}</div><div class="meta" style="margin-top:5px"><span>${num(s.count)} محل</span></div></div>${icon('chev', 18)}
    </div>`).join('')}<div style="height:10px"></div>`;
}
function viewSection(id) {
  const sec = (S.catalog?.sections || []).find((s) => String(s.id) === String(id));
  if (!sec) return `<div class="empty"><div class="big">القسم مش موجود</div></div>`;
  return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">${esc(sec.name)}</div><div class="hello">${num(sec.count)} محل</div></div></div>
    ${sec.shops.length ? sec.shops.map(shopCard).join('') : `<div class="empty"><div class="big">القسم ده فاضي</div><div class="small">المحلات هتتضاف قريب</div></div>`}
    <div style="height:10px"></div>`;
}

/* ---------- shop ---------- */
function viewShop(id) {
  const d = S.data['shop:' + id];
  if (!d) return `<div style="padding:16px 18px">${'<div class="skeleton"></div>'.repeat(4)}</div>`;
  const { shop, items } = d;
  const sec = (S.catalog?.sections || []).find((x) => x.id === shop.section_id);
  return `
  <div class="topbar"><button class="icon-btn" data-go="#/section/${shop.section_id}">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">${esc(shop.name)}</div>
      <div class="hello">${num(shop.minutes)} دقيقة · توصيل ${money(S.fees.delivery)} · ${num(shop.rating)} ★</div></div>
    <button class="icon-btn" data-theme-toggle>${themeIcon()}</button>
  </div>
  <div class="cover">
    <img src="${shop.img || '/img/cover-' + (sec?.icon || 'market') + '.jpg'}" alt="${esc(shop.name)}">
    <div class="ov">
      <div class="n">${esc(shop.name)}</div>
      <div class="m"><span>${shop.open ? 'مفتوح دلوقتي' : 'مقفول دلوقتي'}</span><span>${num(shop.rating)} ★</span><span>${num(shop.minutes)} دقيقة</span><span>توصيل ${money(S.fees.delivery)}</span></div>
    </div>
  </div>
  <div class="card">
    <div class="row" style="margin-bottom:6px"><h4 style="margin:0">المنيو</h4><span class="tag">${num(items.length)} صنف</span></div>
    ${items.map((it) => `<button class="itemrow" data-act="open-item" data-shop="${shop.id}" data-item="${it.id}">
      <img class="it" src="${it.img || ''}" alt="${esc(it.name)}" loading="lazy">
      <div style="flex:1"><div class="nm">${esc(it.name)}</div><div class="pr">${money(it.price)}</div></div>
      <div class="plus">${icon('plus', 17)}</div>
    </button>`).join('')}
  </div>
  <div style="height:8px"></div>`;
}

/* ---------- item sheet ---------- */
function openItem(shopId, itemId) {
  const d = S.data['shop:' + shopId];
  const it = d?.items.find((x) => String(x.id) === String(itemId));
  if (!it) return;
  let opts = {};
  try { opts = JSON.parse(it.options || '{}'); } catch (e) {}
  const st = { qty: 1, size: (opts.sizes || [])[0]?.name || '', addons: [] };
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
    if (e.target.id === 'addbtn') { addToCart(shopId, it, st, total()); wrap.remove(); }
    if (e.target === wrap) wrap.remove();
  });
}
function addToCart(shopId, item, st, lineTotal) {
  const unit = lineTotal / st.qty;
  const sig = item.id + '|' + st.size + '|' + [...st.addons].sort().join(',');
  if (!S.cart[shopId]) S.cart[shopId] = [];
  if (Object.keys(S.cart).length > 1 || (Object.keys(S.cart)[0] && String(Object.keys(S.cart)[0]) !== String(shopId))) S.cart = { [shopId]: S.cart[shopId] || [] };
  const arr = S.cart[shopId];
  const found = arr.find((x) => x.sig === sig);
  if (found) found.qty += st.qty;
  else arr.push({ sig, id: item.id, img: item.img || '', name: item.name + (st.size ? ' · ' + st.size : '') + (st.addons.length ? ' + ' + st.addons.join(' + ') : ''), price: unit, qty: st.qty, size: st.size, addons: st.addons });
  saveCart();
  toast('اتضاف للسلة');
  render();
}

/* ---------- cart / checkout (one screen) ---------- */
function cartLines() {
  const shopId = Object.keys(S.cart)[0];
  const arr = shopId ? S.cart[shopId] : [];
  return { shopId, lines: arr, subtotal: arr.reduce((a, i) => a + i.price * i.qty, 0) };
}
function viewCart() {
  const { shopId, lines, subtotal } = cartLines();
  if (!shopId || !lines.length) return `<div class="topbar"><button class="icon-btn" data-go="#/home">${icon('back', 18)}</button><div class="who"><div class="addr" style="font-size:17px">السلة</div></div></div>
    <div class="empty"><div class="big">السلة فاضية</div><div class="small">اختار محل وابدأ تضيف</div><div style="margin-top:16px"><button class="btn btn-primary" data-go="#/home">اتفرج على المحلات</button></div></div>`;
  const delivery = S.fees.delivery, service = S.fees.service;
  const total = subtotal + delivery + service;
  const open = S.summaryOpen;
  return `
  <div class="topbar"><button class="icon-btn" data-go="#/shop/${shopId}">${icon('back', 18)}</button>
    <div class="who"><div class="addr" style="font-size:17px">السلة</div><div class="hello">${esc(shopName(shopId))}</div></div>
    <button class="menu-btn" data-act="cart-menu">⋮</button></div>
  <div class="card">
    <div class="sumline" data-act="toggle-summary">
      <div class="sumthumbs">${lines.slice(0, 3).map((l) => `<img src="${l.img || ''}" alt="">`).join('')}${lines.length > 3 ? `<span class="more">+${num(lines.length - 3)}</span>` : ''}</div>
      <div class="sumbody"><b>${num(lines.reduce((a, b) => a + b.qty, 0))} صنف</b> <span class="muted small">· ${esc(shopName(shopId))}</span></div>
      <div class="sumtot"><b>${money(subtotal)}</b>${icon(open ? 'chev' : 'back', 15)}</div>
    </div>
    ${open ? `<div class="line"></div>${lines.map((l) => `<div class="cartline">
      <img src="${l.img || ''}" alt="">
      <div class="b"><div class="n">${esc(l.name)}</div><div class="p">${money(l.price)} · الكمية ${num(l.qty)}</div></div>
      <b style="font-size:13px">${money(l.price * l.qty)}</b></div>`).join('')}` : ''}
  </div>
  <div class="card">
    <h4>التوصيل</h4>
    <div class="field"><label>العنوان</label><input class="input" id="c-addr" value="${esc(S.me?.address || '')}" placeholder="الشارع، العمارة، الدور، علامة مميزة"></div>
    <div class="row" style="background:var(--surface-2);border-radius:14px;padding:12px">
      <div><div style="font-weight:600;font-size:13.5px">${esc(S.me?.phone || '')}</div><div class="tiny muted">هنكلمك على الرقم ده</div></div>
      ${icon('phone', 18)}
    </div>
    <div class="row" style="margin-top:10px;background:var(--surface-2);border-radius:14px;padding:12px">
      <div><div style="font-weight:600;font-size:13.5px">الدفع كاش</div><div class="tiny muted">للمندوب عند التسليم</div></div>
      ${icon('bag', 18)}
    </div>
  </div>
  <div class="card">
    <div class="row small"><span class="muted">الأصناف</span><span>${money(subtotal)}</span></div>
    <div class="row small" style="margin-top:8px"><span class="muted">التوصيل</span><span>${money(delivery)}</span></div>
    <div class="row small" style="margin-top:8px"><span class="muted">خدمة التطبيق</span><span>${money(service)}</span></div>
    <div class="line"></div>
    <div class="row"><b>الإجمالي</b><b style="font-size:18px">${money(total)}</b></div>
  </div>
  <div style="margin:0 18px"><button class="btn btn-primary" data-act="place">أكد الأوردر · كاش ${money(total)}</button></div>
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
    <div class="who"><div class="addr" style="font-size:17px">${esc(o.shop_name)}</div><div class="hello">${esc(o.code)} · ${money(o.total)}</div></div>
    <button class="icon-btn" data-act="reload">${icon('clock', 18)}</button></div>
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
      <div><div style="font-weight:600">${esc(o.courier.name)}</div><div class="small muted" style="margin-top:2px">مندوب وصلي · ${num(o.courier.rating || 4.8)} ★ · ${num(o.courier.trips || 128)} توصيل</div></div>
    </div></div>
    <div class="row" style="margin-top:12px;gap:8px">
      <a class="btn btn-ghost btn-sm" style="flex:1" href="tel:${esc(o.courier.phone)}">${icon('phone', 16)} اتصل</a>
      <a class="btn btn-primary btn-sm" style="flex:1" href="${wa}" target="_blank" rel="noopener">${icon('chat', 16)} واتساب</a>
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
      <div class="b"><div class="n">${esc(i.name)}</div><div class="p">${money(i.price)} · الكمية ${num(i.qty)}</div></div>
      <b style="font-size:13px">${money(i.price * i.qty)}</b></div>`).join('')}
    <div class="line"></div>
    <div class="row small"><span class="muted">الأصناف</span><span>${money(o.subtotal)}</span></div>
    <div class="row small" style="margin-top:6px"><span class="muted">التوصيل</span><span>${money(o.delivery_fee)}</span></div>
    <div class="row small" style="margin-top:6px"><span class="muted">خدمة التطبيق</span><span>${money(o.service_fee ?? 2.5)}</span></div>
    <div class="line"></div>
    <div class="row"><b>الإجمالي</b><b style="font-size:17px">${money(o.total)}</b></div>
    <div class="row small" style="margin-top:8px"><span class="muted">الدفع</span><span>كاش</span></div>
    <div class="line"></div>
    <div class="small muted">${esc(o.address)}</div>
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
const GAMES = [{ id: 'wasalni', name: 'وصّلني', desc: 'اضغط على التوكتوك 8 مرات في 15 ثانية', icon: 'tuktuk' }, { id: 'kelma', name: 'كلمة وكيلو', desc: 'اختار المعنى الصح', icon: 'game' }, { id: 'khammen', name: 'خمّن الأوردر', desc: 'خمّن دقايق وصول الطلب', icon: 'clock' }];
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

/* ---------- account ---------- */
function viewAccount() {
  const t = localStorage.getItem('wasly_theme') || 'auto';
  return `<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">حسابي</div><div class="hello">${esc(S.me.phone)}</div></div>
    <div class="avatar" style="width:52px;height:52px;font-size:20px">${esc(S.me.name[0])}</div></div>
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
  <div class="card">
    <div class="row" style="padding:9px 0" data-go="#/coins"><span>${icon('coins', 17)} كوينزي</span><b>${num(S.me.coins)}</b></div>
    <div class="row" style="padding:9px 0" data-go="#/orders"><span>${icon('orders', 17)} طلباتي</span>${icon('chev', 16)}</div>
    <div class="row" style="padding:9px 0" data-go="#/leaderboard"><span>${icon('trophy', 17)} لوحة المتصدرين</span>${icon('chev', 16)}</div>
    ${S.me.role === 'admin' ? `<div class="row" style="padding:9px 0" data-go="/admin"><span>${icon('shield', 17)} لوحة الإدارة</span>${icon('chev', 16)}</div>` : ''}
    ${S.me.role === 'courier' || S.me.role === 'admin' ? `<div class="row" style="padding:9px 0" data-go="/courier"><span>${icon('tuktuk', 17)} شاشة المندوب</span>${icon('chev', 16)}</div>` : ''}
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
      $('#a-name-wrap').classList.toggle('hide', d.tab !== 'signup');
      $('.card .btn-primary').textContent = d.tab === 'signup' ? 'إنشاء الحساب' : 'دخول';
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
      const signup = !$('#a-name-wrap').classList.contains('hide');
      const body = { phone: $('#a-phone').value.trim(), password: $('#a-pass').value };
      if (signup) body.name = $('#a-name').value.trim() || 'عميل';
      S.me = (await api('/api/auth/' + (signup ? 'signup' : 'login'), { method: 'POST', body })).user;
      S.catalog = await api('/api/catalog');
      go('#/home');
      return;
    }
    if (act === 'open-item') return openItem(d.shop, d.item);
    if (act === 'toggle-summary') { S.summaryOpen = !S.summaryOpen; render(); return; }
    if (act === 'cart-menu') return cartMenu();
    if (act === 'place') {
      const { shopId, lines } = cartLines();
      const address = $('#c-addr').value.trim();
      if (address.length < 6) return toast('اكتب العنوان بالتفصيل');
      const items = lines.map((l) => ({ id: l.id, qty: l.qty, size: l.size, addons: l.addons }));
      const r = await api('/api/orders', { method: 'POST', body: { shopId, items, address } });
      try { if (window.Notification && Notification.permission === 'default') await Notification.requestPermission(); } catch (e) {}
      S.cart = {}; saveCart();
      S.me = (await api('/api/me')).user;
      go('#/order/' + r.order.id);
      toast('الأوردر وصل للمحل');
      return;
    }
    if (act === 'reorder') {
      const last = S.data['last'];
      if (!last) return;
      S.cart = { [last.shop_id]: last.items.map((i) => ({ sig: i.item_id + '|re', id: i.item_id, img: i.img || '', name: i.name, price: i.price, qty: i.qty, size: '', addons: [] })) };
      saveCart(); go('#/cart');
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

/* ---------- data / maps ---------- */
let MAP = null, POLL = null;
async function ensureData(r) {
  const k = () => r.split('/')[2];
  if (r.startsWith('#/shop/')) { const id = k(); if (!S.data['shop:' + id]) { S.data['shop:' + id] = await api('/api/shops/' + id); render(); } return; }
  if (r === '#/cart') { const shopId = Object.keys(S.cart)[0]; if (shopId && !S.data['shop:' + shopId]) { S.data['shop:' + shopId] = await api('/api/shops/' + shopId); render(); } return; }
  if (r === '#/orders') { if (!S.data['orders']) { S.data['orders'] = await api('/api/orders'); render(); } return; }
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
  if (r === '#/coins') { if (!S.data['coins']) { S.data['coins'] = await api('/api/coins'); render(); } return; }
  if (r === '#/leaderboard') { if (!S.data['board']) { S.data['board'] = await api('/api/leaderboard'); render(); } return; }
  if (r === '#/games') { if (!S.data['games']) { S.data['games'] = { today: await api('/api/games/today'), board: await api('/api/leaderboard') }; render(); } return; }
  if (r === '#/home') {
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
boot();
