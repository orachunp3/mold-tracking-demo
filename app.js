'use strict';
const LOGIN_SUFFIX='@mold-demo.example.com';
function normalizeLoginId(value){const id=value.trim().toLowerCase();if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(id))throw Error('ID는 영문·숫자·_·- 3~32자 (첫 글자 영문 또는 숫자)로 입력하세요.');return id;}
function authEmail(value){const id=value.trim().toLowerCase();return id.includes('@')?id:normalizeLoginId(id)+LOGIN_SUFFIX;}

const $=id=>document.getElementById(id);
let config=null, session=null, snapshot=null, busy=false;
const SESSION_KEY='mold-demo-session-v1';
let refreshing=null, loginToastTimer=null;
function saveSession(){try{if(!session||!config){sessionStorage.removeItem(SESSION_KEY);return;}sessionStorage.setItem(SESSION_KEY,JSON.stringify({url:config.url,access_token:session.access_token,refresh_token:session.refresh_token,expires_at:session.expires_at,user:{id:session.user.id,email:session.user.email}}));}catch{}}
function setSession(value){if(!value?.access_token||!value?.refresh_token||!value?.user?.id)throw Error('인증 응답 형식 오류');session={...value,expires_at:Number(value.expires_at)||Math.floor(Date.now()/1000)+Number(value.expires_in||0)};saveSession();}
function clearSession(){session=null;saveSession();}
function hideStatus(){$('status').hidden=true;$('status').textContent='';$('status').classList.remove('error');}
function hideLoginToast(){clearTimeout(loginToastTimer);$('loginToast').hidden=true;}
function showLoginToast(){hideLoginToast();$('loginToast').hidden=false;loginToastTimer=setTimeout(hideLoginToast,2200);}
function returnToLogin(message){clearSession();snapshot=null;stopScan();if(typeof resetMoveUI==='function')resetMoveUI();clearQr();if(typeof resetAdmin==='function')resetAdmin();$('dashboard').hidden=true;$('setup').hidden=true;$('login').hidden=!config;$('profile').textContent='';$('moldRows').replaceChildren();$('equipmentRows').replaceChildren();$('stats').replaceChildren();$('password').value='';hideLoginToast();if(message)status(message,true);}
async function refreshIfNeeded(){if(!session)return;if(session.expires_at>Math.floor(Date.now()/1000)+60)return;if(refreshing)return refreshing;const previous=session;refreshing=(async()=>{try{const res=await fetch(config.url+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:config.key,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:previous.refresh_token}),cache:'no-store'});if(!res.ok){if([400,401,403].includes(res.status)&&session===previous)returnToLogin('로그인 세션이 만료되었습니다. 다시 로그인하세요.');throw Error('인증 갱신 실패 ('+res.status+')');}const fresh=await res.json();if(session!==previous)throw Error('로그인 상태가 변경되었습니다.');if(fresh.user?.id!==previous.user.id){returnToLogin('인증 계정이 일치하지 않습니다. 다시 로그인하세요.');throw Error('인증 계정 불일치');}setSession(fresh);}finally{refreshing=null;}})();return refreshing;}

function status(message,error=false){$('status').hidden=false;$('status').textContent=message;$('status').classList.toggle('error',error);}
function validateConfig(url,key){const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||u.search||u.hash||u.pathname!=='/')throw Error('HTTPS 프로젝트 기본 URL만 입력하세요.');if(key.startsWith('sb_publishable_'))return {url:u.origin,key};try{const payload=JSON.parse(atob(key.split('.')[1].replace(/-/g,'+').replace(/_/g,'/')));if(payload.role==='anon')return {url:u.origin,key};}catch{}throw Error('Publishable key 또는 anon key만 사용할 수 있습니다.');}
async function request(path,options={}){if(session&&!path.startsWith('/auth/v1/token?'))await refreshIfNeeded();const headers={apikey:config.key,Accept:'application/json',...options.headers};if(session)headers.Authorization='Bearer '+session.access_token;if(options.body)headers['Content-Type']='application/json';const res=await fetch(config.url+path,{...options,headers,cache:'no-store'});const raw=await res.text();let data;try{data=JSON.parse(raw);}catch{data=raw;}if(!res.ok)throw Error(`${res.status}: ${data?.message||data?.msg||data?.error_description||data?.error||'요청 실패'}`);return data;}
async function all(table,select,filter=''){const rows=[];for(let offset=0;;offset+=100){const batch=await request(`/rest/v1/${table}?select=${select}&order=id.asc&limit=100&offset=${offset}${filter}`);if(!Array.isArray(batch))throw Error('조회 응답 형식 오류: '+table);rows.push(...batch);if(batch.length<100)return rows;}}
function label(loc,plants){if(!loc)return '위치 미확인';return [plants.get(loc.plant_id)?.name,loc.name].filter(Boolean).join(' / ');}
function row(target,cells){const tr=document.createElement('tr');for(const value of cells){const td=document.createElement('td');td.textContent=value??'—';tr.append(td);}target.append(tr);}
function renderMolds(){/* v0.8: paginated work-ui.js renders the visible list. */}
async function load(){stopScan();const [profiles,plants,locations,molds]=await Promise.all([all('profiles','id,display_name,department,job_title,role,active','&id=eq.'+encodeURIComponent(session.user.id)),all('plants','id,name,active','&active=eq.true'),all('locations','id,code,plant_id,name,kind,equipment_type,active,max_capacity','&active=eq.true'),all('molds','id,system_code,mold_code,revision,name,current_location_id,active','&active=eq.true')]);if(profiles.length!==1||!profiles[0].active)throw Error('활성 작업자 프로필이 없습니다. profiles 등록 및 권한을 확인하세요.');const p=profiles[0];snapshot={profile:p,role:p.role,plants:new Map(plants.map(x=>[x.id,x])),locations:new Map(locations.map(x=>[x.id,x])),molds};$('profile').textContent=`${p.display_name} / ${p.role}`;const eq=locations.filter(x=>x.kind==='equipment');$('stats').replaceChildren();for(const [name,count] of [['공장',plants.length],['설비',eq.length],['비설비 위치',locations.length-eq.length],['금형',molds.length]]){const div=document.createElement('div');div.className='stat';div.append(document.createTextNode(name));const b=document.createElement('strong');b.textContent=count;div.append(b);$('stats').append(div);}const occupied=new Map(molds.map(m=>[m.current_location_id,m]));$('equipmentRows').replaceChildren();for(const e of eq.sort((a,b)=>a.code.localeCompare(b.code)))row($('equipmentRows'),[e.code,label(e,snapshot.plants),e.equipment_type==='press'?'프레스':'사출',occupied.get(e.id)?.mold_code||'미점유']);renderMolds();renderQrControls();$('dashboard').hidden=false;hideStatus();if(typeof syncMoves==='function')await syncMoves().catch(e=>moveMessage('작업 조회 실패: '+e.message,true));if(typeof adminSessionChanged==='function')adminSessionChanged();}
async function guarded(fn){if(busy||(typeof moveLocked!=='undefined'&&moveLocked))return;busy=true;const buttons=[...document.querySelectorAll('button')];buttons.forEach(b=>b.disabled=true);try{await fn();}catch(e){status('오류: '+e.message,true);}finally{saveSession();busy=false;buttons.forEach(b=>b.disabled=false);if(typeof renderMove==='function')renderMove();}}
$('config').addEventListener('submit',e=>e.preventDefault());
$('loginForm').addEventListener('submit',e=>{e.preventDefault();guarded(async()=>{clearSession();snapshot=null;if(typeof resetAdmin==='function')resetAdmin();$('dashboard').hidden=true;const password=$('password').value;$('password').value='';setSession(await request('/auth/v1/token?grant_type=password',{method:'POST',body:JSON.stringify({email:authEmail($('email').value),password})}));try{await load();$('setup').hidden=true;$('login').hidden=true;showLoginToast();}catch(e){session=null;snapshot=null;$('dashboard').hidden=true;$('login').hidden=false;if(typeof resetAdmin==='function')resetAdmin();throw e;}});});
$('reload').addEventListener('click',()=>guarded(async()=>{if(!session)return;await load();}));
$('logout').addEventListener('click',()=>guarded(async()=>{try{await request('/auth/v1/logout?scope=local',{method:'POST'});}finally{stopScan();if(typeof resetMoveUI==='function')resetMoveUI();clearQr();clearSession();snapshot=null;if(typeof resetAdmin==='function')resetAdmin();$('dashboard').hidden=true;$('setup').hidden=true;$('login').hidden=false;$('moldRows').replaceChildren();$('equipmentRows').replaceChildren();$('stats').replaceChildren();$('profile').textContent='';hideLoginToast();status('로그아웃 완료');}}));
$('search').addEventListener('input',renderMolds);
// QR issuance and read-only lookup. Payload is independent of hosting environment.
const qrPattern=/^MT1:([ML]):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i;
function qrItems(kind){if(!snapshot)return [];if(kind==='M')return snapshot.molds.map(m=>({type:'M',id:m.id,code:m.mold_code,detail:[m.system_code,m.revision,m.name].filter(Boolean).join(' / ')})).sort((a,b)=>a.detail.localeCompare(b.detail));return [...snapshot.locations.values()].filter(l=>kind==='E'?l.kind==='equipment':l.kind!=='equipment').map(l=>({type:'L',id:l.id,code:l.code,detail:label(l,snapshot.plants)})).sort((a,b)=>a.code.localeCompare(b.code));}
function renderQrControls(){clearQr();const allowed=['manager','admin'].includes(snapshot.role);$('qrControls').hidden=!allowed;$('qrDenied').hidden=allowed;fillTargets();$('qrAll').textContent=`전체 ${snapshot.molds.length+snapshot.locations.size}개 발행`;}
function fillTargets(){const items=qrItems($('qrKind').value);$('qrTarget').replaceChildren();for(const item of items){const o=document.createElement('option');o.value=item.id;o.textContent=`${item.code} · ${item.detail}`;$('qrTarget').append(o);} $('qrCount').textContent=`선택 분류 ${items.length}개`;}
let issuedItems=[];
function clearQr(){issuedItems=[];$('exportTools').hidden=true;$('exportStatus').textContent='';$('batchResults').hidden=true;$('batchRows').replaceChildren();$('batchSummary').textContent='';$('qrLabels').replaceChildren();$('qrPrint').hidden=true;$('scanResult').textContent='';$('scanText').value='';}
// QR label: color is outside the original four-module white quiet zone.
const QR_LABEL_STYLES={M:{name:'금형 / MOLD',color:'#1565C0'},E:{name:'설비 / EQUIPMENT',color:'#D32F2F'},L:{name:'로케이션 / LOCATION',color:'#2E7D32'}};
function qrLabelStyle(item){
  if(item.type==='M')return QR_LABEL_STYLES.M;
  const loc=snapshot?.locations.get(item.id);
  if(!loc)throw Error('QR 위치 분류를 확인할 수 없습니다. 데이터를 다시 조회하세요.');
  return loc.kind==='equipment'?QR_LABEL_STYLES.E:QR_LABEL_STYLES.L;
}
function makeCanvas(payload,item){
  if(!item||payload!==`MT1:${item.type}:${item.id}`)throw Error('QR 발행 대상 불일치');
  const style=qrLabelStyle(item),qr=new MoldQRCode(-1,MoldQRError.M);
  qr.addData(payload);qr.make();
  const n=qr.getModuleCount(),scale=10,q=(n+8)*scale,frame=8,pad=12,head=54,foot=86;
  const c=document.createElement('canvas');c.width=q+2*(frame+pad);c.height=c.width+head+foot;
  c.setAttribute('aria-label',style.name+' '+item.code+' QR');
  const ctx=c.getContext('2d');ctx.fillStyle=style.color;ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#fff';ctx.fillRect(frame,frame,c.width-2*frame,c.height-2*frame);
  ctx.fillStyle=style.color;ctx.fillRect(frame,frame,c.width-2*frame,head);
  const text=(value,y,max,size,min,color,weight='600')=>{
    let str=String(value??'');ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=color;
    const font=z=>{ctx.font=`${weight} ${z}px Arial, "Noto Sans KR", sans-serif`;};font(size);
    while(size>min&&ctx.measureText(str).width>max)font(--size);
    if(ctx.measureText(str).width>max){let chars=Array.from(str);while(chars.length&&ctx.measureText(chars.join('')+'…').width>max)chars.pop();str=chars.join('')+'…';}
    ctx.fillText(str,c.width/2,y);
  };
  text(style.name,frame+head/2,c.width-2*(frame+pad),24,14,'#fff','700');
  const x=frame+pad,y=frame+head+pad;
  ctx.fillStyle='#000';for(let j=0;j<n;j++)for(let i=0;i<n;i++)if(qr.isDark(j,i))ctx.fillRect(x+(i+4)*scale,y+(j+4)*scale,scale,scale);
  const bottom=y+q+pad;
  text(item.code,bottom+18,c.width-2*(frame+pad),30,16,'#172b42','700');
  text(item.detail,bottom+50,c.width-2*(frame+pad),20,12,'#334155','500');
  return c;
}
function issue(items){if(!snapshot||!['manager','admin'].includes(snapshot.role))return;issuedItems=items.slice();$('exportTools').hidden=!items.length;$('qrLabels').replaceChildren();for(const item of items){const payload=`MT1:${item.type}:${item.id}`;const box=document.createElement('article');box.className='qr-label';const title=document.createElement('strong');title.textContent=item.code;const detail=document.createElement('small');detail.textContent=item.detail;const canvas=makeCanvas(payload,item);const buttons=document.createElement('div');buttons.className='qr-actions';const download=document.createElement('button');download.textContent='PNG 저장';download.className='secondary';download.onclick=()=>{const a=document.createElement('a');a.download=`QR_${item.type}_${item.id}.png`;a.href=canvas.toDataURL('image/png');a.click();};const test=document.createElement('button');test.textContent='인식값 테스트';test.className='secondary';test.onclick=()=>{$('scanText').value=payload;lookupQr(payload);$('scanResult').scrollIntoView({block:'center'});};buttons.append(download,test);box.append(title,detail,canvas,buttons);$('qrLabels').append(box);} $('qrPrint').hidden=!items.length;$('qrCount').textContent=`발행 ${items.length}개`;}
$('qrKind').addEventListener('change',()=>{clearQr();fillTargets();});
$('qrMake').onclick=()=>{try{issue(qrItems($('qrKind').value).filter(x=>x.id===$('qrTarget').value));}catch(e){status('QR 발행 오류: '+e.message,true);}};
$('qrAll').onclick=()=>{try{issue([...qrItems('M'),...qrItems('E'),...qrItems('L')]);}catch(e){status('QR 발행 오류: '+e.message,true);}};
$('qrPrint').onclick=()=>window.print();
function scanMessage(message,error=false){$('scanResult').textContent=message;$('scanResult').classList.toggle('error',error);}
function lookupQr(raw){if(!snapshot||!session){scanMessage('먼저 로그인하세요.',true);return;}const m=qrPattern.exec(raw.trim());if(!m){scanMessage('지원하지 않는 QR 형식입니다.',true);return;}const id=m[2].toLowerCase();if(m[1].toUpperCase()==='M'){const mold=snapshot.molds.find(x=>x.id===id);if(!mold){scanMessage('등록되지 않았거나 비활성화된 금형입니다.',true);return;}scanMessage(`금형 QR 확인\n${mold.mold_code} / ${mold.system_code}\n현재 위치: ${label(snapshot.locations.get(mold.current_location_id),snapshot.plants)}\n조회 검증 완료 (이동 없음)`);}else{const loc=snapshot.locations.get(id);if(!loc){scanMessage('등록되지 않았거나 비활성화된 위치입니다.',true);return;}scanMessage(`위치 QR 확인\n${loc.code} / ${label(loc,snapshot.plants)}\n유형: ${loc.kind}${loc.equipment_type?' / '+loc.equipment_type:''}\n조회 검증 완료 (이동 없음)`);}}
$('scanCheck').onclick=()=>lookupQr($('scanText').value);
let scanStream=null, scanGeneration=0;
function stopScan(){scanGeneration++;if(scanStream)scanStream.getTracks().forEach(t=>t.stop());scanStream=null;$('scanVideo').srcObject=null;$('scanVideo').hidden=true;}
window.addEventListener('pagehide',stopScan);

// Deployment-owned public configuration. Do not accept server overrides from workers.
$('changeServer').hidden=true;
$('setup').hidden=true;
try{
 const defaults=window.MOLD_SERVER_CONFIG;
 if(!defaults||!defaults.url||!defaults.key)throw Error('서버 설정 파일 미등록');
 config=validateConfig(defaults.url.trim(),defaults.key.trim());
 if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url))throw Error('Supabase Cloud 프로젝트 URL을 확인하세요.');
 $('login').hidden=false;
 try{sessionStorage.removeItem('mold-demo-config');}catch{}
}catch(e){config=null;clearSession();$('login').hidden=true;status('서버 설정이 완료되지 않았습니다. 배포 관리자에게 문의하세요. ('+e.message+')',true);}

// Restore only this tab's session after all deferred scripts have initialized.
window.addEventListener('DOMContentLoaded',async()=>{if(!config)return;let stored;try{stored=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');}catch{clearSession();return;}if(!stored)return;if(stored.url!==config.url){clearSession();return;}busy=true;$('login').hidden=true;status('로그인 세션 확인 중…');try{if(!stored.access_token||!stored.refresh_token||!stored.user?.id)throw Error('저장된 세션 형식 오류');session=stored;await refreshIfNeeded();if(!session)throw Error('세션 만료');const user=await request('/auth/v1/user');if(user?.id!==stored.user.id)throw Error('인증 계정 불일치');session.user=user;saveSession();await load();$('setup').hidden=true;$('login').hidden=true;hideStatus();}catch(e){returnToLogin('로그인 복원 실패. 다시 로그인하세요. ('+e.message+')');}finally{busy=false;saveSession();if(typeof renderMove==='function')renderMove();}});
$('loginToastClose').onclick=hideLoginToast;
