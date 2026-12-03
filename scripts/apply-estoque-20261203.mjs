import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {brotliDecompressSync, gunzipSync, gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';

// Full physical ERP stock position. Apply AFTER the withdrawals reconciliation.
// This is an authoritative replacement of stock, not another withdrawal movement.
export function applyEstoque20261203(root,out){
  const stamp='20261203-134834';
  const source='Estoques_analitico(20261203-134834).xlsx';
  const dest=n=>path.join(out,n),read=n=>fs.readFileSync(dest(n),'utf8');
  const write=(n,v)=>fs.writeFileSync(dest(n),v,'utf8');
  const fsHash=s=>createHash('sha256').update(s).digest('hex');
  const fnv=s=>{let h=14695981039346656037n;for(let i=0;i<s.length;i++)h=BigInt.asUintN(64,(h^BigInt(s.charCodeAt(i)))*1099511628211n);return h.toString(16).padStart(16,'0');};
  const first=fs.readFileSync(path.join(root,'data/stock-delta-20261203-part1.b64'),'utf8').trim();
  const second=fs.readFileSync(path.join(root,'data/stock-delta-20261203-part2.b64'),'utf8').trim();
  assert.equal(first.length,4500);assert.equal(second.length,2948);
  assert.equal(fnv(first),'757a06a9884f76c2');
  assert.equal(fnv(second),'13a34606c03ab380');
  const encoded=first+second;
  assert.equal(fnv(encoded),'12d8e83e318833a7','ERP snapshot payload integrity');
  const delta=JSON.parse(brotliDecompressSync(Buffer.from(encoded,'base64')).toString('utf8'));
  assert.equal(delta.schemaVersion,1);
  assert.equal(delta.sourceFile,source);
  assert.equal(delta.fileSHA256,'ff6e07ba086a1b43859364c4790d76336470c992e9c0c8c676cb0f4a02fcd913');
  assert.equal(delta.emission,'03/12/2026 09:50:10');
  assert.equal(delta.previousCount,4562);
  assert.equal(delta.previousCents,248463776);
  assert.equal(delta.records,4651);
  assert.equal(delta.cents,253342117);
  assert.equal(delta.products,3735);
  assert.equal(delta.warehouses,11);
  assert.equal(delta.added.length,116);
  assert.equal(delta.updated.length,137);
  assert.equal(delta.removedKeys.length,27);
  const ctx=vm.createContext({window:{}});
  for(let i=1;i<=12;i++){
    const n='stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js';
    vm.runInContext(read(n),ctx,{timeout:4000});
  }
  const prefix='window.CURRENT_STOCK_20260911=';
  const decoded=gunzipSync(Buffer.from(ctx.window.CURRENT_STOCK_GZ,'base64')).toString('utf8').trim();
  assert(decoded.startsWith(prefix));
  const stock=JSON.parse(decoded.slice(prefix.length).replace(/;$/,''));
  assert.equal(stock.meta.emissao,'01/12/2026 09:05:25');
  assert.equal(stock.rows.length,4562);
  assert.equal(Math.round(stock.meta.valor*100),248463776);
  const key=r=>[r[0],r[1],r[3],r[6]].map(String).join('|');
  assert.equal(new Set(stock.rows.map(key)).size,stock.rows.length);
  const normalize=r=>[...r.slice(0,7),...r.slice(7,10).map(x=>Math.round(Number(x)*10000))];
  const fingerprint=rows=>{
    const sorted=rows.slice().sort((a,b)=>key(a)<key(b)?-1:key(a)>key(b)?1:0);
    let hash=14695981039346656037n;
    for(const row of sorted){
      const text=JSON.stringify(normalize(row))+'\n';
      for(let i=0;i<text.length;i++)hash=BigInt.asUintN(64,(hash^BigInt(text.charCodeAt(i)))*1099511628211n);
    }
    return hash.toString(16).padStart(16,'0');
  };
  assert.equal(fingerprint(stock.rows),'2def60d5d16ad1dc','Baseline ERP snapshot mismatch');
  const oldRows=stock.rows;
  const current=new Map(oldRows.map(r=>[key(r),r]));
  for(const removal of delta.removedKeys){
    const k=removal.map(String).join('|');
    assert(current.delete(k),'ERP withdrawal/removal key not in baseline stock: '+k);
  }
  for(const row of delta.updated){
    assert(row.length===10);
    const k=key(row);
    assert(current.has(k),'ERP corrected position not in baseline stock: '+k);
    current.set(k,row);
  }
  for(const row of delta.added){
    assert(row.length===10);
    const k=key(row);
    assert(!current.has(k),'ERP newly added position already in baseline stock: '+k);
    current.set(k,row);
  }
  const rows=[...current.values()];
  const cents=rows.reduce((v,r)=>v+Math.round(Number(r[9])*100),0);
  assert.equal(rows.length,4651);
  assert.equal(cents,253342117);
  assert.equal(new Set(rows.map(r=>String(r[3]))).size,3735);
  assert.equal(new Set(rows.map(r=>String(r[1]))).size,11);
  assert(rows.every(r=>r.length===10&&Number(r[7])>0&&Number(r[8])>=0&&Number(r[9])>=0));
  const prevDate=stock.meta.emissao,prevCount=stock.meta.registros,prevValue=stock.meta.valor;
  stock.rows=rows;
  stock.meta={...stock.meta,emissao:delta.emission,registros:4651,posicoes:4651,
    valor:cents/100,valor_estoque:cents/100,locais:11,warehouses:11,products:3735,
    sourceFile:source,sha256:delta.fileSHA256,previousSnapshot:prevDate,
    previousRecords:prevCount,previousValue:prevValue,
    newRows:delta.added.length,updatedRows:delta.updated.length,removedRows:delta.removedKeys.length,
    unchangedRows:4398,source:'ERP · fotografia integral substitutiva',
    fiscalKey:'empresa + codigo_local + codigo_produto + unidade'};
  const compressed=gzipSync(Buffer.from(prefix+JSON.stringify(stock)+';\n'),{level:9,mtime:0}).toString('base64');
  const perPart=Math.ceil(compressed.length/12);
  for(let i=0;i<12;i++){
    const n='stock-current-20261103-1558-'+String(i+1).padStart(2,'0')+'.js';
    write(n,"window.CURRENT_STOCK_GZ"+(i?'+=':'=')+"'"+compressed.slice(i*perPart,(i+1)*perPart)+"';\n");
  }
  const snapshot={schemaVersion:1,meta:{
    date:delta.emission,records:rows.length,cents,products:delta.products,
    warehouses:delta.warehouses,source:source,basis:'ERP fotografia fisica integral substitutiva'},
    rows};
  write('stock-snapshot-20261203.json',JSON.stringify(snapshot));
  const d=JSON.parse(read('stock-snapshot-20261203.json'));
  assert.equal(d.rows.length,4651);
  assert.equal(d.rows.reduce((v,r)=>v+Math.round(r[9]*100),0),cents);
  const check=vm.createContext({window:{}});
  for(let i=1;i<=12;i++)vm.runInContext(read('stock-current-20261103-1558-'+String(i).padStart(2,'0')+'.js'),check,{timeout:4000});
  const verify=gunzipSync(Buffer.from(check.window.CURRENT_STOCK_GZ,'base64')).toString('utf8');
  assert(verify.startsWith(prefix));
  const parsed=JSON.parse(verify.slice(prefix.length).trim().replace(/;$/,''));
  assert.equal(parsed.meta.emissao,delta.emission);
  assert.equal(parsed.rows.length,4651);
  assert.equal(parsed.rows.reduce((v,r)=>v+Math.round(r[9]*100),0),cents);
  return {date:delta.emission,stockRecords:rows.length,stockCents:cents,stockProducts:delta.products,
    stockWarehouses:delta.warehouses,added:delta.added.length,updated:delta.updated.length,
    removed:delta.removedKeys.length,unchanged:4398,previousRecords:prevCount,
    previousStockCents:248463776,stockDifferenceCents:253342117-248463776,
    physicalStockNotDiscountedTwice:true,sourceFile:source,sourceSHA256:delta.fileSHA256,
    addedWarehouse:'30615 · ALMOXARIFADO GERAL G MANDASAIA'};
}
