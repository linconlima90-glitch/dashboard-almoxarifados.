import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {gunzipSync,gzipSync,inflateSync} from 'node:zlib';

const names=['movement-full-base-20261103.js','movement-full-01-20261103.js','movement-full-02-20261103.js','movement-full-03-20261103.js','movement-full-04-20261103.js'];
const key=r=>[r[10],r[11],r[1],r[2]].map(String).join('|');
const sum=(xs,i)=>xs.reduce((s,r)=>s+Number(r[i]),0);
const idx=(arr,val)=>{let n=arr.findIndex(x=>String(x)===String(val));if(n<0){n=arr.length;arr.push(val)}return n;};

export function applyBaixas20261215(root,out){
 const input=JSON.parse(inflateSync(Buffer.from(fs.readFileSync(path.join(root,'data/baixas-20261215.b64'),'utf8').trim(),'base64')).toString('utf8'));
 const m=input.meta,rows=input.rows,source=m.source;
 assert.equal(m.dateBasis,'Dt.Neg.');assert.equal(m.costField,'Custo_Total');assert.equal(m.sourceSHA256,'59fb7e06bcc84dfcfd70fad36ae64a10c1f889e3d30a3ea848b028f52dffd27d');
 assert.equal(m.records,178);assert.equal(m.cents,1937103);assert.equal(rows.length,178);
 assert.equal(new Set(rows.map(key)).size,178,'ERP source has repeated document sequences');
 assert.equal(rows.reduce((c,r)=>c+Math.round(Number(r[9])*100),0),1937103);assert(rows.every(r=>['2026-12-11','2026-12-12','2026-12-14'].includes(r[0])&&r[8]>0&&r[9]>=0&&r[16]==='IGUAL'));
 const read=n=>fs.readFileSync(path.join(out,n),'utf8'),write=(n,v)=>fs.writeFileSync(path.join(out,n),v);
 const ctx=vm.createContext({window:{}});for(const name of names)vm.runInContext(read(name),ctx,{timeout:5000});
 const P=ctx.window.MOVEMENTS_COMPLETE_20261103,D=P.dict;
 assert.equal(P.meta.records,24081);const baselineCents=Math.round(P.meta.value*100);
 assert.equal(sum(P.rows,7),24081);assert.equal(sum(P.rows,6),baselineCents);
 assert.equal(P.meta.to,'2026-12-09');
 const existing=new Set(P.meta.importedDocumentKeys||[]);
 const added=rows.filter(r=>!existing.has(key(r))),duplicates=rows.length-added.length;
 // The ERP may re-export an already entered item. Ignore repeated document keys, never count again.
 assert(added.every(r=>['2026-12-11','2026-12-12','2026-12-14'].includes(r[0])));
 const products=new Map(D.product.map((p,i)=>[String(p[0]),i]));
 const monthly=new Map(P.rows.map(r=>[r.slice(0,5).join('|'),r]));
 const daily=new Map();
 for(const r of added){
  const [date,company,localCode,localName,code,product,group,unit,quantity,cost]=r;
  const cents=Math.round(Number(cost)*100);
  let li=D.local.findIndex(x=>String(x[0])===String(localCode)); if(li<0){li=D.local.length;D.local.push([String(localCode),String(localName)]);}
  assert.equal(String(D.local[li][1]),String(localName));
  const fi=idx(D.company,r[12]),gi=idx(D.group,group),ui=idx(D.unit,unit),mi=idx(D.month,date.slice(0,7));
  let pi=products.get(String(code));
  if(pi===undefined){pi=D.product.length;D.product.push([String(code),String(product),gi]);products.set(String(code),pi);}
  else if(group==='UNIFORMES' && D.group[D.product[pi][2]]==='EPI ESTOQUE')D.product[pi][2]=gi;
  const mk=[mi,li,fi,pi,ui].join('|'),row=monthly.get(mk)||[mi,li,fi,pi,ui,0,0,0,0];
  row[5]+=Number(quantity);row[6]+=cents;row[7]++;monthly.set(mk,row);
  const dk=[date,li,fi,pi,ui].join('|'),day=daily.get(dk)||[date,li,fi,pi,ui,0,0,0,0];
  day[5]+=Number(quantity);day[6]+=cents;day[7]++;daily.set(dk,day);
 }
 const all=[...monthly.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[3]-b[3]||a[2]-b[2]);
 const count=sum(all,7),cents=sum(all,6),delta=added.reduce((c,r)=>c+Math.round(Number(r[9])*100),0);
 assert.equal(count,24081+added.length);
 assert.equal(cents,baselineCents+delta);
 const months={},years={};
 for(const r of all){
  const month=D.month[r[0]],year=month.slice(0,4);
  for(const [obj,k] of [[months,month],[years,year]]){
   obj[k]??={records:0,cents:0};obj[k].records+=r[7];obj[k].cents+=r[6];
  }
 }
 assert.equal(months['2026-12'].records,P.meta.months['2026-12'].records+added.length);
 P.rows=all;
 P.meta={...P.meta,to:'2026-12-14',records:count,value:cents/100,cents,
  sourceFile:P.meta.sourceFile+' + '+source,
  sha256:P.meta.sha256+'+'+m.sourceSHA256,
  dateBasis:'Dt.Neg.',costField:'Custo_Total',
  importedDocumentKeys:[...new Set([...existing,...rows.map(key)])],
  status:{IGUAL:count-sum(all,8),DIFERENTE:sum(all,8)},
  years:Object.fromEntries(Object.entries(years).map(([y,v])=>[y,{records:v.records,value:v.cents/100}])),
  months:Object.fromEntries(Object.entries(months).map(([y,v])=>[y,{records:v.records,value:v.cents/100}]))};
 write(names[0],'window.MOVEMENTS_COMPLETE_20261103='+JSON.stringify({...P,rows:[]})+';\n');
 const part=Math.ceil(all.length/4);
 for(let i=0;i<4;i++)write(names[i+1],
  'window.MOVEMENTS_COMPLETE_20261103.rows.push(...'+JSON.stringify(all.slice(i*part,(i+1)*part))+');\n');
 const dailyFile=path.join(out,'baixas-detalhe-2026.json.gz');
 const detail=JSON.parse(gunzipSync(fs.readFileSync(dailyFile)).toString('utf8'));
 assert.equal(detail.meta.to,'2026-12-09');
 detail.rows=[...detail.rows,...daily.values()].sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]||a[3]-b[3]);
 detail.meta={...detail.meta,to:'2026-12-14',records:years['2026'].records,value:years['2026'].cents/100,
  sourceFile:detail.meta.sourceFile+' + '+source,dateBasis:'Dt.Neg.',costField:'Custo_Total'};
 assert.equal(sum(detail.rows,7),years['2026'].records);
 assert.equal(sum(detail.rows,6),years['2026'].cents);
 fs.writeFileSync(dailyFile,gzipSync(Buffer.from(JSON.stringify(detail)),{level:9,mtime:0}));
 let history=read('movement-history-ui-20261103.js');
 const cached=/\/baixas-detalhe-'\+year\+'\.json\.gz\?v=[^']+/;
 assert(cached.test(history));history=history.replace(cached,"/baixas-detalhe-'+year+'.json.gz?v=20261215-171031");
 write('movement-history-ui-20261103.js',history);
 let reconcile=read('movement-reconcile-full-20261103.js');
 const change=(re,next)=>{assert(re.test(reconcile),'ERP reconciliation format has changed');reconcile=reconcile.replace(re,next);};
 change(/if\(meta\.records!==\d+\|\|[\s\S]*?throw Error\('Baixas ERP 2024-2026: fonte nao confere'\);/,
  'if(meta.records!=='+count+'||Math.round(meta.value*100)!=='+cents+
  '||meta.sha256!=='+JSON.stringify(P.meta.sha256)+'||P.rows.length!=='+P.rows.length+
  '||D.month.length!=='+D.month.length+'||D.product.length!=='+D.product.length+
  ")throw Error('Baixas ERP 2024-2026: fonte nao confere');");
 change(/const expectedByYear=\{[^;]+;/,
  'const expectedByYear='+JSON.stringify(Object.fromEntries(Object.entries(years).map(([k,v])=>[k,[v.records,v.cents]])))+';');
 change(/if\(monthActual\.get\('2026-10'\)[\s\S]*?throw Error\('Baixas mensais do ERP inconsistentes'\);/,
  "if(monthActual.get('2026-10')?.records!=="+months['2026-10'].records+
  "||monthActual.get('2026-10')?.cents!=="+months['2026-10'].cents+
  "||monthActual.get('2026-11')?.records!=="+months['2026-11'].records+
  "||monthActual.get('2026-11')?.cents!=="+months['2026-11'].cents+
  "||monthActual.get('2026-12')?.records!=="+months['2026-12'].records+
  "||monthActual.get('2026-12')?.cents!=="+months['2026-12'].cents+
  "||monthActual.get('2025-01')?.records!=="+months['2025-01'].records+
  ")throw Error('Baixas mensais do ERP inconsistentes');");
 change(/minMonths:2,records:\d+/,
  'minMonths:2,records:'+(years['2025'].records+years['2026'].records-months['2026-12'].records));
 const summary='Baixas ERP (Dt.Neg.): 14/03/2024 a 14/12/2026 · '+count.toLocaleString('pt-BR')+
  ' lançamentos · R$ '+(cents/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2})+
  '. Dezembro parcial não entra nos 23 meses completos para estoque mínimo. Saldo físico ERP de 10/12, sem dupla baixa.';
 change(/box\.innerHTML=[\s\S]*?;\s*summary\.prepend\(box\);/,
  'box.innerHTML='+JSON.stringify(summary)+';summary.prepend(box);');
 write('movement-reconcile-full-20261103.js',reconcile);
 const localCodes=new Set(),networkCodes=new Set();
 for(const r of all){if(r[5]<=0)continue;const loc=D.local[r[1]],prod=D.product[r[3]];
  if(loc&&prod){localCodes.add(String(loc[0])+'|'+String(prod[0]));networkCodes.add(String(prod[0]));}}
 const prelude='window.DB_WITHDRAWAL_HISTORY_2024_2026='+JSON.stringify({
  localCodes:[...localCodes],networkCodes:[...networkCodes],from:'14/03/2024',to:'14/12/2026',
  dateBasis:'Dt.Neg.',records:count,includes2024:true,excludedFromMinimum:['2024']})+';\n';
 for(const name of ['stock-no-withdrawals-tab-20261015.js','sao-joao-no-withdrawals.js','chua-no-withdrawals.js']){
  const code=read(name);assert(code.startsWith('window.DB_WITHDRAWAL_HISTORY_2024_2026='));
  write(name,prelude+code.replace(/^window\.DB_WITHDRAWAL_HISTORY_2024_2026=[^\n]+\n/,''));
 }
 for(const name of [names[0],...names.slice(1),'movement-reconcile-full-20261103.js','movement-history-ui-20261103.js'])
  new vm.Script(read(name),{filename:name});
 return {source,sourceSHA256:m.sourceSHA256,received:rows.length,added:added.length,duplicateSequences:duplicates,
  addedCents:delta,withdrawalsRecords:count,withdrawalsCents:cents,month:'2026-12',minimumClosedMonths:23,
  stockUntouched:true};
}
