import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { brotliDecompressSync, gzipSync, gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

const stamp='20261203-121841';
const src='Conferencia_de_custo_X_baixas_(Fora_a_Transferencia)(20261203-121841).xlsx';
const fileSHA='8122bf0bf8d6cda5302ce6cdc01f5c4fc539d639e5272e03eef62fb493d335e5';
const key=r=>[r[10],r[11],r[1],r[2]].map(String).join('|');
const sum=(arr,i)=>arr.reduce((a,r)=>a+Number(r[i]),0);

function decodePacked(text){
  const decoded=brotliDecompressSync(Buffer.from(text.trim(),'base64'));
  const hlen=decoded.readUInt32LE(0);
  assert(hlen>0 && hlen<100000 && 4+hlen<decoded.length);
  const h=JSON.parse(decoded.subarray(4,4+hlen).toString('utf8'));
  assert.equal(h.schema,3);
  assert.equal(h.count,2048);
  assert.equal(h.src,src);
  assert.equal(h.fileSHA256,fileSHA);
  assert.equal(h.dateBasis,'Dt.Neg.');
  assert.deepEqual(h.locals,[10114,10150,20115,20116,20122,20215,30115,50115,510122,570115]);
  const d=h.dict;
  let offset=4+hlen,doc=0;
  const number=()=>{
    let v=0,shift=0,byte;
    do{
      assert(offset<decoded.length && shift<=49,'Corrupted ERP varint');
      byte=decoded[offset++]; v+=(byte&127)*2**shift; shift+=7;
    }while(byte&128);
    return v;
  };
  const rows=[];
  for(let i=0;i<h.count;i++){
    const a=Array.from({length:19},number);
    doc+=a[9];
    const m=a[0]<=31?'11':'12',day=a[0]<=31?a[0]:a[0]-32;
    assert(day>=1&&day<=31);
    const date='2026-'+m+'-'+String(day).padStart(2,'0');
    const company=h.companies[a[1]],localCode=h.locals[a[2]],localName=h.localLabels[a[2]];
    const product=d['4'][a[4]],group=d['5'][a[5]],unit=d['6'][a[6]],unidade=d['13'][a[13]];
    const cr=d['14'][a[14]],plate=d['15'][a[15]],vehicle=d['16'][a[16]],area=d['17'][a[17]];
    assert([company,localCode,localName,product,group,unit,unidade,cr].every(x=>x!==undefined));
    rows.push([date,company,localCode,localName,a[3],product,group,unit,a[7]/1000,a[8],doc,a[10],a[11]?'DIFERENTE':'IGUAL',a[12],unidade,cr,plate,vehicle,a[18],area]);
  }
  assert.equal(offset,decoded.length,'Trailing ERP payload data');
  return {header:h,rows};
}

export function applyBaixas20261203(root,out){
  const dest=p=>path.join(out,p),read=p=>fs.readFileSync(dest(p),'utf8');
  const write=(p,content)=>fs.writeFileSync(dest(p),content,'utf8');
  const raw=Array.from({length:5},(_,i)=>fs.readFileSync(path.join(root,'data/baixas-20261203-part'+(i+1)+'.b64'),'utf8').trim()).join('');
  const pack=decodePacked(raw),incoming=pack.rows;
  assert.equal(incoming.length,2048);
  assert.equal(new Set(incoming.map(key)).size,incoming.length,'Repeated ERP document / item sequence');
  assert.equal(sum(incoming,9),14056396);
  assert.equal(incoming.filter(r=>r[12]==='DIFERENTE').length,250);
  assert.equal(incoming.filter(r=>r[0].startsWith('2026-11')).length,1893);
  assert.equal(incoming.filter(r=>r[0].startsWith('2026-12')).length,155);

  const names=['movement-full-base-20261103.js','movement-full-01-20261103.js',
    'movement-full-02-20261103.js','movement-full-03-20261103.js','movement-full-04-20261103.js'];
  const ctx=vm.createContext({window:{}});
  for(const name of names)vm.runInContext(read(name),ctx,{timeout:4000});
  const P=ctx.window.MOVEMENTS_COMPLETE_20261103,D=P.dict;
  assert.equal(P.meta.to,'2026-11-30');
  assert.equal(P.meta.records,23191);
  assert.equal(Math.round(P.meta.value*100),262943209);
  assert.equal(sum(P.rows,7),P.meta.records);
  assert.equal(sum(P.rows,6),262943209);
  const previousDocs=new Set(P.meta.importedDocumentKeys||[]);
  const newDocs=new Set(incoming.map(key));
  assert([...previousDocs].every(x=>newDocs.has(x)),'Previously registered ERP keys missing from the replacement spreadsheet');
  const oldNovember=P.rows.filter(r=>D.month[r[0]]==='2026-11');
  assert.equal(sum(oldNovember,7),P.meta.months['2026-11'].records,'November historical baseline changed');
  assert.equal(sum(oldNovember,6),Math.round(P.meta.months['2026-11'].value*100),'November historical costs changed');
  assert(!P.rows.some(r=>D.month[r[0]]==='2026-12'),'December already populated: review first');

  const untouched=P.rows.filter(r=>D.month[r[0]]<'2026-11');
  const baselineSignature=createHash('sha256').update(JSON.stringify(untouched)).digest('hex');
  const idx=(a,value)=>{
    let i=a.findIndex(x=>String(x)===String(value));
    if(i<0){i=a.length;a.push(value);}
    return i;
  };
  const productIndex=new Map(D.product.map((p,i)=>[String(p[0]),i]));
  const monthly=new Map(untouched.map(r=>[r.slice(0,5).join('|'),r]));
  const daily=new Map();
  for(const r of incoming){
    const [date,company,localCode,localName,code,product,group,unit,qty,cents,,,comparison,,unidade]=r;
    assert(qty>0 && Number.isInteger(cents) && cents>=0);
    let li=D.local.findIndex(x=>String(x[0])===String(localCode));
    if(li<0){li=D.local.length;D.local.push([String(localCode),String(localName)]);}
    else assert.equal(String(D.local[li][1]),String(localName));
    const fi=idx(D.company,unidade),gi=idx(D.group,group),ui=idx(D.unit,unit),mi=idx(D.month,date.slice(0,7));
    let pi=productIndex.get(String(code));
    if(pi===undefined){pi=D.product.length;D.product.push([String(code),String(product),gi]);productIndex.set(String(code),pi);}
    const mk=[mi,li,fi,pi,ui].join('|'),v=monthly.get(mk)||[mi,li,fi,pi,ui,0,0,0,0];
    v[5]+=qty;v[6]+=cents;v[7]++;v[8]+=Number(comparison==='DIFERENTE');monthly.set(mk,v);
    const dk=[date,li,fi,pi,ui].join('|'),d=daily.get(dk)||[date,li,fi,pi,ui,0,0,0,0];
    d[5]+=qty;d[6]+=cents;d[7]++;d[8]+=Number(comparison==='DIFERENTE');daily.set(dk,d);
  }
  assert.equal(createHash('sha256').update(JSON.stringify(P.rows.filter(r=>D.month[r[0]]<'2026-11'))).digest('hex'),baselineSignature,
    'Historical months must remain immutable');
  const all=[...monthly.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[3]-b[3]||a[2]-b[2]);
  const totalRecords=sum(all,7),totalCents=sum(all,6);
  assert.equal(totalRecords,P.meta.records-sum(oldNovember,7)+incoming.length);
  assert.equal(totalCents,Math.round(P.meta.value*100)-sum(oldNovember,6)+sum(incoming,9));
  const months={},years={};
  for(const r of all){
    const ym=D.month[r[0]],y=ym.slice(0,4);
    years[y]??={records:0,cents:0};months[ym]??={records:0,cents:0};
    for(const a of [years[y],months[ym]]){a.records+=r[7];a.cents+=r[6];}
  }
  assert.deepEqual([months['2026-11'].records,months['2026-11'].cents],[1893,12889394]);
  assert.deepEqual([months['2026-12'].records,months['2026-12'].cents],[155,1167002]);
  assert.deepEqual([years['2026'].records,years['2026'].cents],[P.meta.years['2026'].records-sum(oldNovember,7)+incoming.length,P.meta.years['2026'].value*100-sum(oldNovember,6)+14056396].map(Math.round));
  P.rows=all;
  const sourceDigest=createHash('sha256').update(raw.trim()).digest('hex');
  P.meta={...P.meta,to:'2026-12-03',records:totalRecords,cents:totalCents,value:totalCents/100,
    dateBasis:'Dt.Neg.',costField:'Custo_Total',
    sha256:P.meta.sha256+'+'+sourceDigest,
    sourceFile:P.meta.sourceFile+' + '+src,
    status:{IGUAL:totalRecords-sum(all,8),DIFERENTE:sum(all,8)},
    importedDocumentKeys:[...new Set([...(P.meta.importedDocumentKeys||[]),...incoming.map(key)])],
    years:Object.fromEntries(Object.entries(years).map(([y,z])=>[y,{records:z.records,value:z.cents/100}])),
    months:Object.fromEntries(Object.entries(months).map(([m,z])=>[m,{records:z.records,value:z.cents/100}]))};
  write(names[0],'window.MOVEMENTS_COMPLETE_20261103='+JSON.stringify({...P,rows:[]})+';\n');
  const each=Math.ceil(all.length/4);
  for(let i=0;i<4;i++)write(names[i+1],
    'window.MOVEMENTS_COMPLETE_20261103.rows.push(...'+JSON.stringify(all.slice(i*each,(i+1)*each))+');\n');
  const fn=dest('baixas-detalhe-2026.json.gz');
  const detail=JSON.parse(gunzipSync(fs.readFileSync(fn)).toString('utf8'));
  assert.equal(detail.meta.to,'2026-11-30');
  const preserved=detail.rows.filter(r=>r[0]<'2026-11-01');
  assert.equal(sum(detail.rows,7),13616);
  assert(!detail.rows.some(r=>r[0]==='2026-11-01'));
  detail.rows=[...preserved,...daily.values()].sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]||a[3]-b[3]);
  detail.meta={...detail.meta,to:'2026-12-03',records:years['2026'].records,value:years['2026'].cents/100,
    sourceFile:detail.meta.sourceFile+' + '+src,dateBasis:'Dt.Neg.',costField:'Custo_Total'};
  assert.equal(sum(detail.rows,7),years['2026'].records);
  assert.equal(sum(detail.rows,6),years['2026'].cents);
  fs.writeFileSync(fn,gzipSync(Buffer.from(JSON.stringify(detail)),{level:9,mtime:0}));

  let history=read('movement-history-ui-20261103.js');
  assert(/\/baixas-detalhe-'\+year\+'\.json\.gz\?v=[^']+/.test(history));
  history=history.replace(/\/baixas-detalhe-'\+year\+'\.json\.gz\?v=[^']+/,"/baixas-detalhe-'+year+'.json.gz?v="+stamp);
  history=history.replace('<b>19.387 lan\u00e7amentos</b>',
    '<b>'+totalRecords.toLocaleString('pt-BR')+' lan\u00e7amentos</b>');
  write('movement-history-ui-20261103.js',history);

  let reconcile=read('movement-reconcile-full-20261103.js');
  const replace=(pattern,next)=>{assert(pattern.test(reconcile),'Review changed ERP validation');reconcile=reconcile.replace(pattern,next);};
  replace(/if\(meta\.records!==\d+\|\|[\s\S]*?throw Error\('Baixas ERP 2024-2026: fonte nao confere'\);/,
    'if(meta.records!=='+totalRecords+'||Math.round(meta.value*100)!=='+totalCents+
    '||meta.sha256!=='+JSON.stringify(P.meta.sha256)+'||P.rows.length!=='+P.rows.length+
    '||D.month.length!=='+D.month.length+'||D.product.length!=='+D.product.length+
    ")throw Error('Baixas ERP 2024-2026: fonte nao confere');");
  replace(/const expectedByYear=\{[^;]+;/,
    'const expectedByYear='+JSON.stringify(Object.fromEntries(Object.entries(years).map(([y,z])=>[y,[z.records,z.cents]])))+';');
  replace(/if\(monthActual\.get\('2026-10'\)[\s\S]*?throw Error\('Baixas mensais do ERP inconsistentes'\);/,
    "if(monthActual.get('2026-10')?.records!=="+months['2026-10'].records+
    "||monthActual.get('2026-10')?.cents!=="+months['2026-10'].cents+
    "||monthActual.get('2026-11')?.records!=="+months['2026-11'].records+
    "||monthActual.get('2026-11')?.cents!=="+months['2026-11'].cents+
    "||monthActual.get('2026-12')?.records!=="+months['2026-12'].records+
    "||monthActual.get('2026-12')?.cents!=="+months['2026-12'].cents+
    "||monthActual.get('2025-01')?.records!=="+months['2025-01'].records+
    ")throw Error('Baixas mensais do ERP inconsistentes');");
  replace(/window\.MOVEMENTS_NOVEMBER_META=\{[^;]+;/,
    "window.MOVEMENTS_NOVEMBER_META={from:'01/11/2026',to:'30/11/2026',records:"+months['2026-11'].records+
    ',value:'+(months['2026-11'].cents/100)+',partial:false};');
  replace(/minMonths:2,records:\d+/, 'minMonths:2,records:'+(years['2025'].records+years['2026'].records-months['2026-12'].records));
  const money=x=>(x/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const summary='Baixas ERP (data de negociacao): 14/03/2024 a 03/12/2026 · '+
    totalRecords.toLocaleString('pt-BR')+' lancamentos · R$ '+money(totalCents)+
    '. Novembro fechado entra nos 23 meses completos de consumo; dezembro em andamento fora da media. '+
    'Saldo ERP de 01/12 sem desconto adicional.';
  replace(/box\.innerHTML=[\s\S]*?;\s*summary\.prepend\(box\);/,
    'box.innerHTML='+JSON.stringify(summary)+';summary.prepend(box);');
  write('movement-reconcile-full-20261103.js',reconcile);

  const locHistory=new Set(),netHistory=new Set();
  for(const r of all){
    if(Number(r[5])<=0)continue;
    const loc=D.local[r[1]],prod=D.product[r[3]];
    if(!loc||!prod)continue;
    locHistory.add(String(loc[0])+'|'+String(prod[0]));netHistory.add(String(prod[0]));
  }
  const prelude='window.DB_WITHDRAWAL_HISTORY_2024_2026='+JSON.stringify({
    localCodes:[...locHistory],networkCodes:[...netHistory],
    from:'14/03/2024',to:'03/12/2026',dateBasis:'Dt.Neg.',records:totalRecords,
    includes2024:true,excludedFromMinimum:['2024']})+';\n';
  for(const name of ['stock-no-withdrawals-tab-20261015.js',
    'sao-joao-no-withdrawals.js','chua-no-withdrawals.js']){
    const original=read(name);
    assert(original.startsWith('window.DB_WITHDRAWAL_HISTORY_2024_2026='));
    const revised=original.replace(/^window\.DB_WITHDRAWAL_HISTORY_2024_2026=[^\n]+\n/,'')
      .replaceAll('30/11/2026','03/12/2026');
    write(name,prelude+revised);
  }
  for(const name of [names[0],names[1],'movement-reconcile-full-20261103.js',
    'movement-history-ui-20261103.js','stock-no-withdrawals-tab-20261015.js'])
    new vm.Script(read(name),{filename:name});
  return {source:src,sourceSHA256:fileSHA,rowsIncoming:incoming.length,
    confirmedPreviously:previousDocs.size,oldNovRecords:sum(oldNovember,7),
    oldNovCents:sum(oldNovember,6),newNovRecords:1893,newDecRecords:155,
    replacementCents:sum(incoming,9),withdrawalsRecords:totalRecords,withdrawalsCents:totalCents,
    minimumMonths:23,physicalStockNotDiscountedTwice:true,dailyGroups:daily.size};
}
