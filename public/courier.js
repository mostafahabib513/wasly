const $=(s,r=document)=>r.querySelector(s);
const AR='0123456789';const num=n=>String(n??'').replace(/\d/g,d=>AR[+d]);
const money=n=>{const v=Math.round((Number(n)||0)*10)/10;return num(Number.isInteger(v)?String(v):v.toFixed(1))+' ج';};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABEL={new:'جديد',accepted:'روح للمحل',picked:'استلمت — في الطريق',on_way:'في الطريق للعميل',delivered:'تم التسليم',cancelled:'ملغي',awaiting_approval:'مستني موافقة'};
let S={me:null,tasks:[],pool:[],online:false};
let ES=null, LIVE_ON=false;
const api=async(p,o={})=>{const r=await fetch(p,{headers:{'Content-Type':'application/json'},credentials:'same-origin',...o,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'خطأ');return d;};
function toast(m){document.querySelectorAll('.toast').forEach(t=>t.remove());const d=document.createElement('div');d.className='toast';d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),2000);}
async function boot(){
  try{const m=await api('/api/me');S.me=m.user;}catch(e){S.me=null;}
  if(!S.me){document.body.innerHTML=`<div style="padding:40px 22px;max-width:420px;margin:0 auto"><h2>شاشة المندوب</h2>
    <div class="field"><label>الموبايل</label><input class="input" id="p" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
    <div class="field"><label>الباسورد</label><input class="input" id="w" type="password"></div>
    <button class="btn btn-primary" id="go">دخول</button></div>`;
    $('#go').onclick=async()=>{try{await api('/api/auth/login',{method:'POST',body:{phone:$('#p').value.trim(),password:$('#w').value}});location.reload();}catch(e){toast(e.message);}};return;}
  S.online=!!S.me.online; await load(); await loadPool(); render(); startGPS(); connectLive();
}
async function load(){const d=await api('/api/courier/tasks');const before=S.tasks.length;S.tasks=d.tasks;if(d.tasks.length>before&&LASTPOS)sendPos(LASTPOS);}
async function loadPool(){try{const d=await api('/api/courier/pool');S.pool=d.orders||[];}catch(e){S.pool=[];}}
function chime(){
  try{
    const AC=window.AudioContext||window.webkitAudioContext; if(!AC) return;
    const ac=new AC(); const t=ac.currentTime;
    [0,0.2,0.4].forEach((d,i)=>{
      const o=ac.createOscillator(), g=ac.createGain();
      o.type='sine'; o.frequency.value=[880,1108,1318][i];
      g.gain.setValueAtTime(0.0001,t+d);
      g.gain.exponentialRampToValueAtTime(0.22,t+d+0.02);
      g.gain.exponentialRampToValueAtTime(0.0001,t+d+0.18);
      o.connect(g); g.connect(ac.destination); o.start(t+d); o.stop(t+d+0.2);
    });
    setTimeout(()=>{try{ac.close();}catch(e){}},1400);
  }catch(e){}
}
async function nativeNotify(o){
  try{
    const LN = window.Capacitor.Plugins.LocalNotifications; if(!LN) return;
    let perm = await LN.checkPermissions();
    if(perm.display!=='granted') perm = await LN.requestPermissions();
    if(perm.display!=='granted') return;
    try{ await LN.createChannel({id:'wasly-orders',name:'طلبات وصلي',description:'طلبات جديدة للمندوب',importance:5,visibility:1,vibration:true,sound:'default'}); }catch(e){}
    await LN.schedule({notifications:[{
      id: Math.floor(Date.now()/1000) % 2000000000,
      title: 'وصلي · طلب جديد #' + num(o.no || ''),
      body: (o.shop_name || '') + ' · ' + money(o.total) + (o.area ? ' · ' + o.area : ''),
      channelId: 'wasly-orders',
      sound: 'default',
      vibration: true,
      actionTypeId: '',
      extra: { orderId: o.id }
    }]});
  }catch(e){}
}
function alertOrder(o){
  if(NATIVE()) nativeNotify(o);
  chime();
  if('vibrate' in navigator) try{navigator.vibrate([180,90,180]);}catch(e){}
  if('Notification' in window && Notification.permission==='granted'){
    try{const n=new Notification('وصلي · طلب جديد #'+num(o.no||''),{body:(o.shop_name||'')+' · '+money(o.total)+(o.area?' · '+o.area:''),tag:'wasly-order-'+o.id,icon:'/icon/180.png',renotify:true});n.onclick=()=>{try{window.focus();}catch(e){}};}catch(e){}
  }
  document.title='🔔 طلب جديد · وصلي';
  setTimeout(()=>{document.title='شاشة المندوب · وصلي';},12000);
}
function connectLive(){
  if(ES||!window.EventSource) return;
  ES=new EventSource('/api/events');
  LIVE_ON=true;
  ES.addEventListener('order:new',async(e)=>{
    let d={}; try{d=JSON.parse(e.data);}catch(x){}
    alertOrder(d);
    toast('طلب جديد #'+num(d.no||'')+' — '+(d.shop_name||''),4500);
    await load(); await loadPool(); render();
  });
  ES.addEventListener('order:update',async()=>{await load();render();});
  ES.onopen=()=>{LIVE_ON=true;try{render();}catch(e){}};
  ES.onerror=()=>{LIVE_ON=false;};
}
function askNotify(){
  try{if('Notification' in window && Notification.permission==='default') Notification.requestPermission();}catch(e){}
  chime();
}
function activeTask(){return S.tasks.find(t=>['accepted','picked','on_way'].includes(t.status));}
const rxOf=t=>(t.items||[]).find(i=>String(i.img||'').startsWith('data:image'));
function icon(n,s){const p={phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 2 .7 2.9a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.2-1.2a2 2 0 0 1 2.1-.5c.9.3 1.9.6 2.9.7a2 2 0 0 1 1.7 2Z"/>'}[n]||'';return `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;}
let CMAP=null;
function drawTaskMap(t){
  const el=document.getElementById('cmap'); if(!el||!window.L) return;
  if(CMAP && (!document.body.contains(CMAP.getContainer())||CMAP.getContainer()!==el)){CMAP.remove();CMAP=null;}
  if(!CMAP){CMAP=L.map(el,{zoomControl:false,attributionControl:false}).setView([30.2836,31.2036],14);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19}).addTo(CMAP);}
  if(CMAP._layer) CMAP._layer.remove();
  CMAP._layer=L.layerGroup().addTo(CMAP);
  const pts=[];
  if(LASTPOS){pts.push([LASTPOS.coords.latitude,LASTPOS.coords.longitude]);L.circleMarker(pts[0],{radius:9,color:'#14553C',weight:3,fillColor:'#14553C',fillOpacity:.95}).addTo(CMAP._layer).bindTooltip('إنت',{direction:'top'});}
  const dest=[t.dest_lat||30.2850,t.dest_lng||31.2050];pts.push(dest);
  L.circleMarker(dest,{radius:7,color:'#E1A23C',weight:3,fillColor:'#E1A23C',fillOpacity:.95}).addTo(CMAP._layer).bindTooltip('العميل',{direction:'top'});
  if(pts.length>1){L.polyline(pts,{color:'#14553C',weight:4,opacity:.6,dashArray:'6 8'}).addTo(CMAP._layer);try{CMAP.fitBounds(L.latLngBounds(pts).pad(.4));}catch(e){}}
  setTimeout(()=>CMAP&&CMAP.invalidateSize(),120);
}
function render(){
  $('#app').innerHTML=`<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">شاشة المندوب</div>
    <div class="hello">${esc(S.me.name)} · ${esc(S.me.phone)}</div></div>
    <div class="switch ${S.online?'on':''}" id="onoff"><i></i></div></div>
  <div class="card"><div class="row"><div><div style="font-weight:600">${S.online?'إنت متاح':'إنت أوفلاين'}</div>
    <div class="small muted" style="margin-top:3px">${S.online?'موقعك بيتحدث والطلبات بتوصلك':'شغّل «متاح» عشان توصلك طلبات'}</div></div></div></div>
  ${activeTask() ? `<div class="task-big">
    <div class="row"><div><div class="tiny muted">الأوردر الشغال · طلب #${num(activeTask().no||'')}</div><div class="addr">${esc(activeTask().address)}</div></div>
      <div class="tag">${LABEL[activeTask().status]||activeTask().status}</div></div>
    <div class="small" style="margin-top:8px">👤 ${esc(activeTask().customer_name||'العميل')}${activeTask().customer_phone?` · <a href="tel:${esc(activeTask().customer_phone)}" dir="ltr" style="color:var(--brand);font-weight:700;text-decoration:none">${esc(activeTask().customer_phone)}</a>`:''}</div>
    ${activeTask().notes?`<div class="small muted" style="margin-top:6px">📝 ${esc(activeTask().notes)}</div>`:''}
    ${activeTask().voice_summary?`<div class="small muted" style="margin-top:6px">🎤 ${esc(activeTask().voice_summary)}</div>`:''}
    ${rxOf(activeTask())?`<div style="margin-top:10px"><div class="tiny" style="font-weight:700;margin-bottom:6px">📷 صورة الروشتة</div><img src="${rxOf(activeTask()).img}" style="width:100%;border-radius:14px" alt="روشتة"></div>`:''}
    ${activeTask().items.length?`<div class="ordthumbs">${activeTask().items.slice(0,5).map(i=>`<img src="${i.img||''}" alt="${esc(i.name)}">`).join('')}${activeTask().items.length>5?`<span class="more">+${num(activeTask().items.length-5)}</span>`:''}</div>`:''}
    <div id="cmap" style="margin-top:12px"></div>
    <div class="row" style="gap:8px">
      <a class="btn btn-ghost btn-sm" style="flex:1" href="tel:${esc(activeTask().customer_phone||'')}">${icon('phone',16)} العميل</a>
      <button class="btn btn-ghost btn-sm" style="flex:1" data-chat="${activeTask().id}">${icon('chat',14)} شات</button>
      <button class="btn btn-primary btn-sm" style="flex:1" data-next="${activeTask().id}" data-st="${activeTask().status==='accepted'?'picked':activeTask().status==='picked'?'on_way':'delivered'}">${
        activeTask().status==='accepted'?'استلمت من المحل':activeTask().status==='picked'?'في الطريق للعميل':'تم التسليم'}</button>
    </div></div>` : ''}
  <div class="sec-title"><h3>طلبات متاحة دلوقتي</h3><span class="small muted">${LIVE_ON?'متصل · لايف':'بيحاول يتصل'}</span></div>
  ${S.pool.length?S.pool.map(t=>`<div class="card" style="border-color:var(--accent)">
    <div class="row"><div class="ordhead">
      <img class="shopthumb" src="${t.shop_img||''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">#${num(t.no||'')} · ${esc(t.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(t.area||'')} · ${money(t.total)} · ${t.payment==='electronic'?'دفع إلكتروني':'كاش'}</div></div></div>
      <button class="btn btn-primary btn-sm" data-claim="${t.id}">موافق</button></div>
    ${t.items&&t.items.length?`<div class="small" style="margin-top:8px">${t.items.map(i=>esc(i.name)+' ×'+num(i.qty)+(i.price>0?' · '+money(i.price):'')).join(' · ')}</div>`:''}
    <div class="small muted" style="margin-top:6px">${esc(t.address||'')}</div>
    ${t.notes?`<div class="small" style="margin-top:6px">📝 ${esc(t.notes)}</div>`:''}
    ${rxOf(t)?`<div style="margin-top:10px"><div class="tiny" style="font-weight:700;margin-bottom:6px">📷 صورة الروشتة</div><img src="${rxOf(t).img}" style="width:100%;border-radius:14px" alt="روشتة"></div>`:''}
    ${(!t.items||!t.items.length)?`<div class="tiny" style="margin-top:8px;color:var(--accent);font-weight:700">طلب مكتوب/صوتي — من غير منيو</div>`:''}
    ${t.has_addr_voice?`<div style="margin-top:8px;background:var(--surface-2);border-radius:14px;padding:10px">
      <div class="tiny" style="font-weight:600;margin-bottom:6px">📍 العنوان بالصوت</div>
      <audio controls preload="none" src="/api/orders/${t.id}/addr/audio" style="width:100%"></audio>
    </div>`:''}
    ${t.has_voice?`<div style="margin-top:10px;background:var(--surface-2);border-radius:14px;padding:10px">
      <div class="tiny" style="font-weight:600;margin-bottom:6px">🎤 طلب بالصوت</div>
      ${t.voice_summary?`<div class="small" style="margin-bottom:6px">${esc(t.voice_summary)}</div>`:''}
      <audio controls preload="none" src="/api/orders/${t.id}/voice/audio" style="width:100%"></audio>
    </div>`:''}
  </div>`).join(''):'<div class="empty"><div class="small">مفيش طلبات جديدة دلوقتي — أول ما يجي طلب هيوصل هنا لوحده بصوت</div></div>'}
  <div class="sec-title"><h3>طلباتي</h3><span class="small muted">${num(S.tasks.length)}</span></div>
  ${S.tasks.length?S.tasks.map(t=>`<div class="card">
    <div class="row"><div class="ordhead">
      <img class="shopthumb" src="${t.shop_img||''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">#${num(t.no||'')} · ${esc(t.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(t.address)}</div></div></div><div class="tag">${LABEL[t.status]||t.status}</div></div>
    ${t.items.length?`<div class="ordthumbs">${t.items.slice(0,5).map(i=>`<img src="${i.img||''}" alt="${esc(i.name)}">`).join('')}${t.items.length>5?`<span class="more">+${num(t.items.length-5)}</span>`:''}</div>`:''}
    <div class="small" style="margin:8px 0">${t.items.map(i=>esc(i.name)+' ('+num(i.qty)+')').join(' · ')}</div>
    ${t.has_addr_voice?`<div style="margin:8px 0;background:var(--surface-2);border-radius:14px;padding:10px">
      <div class="tiny" style="font-weight:600;margin-bottom:6px">📍 العنوان بالصوت</div>
      <audio controls preload="none" src="/api/orders/${t.id}/addr/audio" style="width:100%"></audio>
    </div>`:''}
    ${t.has_voice?`<div style="margin:8px 0;background:var(--surface-2);border-radius:14px;padding:10px">
      <div class="tiny" style="font-weight:600;margin-bottom:6px">🎤 طلب بالصوت</div>
      ${t.voice_summary?`<div class="small" style="margin-bottom:6px">${esc(t.voice_summary)}</div>`:''}
      <audio controls preload="none" src="/api/orders/${t.id}/voice/audio" style="width:100%"></audio>
    </div>`:''}
    ${t.quote_status==='pending'?`<div class="tiny" style="margin:6px 0;color:var(--accent)">الفاتورة اتبعتت — مستني موافقة العميل (${money(t.quote_total)})</div>`
      :t.quote_status==='approved'?`<div class="tiny" style="margin:6px 0;color:var(--ok)">العميل وافق على ${money(t.quote_total)} ✓</div>`
      :t.quote_status==='rejected'?`<div class="tiny" style="margin:6px 0;color:var(--danger)">العميل رفض الفاتورة — متشتريش</div>`
      :(!(t.subtotal>0)?`<div style="margin:8px 0">
        <div class="small" style="font-weight:600;margin-bottom:6px">اكتب فاتورة للعميل</div>
        <textarea class="input" id="q-${t.id}" rows="3" placeholder="كل سطر: الصنف - السعر - الكمية&#10;كشري - 30 - 2"></textarea>
        <div class="row" style="gap:8px;margin-top:8px"><input class="input" id="qd-${t.id}" placeholder="التوصيل (ج)" style="flex:1"><button class="btn btn-primary btn-sm" data-quote="${t.id}">ابعت للعميل يوافق</button></div>
      </div>`:'')}
    <div class="row"><span class="pill">${t.subtotal>0?money(t.total):'السعر عند الطلب'} · ${t.payment==='electronic'?'دفع إلكتروني':'كاش'}</span>
      <button class="btn btn-ghost btn-sm" data-chat="${t.id}">${icon('phone',14)} شات</button>
      <button class="btn btn-primary btn-sm" data-next="${t.id}" data-st="${t.status==='accepted'?'picked':t.status==='picked'?'on_way':'delivered'}">${
        t.status==='accepted'?'استلمت من المحل':t.status==='picked'?'في الطريق للعميل':'تم التسليم'}</button></div>
  </div>`).join(''):'<div class="empty"><div class="big">مفيش طلبات مسندة ليك</div><div class="small">لما الأدمن يعينك هيظهر هنا</div></div>'}`;
  $('#onoff').onclick=()=>{S.online=!S.online;if(S.online)askNotify();ping();render();};
  const at=activeTask(); if(at) setTimeout(()=>drawTaskMap(at),80);
  $('#app').onclick=async(e)=>{
    const c=e.target.closest('[data-claim]');
    if(c){try{const d=await api('/api/courier/orders/'+c.dataset.claim+'/claim',{method:'POST',body:{}});toast('خدت الطلب #'+num(d.order?.no||'')+' — موقعك بدأ يظهر للعميل');ping();await load();await loadPool();render();}catch(err){toast(err.message);await loadPool();render();}return;}
    const ch=e.target.closest('[data-chat]');
    if(ch){openChat(ch.dataset.chat);return;}
    const q=e.target.closest('[data-quote]');
    if(q){
      const id=q.dataset.quote;
      const raw=(document.getElementById('q-'+id)||{}).value||'';
      const lines=raw.split('\n').map(l=>l.trim()).filter(Boolean).map(l=>{
        const parts=l.split(/[-–,،|]+/).map(x=>x.trim());
        const price=Number((parts[1]||'').replace(/[^0-9.]/g,''))||0;
        const qty=Number((parts[2]||'1').replace(/[^0-9]/g,''))||1;
        return {name:parts[0]||'طلب',price:price,qty:qty};
      }).filter(l=>l.price>0);
      const delivery=Number(((document.getElementById('qd-'+id)||{}).value||'').replace(/[^0-9.]/g,''))||0;
      if(!lines.length){toast('اكتب بند واحد على الأقل بالسعر');return;}
      try{const d=await api('/api/courier/orders/'+id+'/quote',{method:'POST',body:{lines:lines,delivery:delivery}});
        toast('الفاتورة اتبعتت للعميل · '+money(d.order.quote_total));await load();render();}catch(err){toast(err.message);}
      return;
    }
    const b=e.target.closest('[data-next]');if(!b)return;
    try{await api('/api/courier/orders/'+b.dataset.next+'/status',{method:'POST',body:{status:b.dataset.st}});ping();await load();render();toast('تم');}catch(err){toast(err.message);}};
}
let LASTPOS=null, LASTSEND=0, WATCH=null;
function sendPos(pos){
  const body={online:S.online};
  if(pos){body.lat=pos.coords.latitude;body.lng=pos.coords.longitude;}
  return api('/api/courier/ping',{method:'POST',body}).catch(()=>{});
}
function ping(){
  if(!navigator.geolocation)return sendPos({coords:{latitude:30.2836,longitude:31.2036}});
  navigator.geolocation.getCurrentPosition(p=>{LASTPOS=p;LASTSEND=Date.now();sendPos(p);},()=>sendPos(null),{enableHighAccuracy:true,maximumAge:2000,timeout:12000});
}
const NATIVE = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
async function startNativeGPS(){
  try{
    const BG = window.Capacitor.Plugins.BackgroundGeolocation;
    if(!BG) return false;
    await BG.addWatcher({backgroundMessage:'موقعك بيتبعت للعميل',backgroundTitle:'وصلي شغال',requestPermissions:true,distanceFilter:10,stale:false},(loc,err)=>{
      if(err||!loc) return;
      LASTPOS={coords:{latitude:loc.latitude,longitude:loc.longitude}};
      if(Date.now()-LASTSEND>3500){LASTSEND=Date.now();sendPos(LASTPOS);}
    });
    return true;
  }catch(e){return false;}
}
async function registerPush(){
  try{
    const P = window.Capacitor.Plugins.PushNotifications; if(!P) return;
    let perm = await P.checkPermissions();
    if(perm.receive!=='granted') perm = await P.requestPermissions();
    if(perm.receive!=='granted') return;
    P.addListener('registration',async(t)=>{ try{ await api('/api/push/token',{method:'POST',body:{token:t.value,platform:'android'}}); }catch(e){} });
    await P.register();
  }catch(e){}
}
function startGPS(){
  ping();
  if(NATIVE()){ startNativeGPS(); registerPush(); }
  else if(navigator.geolocation&&WATCH===null){
    WATCH=navigator.geolocation.watchPosition(p=>{LASTPOS=p;if(Date.now()-LASTSEND>3500){LASTSEND=Date.now();sendPos(p);}},()=>{},{enableHighAccuracy:true,maximumAge:2000,timeout:15000});
  }
  setInterval(()=>{const active=S.tasks.some(t=>['accepted','picked','on_way'].includes(t.status));if(!S.online&&!active)return;if(LASTPOS)sendPos(LASTPOS);else ping();},4000);
  setInterval(async()=>{try{await load();if(!LIVE_ON)await loadPool();render();}catch(e){}},5000);
}
/* ---------- chat with the customer ---------- */
let CHAT_ID=null, CHAT_T=null;
async function openChat(id){
  CHAT_ID=id;
  document.getElementById('chat-sheet')?.remove();
  const w=document.createElement('div'); w.id='chat-sheet'; w.className='sheet-wrap';
  w.innerHTML=`<div class="sheet" style="max-height:78vh;display:flex;flex-direction:column">
    <div class="row" style="margin-bottom:10px"><h4 style="margin:0">شات الطلب #${num(id)}</h4><button class="icon-btn" id="chat-x">✕</button></div>
    <div id="chat-list" style="flex:1;overflow:auto;min-height:120px"></div>
    <div class="row" style="gap:8px;margin-top:10px"><input class="input" id="chat-in" placeholder="اكتب رسالة…" style="flex:1"><button class="btn btn-primary btn-sm" id="chat-send">إرسال</button></div>
  </div>`;
  document.body.appendChild(w);
  w.querySelector('#chat-x').onclick=()=>{w.remove(); if(CHAT_T) clearInterval(CHAT_T); CHAT_ID=null;};
  w.querySelector('#chat-send').onclick=async()=>{
    const inp=w.querySelector('#chat-in'); const text=(inp.value||'').trim(); if(!text) return; inp.value='';
    try{await api('/api/orders/'+CHAT_ID+'/chat',{method:'POST',body:{text:text}}); await loadChat();}catch(e){toast(e.message);}
  };
  await loadChat();
  if(CHAT_T) clearInterval(CHAT_T);
  CHAT_T=setInterval(loadChat,4000);
}
async function loadChat(){
  const box=document.getElementById('chat-list'); if(!box||!CHAT_ID){ if(CHAT_T) clearInterval(CHAT_T); return; }
  try{
    const d=await api('/api/orders/'+CHAT_ID+'/chat');
    const me=(S.me||{}).id;
    box.innerHTML=(d.messages||[]).length?d.messages.map(m=>`<div style="display:flex;justify-content:${m.user_id===me?'flex-start':'flex-end'};margin:6px 0"><div style="max-width:80%;background:${m.user_id===me?'var(--brand)':'var(--surface-3)'};color:${m.user_id===me?'var(--brand-ink)':'var(--text)'};padding:9px 12px;border-radius:14px;font-size:13.5px"><div style="font-size:11px;opacity:.75;margin-bottom:3px">${m.role==='courier'?'أنا':m.role==='admin'?'الإدارة':'العميل'}</div>${m.text}</div></div>`).join(''):`<div class="small muted" style="text-align:center;margin-top:20px">${d.closed?'الشات اتقفل':'مفيش رسايل لسه'}</div>`;
    box.scrollTop=box.scrollHeight;
  }catch(e){}
}

boot();
