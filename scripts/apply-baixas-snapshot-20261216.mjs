import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {gunzipSync,gzipSync} from 'node:zlib';

const names=['movement-full-base-20261103.js','movement-full-01-20261103.js','movement-full-02-20261103.js','movement-full-03-20261103.js','movement-full-04-20261103.js'];
const expected={'2026-09':[1170,10217795],'2026-10':[1508,16229414],'2026-11':[1903,12746216],'2026-12':[1017,8207582]};
const sum=(rows,i)=>rows.reduce((a,r)=>a+Number(r[i]||0),0);
const idx=(arr,val)=>{let i=arr.findIndex(x=>String(x)===String(val));if(i<0){i=arr.length;arr.push(val)}return i;};

export function applyBaixasSnapshot20261216(root,out){
  const source='Conferencia_de_custo_X_baixas_(Fora_a_Transferencia)(20261216-132224).xlsx';
  const raw=fs.readFileSync(path.join(root,'data/baixas-snapshot-20261216.tsv'),'utf8');
  const sourceSHA256=createHash('sha256').update(raw).digest('hex');
  const lines=raw.trimEnd().split(/\r?\n/);
  assert.equal(lines.shift(),'date\tcompany\tlocal_code\tlocal\tcode\tproduct\tgroup\tunit\tquantity\tcents\tstatus\tdocument\tsequence');
  assert.equal(lines.length,5598,'Relatorio integral de setembro a dezembro precisa ter 5598 linhas');
  const records=lines.map((line,i)=>{
    const c=line.split('\t');
    assert.equal(c.length,13,'colunas na linha '+(i+2));
    const [date,company,localCode,localName,code,product,group,unit,q,cents,status,document,sequence]=c;
    const quantity=Number(q),value=Number(cents);
    assert(/^2026-(09|10|11|12)-\d\d$/.test(date),'data inesperada: '+date);
    assert(code&&localCode&&product&&unit&&document&&Number.isFinite(quantity)&&quantity>0&&Number.isInteger(value)&&value>=0,'linha ERP invalida: '+i);
    assert(['IGUAL','DIFERENTE'].includes(status),'status nao reconhecido');
    return {date,company,localCode,localName,code,product,group,unit,quantity,cents:value,status,document,sequence};
  });
  const monthInput={};
  for(const r of records){
    const m=r.date.slice(0,7);const s=monthInput[m]??={records:0,cents:0};
    s.records++;s.cents+=r.cents;
  }
  for(const [m,[count,cents]] of Object.entries(expected)){
    assert.equal(monthInput[m]?.records,count,m+' quantidade');
    assert.equal(monthInput[m]?.cents,cents,m+' custo');
  }
  assert.equal(records.reduce((v,r)=>v+r.cents,0),47401007);
  const read=n=>fs.readFileSync(path.join(out,n),'utf8');
  const write=(n,v)=>fs.writeFileSync(path.join(out,n),v);
  const context=vm.createContext({window:{}});
  for(const n of names)vm.runInContext(read(n),context,{timeout:10000});
  const P=context.window.MOVEMENTS_COMPLETE_20261103,D=P.dict;
  assert(P.meta.records>20000&&P.meta.to==='2026-12-14','Base anterior nao e a esperada');
  const oldMonths={},existingOld=P.rows.filter(r=>{
    const month=D.month[r[0]];const keep=month<'2026-09';
    if(!keep){const s=oldMonths[month]??={records:0,cents:0};s.records+=r[7];s.cents+=r[6];}
    return keep;
  });
  const position=new Map(),daily=new Map();
  const productIndex=new Map(D.product.map((p,i)=>[String(p[0]),i]));
  for(const r of records){
    const mi=idx(D.month,r.date.slice(0,7));
    let li=D.local.findIndex(x=>String(x[0])===r.localCode);
    if(li<0){li=D.local.length;D.local.push([r.localCode,r.localName]);}
    else assert.equal(String(D.local[li][1]),r.localName,'nome de local divergente '+r.localCode);
    const fi=idx(D.company,r.company),gi=idx(D.group,r.group),ui=idx(D.unit,r.unit);
    let pi=productIndex.get(r.code);
    if(pi===undefined){pi=D.product.length;D.product.push([r.code,r.product,gi]);productIndex.set(r.code,pi);}
    else if(r.group==='UNIFORMES'&&D.group[D.product[pi][2]]==='EPI ESTOQUE')D.product[pi][2]=gi;
    const k=[mi,li,fi,pi,ui].join('|'),a=position.get(k)??[mi,li,fi,pi,ui,0,0,0,0];
    a[5]+=r.quantity;a[6]+=r.cents;a[7]++;if(r.status==='DIFERENTE')a[8]++;
    position.set(k,a);
    const dk=[r.date,li,fi,pi,ui].join('|'),d=daily.get(dk)??[r.date,li,fi,pi,ui,0,0,0,0];
    d[5]+=r.quantity;d[6]+=r.cents;d[7]++;if(r.status==='DIFERENTE')d[8]++;
    daily.set(dk,d);
  }
  const all=[...existingOld,...position.values()].sort((a,b)=>a[0]-b[0]||a[1]-b[1]||a[3]-b[3]||a[2]-b[2]);
  const count=sum(all,7),cents=sum(all,6),different=sum(all,8);
  assert.equal(count,sum(existingOld,7)+5598);
  assert.equal(cents,sum(existingOld,6)+47401007);
  const months={},years={};
  for(const r of all){
    const month=D.month[r[0]],year=month.slice(0,4);
    for(const [table,k] of [[months,month],[years,year]]){
      const s=table[k]??={records:0,cents:0};s.records+=r[7];s.cents+=r[6];
    }
  }
  for(const [month,[n,value]] of Object.entries(expected)){
    assert.equal(months[month].records,n);assert.equal(months[month].cents,value);
  }
  P.rows=all;
  P.meta={...P.meta,to:'2026-12-16',records:count,value:cents/100,cents,
    issuedAt:'16/12/2026 10:22:05',sourceFile:source,
    sha256:sourceSHA256,dateBasis:'Dt.Neg.',costField:'Custo_Total',
    reconciledMonths:Object.keys(expected),snapshotReplacesHistoricalMonths:true,
    status:{IGUAL:count-different,DIFERENTE:different},
    years:Object.fromEntries(Object.entries(years).map(([k,v])=>[k,{records:v.records,value:v.cents/100}])),
    months:Object.fromEntries(Object.entries(months).map(([k,v])=>[k,{records:v.records,value:v.cents/100}]))};
  write(names[0],'window.MOVEMENTS_COMPLETE_20261103='+JSON.stringify({...P,rows:[]})+';\n');
  const size=Math.ceil(all.length/4);
  for(let i=0;i<4;i++)write(names[i+1],
    'window.MOVEMENTS_COMPLETE_20261103.rows.push(...'+JSON.stringify(all.slice(i*size,(i+1)*size))+');\n');
  const detailFile=path.join(out,'baixas-detalhe-2026.json.gz');
  const detail=JSON.parse(gunzipSync(fs.readFileSync(detailFile)).toString('utf8'));
  const oldDaily=detail.rows.filter(r=>r[0]<'2026-09-01');
  detail.rows=[...oldDaily,...daily.values()].sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]||a[3]-b[3]);
  assert.equal(sum(detail.rows,7),years['2026'].records);
  assert.equal(sum(detail.rows,6),years['2026'].cents);
  detail.meta={...detail.meta,to:'2026-12-16',records:years['2026'].records,value:years['2026'].cents/100,
    sourceFile:source,dateBasis:'Dt.Neg.',costField:'Custo_Total',snapshotReplacesHistoricalMonths:true};
  fs.writeFileSync(detailFile,gzipSync(Buffer.from(JSON.stringify(detail)),{level:9,mtime:0}));
  let history=read('movement-history-ui-20261103.js');
  const cache=/\/baixas-detalhe-'\+year\+'\.json\.gz\?v=[^']+/;
  assert(cache.test(history));history=history.replace(cache,"/baixas-detalhe-'+year+'.json.gz?v=20261216-132224");
  write('movement-history-ui-20261103.js',history);
  let reconcile=read('movement-reconcile-full-20261103.js');
  function change(re,repl){assert(re.test(reconcile),'Reconciliacao ERP mudou: '+re);reconcile=reconcile.replace(re,repl);}
  change(/if\(meta\.records!==\d+\|\|[\s\S]*?throw Error\('Baixas ERP 2024-2026: fonte nao confere'\);/,
    'if(meta.records!=='+count+'||Math.round(meta.value*100)!=='+cents+
    '||meta.sha256!=='+JSON.stringify(sourceSHA256)+'||P.rows.length!=='+P.rows.length+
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
  change(/box\.innerHTML=[\s\S]*?;\s*summary\.prepend\(box\);/,
    'box.innerHTML='+JSON.stringify('Baixas ERP (Dt.Neg.): 14/03/2024 a 16/12/2026 · '+count+
      ' lançamentos · R$ '+(cents/100).toFixed(2)+
      '. Setembro a dezembro de 2026 substituídos pelo relatório atualizado (sem duplicação). Dezembro parcial fica fora da média do mínimo. Estoque físico mantido.')+';summary.prepend(box);');
  write('movement-reconcile-full-20261103.js',reconcile);
  const localCodes=new Set(),networkCodes=new Set();
  for(const r of all){if(r[5]<=0)continue;const l=D.local[r[1]],p=D.product[r[3]];
    if(l&&p){localCodes.add(String(l[0])+'|'+String(p[0]));networkCodes.add(String(p[0]));}}
  const prelude='window.DB_WITHDRAWAL_HISTORY_2024_2026='+JSON.stringify({
    localCodes:[...localCodes],networkCodes:[...networkCodes],from:'14/03/2024',to:'16/12/2026',
    dateBasis:'Dt.Neg.',records:count,includes2024:true,excludedFromMinimum:['2024']})+';\n';
  for(const n of ['stock-no-withdrawals-tab-20261015.js','sao-joao-no-withdrawals.js','chua-no-withdrawals.js']){
    const old=read(n);assert(old.startsWith('window.DB_WITHDRAWAL_HISTORY_2024_2026='));
    write(n,prelude+old.replace(/^window\.DB_WITHDRAWAL_HISTORY_2024_2026=[^\n]+\n/,''));
  }
  for(const n of [...names,'movement-reconcile-full-20261103.js','movement-history-ui-20261103.js'])
    new vm.Script(read(n),{filename:n});
  return {source,sourceSHA256,sourceRows:records.length,replacedMonths:oldMonths,
    currentMonths:monthInput,newRecords:count,newCents:cents,duplicateHandling:'replaced entire months; each distinct ERP line preserved',stockUntouched:true};
}
