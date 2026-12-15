import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {brotliDecompressSync} from 'node:zlib';

export function separateUniformesFromEpi(root,out){
 const stock=JSON.parse(brotliDecompressSync(Buffer.from(
   fs.readFileSync(path.join(root,'data/stock-snapshot-20261210.b64'),'utf8').trim(),
   'base64')).toString('utf8'));
 assert.equal(stock.meta.date,'10/12/2026 09:53:56');
 assert.equal(stock.meta.sourceSHA256,'204eb24b6ed969b5278f975f083a372b231897a884a77df72729c75edac8c364');
 // Reclassify by the exact ERP product code, never by fuzzy product names.
 const groupByCode=new Map();
 for(const r of stock.rows){
   const code=String(r[3]),group=String(r[5]);
   const previous=groupByCode.get(code);
   assert(previous===undefined||previous===group,'Divergent stock group for product '+code);
   groupByCode.set(code,group);
 }
 const officialUniforms=new Set([...groupByCode].filter(([,group])=>group==='UNIFORMES').map(([code])=>code));
 assert(officialUniforms.size>=25,'Expected the new official uniforms group in ERP stock');
 const name='movement-full-base-20261103.js',filepath=path.join(out,name);
 const source=fs.readFileSync(filepath,'utf8');
 const marker='window.MOVEMENTS_COMPLETE_20261103=';
 assert(source.startsWith(marker));
 const movement=JSON.parse(source.slice(marker.length).trim().replace(/;$/,''));
 assert.equal(movement.meta.records,24259);
 const groups=movement.dict.group,uniformIndex=groups.indexOf('UNIFORMES'),epiIndex=groups.indexOf('EPI ESTOQUE');
 assert(uniformIndex>=0&&epiIndex>=0,'Uniform and EPI groups must both exist');
 let changed=0,already=0,matchingCodes=0;
 const modified=[];
 for(const product of movement.dict.product){
   const code=String(product[0]);
   if(!officialUniforms.has(code))continue;
   matchingCodes++;
   const previous=groups[product[2]];
   if(product[2]===uniformIndex){already++;continue;}
   // Preserve genuine protective clothing and other products classified as EPI in ERP.
   assert(previous==='EPI ESTOQUE','Unexpected old group for uniform '+code+': '+previous);
   product[2]=uniformIndex;
   changed++;
   modified.push({code,description:product[1],from:previous,to:'UNIFORMES'});
 }
 for(const code of ['150227','150228','150230','150231','150232','150233']){
   const product=movement.dict.product.find(p=>String(p[0])===code);
   assert(product&&product[2]===uniformIndex,'Historical uniform not corrected: '+code);
 }
 const respirator=movement.dict.product.find(p=>String(p[0])==='102700');
 assert(respirator&&respirator[2]===epiIndex,'Protective equipment must remain EPI');
 assert(changed+already>=12,'Historic uniforms must remain in their correct group');
 fs.writeFileSync(filepath,marker+JSON.stringify(movement)+';\n','utf8');
 const audit={source:stock.meta.source,date:stock.meta.date,stockUniformCodes:officialUniforms.size,
   codesInWithdrawalHistory:matchingCodes,changed,alreadyCorrect:already,modified,
   withdrawalRecords:movement.meta.records,withdrawalCents:Math.round(movement.meta.value*100),
   classificationOnly:true};
 fs.writeFileSync(path.join(out,'uniformes-reclassificacao-20261210.json'),JSON.stringify(audit));
 return audit;
}
