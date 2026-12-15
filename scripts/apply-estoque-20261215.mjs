import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {inflateSync,gunzipSync,gzipSync} from 'node:zlib';

export function applyEstoque20261215(root,out){
 const raw=fs.readFileSync(path.join(root,'data/stock-delta-20261215.b64'),'utf8').trim();
 const patch=JSON.parse(inflateSync(Buffer.from(raw,'base64')).toString('utf8'));
 const read=n=>fs.readFileSync(path.join(out,n),'utf8');
 const write=(n,s)=>fs.writeFileSync(path.join(out,n),s,'utf8');
 const ctx=vm.createContext({window:{}});
 const names=Array.from({length:12},(_,i)=>'stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js');
 for(const n of names)vm.runInContext(read(n),ctx,{timeout:5000});
 const marker='window.CURRENT_STOCK_20260911=';
 const decoded=gunzipSync(Buffer.from(ctx.window.CURRENT_STOCK_GZ,'base64')).toString('utf8').trim();
 assert(decoded.startsWith(marker));
 const stock=JSON.parse(decoded.slice(marker.length).replace(/;$/,''));
 assert.equal(stock.meta.emissao,'10/12/2026 09:53:56');
 assert.equal(stock.rows.length,4668);
 assert.equal(Math.round(stock.meta.valor*100),260490467);
 const {c,l,g,u,a,m,d}=patch;
 const key=r=>[c.indexOf(String(r[0])),Number(r[1]),Number(r[3]),u.indexOf(String(r[6]))].join('|');
 const encode=r=>[c.indexOf(String(r[0])),Number(r[1]),l.indexOf(String(r[2])),Number(r[3]),r[4],g.indexOf(String(r[5])),u.indexOf(String(r[6])),r[7],r[8],r[9]];
 const decode=x=>[c[x[0]],String(x[1]),l[x[2]],String(x[3]),x[4],g[x[5]],u[x[6]],x[7],x[8],x[9]];
 const rows=new Map(stock.rows.map(r=>[key(r),r]));
 assert.equal(rows.size,4668);
 assert.equal(d.length,12);assert.equal(m.length,211);assert.equal(a.length,191);
 for(const k of d){const id=k.join('|');assert(rows.delete(id),'Missing removed fiscal position '+id);}
 for(const [k,mod] of m){
   const id=k.join('|'),old=rows.get(id);assert(old,'Missing previous fiscal position '+id);
   const updated=encode(old);
   for(const [i,v] of mod)updated[i]=v;
   const next=decode(updated);assert.equal(key(next),id);
   rows.set(id,next);
 }
 for(const compact of a){
   const row=decode(compact),id=key(row);
   assert(!rows.has(id),'New fiscal position already present '+id);
   rows.set(id,row);
 }
 const result=[...rows.values()].sort((x,y)=>String(x[5]).localeCompare(String(y[5]))||
   Number(x[3])-Number(y[3])||Number(x[1])-Number(y[1])||String(x[0]).localeCompare(String(y[0])));
 assert.equal(result.length,4847);
 assert(result.every(r=>r.length===10&&Number(r[7])>0&&Number(r[8])>=0&&Number(r[9])>=0));
 const cents=result.reduce((v,r)=>v+Math.round(Number(r[9])*100),0);
 assert.equal(cents,269297529);
 const products=new Set(result.map(r=>String(r[3]))).size;
 const warehouses=new Set(result.map(r=>String(r[1]))).size;
 assert.equal(products,3768);assert.equal(warehouses,21);
 const controlVariants=[...new Map(result.filter(r=>String(r[3])==='114984')
   .map(r=>[String(r[3])+'|'+String(r[6]),[114984,String(r[6])]])).values()];
 assert.deepEqual(controlVariants,[[114984,'PC']]);
 const source='Estoques_analitico(20261215-173015).xlsx';
 const sha='90b8528a40741369c29a379d33c0aea4ddac19af74f8ae5c8e0462de6d19db23';
 const meta={date:'15/12/2026 14:29:55',source,sourceSHA256:sha,records:4847,cents,products,warehouses};
 const previous=stock.meta;
 stock.rows=result;
 stock.meta={...previous,emissao:meta.date,registros:4847,posicoes:4847,
   valor:cents/100,valor_estoque:cents/100,locais:21,warehouses:21,products:3768,
   sourceFile:source,sha256:sha,previousSnapshot:previous.emissao,
   previousRecords:4668,previousValue:2604904.67,source:'ERP · fotografia integral substitutiva',
   fiscalKey:'empresa + codigo_local + codigo_produto + unidade + controle quando houver',
   distinctFiscalKeys:4847,controlVariants:1};
 const encoded=gzipSync(Buffer.from(marker+JSON.stringify(stock)+';\n'),{level:9,mtime:0}).toString('base64');
 const perPart=Math.ceil(encoded.length/12);
 for(let i=0;i<12;i++)write(names[i],"window.CURRENT_STOCK_GZ"+(i?'+=':'=')+"'"+encoded.slice(i*perPart,(i+1)*perPart)+"';\n");
 const snapshot={schemaVersion:2,meta:{...meta,basis:'ERP fotografia fisica integral substitutiva',distinctFiscalKeys:4847},rows:result,controlVariants};
 write('stock-snapshot-20261215.json',JSON.stringify(snapshot));
 const check=vm.createContext({window:{}});
 for(const n of names)vm.runInContext(read(n),check,{timeout:5000});
 const reparse=gunzipSync(Buffer.from(check.window.CURRENT_STOCK_GZ,'base64')).toString('utf8');
 const verified=JSON.parse(reparse.slice(marker.length).trim().replace(/;$/,''));
 assert.equal(verified.rows.length,4847);
 assert.equal(verified.rows.reduce((sum,r)=>sum+Math.round(Number(r[9])*100),0),269297529);
 return {date:meta.date,stockRecords:4847,stockCents:cents,stockProducts:products,
   stockWarehouses:warehouses,previousRecords:4668,previousStockCents:260490467,
   stockDifferenceCents:8807062,distinctFiscalKeys:4847,controlVariants:1,
   physicalStockNotDiscountedTwice:true,sourceFile:source,sourceSHA256:sha};
}
