'use strict';
const ENABLE_LOCATION_GENERATOR=false; // enable only after field layout and QA approval
function generateLocationRows(plant,raw){
 plant=plant.trim();if(!plant)throw Error('공장명을 입력하세요.');
 const rows=[],seen=new Set();
 for(const [i,line] of raw.split(/\r?\n/).entries()){
  if(!line.trim())continue;const parts=line.split('|').map(x=>x.trim());
  if(parts.length!==3)throw Error(`${i+1}행: 구획 | 번호 | 최대 적재 형식으로 입력하세요.`);
  const [zone0,nums,cap0]=parts,zone=zone0.toUpperCase(),cap=cap0.toUpperCase();
  if(!/^[A-Z]{1,3}$/.test(zone)||!(cap==='UNLIMITED'||/^[0-9]{1,10}$/.test(cap)&&Number(cap)>=1&&Number(cap)<=2147483647))throw Error(`${i+1}행: 구획 또는 적재 수량 오류`);
  for(const token0 of nums.split(',')){
   const token=token0.trim();if(!/^\d{1,3}(-\d{1,3})?$/.test(token))throw Error(`${i+1}행: 번호 또는 범위 형식 오류`);
   const [a,b=a]=token.split('-').map(Number);if(a<1||b<a||b>999)throw Error(`${i+1}행: 번호 범위 오류`);
   for(let n=a;n<=b;n++){const name=zone+'-'+n;if(seen.has(name))throw Error('중복 위치: '+name);seen.add(name);rows.push({plant_name:plant,location_name:name,max_capacity:cap==='UNLIMITED'?cap:String(Number(cap))});if(rows.length>3000)throw Error('한 번에 3,000행 이하로 생성하세요.');}
  }
 }
 if(!rows.length)throw Error('구획을 입력하세요.');return rows;
}
function locationGeneratorCsv(rows){const quote=v=>'"'+String(v).replace(/"/g,'""')+'"';return '\uFEFFplant_name,location_name,max_capacity\r\n'+rows.map(r=>[r.plant_name,r.location_name,r.max_capacity].map(quote).join(',')).join('\r\n')+'\r\n';}
(()=>{const panel=$('locationGenerator');if(!panel||!ENABLE_LOCATION_GENERATOR)return;panel.hidden=false;
 let staged=null;function reset(){staged=null;$('genDownload').disabled=true;$('genResult').textContent='';}
 $('genPlant').oninput=reset;$('genRules').oninput=reset;
 $('genPreview').onclick=()=>{reset();if(!admAllowed()||!adm)return;try{const plant=$('genPlant').value.trim();if(!adm.plants.some(p=>p.active&&p.name===plant))throw Error('활성 공장 마스터의 이름을 확인하세요.');staged=generateLocationRows(plant,$('genRules').value);$('genResult').textContent=staged.length+'개 · '+staged.slice(0,20).map(r=>r.location_name+' ('+r.max_capacity+')').join(', ')+(staged.length>20?' …':'');$('genDownload').disabled=false;}catch(e){$('genResult').textContent=e.message;}};
 $('genDownload').onclick=()=>{if(!admAllowed()||!staged)return;const u=URL.createObjectURL(new Blob([locationGeneratorCsv(staged)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='generated_storage.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);};
})();
