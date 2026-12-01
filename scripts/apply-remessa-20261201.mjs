import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';

// Full ERP position from 01/12/2026 and new November withdrawals by Dt.Neg.
// Physical balance is authoritative and must never have withdrawals subtracted twice.
export function applyRemessa20261201(root, out) {
  const dest=p=>path.join(out,p);
  const read=p=>fs.readFileSync(dest(p),'utf8');
  const write=(p,t)=>fs.writeFileSync(dest(p),t,'utf8');
  const sha=s=>createHash('sha256').update(s).digest('hex');
  const stock=JSON.parse(fs.readFileSync(path.join(root,'data/stock-snapshot-20261201.json'),'utf8'));
  const batch=JSON.parse(fs.readFileSync(path.join(root,'data/baixas-20261201.json'),'utf8'));
  const stockRows=stock.rows, movements=batch.rows;
  assert.equal(stock.schemaVersion,1);
  assert.equal(stock.meta.date,'01/12/2026 09:05:25');
  assert.equal(stockRows.length,4562);
  assert.equal(stock.meta.cents,248463776);
  assert.equal(new Set(stockRows.map(r=>[r[0],r[1],r[3],r[6]].join('|'))).size,4562);
  assert.equal(stockRows.reduce((n,r)=>n+Math.round(Number(r[9])*100),0),248463776);
  assert.equal(new Set(stockRows.map(r=>String(r[1]))).size,10);
  assert.equal(new Set(stockRows.map(r=>String(r[3]))).size,3728);
  assert(stockRows.every(r=>r.length===10&&Number(r[7])>0&&Number(r[8])>=0&&Number(r[9])>=0));
  assert.equal(batch.schemaVersion,1);
  assert.equal(batch.meta.from,'2026-11-28');
  assert.equal(batch.meta.to,'2026-11-30');
  assert.equal(movements.length,90);
  assert.equal(movements.reduce((s,r)=>s+r[9],0),277397);
  assert.equal(movements.reduce((s,r)=>s+r[13],0),277400);
  assert.equal(movements.filter(r=>r[16]).length,31);
  assert.deepEqual(Object.fromEntries([...new Set(movements.map(r=>r[0]))].sort()
    .map(d=>[d,movements.filter(r=>r[0]===d).length])),
    {'2026-11-28':18,'2026-11-30':72});
  const movementKey=r=>[r[10],r[11],r[1],r[2]].map(String).join('|');
  assert.equal(new Set(movements.map(movementKey)).size,90);
  assert(movements.every(r=>r.length===24&&r[8]>0&&r[12]==='IGUAL'));
  const names=['movement-full-base-20261103.js','movement-full-01-20261103.js',
    'movement-full-02-20261103.js','movement-full-03-20261103.js','movement-full-04-20261103.js'];
  const ctx=vm.createContext({window:{}});
  for(const name of names) vm.runInContext(read(name),ctx,{timeout:4000});
  const P=ctx.window.MOVEMENTS_COMPLETE_20261103,D=P.dict;
  assert.equal(P.meta.to,'2026-11-27');
  assert.equal(P.meta.records,23101);
  assert.equal(Math.round(P.meta.value*100),262665812);
  assert.equal(P.rows.reduce((s,r)=>s+r[7],0),23101);
  assert.equal(P.rows.reduce((s,r)=>s+r[6],0),262665812);
  const previouslyImported=new Set(P.meta.importedDocumentKeys||[]);
  assert(movements.every(r=>!previouslyImported.has(movementKey(r))),
    'ERP document already in the previously published history');
  const monthBefore=JSON.stringify(P.rows.filter(r=>D.month[r[0]]>='2025-01'&&D.month[r[0]]<='2026-10'));

  const index=(a,v)=>{let i=a.findIndex(x=>String(x)===String(v));if(i<0){i=a.length;a.push(v);}return i};
  const productIndex=new Map(D.product.map((r,i)=>[String(r[0]),i]));
  const monthly=new Map(P.rows.map(r=>[r.slice(0,5).join('|'),r]));
  const daily=new Map();
  for(const r of movements){
    const [date,fiscalCompany,localCode,localName,code,product,group,unit,qty,cents]=r;
    const li=D.local.findIndex(x=>String(x[0])===String(localCode));
    assert(li>=0&&String(D.local[li][1])===String(localName),'Unregistered local '+localCode);
    const fi=index(D.company,r[14]); // Unidade label, NOT Cód.Emp. (fiscal entity)
    const gr=index(D.group,group),ui=index(D.unit,unit),mi=index(D.month,date.slice(0,7));
    let pi=productIndex.get(String(code));
    if(pi===undefined){pi=D.product.length;D.product.push([String(code),String(product),gr]);productIndex.set(String(code),pi);}
    const mk=[mi,li,fi,pi,ui].join('|');
    const mm=monthly.get(mk)||[mi,li,fi,pi,ui,0,0,0,0];
    mm[5]+=qty;mm[6]+=cents;mm[7]++;monthly.set(mk,mm);
    const dk=[date,li,fi,pi,ui].join('|');
    const dd=daily.get(dk)||[date,li,fi,pi,ui,0,0,0,0];
    dd[5]+=qty;dd[6]+=cents;dd[7]++;daily.set(dk,dd);
  }
  const all=[...monthly.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[3]-b[3]);
  const records=all.reduce((s,r)=>s+r[7],0),cents=all.reduce((s,r)=>s+r[6],0);
  assert.equal(records,23191);assert.equal(cents,262943209);
  assert.equal(JSON.stringify(all.filter(r=>D.month[r[0]]>='2025-01'&&D.month[r[0]]<='2026-10')),
    monthBefore,'Historical complete months changed');
  const years={},months={};
  for(const r of all){
    const ym=D.month[r[0]],year=ym.slice(0,4);
    years[year]??={records:0,cents:0}; months[ym]??={records:0,cents:0};
    for(const o of [years[year],months[ym]]){o.records+=r[7];o.cents+=r[6];}
  }
  assert.deepEqual([years['2026'].records,years['2026'].cents],[13616,140866266]);
  P.rows=all;
  P.meta={...P.meta,to:'2026-11-30',records,cents,value:cents/100,
    dateBasis:'Dt.Neg.',costField:'Custo_Total',
    sha256:P.meta.sha256+'+'+sha(JSON.stringify(batch)),
    sourceFile:P.meta.sourceFile+' + '+batch.meta.source,
    status:{IGUAL:(P.meta.status?.IGUAL||0)+90,DIFERENTE:P.meta.status?.DIFERENTE||0},
    importedDocumentKeys:[...(P.meta.importedDocumentKeys||[]),...movements.map(movementKey)],
    years:Object.fromEntries(Object.entries(years).map(([k,v])=>[k,{records:v.records,value:v.cents/100}])),
    months:Object.fromEntries(Object.entries(months).map(([k,v])=>[k,{records:v.records,value:v.cents/100}]))};
  write(names[0],'window.MOVEMENTS_COMPLETE_20261103='+JSON.stringify({...P,rows:[]})+';\n');
  const perPart=Math.ceil(all.length/4);
  for(let i=0;i<4;i++)write(names[i+1],
    'window.MOVEMENTS_COMPLETE_20261103.rows.push(...'+JSON.stringify(all.slice(i*perPart,(i+1)*perPart))+');\n');
  const detailFile=dest('baixas-detalhe-2026.json.gz');
  const detail=JSON.parse(gunzipSync(fs.readFileSync(detailFile)).toString('utf8'));
  assert.equal(detail.meta.to,'2026-11-27');
  assert(detail.rows.every(r=>r[0]<'2026-11-28'));
  detail.rows.push(...daily.values());
  detail.meta={...detail.meta,to:'2026-11-30',records:years['2026'].records,
    value:years['2026'].cents/100,sourceFile:detail.meta.sourceFile+' + '+batch.meta.source,
    dateBasis:'Dt.Neg.',costField:'Custo_Total'};
  assert.equal(detail.rows.reduce((s,r)=>s+r[7],0),detail.meta.records);
  assert.equal(detail.rows.reduce((s,r)=>s+r[6],0),years['2026'].cents);
  fs.writeFileSync(detailFile,gzipSync(Buffer.from(JSON.stringify(detail)),{level:9,mtime:0}));
  let history=read('movement-history-ui-20261103.js');
  const cache=/\/baixas-detalhe-'\+year\+'\.json\.gz\?v=[^']+/;
  assert(cache.test(history));
  history=history.replace(cache,"/baixas-detalhe-'+year+'.json.gz?v=20261201");
  write('movement-history-ui-20261103.js',history);
  let reconcile=read('movement-reconcile-full-20261103.js');
  const replace=(pattern,next)=>{assert(pattern.test(reconcile),'Cannot find expected ERP check');reconcile=reconcile.replace(pattern,next)};
  replace(/if\(meta\.records!==\d+\|\|[\s\S]*?throw Error\('Baixas ERP 2024-2026: fonte nao confere'\);/,
    'if(meta.records!=='+records+'||Math.round(meta.value*100)!=='+cents+
    '||meta.sha256!=='+JSON.stringify(P.meta.sha256)+'||P.rows.length!=='+P.rows.length+
    '||D.month.length!=='+D.month.length+'||D.product.length!=='+D.product.length+
    ")throw Error('Baixas ERP 2024-2026: fonte nao confere');");
  replace(/const expectedByYear=\{[^;]+;/,
    'const expectedByYear='+JSON.stringify(Object.fromEntries(Object.entries(years).map(([k,v])=>[k,[v.records,v.cents]])))+';');
  replace(/if\(monthActual\.get\('2026-10'\)[\s\S]*?throw Error\('Baixas mensais do ERP inconsistentes'\);/,
    "if(monthActual.get('2026-10')?.records!=="+months['2026-10'].records+
    "||monthActual.get('2026-10')?.cents!=="+months['2026-10'].cents+
    "||monthActual.get('2026-11')?.records!=="+months['2026-11'].records+
    "||monthActual.get('2026-11')?.cents!=="+months['2026-11'].cents+
    "||monthActual.get('2025-01')?.records!=="+months['2025-01'].records+
    ")throw Error('Baixas mensais do ERP inconsistentes');");
  replace(/window\.MOVEMENTS_NOVEMBER_META=\{[^;]+;/,
    "window.MOVEMENTS_NOVEMBER_META={from:'01/11/2026',to:'30/11/2026',records:"+months['2026-11'].records+
    ',value:'+(months['2026-11'].cents/100)+',partial:false};');
  replace(/const completeMonths=22, minMonths=2;/,'const completeMonths=23, minMonths=2;');
  replace(/a26\.slice\(0,10\)/,'a26.slice(0,11)');
  replace(/y\.months\.slice\(0,10\)/,'y.months.slice(0,11)');
  replace(/months:22,partialMonthExcluded:'2026-11'/,"months:23,partialMonthExcluded:'2026-12'");
  reconcile=reconcile.replace("through:'31/10/2026'","through:'30/11/2026'")
    .replace("completedThrough:'31/10/2026',openMonth:'2026-11'",
      "completedThrough:'30/11/2026',openMonth:'2026-12'");
  replace(/minMonths:2,records:\d+/,'minMonths:2,records:'+(years['2025'].records+years['2026'].records));
  const money=x=>(x/100).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
  const summary='Baixas ERP (data de negociação): 14/03/2024 a 30/11/2026 · '+
    records.toLocaleString('pt-BR')+' lançamentos · R$ '+money(cents)+
    '. Novembro fechado entra nos 23 meses de consumo do mínimo de 2 meses; saldo ERP de 01/12 sem desconto adicional.';
  replace(/box\.innerHTML=[\s\S]*?;\s*summary\.prepend\(box\);/,
    'box.innerHTML='+JSON.stringify(summary)+';summary.prepend(box);');
  write('movement-reconcile-full-20261103.js',reconcile);
  const localKeys=new Set(),networkKeys=new Set();
  for(const r of all){
    if(Number(r[5])<=0)continue;
    const loc=D.local[r[1]],prod=D.product[r[3]];
    if(!loc||!prod)continue;
    localKeys.add(String(loc[0])+'|'+String(prod[0]));networkKeys.add(String(prod[0]));
  }
  const prelude='window.DB_WITHDRAWAL_HISTORY_2024_2026='+JSON.stringify({
    localCodes:[...localKeys],networkCodes:[...networkKeys],
    from:'14/03/2024',to:'30/11/2026',dateBasis:'Dt.Neg.',records,
    includes2024:true,excludedFromMinimum:['2024']})+';\n';
  for(const name of ['stock-no-withdrawals-tab-20261015.js',
    'sao-joao-no-withdrawals.js','chua-no-withdrawals.js']){
    const original=read(name);
    assert(original.startsWith('window.DB_WITHDRAWAL_HISTORY_2024_2026='));
    let updated=original.replace(/^window\.DB_WITHDRAWAL_HISTORY_2024_2026=[^\n]+\n/,'')
      .replaceAll('27/11/2026','30/11/2026').replaceAll('27/11','30/11');
    if(name!=='stock-no-withdrawals-tab-20261015.js'){
      const guard=/window\.MOVEMENTS_REVISED_META\?\.records!==\d+/;
      assert(guard.test(updated),'A validacao de historico do piloto nao foi encontrada: '+name);
      updated=updated.replace(guard,'!(Number(window.MOVEMENTS_REVISED_META?.records)>=19387)');
    }
    write(name,prelude+updated);
  }

  let b64='';
  for(let i=1;i<=12;i++){
    const part=read('stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js');
    const m=part.match(/window\.CURRENT_STOCK_GZ(?:\+)?='([^']+)';/);
    assert(m,'Missing source stock chunk '+i);b64+=m[1];
  }
  const prefix='window.CURRENT_STOCK_20260911=';
  const oldText=gunzipSync(Buffer.from(b64,'base64')).toString('utf8').trim();
  assert(oldText.startsWith(prefix));
  const old=JSON.parse(oldText.slice(prefix.length).replace(/;$/,''));
  assert.equal(old.meta.emissao,'27/11/2026 17:20:00');
  assert.equal(old.rows.length,4439);
  assert.equal(Math.round(old.meta.valor*100),238731104);
  const key=r=>[r[0],r[1],r[3],r[6]].map(String).join('|');
  const previous=new Map(old.rows.map(r=>[key(r),r]));
  const current=new Map(stockRows.map(r=>[key(r),r]));
  const added=[...current.keys()].filter(k=>!previous.has(k)).length;
  const removed=[...previous.keys()].filter(k=>!current.has(k)).length;
  const updated=[...current].filter(([k,r])=>previous.has(k)&&JSON.stringify(previous.get(k))!==JSON.stringify(r)).length;
  old.rows=stockRows;
  old.meta={...old.meta,emissao:stock.meta.date,registros:4562,posicoes:4562,
    valor:2484637.76,valor_estoque:2484637.76,locais:10,warehouses:10,
    products:3728,sourceFile:stock.meta.source,
    sha256:sha(JSON.stringify(stock)),previousSnapshot:'27/11/2026 17:20:00',
    previousRecords:4439,previousValue:2387311.04,newRows:added,
    updatedRows:updated,removedRows:removed,unchangedRows:4562-added-updated,
    source:'ERP · fotografia integral substitutiva',
    fiscalKey:'empresa + codigo_local + codigo_produto + unidade'};
  const encoded=gzipSync(Buffer.from(prefix+JSON.stringify(old)+';\n'),{level:9,mtime:0}).toString('base64');
  const perChunk=Math.ceil(encoded.length/12);
  for(let i=0;i<12;i++){
    const filename='stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js';
    write(filename,'window.CURRENT_STOCK_GZ'+(i?'+=':'=')+
      "'"+encoded.slice(i*perChunk,(i+1)*perChunk)+"';\n");
  }
  for(const name of [names[0],names[1],'movement-reconcile-full-20261103.js','movement-history-ui-20261103.js'])
    new vm.Script(read(name),{filename:name});
  return {date:stock.meta.date,stockRecords:4562,stockCents:248463776,stockProducts:3728,
    stockWarehouses:10,added,updated,removed,addedWithdrawals:90,addedCostCents:277397,
    withdrawalsRecords:records,withdrawalsCents:cents,dates:batch.meta.dates,
    nov2026Complete:true,minimumMonths:23,physicalStockNotDiscountedTwice:true,
    newPlates:31,withdrawalDailyAggregates:daily.size};
}
