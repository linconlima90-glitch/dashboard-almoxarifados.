import fs from 'node:fs';
import path from 'node:path';
import {gunzipSync} from 'node:zlib';
import {readCdiTransferUpdate} from './apply-cdi-transfers-20261126.mjs';
import {readCdiAllocationInput} from './apply-cdi-allocation-20261126.mjs';
const root=process.cwd(), rows=fs.readFileSync(path.join(root,'data/transferencias-20261207.csv'),'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);
const parse=line=>{const values=[];let q=false,s='';for(let i=0;i<line.length;i++){const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){s+='"';i++}else q=!q;}else if(c===';'&&!q){values.push(s);s=''}else s+=c;}values.push(s);return values;};
const headers=parse(rows[3]),incoming=rows.slice(4).map(x=>Object.fromEntries(parse(x).map((v,i)=>[headers[i],v])));
const ledger=readCdiTransferUpdate(root),alloc=readCdiAllocationInput(root);
const num=x=>Number(String(x).replace(/\./g,'').replace(',','.'));
const iso=x=>x.split('/').reverse().join('-');
const events=alloc.events.filter(x=>x.type==='DISTRIBUICAO');
const report={sourceRows:incoming.length,ledgerRows:ledger.transfers.length,allocationRows:events.length,match:[],unmatched:[],ambiguous:[]};
for(const x of incoming){
 const seq=String(Number(x.Sequencia)),doc=String(x.NUNOTA),qty=num(x['Qtd saida']),code=String(x.Produto),dest=String(x['Local destino']),date=iso(x.Data);
 const candidates=ledger.transfers.filter(r=>String(r.code)===code&&String(r.destinationLocal)===dest&&r.date===date&&Math.abs(r.quantity-qty)<1e-5);
 const eventsCandidates=events.filter(r=>String(r.code)===code&&String(r.destinationCode)===dest&&r.date===date&&Math.abs(r.qty-qty)<1e-5);
 const exact=ledger.transfers.filter(r=>String(r.erpUniqueNote)===doc&&String(r.erpSequence)===seq);
 const hit={doc,seq,code,dest,date,qty,cents:Math.round(num(x['Valor saida'])*100),sourceLocal:String(x['Local origem']),
 candidateIds:candidates.map(r=>r.id),candidateAmounts:candidates.map(r=>r.sourceValueCents),candidateSequences:candidates.map(r=>r.erpSequence),exactIds:exact.map(r=>r.id),
 eventIds:eventsCandidates.map(r=>r.id)};
 (candidates.length===1||exact.length===1?report.match:candidates.length>1?report.ambiguous:report.unmatched).push(hit);
}
console.log('TRANSFER_AUDIT_BEGIN');
console.log(JSON.stringify({counts:{match:report.match.length,unmatched:report.unmatched.length,ambiguous:report.ambiguous.length,ledger:report.ledgerRows,events:report.allocationRows},matched:report.match,unmatched:report.unmatched,ambiguous:report.ambiguous}));
console.log('TRANSFER_AUDIT_END');
