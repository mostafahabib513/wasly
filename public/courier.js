const $=(s,r=document)=>r.querySelector(s);
const AR='0123456789';const num=n=>String(n??'').replace(/\d/g,d=>AR[+d]);
const money=n=>{const v=Math.round((Number(n)||0)*10)/10;return num(Number.isInteger(v)?String(v):v.toFixed(1))+' ج';};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABEL={new:'جديد',accepted:'روح للمحل',picked:'استلمت — في الطريق',on_way:'في الطريق للعميل',delivered:'تم التسليم',cancelled:'ملغي',awaiting_approval:'مستني موافقة'};
let S={me:null,tasks:[],online:false};
const api=async(p,o={})=>{const r=await fetch(p,{headers:{'Content-Type':'application/json'},credentials:'same-origin',...o,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'خطأ');return d;};
function toast(m){document.querySelectorAll('.toast').forEach(t=>t.remove());const d=document.createElement('div');d.className='toast';d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),2000);}
async function boot(){
  try{const m=await api('/api/me');S.me=m.user;}catch(e){S.me=null;}
  if(!S.me){document.body.innerHTML=`<div style="padding:40px 22px;max-width:420px;margin:0 auto"><h2>شاشة المندوب</h2>
    <div class="field"><label>الموبايل</label><input class="input" id="p" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
    <div class="field"><label>الباسورد</label><input class="input" id="w" type="password"></div>
    <button class="btn btn-primary" id="go">دخول</button></div>`;
    $('#go').onclick=async()=>{try{await api('/api/auth/login',{method:'POST',body:{phone:$('#p').value.trim(),password:$('#w').value}});location.reload();}catch(e){toast(e.message);}};return;}
  S.online=!!S.me.online; await load(); render(); startGPS();
}
async function load(){const d=await api('/api/courier/tasks');const before=S.tasks.length;S.tasks=d.tasks;if(d.tasks.length>before&&LASTPOS)sendPos(LASTPOS);}
function activeTask(){return S.tasks.find(t=>['accepted','picked','on_way'].includes(t.status));}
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
    <div class="row"><div><div class="tiny muted">الأوردر الشغال</div><div class="addr">${esc(activeTask().address)}</div></div>
      <div class="tag">${LABEL[activeTask().status]||activeTask().status}</div></div>
    ${activeTask().items.length?`<div class="ordthumbs">${activeTask().items.slice(0,5).map(i=>`<img src="${i.img||''}" alt="${esc(i.name)}">`).join('')}${activeTask().items.length>5?`<span class="more">+${num(activeTask().items.length-5)}</span>`:''}</div>`:''}
    <div id="cmap" style="margin-top:12px"></div>
    <div class="row" style="gap:8px">
      <a class="btn btn-ghost btn-sm" style="flex:1" href="tel:${esc(activeTask().customer_phone||'')}">${icon('phone',16)} العميل</a>
      <button class="btn btn-primary btn-sm" style="flex:1" data-next="${activeTask().id}" data-st="${activeTask().status==='accepted'?'picked':activeTask().status==='picked'?'on_way':'delivered'}">${
        activeTask().status==='accepted'?'استلمت من المحل':activeTask().status==='picked'?'في الطريق للعميل':'تم التسليم'}</button>
    </div></div>` : ''}
  <div class="sec-title"><h3>طلباتي</h3><span class="small muted">${num(S.tasks.length)}</span></div>
  ${S.tasks.length?S.tasks.map(t=>`<div class="card">
    <div class="row"><div class="ordhead">
      <img class="shopthumb" src="${t.shop_img||''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${esc(t.code)} · ${esc(t.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(t.address)}</div></div></div><div class="tag">${LABEL[t.status]||t.status}</div></div>
    ${t.items.length?`<div class="ordthumbs">${t.items.slice(0,5).map(i=>`<img src="${i.img||''}" alt="${esc(i.name)}">`).join('')}${t.items.length>5?`<span class="more">+${num(t.items.length-5)}</span>`:''}</div>`:''}
    <div class="small" style="margin:8px 0">${t.items.map(i=>esc(i.name)+' ('+num(i.qty)+')').join(' · ')}</div>
    <div class="row"><span class="pill">${money(t.total)} كاش</span>
      <button class="btn btn-primary btn-sm" data-next="${t.id}" data-st="${t.status==='accepted'?'picked':t.status==='picked'?'on_way':'delivered'}">${
        t.status==='accepted'?'استلمت من المحل':t.status==='picked'?'في الطريق للعميل':'تم التسليم'}</button></div>
  </div>`).join(''):'<div class="empty"><div class="big">مفيش طلبات مسندة ليك</div><div class="small">لما الأدمن يعينك هيظهر هنا</div></div>'}`;
  $('#onoff').onclick=()=>{S.online=!S.online;ping();render();};
  const at=activeTask(); if(at) setTimeout(()=>drawTaskMap(at),80);
  $('#app').onclick=async(e)=>{const b=e.target.closest('[data-next]');if(!b)return;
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
function startGPS(){
  ping();
  if(navigator.geolocation&&WATCH===null){
    WATCH=navigator.geolocation.watchPosition(p=>{LASTPOS=p;if(Date.now()-LASTSEND>3500){LASTSEND=Date.now();sendPos(p);}},()=>{},{enableHighAccuracy:true,maximumAge:2000,timeout:15000});
  }
  setInterval(()=>{const active=S.tasks.some(t=>['accepted','picked','on_way'].includes(t.status));if(!S.online&&!active)return;if(LASTPOS)sendPos(LASTPOS);else ping();},4000);
  setInterval(async()=>{try{await load();render();}catch(e){}},5000);
}
boot();
