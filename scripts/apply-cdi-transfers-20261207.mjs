import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {gzipSync} from 'node:zlib';
import {allocateCdi} from './cdi-allocation.mjs';
import {readCdiAllocationInput} from './apply-cdi-allocation-20261126.mjs';

const readCSV=(root)=>{
 const lines=fs.readFileSync(path.join(root,'data/transferencias-20261207.csv'),'utf8')
  .replace(/^\uFEFF/,'').split(/\r?\n/).filter(Boolean);
 const parse=line=>{let q=false,v='',r=[];for(let i=0;i<line.length;i++){
  const c=line[i];if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q;}
  else if(c===';'&&!q){r.push(v);v='';}else v+=c;
 }r.push(v);return r;};
 assert.equal(lines[1].includes('01/11/2026'),true);
 const h=parse(lines[3]);
 return lines.slice(4).map(line=>Object.fromEntries(parse(line).map((v,i)=>[h[i],v])));
};
const num=x=>Number(String(x).replace(/\./g,'').replace(',','.'));
const date=x=>String(x).split('/').reverse().join('-');
const key=x=>[String(x.erpUniqueNote),String(x.code),String(x.destinationLocal),
 String(x.date),Number(x.quantity)].join('|');
export function applyCdiTransfers20261207(root,out){
 const incoming=readCSV(root);
 assert.equal(incoming.length,59);
 const context=vm.createContext({window:{}});
 vm.runInContext(fs.readFileSync(path.join(out,'cdi-transfer-data.js'),'utf8'),context);
 const ledger=JSON.parse(JSON.stringify(context.window.CDI_TRANSFER_LEDGER));
 const input=readCdiAllocationInput(root);
 assert.equal(ledger.transfers.length,228);
 assert.equal(input.events.filter(r=>r.type==='DISTRIBUICAO').length,228);
 const byKey=new Map();
 for(const row of ledger.transfers){const k=key(row);assert(!byKey.has(k),'Chave ambigua no CDI: '+k);byKey.set(k,row);}
 const events=new Map(input.events.filter(e=>e.type==='DISTRIBUICAO').map(e=>[e.id,e]));
 let pricedOld=0,alreadyPriced=0,added=0,excluded=0,receivedCents=0,eligibleCents=0;
 let newDates=[];
 const provenance={file:'potencial_economia_3(1).csv',periodFrom:'2026-11-01',
  periodTo:'2026-12-07',basis:'Valor saida ERP conciliado; 10% apenas simulacao'};
 for(const x of incoming){
  assert.equal(x.Status,'Conciliado');
  assert.equal(x['Incluido nos KPIs'],'Sim');
  const cents=Math.round(num(x['Valor saida'])*100);
  const qty=num(x['Qtd saida']),inQty=num(x['Qtd entrada']);
  assert(Number.isSafeInteger(cents)&&cents>0&&qty>0&&qty===inQty);
  receivedCents+=cents;
  if(String(x['Local origem'])!=='30115'){excluded++;continue;}
  eligibleCents+=cents;
  const doc=String(x.NUNOTA),seq=String(x.Sequencia),code=String(x.Produto),
   dest=String(x['Local destino']),when=date(x.Data),unit=String(x.Unidade).trim();
  const k=[doc,code,dest,when,qty].join('|');
  let row=byKey.get(k);
  if(row){
   assert.equal(String(row.originCompany),'3');
   assert.equal(String(row.originLocal),'30115');
   assert.equal(String(row.unit),unit);
   if(row.erpSequence!=null)assert.equal(String(row.erpSequence),seq);
   if(row.sourceValueCents==null){
    row.sourceValueCents=cents;
    row.cdiUnitCost=cents/100/qty;
    row.erpSequence=Number(seq);
    row.estimatedPercent=10;
    row.estimatedSavingsCents=Math.round(cents*0.1);
    row.provenance={...row.provenance,verifiedERPCostSource:provenance,erpValueCents:cents};
    pricedOld++;
   }else{
    assert.equal(row.sourceValueCents,cents,'Divergencia no valor ERP ja cadastrado '+k);
    alreadyPriced++;
   }
   const event=events.get('D|'+row.id);
   assert(event,'Evento CDI nao encontrado '+row.id);
   assert.equal(event.qty,qty);
   event.amountERPCents=cents;
   event.seq=seq;
  }else{
   const id=doc+':'+seq;
   assert(!ledger.transfers.some(r=>r.id===id),'Documento com mesma ID e diferentes valores '+id);
   const similar=ledger.transfers.find(r=>String(r.code)===code);
   const group=similar?.group||'GRUPO NAO IDENTIFICADO';
   row={id,date:when,document:'NF '+x.Nota+' · NUNOTA '+doc,
    origin:'CDI de Peças Chuá · 30115',
    destination:String(x['Descricao destino'])+' · '+dest,
    code,product:String(x['Descricao produto']),group,unit,quantity:qty,
    quantityOut:qty,quantityIn:qty,cdiUnitCost:cents/100/qty,
    alternativePurchasePrice:null,transferCost:null,reviewStatus:'PENDENTE',evidence:'',
    originCompany:'3',originLocal:'30115',destinationCompany:String(x['Empresa destino']),
    destinationLocal:dest,erpNote:String(x.Nota),erpUniqueNote:doc,erpSequence:Number(seq),
    sourceValueCents:cents,estimatedPercent:10,estimatedSavingsCents:Math.round(cents*0.1),
    logicalKey:[doc,code,'3','30115',String(x['Empresa destino']),dest,unit,
      String(x.Controle).trim()].join('|'),
    provenance:{verifiedERPCostSource:provenance,erpValueCents:cents}};
   ledger.transfers.push(row);byKey.set(k,row);added++;newDates.push(when);
   const e={id:'D|'+id,type:'DISTRIBUICAO',date:when,doc,seq,code,unit,qty,
    amountERPCents:cents,originLocal:'30115',
    destinationCode:dest,destinationName:String(x['Descricao destino']),
    logicalKey:row.logicalKey};
   assert(!events.has(e.id),'Evento transferido ja existe '+e.id);
   input.events.push(e);events.set(e.id,e);
  }
 }
 assert.equal(excluded,1);
 assert.equal(pricedOld+alreadyPriced+added,58);
 assert.equal(eligibleCents,1395654);
 assert.equal(receivedCents,1397550);
 const priced=ledger.transfers.filter(r=>Number.isSafeInteger(r.sourceValueCents));
 const total=priced.reduce((s,r)=>s+r.sourceValueCents,0);
 ledger.updatedAt='2026-12-07';
 ledger.sourceFiles=[...(ledger.sourceFiles||[]),provenance];
 ledger.audit={...ledger.audit,sourceRecords:ledger.audit.sourceRecords+added,
  importedRecords:ledger.transfers.length,importedValueCents:total,
  pricedRecords:priced.length,unpricedRecords:ledger.transfers.length-priced.length,
  valueCoverage:priced.length===ledger.transfers.length?'complete':'partial',
  latestTransferDate:ledger.transfers.map(r=>r.date).sort().at(-1),
  sourceValueCents:null,
  simulatedSavingsCents:ledger.transfers.reduce((s,r)=>s+(r.estimatedSavingsCents||0),0),
  validatedSavingsCents:null,
  reconciled20261207:{sourceRows:59,eligible:58,existingValuated:pricedOld,
   existingUnchanged:alreadyPriced,newRecords:added,excludedOtherOrigin:excluded,
   sourceValueCents:receivedCents,cdiValueCents:eligibleCents}};
 assert.equal(ledger.transfers.length,229);
 assert.equal(ledger.audit.unpricedRecords,0);
 const pack=allocateCdi(input);
 const received=allocateCdi(input,{receiptMode:'received'});
 const strict=allocateCdi(input,{allowSameDayPurchases:false});
 pack.scenarios={receivedOnly:{meta:received.meta,rows:received.rows,
  categories:received.categories,purchaseGain:received.purchaseGain},
  priorPurchaseDate:{meta:{allowSameDayPurchases:false},
   categories:strict.categories,purchaseGain:strict.purchaseGain}};
 // Reconciliation changes ERP transfer values, not purchase-side savings.
 const baselineInput=readCdiAllocationInput(root);
 assert.equal(input.purchases.length,baselineInput.purchases.length);
 assert.equal(pack.purchaseGain.netCents,6596317);
 assert.equal(pack.categories.DISTRIBUICAO.events,ledger.transfers.length);
 assert.equal(pack.categories.DISTRIBUICAO.amountERPCents,total);
 assert.equal(pack.categories.DISTRIBUICAO.missingERPEvents,0);
 fs.writeFileSync(path.join(out,'cdi-transfer-data.js'),
  '// ERP transferencias conciliadas ate 27/11/2026.\nwindow.CDI_TRANSFER_LEDGER='+
  JSON.stringify(ledger)+';\n');
 fs.writeFileSync(path.join(out,'cdi-bulk-audit-data-20261109.js'),
  'window.DB_CDI_BULK_AUDIT_GZIP='+
   JSON.stringify(gzipSync(Buffer.from(JSON.stringify(pack)),{level:9}).toString('base64'))+';\n');
 const report={...ledger.audit.reconciled20261207,distributionRows:ledger.transfers.length,
  totalDistributedCents:total,totalDistributionSavingCents:pack.categories.DISTRIBUICAO.allocatedNetCents,
  newLatestDate:ledger.audit.latestTransferDate,newDates,allocationEvents:pack.rows.length,
  simulationNotCounted:true,purchaseSavingsNotDuplicated:true};
 fs.writeFileSync(path.join(out,'cdi-transfer-20261207-audit.json'),JSON.stringify(report));
 return report;
}
