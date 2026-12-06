(()=>{
const $=(s,r=document)=>r.querySelector(s), app=$('#app'), C=window.CONFIG||{};
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const store=(st,k,v)=>{try{if(v===undefined){const x=st.getItem(k);return x?JSON.parse(x):null}st.setItem(k,JSON.stringify(v));return true}catch(e){return null}};
const LS=(k,v)=>store(localStorage,k,v), SS=(k,v)=>store(sessionStorage,k,v);
const paras=a=>String(a.text||'').split(/\r?\n+/).filter(s=>s.trim());
const words=a=>String(a.text||'').split(/\s+/).filter(Boolean).length;
const qre=q=>reEsc(q.trim()).replace(/['’‘ʻʼ`´]/g,"['’‘ʻʼ`´]");
const hl=(t,q)=>{let o='',l=0;String(t).replace(new RegExp(qre(q),'gi'),(m,i)=>{o+=esc(t.slice(l,i))+'<mark>'+esc(m)+'</mark>';l=i+m.length;return m});return o+esc(t.slice(l))};
const LOGIN_RE=/^[A-Za-z0-9_.-]{4,20}$/, LOGIN_MSG="Login 4–20 ta belgidan iborat bo'lib, faqat harf, raqam, _ . - bo'lishi kerak.";
const nowAt=()=>new Date().toLocaleString('uz-UZ');
const DBKEY='ziyo_db_v2';

const PID=(C.PANTRY_ID||'').trim(), BASKET=C.BASKET||'ziyo_v2';
const BASE=()=>`https://getpantry.cloud/apiv1/pantry/${encodeURIComponent(PID)}/basket/${encodeURIComponent(BASKET)}`;
const configured=()=>!!PID;

const emptyDB=()=>({
  super:{user:'ilhom123',pass:'ilhom123'},
  admins:[{login:'ilhom123',pass:'ilhom123',active:true,at:'—'}],
  articles:[],meta:null,v:0
});

let ARTS=[],SRC="Ma'lumot yo'q",V=0,tok='',META=null,SERR='',READY=false,cloudDB=null;

const setData=d=>{
  const list=Array.isArray(d.list)?d.list:(Array.isArray(d.articles)?d.articles:[]);
  ARTS=list;V=d.v||0;META=d.meta||null;
  SRC=META?`Excel fayl: ${META.name} (${META.at})`:"Ma'lumot yo'q";
  LS('cache',{list:ARTS,v:V,meta:META});
};
const CA=LS('cache');
if(CA&&Array.isArray(CA.list)){setData(CA);READY=true}

function normalize(d){
  if(!d||typeof d!=='object')d=emptyDB();
  if(!d.super||typeof d.super!=='object')d.super={user:'ilhom123',pass:'ilhom123'};
  if(!d.super.user)d.super.user='ilhom123';
  if(d.super.pass==null||d.super.pass==='')d.super.pass='ilhom123';
  if(!Array.isArray(d.admins))d.admins=[];
  // Birinchi admin yo'q bo'lsa — dastlabki admin
  if(!d.admins.length)d.admins=[{login:'ilhom123',pass:'ilhom123',active:true,at:'—'}];
  if(!Array.isArray(d.articles))d.articles=[];
  if(d.v==null||isNaN(+d.v))d.v=0;
  d.meta=d.meta||null;
  delete d._metadata;
  return d;
}

function localGet(){return normalize(LS(DBKEY)||emptyDB())}
function localPut(d){LS(DBKEY,normalize(d))}

async function pantryGet(){
  if(!configured())return null;
  try{
    const r=await fetch(BASE(),{cache:'no-store'});
    if(r.status===404)return null;
    if(!r.ok)return null;
    return JSON.parse(await r.text());
  }catch(e){return null}
}
async function pantryPut(data){
  if(!configured())return false;
  const body=JSON.stringify(data);
  try{
    let r=await fetch(BASE(),{method:'PUT',headers:{'Content-Type':'application/json'},body});
    if(r.status===404)r=await fetch(BASE(),{method:'POST',headers:{'Content-Type':'application/json'},body});
    return r.ok;
  }catch(e){return false}
}

async function loadCloud(){
  // Avval Pantry, keyin local, oxirida default
  let d=await pantryGet();
  if(!d)d=localGet();
  d=normalize(d);
  // Agar pantry bo'sh/yangi bo'lsa — seed yozamiz
  cloudDB=d;
  localPut(d);
  pantryPut(d); // background, limit bo'lsa ham login ishlaydi
  setData({list:d.articles,v:d.v,meta:d.meta});
  return d;
}

async function saveCloud(mutate){
  const base=cloudDB?normalize(JSON.parse(JSON.stringify(cloudDB))):await loadCloud();
  mutate(base);
  base.v=(Number(base.v)||0)+1;
  delete base._metadata;
  cloudDB=base;
  localPut(base);
  const ok=await pantryPut(base);
  setData({list:base.articles,v:base.v,meta:base.meta});
  if(!ok){
    // local saqlandi; pantry keyinroq
  }
  return base;
}

const api=async(a,body)=>{
  const b=body||{},bad=(error,c=400)=>({error,c});
  try{
    if(a==='articles'){
      if(!cloudDB)await loadCloud();
      return {v:cloudDB.v,meta:cloudDB.meta,list:cloudDB.articles,c:200};
    }
    if(a==='login'){
      const d=await loadCloud();
      const login=String(b.login||'').trim();
      const pass=String(b.pass||'');
      const panel=String(b.panel||'');
      let role='',who='';
      // Super panel — faqat super
      if(panel==='super'){
        if(login===d.super.user && pass===d.super.pass){role='super';who=login}
      }else{
        // Admin panel — faqat adminlar ro'yxati
        const ad=(d.admins||[]).find(x=>x.login===login && x.pass===pass);
        if(ad){
          if(!ad.active)return bad('Hisob bloklangan. Superadminga murojaat qiling.',403);
          role='admin';who=login;
        }
      }
      if(!role)return bad("Login yoki parol noto'g'ri",401);
      tok='t_'+Math.random().toString(36).slice(2)+Date.now().toString(36);
      SS('ziyo_sess_'+tok,{role,login:who});
      return {token:tok,role,c:200};
    }
    const current=tok?SS('ziyo_sess_'+tok):null;
    const need=(superOnly=false)=>{
      if(!current)return bad('Sessiya tugadi. Qayta kiring.',401);
      if(current.role==='admin'){
        const ad=(cloudDB&&cloudDB.admins||[]).find(x=>x.login===current.login);
        if(!ad||!ad.active)return bad("Hisob bloklangan yoki o'chirilgan.",401);
      }
      if(superOnly&&current.role!=='super')return bad("Ruxsat yo'q.",403);
      return null;
    };
    if(a==='logout'){if(tok)SS('ziyo_sess_'+tok,null);return {ok:true,c:200}}
    if(a==='upload'){
      const e=need();if(e)return e;
      const list=(Array.isArray(b.list)?b.list:[]).filter(x=>x&&String(x.title||'').trim()&&String(x.text||'').trim())
        .slice(0,5000).map((x,i)=>({id:i+1,title:String(x.title).trim().slice(0,300),text:String(x.text).trim().slice(0,200000)}));
      if(!list.length)return bad('Faylda maqola topilmadi.');
      await saveCloud(d=>{d.articles=list;d.meta={name:String(b.name||'Excel').slice(0,200),at:nowAt()}});
      return {v:cloudDB.v,meta:cloudDB.meta,list:cloudDB.articles,c:200};
    }
    if(a==='clear'){
      const e=need();if(e)return e;
      await saveCloud(d=>{d.articles=[];d.meta=null});
      return {v:cloudDB.v,meta:null,list:[],c:200};
    }
    if(a==='admins'){
      const e=need(true);if(e)return e;
      if(!cloudDB)await loadCloud();
      const weak=cloudDB.super.user==='ilhom123'&&cloudDB.super.pass==='ilhom123';
      return {admins:cloudDB.admins.map(({login,active,at})=>({login,active:!!active,at:at||''})),weak,c:200};
    }
    if(a==='admin_add'){
      const e=need(true);if(e)return e;
      const l=String(b.login||'').trim(),p=String(b.pass||'');
      if(!LOGIN_RE.test(l))return bad(LOGIN_MSG);
      if(!cloudDB)await loadCloud();
      if(cloudDB.admins.some(x=>x.login.toLowerCase()===l.toLowerCase()))
        return bad('Bu login band. Boshqa login tanlang.');
      if(p.length<6)return bad("Parol kamida 6 ta belgidan iborat bo'lishi kerak.");
      await saveCloud(d=>d.admins.push({login:l,pass:p,active:true,at:new Date().toLocaleDateString('uz-UZ')}));
      return {admins:cloudDB.admins.map(({login,active,at})=>({login,active:!!active,at:at||''})),c:200};
    }
    if(a==='admin_edit'){
      const e=need(true);if(e)return e;
      if(!cloudDB)await loadCloud();
      const x=cloudDB.admins.find(y=>y.login===b.old);
      if(!x)return bad('Admin topilmadi.',404);
      const l=String(b.login||'').trim(),p=String(b.pass||'');
      if(!LOGIN_RE.test(l))return bad(LOGIN_MSG);
      if(cloudDB.admins.some(y=>y!==x&&y.login.toLowerCase()===l.toLowerCase()))
        return bad('Bu login band. Boshqa login tanlang.');
      if(p&&p.length<6)return bad("Parol kamida 6 ta belgidan iborat bo'lishi kerak.");
      await saveCloud(()=>{x.login=l;if(p)x.pass=p});
      return {admins:cloudDB.admins.map(({login,active,at})=>({login,active:!!active,at:at||''})),c:200};
    }
    if(a==='admin_toggle'){
      const e=need(true);if(e)return e;
      if(!cloudDB)await loadCloud();
      const x=cloudDB.admins.find(y=>y.login===b.login);
      if(!x)return bad('Admin topilmadi.',404);
      await saveCloud(()=>{x.active=!x.active});
      return {admins:cloudDB.admins.map(({login,active,at})=>({login,active:!!active,at:at||''})),c:200};
    }
    if(a==='admin_del'){
      const e=need(true);if(e)return e;
      await saveCloud(d=>{d.admins=d.admins.filter(y=>y.login!==b.login);if(!d.admins.length)d.admins=[{login:'ilhom123',pass:'ilhom123',active:true,at:'—'}]});
      return {admins:cloudDB.admins.map(({login,active,at})=>({login,active:!!active,at:at||''})),c:200};
    }
    if(a==='super_change'){
      const e=need(true);if(e)return e;
      if(!cloudDB)await loadCloud();
      if(String(b.current||'')!==cloudDB.super.pass)return bad("Joriy parol noto'g'ri.");
      const l=String(b.login||'').trim()||cloudDB.super.user;
      const p=String(b.pass||'');
      if(!LOGIN_RE.test(l))return bad(LOGIN_MSG);
      if(p&&p.length<6)return bad("Yangi parol kamida 6 ta belgidan iborat bo'lishi kerak.");
      if(!String(b.login||'').trim()&&!p)return bad("Hech narsa o'zgartirilmadi.");
      await saveCloud(d=>{d.super.user=l;if(p)d.super.pass=p});
      tok='';
      return {ok:true,c:200};
    }
    return bad("Noma'lum amal.",404);
  }catch(err){
    return {error:err.message||'Xatolik',c:0,net:1};
  }
};

let xp;const loadX=()=>window.XLSX?Promise.resolve():xp||(xp=new Promise((res,rej)=>{
  const u=['js/xlsx.full.min.js','https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'];let i=0;
  const t=()=>{if(i>=u.length){xp=null;return rej(new Error('xlsx'))}const s=document.createElement('script');s.src=u[i++];s.onload=()=>res();s.onerror=()=>{s.remove();t()};document.head.appendChild(s)};t()}));
const nz=t=>String(t==null?'':t).toLowerCase().replace(/[’‘ʻʼ`´]/g,"'").replace(/\s+/g,' ').trim();
function parse(rows){
  rows=rows.map(r=>r.map(c=>String(c==null?'':c).trim()));
  let ti=-1,xi=-1,st=0;
  for(let i=0;i<Math.min(rows.length,15);i++){
    const l=rows[i].map(nz);
    const a=l.findIndex(c=>/^(maqola nomi|maqola|maqola sarlavhasi|nomi|sarlavha|mavzu|title)$/.test(c));
    const b=l.findIndex(c=>/^(matn|matni|maqola matni|text|content)$/.test(c));
    if(a>-1&&b>-1&&a!==b){ti=a;xi=b;st=i+1;break}
  }
  const out=[];
  rows.slice(st).forEach(r=>{
    let t,x;
    if(ti>-1){t=r[ti];x=r[xi]}
    else{const f=r.filter(Boolean);t=f[0];x=f.slice(1).join('\n')}
    if(t&&x)out.push({id:out.length+1,title:t,text:x});
  });
  return out;
}
const readWb=async buf=>{
  await loadX();
  const wb=XLSX.read(buf,{type:'array'});
  for(const n of wb.SheetNames){
    const l=parse(XLSX.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:''}));
    if(l.length)return l;
  }
  return [];
};

async function refresh(){
  try{
    const remote=await pantryGet();
    if(remote){
      const d=normalize(remote);
      // merge: pantry as source of truth when available
      cloudDB=d;localPut(d);
      const ch=JSON.stringify(d.articles)!==JSON.stringify(ARTS)||JSON.stringify(d.meta||null)!==JSON.stringify(META);
      setData({list:d.articles,v:d.v,meta:d.meta});SERR='';return ch;
    }
    if(!cloudDB)await loadCloud();
    SERR='';return false;
  }catch(e){SERR='';return false}
}
const adminRoute=()=>/^#\/(admin|superadmin)/.test(location.hash);
async function sync(){
  const first=!READY;
  if(!first&&document.hidden)return;
  const ch=await refresh();READY=true;
  if(adminRoute()||(location.hash.startsWith('#/search')&&document.activeElement&&document.activeElement.id==='si'))return;
  if(ch||first)route(true);
}

function badSpell(q){return q.toLowerCase().split(/\s+/).filter(Boolean).some(w=>{const x=w.replace(/ch/g,'');
  return /[cw]/.test(x)||/(.)\1\1/.test(w)||/[0-9_@#$%^&*+=<>{}\[\]\\|~]/.test(w)||(w.length>3&&!/[aeiouаеиоуёюя]/.test(w))})}
function search(q){q=q.trim();const out=[];if(q.length<2)return out;const r=new RegExp(qre(q),'gi');
  ARTS.forEach(a=>paras(a).forEach((p,pi)=>{const ms=[...p.matchAll(r)];if(!ms.length)return;const m=ms[0];
  const wi=p.slice(0,m.index).split(/\s+/).filter(Boolean).length+1,s=Math.max(0,m.index-50),e=Math.min(p.length,m.index+q.length+70);
  out.push({a,pi,wi,n:ms.length,snip:(s?'…':'')+p.slice(s,e)+(e<p.length?'…':'')})}));return out}

const notFound=()=>`<div class="nf"><h1>Sahifa topilmadi</h1><div class="hero-btns"><a class="btn" href="#/">Bosh sahifa</a></div></div>`;
const spellBox=(q,isBad)=>`<div class="spell"><b>Tekshiring</b><p>${isBad?`«${esc(q)}» imloga mos kelmasligi mumkin.`:`«${esc(q)}» topilmadi.`}</p></div>`;
const empty=()=>`<div class="empty"><h2>${READY?"Maqolalar yo'q":'Yuklanmoqda…'}</h2><p>${READY?'Excel yuklang.':'Kuting…'}</p></div>`;
const card=a=>{const p=paras(a)[0]||'';return `<a class="card" href="#/article/${a.id}"><h3>${esc(a.title)}</h3><p>${esc(p.slice(0,120))}${p.length>120?'…':''}</p><span class="go">O'qish →</span></a>`};

function vHome(){
  app.innerHTML=`<div class="wrap"><section class="hero"><div><h1>Har bir so'z ortida <span>katta olam</span> bor</h1>
  <p>Ziyo — 8-sinf o'quvchilari uchun maqolalar.</p>
  <div class="hero-btns"><a class="btn" href="#/search">Qidirish</a><a class="btn alt" href="#/articles">Maqolalar</a></div></div>
  <figure class="pic"><img src="assets/hero.svg" alt=""></figure></section>
  <h2 class="sec">So'nggi maqolalar</h2>${ARTS.length?`<div class="grid">${ARTS.slice(-6).reverse().map(card).join('')}</div>
  <div class="more"><a class="btn" href="#/articles">Barcha (${ARTS.length})</a></div>`:empty()}</div>`}
const vList=()=>app.innerHTML=`<div class="wrap page"><h1>Barcha maqolalar</h1>${ARTS.length?`<div class="grid">${ARTS.map(card).join('')}</div>`:empty()}</div>`;
function vArt(id,q){const i=ARTS.findIndex(x=>x.id==id);if(i<0)return READY&&ARTS.length?vNF():app.innerHTML=`<div class="wrap page">${empty()}</div>`;const a=ARTS[i],pv=ARTS[i-1],nx=ARTS[i+1];
  app.innerHTML=`<div class="wrap page"><a class="back" href="#/articles">← Orqaga</a><h1 style="margin-top:12px">${esc(a.title)}</h1>
  <article class="doc">${paras(a).map((p,k)=>`<p id="p${k+1}">${q?hl(p,q):esc(p)}</p>`).join('')}</article>
  <nav class="pn">${pv?`<a href="#/article/${pv.id}"><small>← Oldingi</small>${esc(pv.title)}</a>`:'<span></span>'}${nx?`<a href="#/article/${nx.id}" style="text-align:right"><small>Keyingi →</small>${esc(nx.title)}</a>`:''}</nav></div>`;
  const m=$('mark');if(m)setTimeout(()=>m.scrollIntoView({block:'center',behavior:'smooth'}),100)}
const vNF=()=>app.innerHTML=`<div class="wrap page">${notFound()}</div>`;
const vAbout=()=>app.innerHTML=`<div class="wrap page"><h1>Biz haqimizda</h1><p class="lead">Ziyo — 8-sinf o'quv maskani.</p>
<div class="hero-btns"><a class="btn" href="#/articles">Maqolalar</a><a class="btn alt" href="#/search">Qidirish</a></div></div>`;
function vSearch(q){
  app.innerHTML=`<div class="wrap page"><h1>Qidiruv</h1><form id="sf" class="sbox"><input id="si" type="search" autocomplete="off" placeholder="So'z…" value="${esc(q)}"><button class="btn">Qidirish</button></form><div id="res"></div></div>`;
  const i=$('#si');i.focus();let t;
  const run=v=>{const res=$('#res'),s=v.trim();history.replaceState(null,'','#/search'+(s?'?q='+encodeURIComponent(s):''));
    if(!s){res.innerHTML='<p class="info">So\'z yozing.</p>';return}
    if(s.length<2){res.innerHTML='<p class="info">Kamida 2 belgi.</p>';return}
    if(!ARTS.length){res.innerHTML=empty();return}
    const r=search(s);if(!r.length){res.innerHTML=spellBox(s,badSpell(s));return}
    const tot=r.reduce((x,y)=>x+y.n,0);
    res.innerHTML=`<p class="info"><b>${r.length}</b> xatboshi, <b>${tot}</b> marta</p>`+r.map(x=>`<a class="res" href="#/article/${x.a.id}?q=${encodeURIComponent(s)}"><h3>${esc(x.a.title)}</h3><span class="loc">${x.pi+1}-xatboshi</span><p>${hl(x.snip,s)}</p></a>`).join('')};
  i.oninput=()=>{clearTimeout(t);t=setTimeout(()=>run(i.value),150)};
  $('#sf').onsubmit=e=>{e.preventDefault();run(i.value)};run(q)}

const ok=t=>`<p class="ok">${t}</p>`,er=t=>`<div class="err">${t}</div>`,inf=t=>`<p class="info">${t}</p>`;
let auth='',note='';
const randPass=()=>{const a=new Uint32Array(10),cs='abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';crypto.getRandomValues(a);return Array.from(a,n=>cs[n%cs.length]).join('')};
const logout=()=>{if(tok)api('logout',{});tok='';auth=''};
const expired=m=>{tok='';auth='';note=m?er(esc(m)):'';route(true)};

function loginForm(title,fn){
  const msg=note;note='';
  // autocomplete o'chirilgan, value yo'q — brauzer o'zi to'ldirmasligi uchun
  app.innerHTML=`<div class="wrap page"><form id="lf" class="box login" autocomplete="off">
    <h1>${title}</h1>${msg}
    <label for="u">Login</label>
    <input id="u" name="ziyo_user_${Date.now()}" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" required>
    <label for="p">Parol</label>
    <input id="p" name="ziyo_pass_${Date.now()}" type="password" autocomplete="new-password" required>
    <button class="btn" style="margin-top:16px">Kirish</button>
    <div id="le" role="alert"></div>
  </form></div>`;
  const u=$('#u');u.value='';u.focus();
  $('#lf').onsubmit=e=>{e.preventDefault();fn(u.value.trim(),$('#p').value,$('#le'))};
}

async function doLogin(panel,path,L,u,p,after){
  L.innerHTML=inf('Tekshirilmoqda…');
  const d=await api('login',{panel,login:u,pass:p});
  if(d.error)return L.innerHTML=er(esc(d.error));
  if(location.hash.split('?')[0]!=='#'+path){tok=d.token;logout();return}
  tok=d.token;auth=path;after();
}

function panel(msg=''){
  return `<div class="stats"><div>Maqolalar: ${ARTS.length}</div><div>So'zlar: ${ARTS.reduce((n,a)=>n+words(a),0)}</div></div>${inf(`Manba: <b>${esc(SRC)}</b>`)}
  <div class="box tw"><table><tr><th>#</th><th>Maqola</th><th>So'z</th><th></th></tr>${ARTS.map(a=>`<tr><td>${a.id}</td><td>${esc(a.title)}</td><td>${words(a)}</td><td><a class="btn sm alt" href="#/article/${a.id}">Ko'rish</a></td></tr>`).join('')||'<tr><td colspan="4" class="hint">Excel yuklang.</td></tr>'}</table></div>
  <div class="box" style="margin-top:20px"><h2>Excel</h2><p class="info">Ustunlar: <b>maqola nomi</b>, <b>matn</b></p>${msg}<div id="xs"></div>
  <div class="row"><label class="btn" style="margin:0">Excel yuklash<input id="xf" type="file" accept=".xlsx,.xls" hidden></label>${ARTS.length?'<button class="btn alt" data-a="rm">O\'chirish</button>':''}</div></div>`}
function bindPanel(rr){
  const xf=$('#xf');if(!xf)return;
  xf.onchange=async e=>{
    const f=e.target.files&&e.target.files[0];if(!f)return;
    $('#xs').innerHTML=inf('Yuklanmoqda…');
    let list;
    try{const buf=await f.arrayBuffer();e.target.value='';list=await readWb(buf)}
    catch(x){return rr(er(x&&x.message==='xlsx'?'Excel kutubxonasi yuklanmadi.':'Fayl o\'qilmadi.'))}
    if(!list.length)return rr(er('Maqola topilmadi.'));
    const d=await api('upload',{name:f.name,list});
    if(d.c===401)return expired(d.error);
    if(d.error)return rr(er(esc(d.error)));
    setData(d);READY=true;rr(ok(d.list.length+' ta maqola saqlandi.'));
  };
}
async function removeData(rr){
  if(!confirm("O'chirilsinmi?"))return;
  const d=await api('clear',{});
  if(d.c===401)return expired(d.error);
  if(d.error)return rr(er(esc(d.error)));
  setData(d);rr(inf("O'chirildi."));
}

function vAdmin(msg=''){
  if(auth!=='/admin')return loginForm('Admin kirish',(u,p,L)=>doLogin('admin','/admin',L,u,p,()=>vAdmin()));
  app.innerHTML=`<div class="wrap page"><div class="row" style="justify-content:space-between"><h1 style="margin:0">Admin panel</h1><button class="btn sm danger" data-a="out">Chiqish</button></div>${panel(msg)}</div>`;
  bindPanel(m=>vAdmin(m));
  app.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;if(b.dataset.a=='out'){logout();vAdmin()}else if(b.dataset.a=='rm')removeData(m=>vAdmin(m))}}

async function vSuper(o={}){
  if(auth!=='/superadmin'){if(o.login)note=o.login;return loginForm('Superadmin kirish',(u,p,L)=>doLogin('super','/superadmin',L,u,p,()=>vSuper()))}
  const r=await api('admins',{});
  if(auth!=='/superadmin')return;
  if(r.c===401)return expired(r.error);
  if(r.error)return app.innerHTML=`<div class="wrap page">${er(esc(r.error))}</div>`;
  const L=r.admins||[],on=L.filter(a=>a.active).length,E=o.ed?L.find(a=>a.login===o.ed):null;
  const act=async(a,body,msg,keep)=>{const d=await api(a,body);if(d.c===401)return expired(d.error);vSuper(d.error?{am:er(esc(d.error)),ed:keep}:{am:ok(msg)})};
  const form=E?`<form id="ef" class="box" autocomplete="off"><h2>Adminni tahrirlash</h2>
    <label>Login</label><input id="el" value="${esc(E.login)}" autocomplete="off" required>
    <label>Yangi parol</label><input id="ep" type="password" autocomplete="new-password" placeholder="Bo'sh = o'zgarmaydi">
    <div class="row"><button class="btn">Saqlash</button><button type="button" class="btn alt sm" data-a="gen2">Parol</button><button type="button" class="btn alt sm" data-a="cancel">Bekor</button></div></form>`
  :`<form id="af" class="box" autocomplete="off"><h2>Yangi admin</h2>
    <label>Login</label><input id="nl" autocomplete="off" required>
    <label>Parol</label><input id="np" type="password" autocomplete="new-password" required>
    <div class="row"><button class="btn">Qo'shish</button><button type="button" class="btn alt sm" data-a="gen">Parol</button></div></form>`;
  app.innerHTML=`<div class="wrap page"><div class="sa-top"><h1 style="margin:0">Superadmin panel<span class="role">SUPERADMIN</span></h1><button class="btn sm danger" data-a="out">Chiqish</button></div>
  ${r.weak?er("Superadmin hali standart parolda (ilhom123). Pastdan o'zgartiring."):''}${panel(o.pm||'')}
  <h2 class="sec" style="margin-top:44px">Adminlar</h2>
  <div class="tiles"><div class="tile"><b>${L.length}</b><span>Jami</span></div><div class="tile"><b>${on}</b><span>Faol</span></div><div class="tile"><b>${L.length-on}</b><span>Blok</span></div></div>${o.am||''}
  <div class="sa-grid">${form}
  <div class="box tw"><h2>Ro'yxat</h2><table><tr><th>Admin</th><th>Holat</th><th>Sana</th><th>Amallar</th></tr>
  ${L.map(a=>`<tr><td><span class="av">${esc((a.login[0]||'?').toUpperCase())}</span>${esc(a.login)}</td><td><span class="badge ${a.active?'on':'off'}">${a.active?'Faol':'Blok'}</span></td><td>${esc(a.at||'—')}</td><td><div class="acts"><button class="btn sm alt" data-a="edit" data-l="${esc(a.login)}">Tahrir</button><button class="btn sm alt" data-a="tg" data-l="${esc(a.login)}">${a.active?'Blok':'Yoqish'}</button><button class="btn sm danger" data-a="del" data-l="${esc(a.login)}">O'chirish</button></div></td></tr>`).join('')||'<tr><td colspan="4" class="hint">Admin yo\'q.</td></tr>'}</table></div></div>
  <h2 class="sec" style="margin-top:44px">Superadmin login / parol</h2>
  <form id="cf" class="box" style="max-width:420px" autocomplete="off">${o.cm||''}
    <label>Joriy parol</label><input id="cp" type="password" autocomplete="new-password" required>
    <label>Yangi login</label><input id="cl" autocomplete="off" placeholder="Bo'sh = o'zgarmaydi">
    <label>Yangi parol</label><input id="c1" type="password" autocomplete="new-password">
    <label>Takror</label><input id="c2" type="password" autocomplete="new-password">
    <div class="row"><button class="btn">Saqlash</button></div></form></div>`;
  bindPanel(m=>vSuper({pm:m}));
  const af=$('#af'),ef=$('#ef');
  if(af)af.onsubmit=e=>{e.preventDefault();const l=$('#nl').value.trim(),p=$('#np').value;
    if(!LOGIN_RE.test(l))return vSuper({am:er(LOGIN_MSG)});
    if(p.length<6)return vSuper({am:er('Parol kamida 6 belgi.')});
    act('admin_add',{login:l,pass:p},`«${esc(l)}» qo'shildi`)};
  if(ef)ef.onsubmit=e=>{e.preventDefault();const l=$('#el').value.trim(),p=$('#ep').value;
    if(!LOGIN_RE.test(l))return vSuper({ed:o.ed,am:er(LOGIN_MSG)});
    if(p&&p.length<6)return vSuper({ed:o.ed,am:er('Parol kamida 6 belgi.')});
    act('admin_edit',{old:o.ed,login:l,pass:p},'Yangilandi',o.ed)};
  $('#cf').onsubmit=async e=>{e.preventDefault();
    const cp=$('#cp').value,l=$('#cl').value.trim(),n1=$('#c1').value,n2=$('#c2').value,cm=t=>vSuper({cm:er(t)});
    if(l&&!LOGIN_RE.test(l))return cm(LOGIN_MSG);
    if(n1||n2){if(n1.length<6)return cm('Parol kamida 6 belgi.');if(n1!==n2)return cm('Parollar mos emas.')}
    if(!l&&!n1)return cm("Hech narsa o'zgarmadi.");
    const d=await api('super_change',{current:cp,login:l,pass:n1});
    if(d.c===401)return expired(d.error);
    if(d.error)return cm(esc(d.error));
    tok='';auth='';vSuper({login:ok("Saqlandi. Yangi login/parol bilan kiring.")})};
  app.onclick=e=>{const b=e.target.closest('[data-a]');if(!b)return;const a=b.dataset.a,l=b.dataset.l;
    if(a=='out'){logout();vSuper()}
    else if(a=='rm')removeData(m=>vSuper({pm:m}));
    else if(a=='gen')$('#np').value=randPass();
    else if(a=='gen2')$('#ep').value=randPass();
    else if(a=='edit')vSuper({ed:l});
    else if(a=='cancel')vSuper();
    else if(a=='tg')act('admin_toggle',{login:l},'Holat o\'zgardi');
    else if(a=='del'){if(confirm(`«${l}» o'chirilsinmi?`))act('admin_del',{login:l},"O'chirildi")}}
}

function route(keep){app.onclick=null;const h=location.hash.slice(1)||'/',[path,qs]=h.split('?'),p=new URLSearchParams(qs||''),m=path.match(/^\/article\/(\d+)$/);
  if(auth&&auth!==path)logout();
  if(path=='/')vHome();else if(path=='/articles')vList();else if(path=='/about')vAbout();else if(path=='/search')vSearch(p.get('q')||'');else if(m)vArt(m[1],p.get('q')||'');else if(path=='/admin')vAdmin();else if(path=='/superadmin')vSuper();else vNF();
  const key=m?'/articles':path;document.querySelectorAll('.nav a').forEach(a=>a.classList.toggle('on',a.getAttribute('href')=='#'+key));
  if(!keep&&!(m&&p.get('q'))&&path!='/search')window.scrollTo(0,0)}
addEventListener('hashchange',()=>route());

const root=document.documentElement,th=$('#theme'),setT=t=>{root.dataset.theme=t;th.setAttribute('aria-checked',t=='dark');LS('theme',t)};
setT(LS('theme')||(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));th.onclick=()=>setT(root.dataset.theme=='dark'?'light':'dark');
$('#yr').textContent=new Date().getFullYear();
addEventListener('keydown',e=>{if(e.key=='/'&&!/INPUT|TEXTAREA/.test(document.activeElement.tagName)){e.preventDefault();location.hash='#/search'}});
const upb=$('#up');addEventListener('scroll',()=>{const h=scrollY<400;if(upb.hidden!==h)upb.hidden=h},{passive:true});upb.onclick=()=>scrollTo({top:0});

// Eski buzilgan local DB ni tozalash (bir marta)
try{
  const old=LS(DBKEY);
  if(old&&old.super&&old.super.pass&&old.super.pass!=='ilhom123'&&old.super.user==='ilhom123'){
    // foydalanuvchi o'zi o'zgartirgan bo'lishi mumkin — tegmaymiz
  }
}catch(e){}

route();
loadCloud().then(()=>{READY=true;route(true)}).catch(()=>{READY=true;route(true)});
setInterval(sync,(C.REFRESH_SEC||20)*1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});
})();
