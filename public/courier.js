const $=(s,r=document)=>r.querySelector(s);
const AR='0123456789';const num=n=>String(n??'').replace(/\d/g,d=>AR[+d]);
const money=n=>num(Math.round(Number(n)||0))+' ج';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABEL={new:'جديد',accepted:'روح للمحل',picked:'استلمت — في الطريق',on_way:'في الطريق للعميل',delivered:'تم التسليم',cancelled:'ملغي',awaiting_approval:'مستني موافقة'};
let S={me:null,tasks:[],online:false};
const api=async(p,o={})=>{const r=await fetch(p,{headers:{'Content-Type':'application/json'},credentials:'same-origin',...o,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'خطأ');return d;};
function toast(m){document.querySelectorAll('.toast').forEach(t=>t.remove());const d=document.createElement('div');d.className='toast';d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),2000);}
async function boot(){
  try{const m=await api('/api/me');S.me=m.user;}catch(e){S.me=null;}
  if(!S.me){document.body.innerHTML=`<div style="padding:40px 22px;max-width:420px;margin:0 auto"><h2>شاشة المندوب</h2>
    <div class="field"><label>الموبايل</label><input class="input" id="p" value="01111111111"></div>
    <div class="field"><label>الباسورد</label><input class="input" id="w" type="password" value="wasly1234"></div>
    <button class="btn btn-primary" id="go">دخول</button></div>`;
    $('#go').onclick=async()=>{try{await api('/api/auth/login',{method:'POST',body:{phone:$('#p').value.trim(),password:$('#w').value}});location.reload();}catch(e){toast(e.message);}};return;}
  S.online=!!S.me.online; await load(); render(); startGPS();
}
async function load(){const d=await api('/api/courier/tasks');S.tasks=d.tasks;}
function render(){
  $('#app').innerHTML=`<div class="topbar"><div class="who"><div class="addr" style="font-size:19px">شاشة المندوب</div>
    <div class="hello">${esc(S.me.name)} · ${esc(S.me.phone)}</div></div>
    <div class="switch ${S.online?'on':''}" id="onoff"><i></i></div></div>
  <div class="card"><div class="row"><div><div style="font-weight:600">${S.online?'إنت متاح':'إنت أوفلاين'}</div>
    <div class="small muted" style="margin-top:3px">${S.online?'موقعك بيتحدث والطلبات بتوصلك':'شغّل «متاح» عشان توصلك طلبات'}</div></div></div></div>
  <div class="sec-title"><h3>طلباتي</h3><span class="small muted">${num(S.tasks.length)}</span></div>
  ${S.tasks.length?S.tasks.map(t=>`<div class="card">
    <div class="row"><div><div style="font-weight:600">${esc(t.code)} · ${esc(t.shop_name)}</div>
      <div class="tiny muted" style="margin-top:3px">${esc(t.address)}</div></div><div class="tag">${LABEL[t.status]||t.status}</div></div>
    <div class="small" style="margin:8px 0">${t.items.map(i=>esc(i.name)+' ('+num(i.qty)+')').join(' · ')}</div>
    <div class="row"><span class="pill">${money(t.total)} كاش</span>
      <button class="btn btn-primary btn-sm" data-next="${t.id}" data-st="${t.status==='accepted'?'picked':t.status==='picked'?'on_way':'delivered'}">${
        t.status==='accepted'?'استلمت من المحل':t.status==='picked'?'في الطريق للعميل':'تم التسليم'}</button></div>
  </div>`).join(''):'<div class="empty"><div class="big">مفيش طلبات مسندة ليك</div><div class="small">لما الأدمن يعينك هيظهر هنا</div></div>'}`;
  $('#onoff').onclick=()=>{S.online=!S.online;ping();render();};
  $('#app').onclick=async(e)=>{const b=e.target.closest('[data-next]');if(!b)return;
    try{await api('/api/courier/orders/'+b.dataset.next+'/status',{method:'POST',body:{status:b.dataset.st}});await load();render();toast('تم');}catch(err){toast(err.message);}};
}
function ping(){
  if(!navigator.geolocation)return api('/api/courier/ping',{method:'POST',body:{online:S.online,lat:30.2836,lng:31.2036}});
  navigator.geolocation.getCurrentPosition(p=>api('/api/courier/ping',{method:'POST',body:{online:S.online,lat:p.coords.latitude,lng:p.coords.longitude}}),()=>api('/api/courier/ping',{method:'POST',body:{online:S.online}}));
}
function startGPS(){ping();setInterval(()=>{if(S.online)ping();},20000);setInterval(async()=>{try{await load();render();}catch(e){}},10000);}
boot();
