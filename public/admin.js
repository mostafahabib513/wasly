const $=(s,r=document)=>r.querySelector(s);
const AR='0123456789';const num=n=>String(n??'').replace(/\d/g,d=>AR[+d]);
const money=n=>{const v=Math.round((Number(n)||0)*10)/10;return num(Number.isInteger(v)?String(v):v.toFixed(1))+' ج';};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LABEL={awaiting_approval:'مستني موافقة العميل',new:'جديد',accepted:'بيتجهّز',picked:'مع المندوب',on_way:'في الطريق',delivered:'تم التسليم',cancelled:'ملغي'};
let S={me:null,data:null,tab:'new',form:null,catalog:null,fees:null,codes:null};
const lat=(v)=>String(v??'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
const api=async(p,o={})=>{const r=await fetch(p,{headers:{'Content-Type':'application/json'},credentials:'same-origin',...o,body:o.body?JSON.stringify(o.body):undefined});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'خطأ');return d;};
function toast(m){document.querySelectorAll('.toast').forEach(t=>t.remove());const d=document.createElement('div');d.className='toast';d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),2200);}

async function boot(){
  try{const m=await api('/api/me');S.me=m.user;}catch(e){S.me=null;}
  if(!S.me||S.me.role!=='admin'){document.body.innerHTML=`<div style="padding:40px 22px;max-width:420px;margin:0 auto">
    <h2>لوحة الإدارة</h2><p class="muted small">الدخول بحساب الأدمن.</p>
    <div class="field"><label>الموبايل</label><input class="input" id="p" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
    <div class="field"><label>الباسورد</label><input class="input" id="w" type="password"></div>
    <button class="btn btn-primary" id="go">دخول</button></div>`;
    $('#go').onclick=async()=>{try{const r=await api('/api/auth/login',{method:'POST',body:{phone:$('#p').value.trim(),password:$('#w').value}});S.me=r.user;location.reload();}catch(e){toast(e.message);}};
    return;}
  await load(); render(); connectLive();
}
let ES=null;
function chime(){try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;const ac=new AC();const t=ac.currentTime;[0,0.2,0.4].forEach((d,i)=>{const o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.value=[880,1108,1318][i];g.gain.setValueAtTime(0.0001,t+d);g.gain.exponentialRampToValueAtTime(0.2,t+d+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t+d+0.18);o.connect(g);g.connect(ac.destination);o.start(t+d);o.stop(t+d+0.2);});setTimeout(()=>{try{ac.close();}catch(e){}},1400);}catch(e){}}
function connectLive(){
  if(ES||!window.EventSource) return;
  ES=new EventSource('/api/events');
  const refresh=async()=>{try{await load();render();}catch(e){}};
  ES.addEventListener('order:new',(e)=>{let d={};try{d=JSON.parse(e.data);}catch(x){}chime();toast('طلب جديد #'+num(d.no||'')+' — '+(d.shop_name||''),4000);refresh();});
  ES.addEventListener('order:update',refresh);
  ES.onopen=()=>{S.live=true;try{render();}catch(e){}};
  ES.onerror=()=>{S.live=false;};
}
async function load(){
  S.data=await api('/api/admin/summary');
  if(!S.catalog) S.catalog=await api('/api/catalog');
  if(!S.fees) S.fees=await api('/api/admin/settings');
  if(!S.codes){ try{ S.codes=(await api('/api/admin/wallet/codes')).codes||[]; }catch(e){ S.codes=[]; } }
  const shopId=S.form?.shopId||S.catalog.shops[0].id;
  if(S.form&&!S.form.items) S.form.items={};
  if(S.form&&(!S.form.shop||S.form.shop.id!==+shopId)) S.form.shop=await api('/api/shops/'+shopId);
}
function statCard(b,l){return `<div class="stat"><b>${num(b)}</b><span>${l}</span></div>`;}
function orderCard(o){
  const couriers=S.data.couriers;
  return `<div class="card">
    <div class="row"><div class="ordhead">
      <img class="shopthumb" src="${o.shop_img||''}" alt="">
      <div style="min-width:0"><div style="font-weight:600">${o.no?'#'+num(o.no)+' · ':''}${esc(o.shop_name)} <span class="tiny muted">${esc(o.code)}</span></div>
      <div class="tiny muted" style="margin-top:3px">${esc(o.customer_name)} · ${esc(o.address||'')}</div></div></div>
      <div style="text-align:left;flex:none"><div class="tag">${LABEL[o.status]||o.status}</div>${o.approval==='approved'?'<div class="tiny muted" style="margin-top:4px">العميل وافق ✓</div>':o.approval==='pending'?'<div class="tiny" style="margin-top:4px;color:var(--accent)">مستني موافقة العميل</div>':''}</div></div>
    ${o.items.length?`<div class="ordthumbs">${o.items.slice(0,5).map(i=>`<img src="${i.img||''}" alt="${esc(i.name)}">`).join('')}${o.items.length>5?`<span class="more">+${num(o.items.length-5)}</span>`:''}</div>`:''}
    <div class="small" style="margin:8px 0">${o.items.map(i=>esc(i.name)+' ('+num(i.qty)+')').join(' · ')}</div>
    <div class="row small"><span class="muted">الإجمالي</span><b>${money(o.total)}</b></div>
    <div class="row small"><span class="muted">طريقة الدفع</span><b>${o.payment==='electronic'?'دفع إلكتروني عند الوصول':'كاش'}</b></div>
    <div class="row ord-actions" style="margin-top:10px;gap:8px">
      ${!o.courier_id?`<select class="input" style="height:44px;flex:1" data-assign="${o.id}">
        <option value="">اختار مندوب</option>${couriers.filter(c=>c.online).map(c=>`<option value="${c.id}">${esc(c.name)}</option>`).join('')}
      </select><button class="btn btn-primary btn-sm" data-do="assign" data-id="${o.id}">عيّن</button>`
      :`<span class="pill">${esc(o.courier?.name||'مندوب')} · ${o.courier?.lat?num(o.courier.lat.toFixed(3))+' , '+num(o.courier.lng.toFixed(3)):'—'}</span>`}
    </div>
  </div>`;
}
function reqCard(r){
  const st=r.status;
  return `<div class="card">
    <div class="row" style="align-items:flex-start"><div><b>${esc(r.code)}</b> · ${esc(r.customer_name)} <span class="tiny muted">${esc(r.customer_phone||'')}</span></div>
      <div class="tag">${esc(r.status_label)}</div></div>
    <div class="row" style="margin-top:10px;gap:10px;align-items:flex-start">
      ${r.img?`<img class="reqimg" src="${r.img}" alt="">`:''}
      <div style="flex:1;min-width:0"><div style="line-height:1.6">${esc(r.text)}</div>
        <div class="tiny muted" style="margin-top:4px">${esc(r.shop_name)} · الكمية ${num(r.qty)}</div></div></div>
    <div class="fees" style="margin-top:10px">
      <div><div class="tiny muted">السعر (ج)</div><input class="input" id="rqp-${r.id}" inputmode="decimal" value="${r.price?num(r.price):''}" placeholder="0"></div>
      <button class="btn btn-primary btn-sm" data-do="quote" data-id="${r.id}">${st==='quoted'?'عدّل السعر':'حدد السعر'}</button>
      <button class="btn btn-ghost btn-sm" data-do="reject" data-id="${r.id}">رفض</button>
    </div></div>`;
}
function render(){
  const d=S.data; const orders=d.orders.filter(o=>S.tab==='new'?['new','awaiting_approval'].includes(o.status):S.tab==='active'?['accepted','picked','on_way'].includes(o.status):true);
  $('#app').innerHTML=`
  <div class="topbar"><div class="who"><div class="addr" style="font-size:19px">لوحة الإدارة</div><div class="hello">${esc(S.me.name)} · ${esc(S.me.phone)}</div></div>
    <button class="icon-btn" data-do="new-order" title="طلب بالنيابة">+</button></div>
  <div class="statgrid">
    ${statCard(d.stats.new,'طلبات جديدة')}${statCard(d.stats.active,'شغالة')}${statCard(d.stats.online,'مناديب أونلاين')}${statCard(Math.round(d.stats.salesToday),'مبيعات اليوم')}
  </div>
  <div class="tabbar">
    <button class="${S.tab==='new'?'on':''}" data-tab="new">جديد (${num(d.stats.new)})</button>
    <button class="${S.tab==='active'?'on':''}" data-tab="active">شغال (${num(d.stats.active)})</button>
    <button class="${S.tab==='all'?'on':''}" data-tab="all">الكل</button>
  </div>
  <div class="card"><h4>رسوم التوصيل وخدمة التطبيق</h4>
    <div class="fees">
      <div><div class="tiny muted" style="margin-bottom:4px">خدمة التطبيق (ج)</div><input class="input" id="fee-s" value="${num(S.fees.service)}" inputmode="decimal"></div>
      <div><div class="tiny muted" style="margin-bottom:4px">زيادة أكتر من محل (ج)</div><input class="input" id="fee-m" value="${num(S.fees.multi ?? 10)}" inputmode="decimal"></div>
    </div>
    <div class="tiny muted" style="margin:12px 0 6px">سعر التوصيل بيتحدد بالمسافة — عدّل الشرائح (لحد كام كم ← بكام)</div>
    <div id="tier-rows">${(S.fees.tiers||[]).map((t,i)=>`<div class="fees tierrow"><div><div class="tiny muted" style="margin-bottom:4px">لحد (كم)</div><input class="input tier-max" value="${num(t.max)}" inputmode="decimal"></div><div><div class="tiny muted" style="margin-bottom:4px">السعر (ج)</div><input class="input tier-fee" value="${num(t.fee)}" inputmode="decimal"></div></div>`).join('')}</div>
    <div class="row" style="gap:8px;margin-top:10px"><button class="btn btn-ghost btn-sm" data-do="add-tier">+ شريحة</button><button class="btn btn-primary btn-sm" data-do="save-fees">حفظ</button></div>
  </div>
  ${(d.menu_drafts&&d.menu_drafts.length)?`<div class="card"><h4>منيوهات مستنية مراجعة</h4>
    ${d.menu_drafts.map(x=>`<div class="row small" style="padding:8px 0;border-bottom:1px solid var(--line)">
      <span>${esc(x.shop_name)} <span class="tiny muted">${num(x.count)} صنف · ${x.img?'فيه صورة':'من غير صورة'}</span></span>
      <span class="tiny muted">${x.updated_at?new Date(x.updated_at).toLocaleDateString('ar-EG-u-nu-latn',{day:'numeric',month:'long'}):''}</span></div>`).join('')}
  </div>`:''}
  <div class="card"><h4>محفظة العملاء</h4>
    <div class="tiny muted">الرصيد بيتشحن كاش من هنا أو بكود شحن — مفيش بوابة دفع إلكتروني في التطبيق خالص.</div>
    <div class="statgrid" style="margin-top:10px">
      ${statCard((d.wallet&&d.wallet.total)||0,'إجمالي أرصدة العملاء')}${statCard((d.wallet&&d.wallet.codes_unused)||0,'أكواد متاحة')}
    </div>
    <div class="tiny muted" style="margin:12px 0 6px">شحن كاش لعميل</div>
    <div class="fees">
      <div><div class="tiny muted" style="margin-bottom:4px">موبايل العميل</div><input class="input" id="wl-phone" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
      <div><div class="tiny muted" style="margin-bottom:4px">المبلغ (ج)</div><input class="input" id="wl-amt" inputmode="decimal" placeholder="50"></div>
      <button class="btn btn-primary btn-sm" data-do="wallet-topup">اشحن</button>
    </div>
    <div class="tiny muted" style="margin:12px 0 6px">توليد أكواد شحن</div>
    <div class="fees">
      <div><div class="tiny muted" style="margin-bottom:4px">قيمة الكود (ج)</div><input class="input" id="wl-code-amt" inputmode="decimal" value="50"></div>
      <div><div class="tiny muted" style="margin-bottom:4px">عدد الأكواد</div><input class="input" id="wl-code-n" inputmode="numeric" value="1"></div>
      <button class="btn btn-primary btn-sm" data-do="wallet-codes">ولّد</button>
    </div>
    ${(S.codes&&S.codes.length)?`<div style="max-height:200px;overflow:auto;margin-top:10px">${S.codes.map(c=>`<div class="row small" style="padding:6px 0;border-bottom:1px solid var(--line)">
      <span style="font-family:monospace;letter-spacing:.5px" dir="ltr">${esc(c.code)}</span>
      <span class="tiny muted">${money(c.amount)} · ${c.used_phone?('اتستخدم '+esc(c.used_phone)):'متاح'}</span></div>`).join('')}</div>`:'<div class="tiny muted" style="margin-top:10px">لسه مفيش أكواد.</div>'}
  </div>
  <div class="card"><h4>إدخال منيو بسرعة</h4>
    <div class="tiny muted" style="margin-bottom:6px">اختار المحل والصق الأصناف — سطر لكل صنف بالشكل: الاسم، السعر</div>
    <select class="input" id="bulk-shop" style="margin-bottom:8px">${S.catalog.shops.map(sh=>`<option value="${sh.id}">${esc(sh.name)}</option>`).join('')}</select>
    <textarea class="input" id="bulk-text" rows="5" placeholder="سجق مشوي، 60&#10;طرب مشوي، 85&#10;كبدة مشوية، 70"></textarea>
    <div class="row" style="margin-top:8px"><span class="tiny muted" id="bulk-out"></span><button class="btn btn-primary btn-sm" data-do="bulk-items">ضيف الأصناف</button></div>
  </div>
  <div class="card"><h4>صلاحيات الحسابات</h4>
    <div class="tiny muted" style="margin-bottom:6px">أي حد بيعمل حساب بيبقى عميل. من هنا تحوّله مندوب أو إدارة.</div>
    <div class="fees">
      <div><div class="tiny muted" style="margin-bottom:4px">رقم الموبايل</div><input class="input" id="role-phone" inputmode="numeric" placeholder="01xxxxxxxxx"></div>
      <div><div class="tiny muted" style="margin-bottom:4px">يبقى</div><select class="input" id="role-pick"><option value="courier">مندوب</option><option value="owner">صاحب محل</option><option value="customer">عميل</option><option value="admin">إدارة</option></select></div>
      <div><div class="tiny muted" style="margin-bottom:4px">المحل (لو صاحب محل)</div><select class="input" id="role-shop"><option value="">—</option>${S.catalog.shops.map(sh=>`<option value="${sh.id}">${esc(sh.name)}</option>`).join('')}</select></div>
      <button class="btn btn-primary btn-sm" data-do="save-role">تحويل</button>
    </div>
  </div>
  ${(d.owners&&d.owners.length)?`<div class="card"><h4>أصحاب المحلات</h4>
    ${d.owners.map(o=>`<div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)">
      <span>${esc(o.name)} <span class="tiny muted">${esc(o.phone)}</span></span>
      <span class="pill">${esc(o.shop_name||'—')}</span></div>`).join('')}</div>`:''}
  <div class="card"><h4>المناديب</h4>
    ${d.couriers.map(c=>`<div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)">
      <span>${esc(c.name)} <span class="tiny muted">${esc(c.phone)}</span></span>
      <span class="pill" style="color:${c.online?'var(--ok)':'var(--muted)'}">${c.online?'أونلاين':'أوفلاين'}</span></div>`).join('')}
  </div>
  ${(d.requests&&d.requests.length)?`<div class="sec-title"><h3>طلبات محتاجة تسعير</h3><span class="small muted">${num(d.requests.length)}</span></div>`+d.requests.map(reqCard).join(''):''}
  <div class="sec-title"><h3>الطلبات</h3><span class="small muted">${num(orders.length)}</span></div>
  ${orders.length?orders.map(orderCard).join(''):'<div class="empty"><div class="big">مفيش طلبات هنا</div></div>'}
  ${S.form?formView():''}`;
  $('#app').onclick=(e)=>{
    const t=e.target.closest('[data-do]');const tb=e.target.closest('[data-tab]');
    if(tb){S.tab=tb.dataset.tab;render();return;}
    if(!t)return;
    const a=t.dataset.do;
    if(a==='assign'){const sel=document.querySelector(`[data-assign="${t.dataset.id}"]`);if(!sel.value)return toast('اختار مندوب');doAssign(t.dataset.id,sel.value);}
    if(a==='new-order'){S.form={shopId:S.catalog.shops[0].id,items:{},phone:'',address:''};load().then(render);}
    if(a==='close-form'){S.form=null;render();}
    if(a==='pick-shop'){S.form.shopId=+t.dataset.id;load().then(render);}
    if(a==='add-item'){const id=t.dataset.id;S.form.items[id]=(S.form.items[id]||0)+1;render();}
    if(a==='del-item'){const id=t.dataset.id;S.form.items[id]=(S.form.items[id]||0)-1;if(S.form.items[id]<=0)delete S.form.items[id];render();}
    if(a==='send-order'){sendOrder();}
    if(a==='save-fees'){saveFees();}
    if(a==='add-tier'){addTier();}
    if(a==='bulk-items'){bulkItems();}
    if(a==='save-role'){saveRole();}
    if(a==='wallet-topup'){walletTopup();}
    if(a==='wallet-codes'){walletCodes();}
    if(a==='quote'){quoteReq(t.dataset.id);}
    if(a==='reject'){rejectReq(t.dataset.id);}
  };
}
function formView(){
  const f=S.form; const shop=f.shop; if(!shop) return '<div class="card">تحميل…</div>';
  return `<div class="sheet-wrap"><div class="sheet">
    <div class="grab"></div><h3>طلب بالنيابة عن عميل</h3>
    <div class="field"><label>موبايل العميل</label><input class="input" id="f-phone" value="${esc(f.phone)}" placeholder="01xxxxxxxxx"></div>
    <div class="field"><label>العنوان</label><input class="input" id="f-addr" value="${esc(f.address)}" placeholder="الشارع، العمارة، الدور"></div>
    <div class="field"><label>المحل</label>
      <select class="input" id="f-shop">${S.catalog.shops.map(s=>`<option value="${s.id}" ${s.id===shop.id?'selected':''}>${esc(s.name)}</option>`).join('')}</select></div>
    <div style="max-height:240px;overflow:auto;margin:8px 0">
      ${shop.items.map(it=>`<div class="row small" style="padding:7px 0;border-bottom:1px solid var(--line)">
        <span>${esc(it.name)} · ${money(it.price)}</span>
        <span class="qty"><button data-do="del-item" data-id="${it.id}">−</button><b>${num(f.items[it.id]||0)}</b><button data-do="add-item" data-id="${it.id}">+</button></span></div>`).join('')}
    </div>
    <div class="row" style="gap:8px"><button class="btn btn-ghost btn-sm" style="flex:1" data-do="close-form">إلغاء</button>
    <button class="btn btn-primary btn-sm" style="flex:1" data-do="send-order">ابعت للعميل يوافق</button></div>
  </div></div>`;
}
async function quoteReq(id){
  const toLatin=(v)=>String(v).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const v=toLatin($('#rqp-'+id).value||'').trim();
  if(!(+v>0)) return toast('اكتب السعر');
  try{ await api('/api/requests/'+id+'/quote',{method:'POST',body:{price:+v}}); await load(); render(); toast('اتبعت السعر للعميل'); }catch(e){toast(e.message);}
}
async function rejectReq(id){
  const note=prompt('سبب الرفض (هيظهر للعميل)','مش متوفر دلوقتي');
  if(note===null) return;
  try{ await api('/api/requests/'+id+'/reject',{method:'POST',body:{note}}); await load(); render(); toast('الطلب اترفض'); }catch(e){toast(e.message);}
}
async function saveRole(){
  try{
    const phone=$('#role-phone').value.trim(), role=$('#role-pick').value, shopId=$('#role-shop').value;
    if(!/^01\d{9}$/.test(phone)) return toast('اكتب رقم موبايل صحيح');
    if(role==='owner'&&!shopId) return toast('اختار محل صاحب المحل');
    await api('/api/admin/role',{method:'POST',body:{phone,role,shopId:shopId?+shopId:null}});
    $('#role-phone').value='';
    toast('اتغيّرت الصلاحية');
  }catch(e){toast(e.message);}
}
async function walletTopup(){
  try{
    const phone=lat($('#wl-phone').value).trim(), amount=+lat($('#wl-amt').value);
    if(!/^01\d{9}$/.test(phone)) return toast('اكتب رقم موبايل صحيح');
    if(!(amount>0)) return toast('اكتب المبلغ');
    const r=await api('/api/admin/wallet/topup',{method:'POST',body:{phone,amount}});
    $('#wl-phone').value='';$('#wl-amt').value='';
    await load(); render();
    toast('اتشحن '+money(r.balance)+' رصيد للرقم ده');
  }catch(e){toast(e.message);}
}
async function walletCodes(){
  try{
    const amount=+lat($('#wl-code-amt').value), count=+lat($('#wl-code-n').value)||1;
    if(!(amount>0)) return toast('اكتب قيمة الكود');
    const r=await api('/api/admin/wallet/codes',{method:'POST',body:{amount,count}});
    S.codes=null; await load(); render();
    toast('اتولد '+num(r.codes.length)+' كود بـ'+money(amount));
  }catch(e){toast(e.message);}
}
async function bulkItems(){
  const shopId=+$('#bulk-shop').value, text=$('#bulk-text').value;
  if(!text.trim())return toast('الصق الأصناف الأول');
  try{
    const r=await api('/api/admin/items/bulk',{method:'POST',body:{shopId,text}});
    $('#bulk-out').textContent='اتضاف '+num(r.added)+' صنف'+(r.skipped?(' · اتخطى '+num(r.skipped)):'');
    $('#bulk-text').value='';
    toast('اتضافت '+num(r.added)+' صنف في '+r.shop);
    await load(); render();
  }catch(e){toast(e.message);}
}
async function saveFees(){
  const toLatin=(v)=>String(v).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  const rows=[...document.querySelectorAll('.tierrow')];
  const tiers=rows.map(r=>({max:+toLatin(r.querySelector('.tier-max').value),fee:+toLatin(r.querySelector('.tier-fee').value)})).filter(t=>t.max>0);
  if(!tiers.length)return toast('حط شريحة واحدة على الأقل');
  try{ S.fees=await api('/api/admin/settings',{method:'POST',body:{delivery:tiers[0].fee,service:+toLatin($('#fee-s').value),multi:+toLatin($('#fee-m').value),tiers}});
    toast('اتحفظت الرسوم');render();}catch(e){toast(e.message);}
}
function addTier(){
  const box=document.getElementById('tier-rows'); if(!box)return;
  const last=[...box.querySelectorAll('.tier-max')].map(i=>+String(i.value).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d))).pop()||0;
  const div=document.createElement('div');
  div.className='fees tierrow';
  div.innerHTML='<div><div class="tiny muted" style="margin-bottom:4px">لحد (كم)</div><input class="input tier-max" value="'+num(last+5)+'" inputmode="decimal"></div><div><div class="tiny muted" style="margin-bottom:4px">السعر (ج)</div><input class="input tier-fee" value="'+num(40)+'" inputmode="decimal"></div>';
  box.appendChild(div);
}
async function doAssign(orderId,courierId){
  try{await api('/api/admin/orders/'+orderId+'/assign',{method:'POST',body:{courierId:+courierId}});await load();render();toast('تم تعيين المندوب');}catch(e){toast(e.message);}
}
async function sendOrder(){
  const f=S.form;
  f.phone=$('#f-phone').value.trim(); f.address=$('#f-addr').value.trim(); f.shopId=+$('#f-shop').value;
  const items=Object.entries(f.items).map(([id,qty])=>({id:+id,qty}));
  if(!items.length)return toast('ضيف أصناف');
  if(!f.phone)return toast('اكتب موبايل العميل');
  try{await api('/api/admin/orders',{method:'POST',body:{customerPhone:f.phone,shopId:f.shopId,items,address:f.address}});
    S.form=null;await load();render();toast('اتبعت للعميل يوافق');}catch(e){toast(e.message);}
}
setInterval(async()=>{const a=document.activeElement;if(a&&(a.tagName==='INPUT'||a.tagName==='TEXTAREA'))return;if(S.me&&S.me.role==='admin'&&!S.form){try{await load();render();}catch(e){}}},5000);
boot();
