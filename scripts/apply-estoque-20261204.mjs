import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {gunzipSync,gzipSync} from 'node:zlib';

export function applyEstoque20261204(root,out){
 const name='stock-snapshot-20261204.json',file=path.join(root,'data',name);
 const pack=JSON.parse(fs.readFileSync(file,'utf8'));
 const {meta,rows,controlVariants}=pack;
 assert.equal(pack.schemaVersion,2);
 assert.equal(meta.records,4675);assert.equal(meta.cents,255240915);
 assert.equal(meta.products,3753);assert.equal(meta.warehouses,11);
 assert.equal(rows.length,4675);
 assert.equal(rows.reduce((sum,r)=>sum+Math.round(Number(r[9])*100),0),meta.cents);
 assert.equal(new Set(rows.map(r=>String(r[3]))).size,3753);
 assert.equal(new Set(rows.map(r=>String(r[1]))).size,11);
 assert(rows.every(r=>r.length===10&&Number(r[7])>0&&Number(r[8])>=0&&Number(r[9])>=0));
 assert(controlVariants.length>=4);
 const key=r=>[r[0],r[1],r[3],r[6]].map(String).join('|');
 const seen=new Map();
 for(let i=0;i<rows.length;i++){const k=key(rows[i]),a=seen.get(k)||[];a.push(i);seen.set(k,a);}
 const duplicates=[...seen.values()].filter(v=>v.length>1);
 assert.equal(duplicates.length,2,'Only two ERP items are split by Control/color');
 assert(duplicates.every(x=>x.every(i=>controlVariants.some(v=>v[0]===i))),
   'Keep ERP Control variants as distinct positions');
 const dest=n=>path.join(out,n),read=n=>fs.readFileSync(dest(n),'utf8');
 const write=(n,v)=>fs.writeFileSync(dest(n),v);
 const ctx=vm.createContext({window:{}});
 for(let i=1;i<=12;i++)vm.runInContext(read('stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js'),ctx,{timeout:4000});
 const marker='window.CURRENT_STOCK_20260911=';
 const original=gunzipSync(Buffer.from(ctx.window.CURRENT_STOCK_GZ,'base64')).toString('utf8').trim();
 assert(original.startsWith(marker));
 const stock=JSON.parse(original.slice(marker.length).replace(/;$/,''));
 assert.equal(stock.meta.emissao,'03/12/2026 09:50:10');
 assert.equal(stock.rows.length,4651);
 assert.equal(Math.round(stock.meta.valor*100),253342117);
 const prior=stock.meta;
 stock.rows=rows;
 stock.meta={...prior,emissao:meta.date,registros:4675,posicoes:4675,
   valor:meta.cents/100,valor_estoque:meta.cents/100,locais:11,warehouses:11,products:3753,
   sourceFile:meta.source,sha256:meta.sourceSHA256,previousSnapshot:prior.emissao,
   previousRecords:4651,previousValue:2533421.17,source:'ERP · fotografia integral substitutiva',
   fiscalKey:'empresa + codigo_local + codigo_produto + unidade + controle quando houver',
   distinctFiscalKeys:seen.size,controlVariants:controlVariants.length};
 const compressed=gzipSync(Buffer.from(marker+JSON.stringify(stock)+';\n'),{level:9,mtime:0}).toString('base64');
 const size=Math.ceil(compressed.length/12);
 for(let i=0;i<12;i++)write('stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js',
   "window.CURRENT_STOCK_GZ"+(i?'+=':'=')+"'"+compressed.slice(i*size,(i+1)*size)+"';\n");
 const snapshot={schemaVersion:2,meta:{...meta,basis:'ERP fotografia fisica integral substitutiva',distinctFiscalKeys:seen.size},rows,controlVariants};
 write(name,JSON.stringify(snapshot));
 const check=vm.createContext({window:{}});
 for(let i=1;i<=12;i++)vm.runInContext(read('stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js'),check,{timeout:4000});
 const decoded=gunzipSync(Buffer.from(check.window.CURRENT_STOCK_GZ,'base64')).toString('utf8');
 const verified=JSON.parse(decoded.slice(marker.length).trim().replace(/;$/,''));
 assert.equal(verified.rows.length,4675);
 assert.equal(Math.round(verified.meta.valor*100),255240915);
 assert.equal(verified.rows.reduce((s,r)=>s+Math.round(r[9]*100),0),255240915);
 return {date:meta.date,stockRecords:4675,stockCents:255240915,stockProducts:3753,stockWarehouses:11,
   previousRecords:4651,previousStockCents:253342117,stockDifferenceCents:1898798,
   distinctFiscalKeys:seen.size,controlVariants:controlVariants.length,
   physicalStockNotDiscountedTwice:true,sourceFile:meta.source,sourceSHA256:meta.sourceSHA256};
}
