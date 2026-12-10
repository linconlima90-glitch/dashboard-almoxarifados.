import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {brotliDecompressSync, gunzipSync, gzipSync} from 'node:zlib';

export function applyEstoque20261210(root,out){
 const source='Estoques_analitico(20261210-125640).xlsx';
 const file=path.join(root,'data/stock-snapshot-20261210.b64');
 const raw=fs.readFileSync(file,'utf8').trim();
 const pack=JSON.parse(brotliDecompressSync(Buffer.from(raw,'base64')).toString('utf8'));
 const {meta,rows,controlVariants}=pack;
 assert.equal(pack.schemaVersion,2);
 assert.equal(meta.date,'10/12/2026 09:53:56');
 assert.equal(meta.source,source);
 assert.equal(meta.sourceSHA256,'204eb24b6ed969b5278f975f083a372b231897a884a77df72729c75edac8c364');
 assert.equal(meta.records,4668);assert.equal(meta.cents,260490467);
 assert.equal(meta.products,3730);assert.equal(meta.warehouses,11);
 assert.equal(rows.length,4668);
 assert.equal(rows.reduce((s,r)=>s+Math.round(Number(r[9])*100),0),meta.cents);
 assert.equal(new Set(rows.map(r=>String(r[3]))).size,meta.products);
 assert.equal(new Set(rows.map(r=>String(r[1]))).size,meta.warehouses);
 assert(rows.every(r=>r.length===10 && Number(r[7])>0 && Number(r[8])>=0 && Number(r[9])>=0));
 assert.equal(controlVariants.length,1);
 assert.deepEqual(controlVariants[0],['114984','SL']);
 const key=r=>[r[0],r[1],r[3],r[6]].map(String).join('|');
 assert.equal(new Set(rows.map(key)).size,4668,'Duplicate ERP fiscal positions');
 const dest=n=>path.join(out,n),read=n=>fs.readFileSync(dest(n),'utf8');
 const write=(n,s)=>fs.writeFileSync(dest(n),s,'utf8');
 const ctx=vm.createContext({window:{}});
 for(let i=1;i<=12;i++){
  vm.runInContext(read('stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js'),ctx,{timeout:5000});
 }
 const marker='window.CURRENT_STOCK_20260911=';
 const decoded=gunzipSync(Buffer.from(ctx.window.CURRENT_STOCK_GZ,'base64')).toString('utf8').trim();
 assert(decoded.startsWith(marker));
 const stock=JSON.parse(decoded.slice(marker.length).replace(/;$/,''));
 assert.equal(stock.meta.emissao,'07/12/2026 09:52:59');
 assert.equal(stock.rows.length,4641);
 assert.equal(Math.round(stock.meta.valor*100),255752412);
 const previous=stock.meta;
 stock.rows=rows;
 stock.meta={...previous,emissao:meta.date,registros:4668,posicoes:4668,
  valor:meta.cents/100,valor_estoque:meta.cents/100,locais:11,warehouses:11,products:3730,
  sourceFile:source,sha256:meta.sourceSHA256,previousSnapshot:previous.emissao,
  previousRecords:4641,previousValue:2557524.12,
  source:'ERP · fotografia integral substitutiva',
  fiscalKey:'empresa + codigo_local + codigo_produto + unidade + controle quando houver',
  distinctFiscalKeys:4668,controlVariants:controlVariants.length};
 const encoded=gzipSync(Buffer.from(marker+JSON.stringify(stock)+';\n'),{level:9,mtime:0}).toString('base64');
 const perPart=Math.ceil(encoded.length/12);
 for(let i=0;i<12;i++)write('stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js',
   "window.CURRENT_STOCK_GZ"+(i?'+=':'=')+"'"+encoded.slice(i*perPart,(i+1)*perPart)+"';\n");
 const snapshot={schemaVersion:2,meta:{...meta,basis:'ERP fotografia fisica integral substitutiva',distinctFiscalKeys:4668},rows,controlVariants};
 write('stock-snapshot-20261210.json',JSON.stringify(snapshot));
 const check=vm.createContext({window:{}});
 for(let i=1;i<=12;i++)vm.runInContext(read('stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js'),check,{timeout:5000});
 const reparsed=gunzipSync(Buffer.from(check.window.CURRENT_STOCK_GZ,'base64')).toString('utf8');
 const verified=JSON.parse(reparsed.slice(marker.length).trim().replace(/;$/,''));
 assert.equal(verified.rows.length,4668);
 assert.equal(Math.round(verified.meta.valor*100),260490467);
 assert.equal(verified.rows.reduce((sum,r)=>sum+Math.round(Number(r[9])*100),0),260490467);
 return {date:meta.date,stockRecords:4668,stockCents:260490467,stockProducts:3730,stockWarehouses:11,
  previousRecords:4641,previousStockCents:255752412,stockDifferenceCents:4738055,
  distinctFiscalKeys:4668,controlVariants:1,physicalStockNotDiscountedTwice:true,
  sourceFile:source,sourceSHA256:meta.sourceSHA256};
}
