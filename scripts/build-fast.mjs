import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { applyPurchaseAnalyticsPolicy } from './purchase-analytics-policy.mjs';
import { applyBaixasNegociacao20261106 } from './apply-baixas-negociacao-20261106.mjs';
import { applyStock20261112 } from './apply-stock-20261112.mjs';
import { applyRemessa20261117 } from './apply-remessa-20261117.mjs';
import { applyRemessa20261119 } from './apply-remessa-20261119.mjs';
import { applyRemessa20261122 } from './apply-remessa-20261122.mjs';
import { applyStock20261123 } from './apply-stock-20261123.mjs';
import { applyRemessa20261126 } from './apply-remessa-20261126.mjs';
import { applyStock20261126 } from './apply-stock-20261126.mjs';
import { applyStock20261127 } from './apply-stock-20261127.mjs';
import { applyBaixas20261127 } from './apply-baixas-20261127.mjs';
import { applyBaixas20261127Evening } from './apply-baixas-20261127-evening.mjs';
import { applyStock20261127Evening } from './apply-stock-20261127-evening.mjs';
import { applyRemessa20261201 } from './apply-remessa-20261201.mjs';
import { applyBaixas20261203 } from './apply-baixas-20261203.mjs';
import { applyEstoque20261203 } from './apply-estoque-20261203.mjs';
import { applyBaixas20261204 } from './apply-baixas-20261204.mjs';
import { applyBaixas20261207 } from './apply-baixas-20261207.mjs';
import { applyBaixas20261208 } from './apply-baixas-20261208.mjs';
import { applyBaixas20261209 } from './apply-baixas-20261209.mjs';
import { applyBaixas20261210 } from './apply-baixas-20261210.mjs';
import { applyBaixas20261215 } from './apply-baixas-20261215.mjs';
import { applyBaixasSnapshot20261216 } from './apply-baixas-snapshot-20261216.mjs';
import { applyEstoque20261204 } from './apply-estoque-20261204.mjs';
import { applyEstoque20261207 } from './apply-estoque-20261207.mjs';
import { applyEstoque20261210 } from './apply-estoque-20261210.mjs';
import { applyEstoque20261215 } from './apply-estoque-20261215.mjs';
import { separateUniformesFromEpi } from './separate-uniformes-from-epi.mjs';
import { applyCdiTransfers20261126 } from './apply-cdi-transfers-20261126.mjs';
import { applyCdiAllocation20261126 } from './apply-cdi-allocation-20261126.mjs';
import { applyCdiTransfers20261207 } from './apply-cdi-transfers-20261207.mjs';

const root = process.cwd(), input = path.join(root, 'public'), out = path.join(root, 'dist');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
// Apply the current policy before generating both the fast routes and recovery HTML.
// Normalize the templates themselves so group/year/filter renders keep the right labels.
let source = read('public/index.html')
  .replaceAll('minimumRoundUp(avg*4,', 'minimumRoundUp(avg*(window.STOCK_MINIMUM_MONTHS||2),')
  .replace("completeMonths=y==='2026'?8:12", "completeMonths=y==='2026'?11:12")
  .replace('avg=complete/19,minimum', 'avg=complete/23,minimum')
  .replace('complete_months:19,avg', 'complete_months:23,avg')
  .replaceAll('Mínimo 4M', 'Mínimo 2 meses')
  .replaceAll('Mínimo Local 4M', 'Mínimo Local 2 meses')
  .replaceAll('mínimo de 4 meses', 'mínimo de 2 meses')
  .replace('<label><input type="checkbox" value="SEM DADOS DE BAIXA" onchange="setMinimumStatuses()"> Sem dados de baixa</label>',
    '<label><input type="checkbox" value="SEM DADOS DE BAIXA" onchange="setMinimumStatuses()"> Sem dados de baixa</label>\n'+
    '<label><input type="checkbox" value="CONFERIR NECESSIDADE" onchange="setMinimumStatuses()"> Conferir necessidade</label>')
  .replace('Todos os anos · média com 19 observações completas', 'Todos os anos · média dos meses completos do histórico')
  .replace('2026 · média com jan–ago (8 meses completos); setembro parcial só entra na quantidade total',
    '2026 · média com jan–nov (11 meses completos); dezembro em andamento não entra na média')
  .replace(/<div class="notice"><b>Regra do estoque mínimo:<\/b>.*?<\/div>/,
    '<div class="notice"><b>Regra do estoque mínimo:</b> média mensal de consumo × <b>2 meses</b>. '+
    'A necessidade de compra é a diferença positiva entre o mínimo e o estoque atual, arredondada conforme a unidade. '+
    'Em <b>Todos os anos</b>, a média usa somente os meses completos de 2025 e 2026 (2024 apenas consulta). '+
    'Ao selecionar <b>2025</b>, usa os 12 meses completos; em <b>2026</b>, usa janeiro a novembro (11 meses completos). '+
    'Dezembro em andamento aparece somente na quantidade total baixada. O saldo de comparação é sempre o estoque atual. '+
    'No filtro anual, combinações local + ano sem cruzamento exato ficam fora do cálculo para evitar rateios estimados. '+
    'O filtro de Status permite selecionar vários status simultaneamente.</div>');
// Keep the CDI item drilldown aligned with the minimum-stock layout on every route.
const cdiPanelPattern = /^<div class="tablepanel">[^\n]*id="cdiItemsBody"[^\n]*$/m;
const cdiRowsPattern = /^  const rows=mov\.slice\(\)[^\n]*\n  if\(\$\('cdiItemCount'\)\)[^\n]*\n  if\(\$\('cdiItemsBody'\)\)[^\n]*\n/m;
assert(cdiPanelPattern.test(source) && cdiRowsPattern.test(source), 'Review changed CDI source before building');
source = source.replace(cdiPanelPattern, read('scripts/cdi-minimum-panel.html').trimEnd())
  .replace(cdiRowsPattern, "  if(typeof window.renderCdiMinimum==='function')window.renderCdiMinimum(mov);\n")
  .replace('Necessidade de reposição por grupo · consumo interno', 'Necessidade de reposição por grupo · demanda total da rede');

// Separate the physical Chuá warehouse from its CDI demand view. Both use the
// same ERP location 30115, so distinguish them by management scope, not by code.
// The underlying stock and withdrawals are not duplicated or rewritten.
const cdiConstAnchor = 'const CDI_CHUA_MIN_LOCAL="ALMOXARIFADO GERAL F CHUA";';
assert(source.includes(cdiConstAnchor), 'CDI warehouse constant changed');
source=source.replace(cdiConstAnchor,cdiConstAnchor+"\nconst CDI_CHUA_LOCAL_VIEW = 'ALMOXARIFADO GERAL F CHUA';\nconst CDI_CHUA_NETWORK_VIEW = 'CDI DE PECAS CHUA';");
const oldBase = /function minimumBaseRows\(\)\{.*?return regular\.concat\(cdi\)\}/;
assert(oldBase.test(source), 'Minimum base renderer changed; review Chuá/CDI separation');
source = source.replace(oldBase, String.raw`
function minimumBaseRows(){
  const f=criteria();
  const localChua=MOVEMENTS.filter(x=>x.local===CDI_CHUA_MIN_LOCAL).map(x=>({
    ...x,local:CDI_CHUA_LOCAL_VIEW,network_scope:false,source:'CONSUMO LOCAL CHUA · BAIXAS DO ALMOXARIFADO'
  }));
  const regular=MOVEMENTS.filter(x=>x.local!==CDI_CHUA_MIN_LOCAL).concat(localChua)
    .filter(x=>(!f.empresa||norm(x.empresa).includes(norm(f.empresa)))&&(!f.local||x.local===f.local)&&(!f.grupo||x.grupo===f.grupo)&&(!f.un||x.un===f.un)&&(!f.q||norm(x.produto).includes(f.q)||String(x.codigo).includes(f.q)||norm(x.local).includes(f.q)||norm(x.grupo).includes(f.q)));
  const allowCdi=(!f.local||f.local===CDI_CHUA_LOCAL_VIEW||f.local===CDI_CHUA_NETWORK_VIEW)&&(!f.empresa||norm(CDI_CHUA_MIN_COMPANY).includes(norm(f.empresa)));
  const cdi=allowCdi?cdiNetworkAllRows().map(x=>({...x,local:CDI_CHUA_NETWORK_VIEW,network_scope:true}))
    .filter(x=>(!f.grupo||x.grupo===f.grupo)&&(!f.un||x.un===f.un)&&(!f.q||norm(x.produto).includes(f.q)||String(x.codigo).includes(f.q)||norm(x.grupo).includes(f.q))):[];
  return regular.concat(cdi).filter(x => !(typeof window.DB_MINIMUM_EXCLUDED === 'function' && window.DB_MINIMUM_EXCLUDED(x)));
}
`);
// Annual CDI demand must be selected by its scope flag, never by the physical
// warehouse name, because the local Chuá has its own exact annual movements.
const annualScope = 'if(x.local===CDI_CHUA_MIN_LOCAL){a=CDI_NETWORK_YEAR_MAP.get(';
assert(source.includes(annualScope), 'Annual CDI scope changed; review source');
source=source.replace(annualScope,'if(x.network_scope===true){a=CDI_NETWORK_YEAR_MAP.get(');
const annualPending='x.local!==CDI_CHUA_MIN_LOCAL&&MINIMUM_YEAR_PENDING_KEYS.has(';
assert(source.includes(annualPending), 'Annual pending scope changed; review source');
source=source.replace(annualPending,'!x.network_scope&&MINIMUM_YEAR_PENDING_KEYS.has(');
// The two minimums are independent demand indicators, but the ERP stock remains
// a single non-segregated balance. Warn users not to add the two reorder figures.
source=source.replace('O CDI Chua usa a demanda consolidada anual da rede com data exata;', 'O CDI usa a demanda consolidada da rede; o almoxarifado Chuá usa somente suas próprias baixas. Ambos compartilham o saldo ERP 30115; não somar as necessidades antes de separar o saldo;');


source = applyPurchaseAnalyticsPolicy(source);
// Os codigos ERP podem chegar ora como numero, ora como texto nas posicoes.
// Normalizar apenas a CHAVE dos indicadores executivos, sem alterar o cadastro,
// os filtros, as baixas, o estoque ou as referencias de compra.
const overviewSkuAnchor="new Set(s.map(x=>x.codigo)).size";
const overviewHistAnchor="for(const x of s.filter(x=>!window.DB_IS_TIRE_OR_CAMERA(x)))if(!bySku.has(x.codigo))bySku.set(x.codigo,x);";
assert.equal(source.split(overviewSkuAnchor).length,2,'Contador principal de SKUs mudou');
assert.equal(source.split(overviewHistAnchor).length,2,'Mapeamento de SKUs com historico mudou');
source=source.replace(overviewSkuAnchor,"new Set(s.map(x=>String(x.codigo))).size")
  .replace(overviewHistAnchor,"for(const x of s.filter(x=>!window.DB_IS_TIRE_OR_CAMERA(x))){const codigo=String(x.codigo);if(!bySku.has(codigo))bySku.set(codigo,x);}");


// As granjas G Geriba e G S Cruz ainda nao fazem parte do controle de estoque.
// Filtrar somente nas visualizacoes de baixas, mantendo as fontes historicas ERP.
const movementFilterAnchor='function movementFiltered(){const f=criteria();return MOVEMENTS.filter(x=>';
assert(source.includes(movementFilterAnchor), 'Revisar funcao de baixas antes de publicar');
source=source.replace(movementFilterAnchor, String.raw`
function dbOutOfScopeGranja(local){
  const name=String(local??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  return name==='ALMOXARIFADO GERAL G GERIBA'||name==='ALMOXARIFADO GERAL G S CRUZ';
}
function movementFiltered(){const f=criteria();return MOVEMENTS.filter(x=>!dbOutOfScopeGranja(x.local)&&
`);
assert(source.includes('!dbOutOfScopeGranja(x.local)&&'), 'Filtro das granjas nao aplicado');


const legacy = read('src/index.js');
const report = { originalHtmlBytes: Buffer.byteLength(source), datasets: [], routes: {} };
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(input, out, { recursive: true });
// Retired dashboards remain in source history, outside the published assets.
for (const retired of ['portal.html', 'combustiveis.html']) {
  fs.rmSync(path.join(out, retired), { force: true });
}
const baixasAudit=applyBaixasNegociacao20261106(root,out);
report.baixasRetificadas=baixasAudit;
const stockAudit=applyStock20261112(root,out);
report.estoqueAtualizado=stockAudit;
const remessaAudit=applyRemessa20261117(root,out);
report.remessa20261117=remessaAudit;
const newestAudit=applyRemessa20261119(root,out);
report.remessa20261119=newestAudit;
const latestAudit=applyRemessa20261122(root,out);
report.remessa20261122=latestAudit;
const currentStockAudit=applyStock20261123(root,out);
report.estoqueAtualizado20261123=currentStockAudit;
const currentRemessaAudit=applyRemessa20261126(root,out);
report.remessa20261126=currentRemessaAudit;
const latestStockAudit=applyStock20261126(root,out);
report.estoqueAtualizado20261126=latestStockAudit;
report.baixasAtualizadas20261127=applyBaixas20261127(root,out);
report.estoqueAtualizado20261127=applyStock20261127(root,out);
report.baixasAtualizadas20261127Tarde=applyBaixas20261127Evening(root,out);
report.estoqueAtualizado20261127Tarde=applyStock20261127Evening(root,out);
report.transferencias20261126=applyCdiTransfers20261126(root,out);
report.atribuicaoCdi20261126=applyCdiAllocation20261126(root,out);
report.transferencias20261207=applyCdiTransfers20261207(root,out);
report.atualizacao20261201=applyRemessa20261201(root,out);
report.baixasAtualizadas20261203=applyBaixas20261203(root,out);
report.estoqueAtualizado20261203=applyEstoque20261203(root,out);
report.baixasAtualizadas20261204=applyBaixas20261204(root,out);
report.estoqueAtualizado20261204=applyEstoque20261204(root,out);
report.baixasAtualizadas20261207=applyBaixas20261207(root,out);
report.baixasAtualizadas20261208=applyBaixas20261208(root,out);
report.baixasAtualizadas20261209=applyBaixas20261209(root,out);
report.baixasAtualizadas20261210=applyBaixas20261210(root,out);
report.baixasAtualizadas20261215=applyBaixas20261215(root,out);
report.baixasSnapshot20261216=applyBaixasSnapshot20261216(root,out);
report.estoqueAtualizado20261207=applyEstoque20261207(root,out);
report.estoqueAtualizado20261210=applyEstoque20261210(root,out);
report.estoqueAtualizado20261215=applyEstoque20261215(root,out);
report.uniformesSeparadosDeEpi=separateUniformesFromEpi(root,out);
const buyPack=JSON.parse(gunzipSync(Buffer.from(read('data/purchases-changes-20261110.b64').trim(),'base64')).toString('utf8'));
assert.equal(buyPack.meta.sourceSHA256,'9ed21525bbab94802abd56ddf8260c9706f5b15f4a7295d20577b66b8db75405');
assert.equal(buyPack.added.length,49);assert.equal(buyPack.reprice.length,2);assert.equal(buyPack.economy.length,28);
const buyNov13=JSON.parse(read('data/purchases-day-20261113.json'));
assert.equal(buyNov13.meta.sourceSHA256,'0fa16fc1f4d6fe7f5a00037e0741bdb802e9d52b173d34f717c10dd923c55ec1');
assert.equal(buyNov13.added.length,8);
assert.equal(buyNov13.added.reduce((total,r)=>total+r[15],0),401105);
const buyDec07=JSON.parse(gunzipSync(Buffer.from(read('data/purchases-20261207.b64').trim(),'base64')).toString('utf8'));
assert.equal(buyDec07.meta.sourceSHA256,'3f803dea56781bef7de178bd2e523cd24746b87a0167bd8e4f33dafdcb29c54a');
assert.equal(buyDec07.rows.length,182);assert.equal(buyDec07.rows.reduce((s,r)=>s+r[15],0),7454388);
const buyNov17=JSON.parse(read('data/purchases-day-20261117.json'));
assert.equal(buyNov17.meta.records,24);
assert.equal(buyNov17.meta.cents,784514);
assert.equal(buyNov17.meta.received,21);
assert.equal(buyNov17.meta.receivedCents,667529);
assert.equal(buyNov17.meta.pending,3);
assert.equal(buyNov17.meta.pendingCents,116985);
assert.equal(buyNov17.added.length,24);
assert.equal(buyNov17.added.reduce((n,r)=>n+r[15],0),784514);
const buyNov17Keys=buyNov17.added.map(r=>[r[1],r[2],r[3],r[4]].join('|'));
assert.equal(new Set(buyNov17Keys).size,24,'Remessa 17/11 duplicada internamente');
const previousKeys=new Set(buyPack.added.map(r=>[r[1],r[2],r[3],r[4]].join('|')));
const newKeys=buyNov13.added.map(r=>[r[1],r[2],r[3],r[4]].join('|'));
assert.equal(new Set(newKeys).size,8,'Remessa de 13/11 tem chaves repetidas');
assert(newKeys.every(k=>!previousKeys.has(k)),'Compra ja presente no lote anterior');
assert(buyNov17Keys.every(k=>!previousKeys.has(k)&&!newKeys.includes(k)),'Nova compra ja presente em remessa anterior');
fs.writeFileSync(path.join(out,'purchase-update.js'),
  'window.DB_PURCHASES_20261110_DELTA='+JSON.stringify(buyPack)+';\n'+
  'window.DB_PURCHASES_20261113_DELTA='+JSON.stringify(buyNov13)+';\n'+
  'window.DB_PURCHASES_20261117_DELTA='+JSON.stringify(buyNov17)+';\n'+
   'window.DB_PURCHASES_20261207_BATCH='+JSON.stringify(buyDec07)+';\n'+
  read('public/purchase-update.js'),'utf8');
report.comprasAtualizadas={previous:buyPack.meta,nov13:buyNov13.meta,nov17:buyNov17.meta,newest:buyDec07.meta,rowsAfter:3112,centsAfter:193207844,updatedRows:158,duplicateRows:24,costCorrections:1};
// Monta a fotografia auditada de compras sem transportar arquivos Excel ao navegador.
const auditedPurchaseB64=Array.from({length:4},(_,i)=>{
  const filename='public/audited-purchase-part-20261103-'+(i+1)+'.js';
  const code=read(filename);
  const matched=code.match(/window\.DB_AUDITED_PURCHASE_PARTS\[\d+\]=["']([A-Za-z0-9+/=]+)["'];/);
  assert(matched,'Trecho auditado de compras ausente: '+filename);
  return matched[1];
}).join('');
const auditedPurchasePack=JSON.parse(gunzipSync(Buffer.from(auditedPurchaseB64,'base64')).toString('utf8'));
assert(auditedPurchasePack.meta?.count===2873 && Math.abs(auditedPurchasePack.meta.total-1814454.14)<0.01
  && auditedPurchasePack.R.length===670 && auditedPurchasePack.U.length===498
  && auditedPurchasePack.D.length===210,'Falha na integridade da base auditada');
fs.writeFileSync(path.join(out,'audited-purchases-20261103-data.js'),
  'window.DB_AUDITED_PURCHASE_DELTA='+JSON.stringify(auditedPurchasePack)+';\n');

fs.mkdirSync(path.join(out, '_fast'), { recursive: true });
fs.mkdirSync(path.join(out, '_legacy'), { recursive: true });
fs.writeFileSync(path.join(out, '_legacy/index.html'), source);
function asset(label, code) {
  new vm.Script(code, { filename: label });
  const hash = createHash('sha256').update(code).digest('hex').slice(0, 16);
  const url = `/_fast/${label}-${hash}.js`;
  fs.writeFileSync(path.join(out, url), code);
  return url;
}
function localAsset(url) {
  const pathname = new URL(url, 'https://dashboard.invalid').pathname;
  assert(!pathname.includes('..'), 'Invalid asset path');
  const originalPath=path.join(input,pathname);
  const newPath=path.join(out,pathname);
  const revised=new Set(['movement-full-base-20261103.js',
    'movement-full-01-20261103.js','movement-full-02-20261103.js',
    'movement-full-03-20261103.js','movement-full-04-20261103.js',
    'movement-reconcile-full-20261103.js','movement-history-ui-20261103.js',
    'stock-no-withdrawals-tab-20261015.js','sao-joao-no-withdrawals.js','chua-no-withdrawals.js','purchase-update.js',
    'cdi-transfer-data.js','cdi-bulk-audit-data-20261109.js',
    'cdi-distribution-purchases.js','cdi-distribution-detail-data-20261106.js']);
  return fs.readFileSync((revised.has(pathname.slice(1))||/^\/stock-current-20261103-1558-\d\d\.js$/.test(pathname))?newPath:
    fs.existsSync(originalPath)?originalPath:newPath,'utf8');
}

// Preserve the certified July–October withdrawals contained in the previous ERP position.
// New stock spreadsheets only contain balances; the movement snapshot must not be discarded.
function buildCertifiedMovements() {
  let b64='';
  for(let i=1;i<=16;i++){
    const file='public/stock-current-20261015-1340-'+String(i).padStart(2,'0')+'.js';
    const code=read(file),match=code.match(/window\.CURRENT_STOCK_GZ\+='([^']+)';/);
    assert(match,'Missing historical stock data chunk '+file);
    b64+=match[1];
  }
  const oldText=gunzipSync(Buffer.from(b64,'base64')).toString('utf8');
  const marker='window.CURRENT_STOCK_20260911=';
  assert(oldText.startsWith(marker),'Old certified position has unknown format');
  const old=JSON.parse(oldText.slice(marker.length).trim().replace(/;$/,''));
  assert(old.revised_monthly_rows?.length===1954 && Array.isArray(old.revised_monthly_cols),
    'Expected certified 1,954 monthly movement positions');
  fs.mkdirSync(path.join(out,'_data'),{recursive:true});
  const data='window.STOCK_REVISED_MONTHLY_20261015='+JSON.stringify({
    cols:old.revised_monthly_cols,rows:old.revised_monthly_rows
  })+';\n';
  fs.writeFileSync(path.join(out,'_data/revised-monthly-20261019.js'),data);
  return {cols:old.revised_monthly_cols,rows:old.revised_monthly_rows,bytes:Buffer.byteLength(data)};
}
const certifiedMovements=buildCertifiedMovements();
report.certifiedMovements={rows:certifiedMovements.rows.length,bytes:certifiedMovements.bytes};

// The legacy injectors remain authoritative for stock/movement file versions.
const context = vm.createContext({});
vm.runInContext(legacy.replace('export default', 'globalThis.worker =') +
  '\nglobalThis.BodyInjector=DashboardInjector;globalThis.HeadInjector=DashboardHeadInjector;', context, { timeout: 2000 });
function injection(pilot) {
  let before = '', after = '', head = '';
  new context.BodyInjector(pilot).element({ prepend: value => before += value, append: value => after += value });
  new context.HeadInjector(pilot).element({ append: value => head += value });
  const urls = [...after.matchAll(/<script\s+src="([^"]+)"\s*><\/script>/g)].map(m => m[1]);
  assert(urls.length > 10, 'Unexpected injection format');
  return { before, after, head, urls };
}
const scriptPattern = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const inline = [...source.matchAll(scriptPattern)];
assert(inline.length === 1 && !inline[0][1].includes('src='), 'Review changed base HTML before building');
let core = inline[0][2];
const renderAll = 'function render(){renderOverview();renderStock();renderBaixas();renderMinimum();renderProducts();renderSuppliers();renderHistory();renderCDI()}';
assert(core.includes(renderAll), 'Core renderer changed; review optimizer');
core = core.replace(renderAll, 'function render(){window.DB_FAST.requestAll()}');
const renderers = { renderOverview: 'geral', renderStock: 'estoque', renderBaixas: 'baixas', renderMinimum: 'minimo', renderProducts: 'produtos', renderSuppliers: 'fornecedores', renderHistory: 'historico', renderCDI: 'cdi', renderQuotes: 'orcamentos' };
const registration = Object.entries(renderers).map(([name, view]) => `${name}=window.DB_FAST.wrap('${name}','${view}',${name});`).join('\n');
core = registration + '\n' + core;
core = core.replaceAll('Set*', 'Set');
function unpack(keys, rows) {
  return rows.map(values => Object.fromEntries(keys.map((key, index) => [key, values[index]])));
}
const unpackSource = 'function __dbFastUnpack(keys,rows){return rows.map(values=>Object.fromEntries(keys.map((key,index)=>[key,values[index]])))}\n';
// Remove repeated field names, not data. Reject any reconstruction mismatch.
core = core.replace(/^const ([A-Z_]+)=(\[.*\]);$/gm, (declaration, name, text) => {
  if (text.length < 40000) return declaration;
  let values; try { values = JSON.parse(text); } catch { return declaration; }
  if (!values.length || !values[0] || Array.isArray(values[0]) || typeof values[0] !== 'object') return declaration;
  const keys = Object.keys(values[0]), signature = JSON.stringify(keys);
  if (!values.every(row => row && JSON.stringify(Object.keys(row)) === signature)) return declaration;
  const packed = values.map(row => keys.map(key => row[key]));
  assert.deepEqual(unpack(keys, JSON.parse(JSON.stringify(packed))), values, 'Dataset mismatch: ' + name);
  const compiled = `const ${name}=__dbFastUnpack(${JSON.stringify(keys)},${JSON.stringify(packed)});`;
  report.datasets.push({ name, rows: values.length, before: Buffer.byteLength(declaration), after: Buffer.byteLength(compiled) });
  return compiled;
});
core = unpackSource + core;
const coreUrl = asset('core', core);
const runtimeUrl = asset('runtime', read('scripts/fast-runtime.js'));
for (const pilot of [false, true, 'chua']) {
  const injected = injection(pilot);
  const codes = injected.urls.map(url => ({ url, code: localAsset(url) }));
  const stockContext = vm.createContext({ window: {} });
  for (const { code } of codes.filter(x => x.url.startsWith('/stock-current-') && /window\.CURRENT_STOCK_GZ\s*(?:\+)?=/.test(x.code)))
    vm.runInContext(code, stockContext, { timeout: 2000 });
  assert(stockContext.window.CURRENT_STOCK_GZ, 'Current stock chunks missing');
  const stockText = gunzipSync(Buffer.from(stockContext.window.CURRENT_STOCK_GZ, 'base64')).toString('utf8');
  const prefix = 'window.CURRENT_STOCK_20260911=';
  assert(stockText.includes(prefix), 'Unknown stock payload');
  const payload = JSON.parse(stockText.slice(stockText.indexOf(prefix) + prefix.length).trim().replace(/;$/, ''));
  assert(Array.isArray(payload.rows) && payload.rows.length === Number(payload.meta.registros ?? payload.meta.posicoes), 'Invalid stock row count');
  payload.revised_monthly_cols=certifiedMovements.cols;
  payload.revised_monthly_rows=certifiedMovements.rows;
  let loaderCount = 0;
  const compiled = codes.map(({ url, code }) => {
    if(url.startsWith('/_data/revised-monthly-'))return '';
    if (url.startsWith('/stock-current-') && /window\.CURRENT_STOCK_GZ\s*(?:\+)?=/.test(code)) return '';
    if (url.includes('/current-stock-loader-')) {
      loaderCount++;
      const applyUrl = code.match(/script\.src\s*=\s*['"]([^'"]+)['"]/);
      assert(applyUrl, 'Stock application script missing');
      return 'window.__CURRENT_STOCK_20260911_LOADING=true;window.CURRENT_STOCK_20260911=' + JSON.stringify(payload) + ';\n' + localAsset(applyUrl[1]);
    }
    if (url.includes('/purchase-variation.js')) {
      assert(code.includes('  btn.addEventListener(\'click\''), 'Variation layout changed');
      code = code.replace("  btn.addEventListener('click'", "  renderVariation=window.DB_FAST.wrap('renderVariation','variacao',renderVariation);\n  btn.addEventListener('click'");
    }
    assert(!code.includes('document.currentScript'), 'Review currentScript dependency in ' + url);
    return '\n/* ' + url + ' */\n' + code;
  }).filter(Boolean).join('\n;\n');
  assert.equal(loaderCount, 1, 'Expected exactly one stock loader');
  const addons = compiled + '\n;window.DB_FAST.finish();\n';
  const addonUrl = asset(pilot === 'chua' ? 'chua' : pilot ? 'sao-joao' : 'gestao', addons);
  const links = [runtimeUrl, coreUrl, addonUrl];
  let html = source.replace(scriptPattern, '');
  html = html.replace(/<html\b([^>]*)>/i, `<html$1 class="db-booting" data-db-pilot="${pilot ? '1' : '0'}">`);
  const bootHead = injected.head.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').replace(/<link\b[^>]*rel="preload"[^>]*>/gi, '');
  const scripts = links.map(url => `<script defer src="${url}"></script>`).join('');
  html = html.replace(/<\/head>/i, bootHead + scripts + '</head>');
  html = html.replace(/<body\b([^>]*)>/i, '<body$1>' + injected.before);
  const filename = pilot === 'chua' ? '_fast-chua/index.html' : pilot ? '_fast-sao-joao/index.html' : 'index.html';
  fs.mkdirSync(path.dirname(path.join(out, filename)), { recursive: true });
  fs.writeFileSync(path.join(out, filename), html);
  if (process.argv.includes('--test')) {
    const baseline = source.replace(/<\/head>/i, injected.head + '</head>').replace(/<body\b([^>]*)>/i, '<body$1>' + injected.before).replace(/<\/body>/i, injected.after + '</body>');
    fs.mkdirSync(path.join(out, '_benchmark'), { recursive: true });
    fs.writeFileSync(path.join(out, '_benchmark', pilot === 'chua' ? 'chua.html' : pilot ? 'pilot.html' : 'general.html'), baseline);
  }
  report.routes[pilot === 'chua' ? 'chua' : pilot ? 'saoJoao' : 'management'] = { htmlBytes: Buffer.byteLength(html), scriptRequests: links.length, previousScriptRequests: injected.urls.length + 1, scriptBytes: links.reduce((n, url) => n + fs.statSync(path.join(out, url)).size, 0), gzipScriptBytes: links.reduce((n, url) => n + gzipSync(fs.readFileSync(path.join(out, url))).length, 0), stockRows: payload.rows.length, stockDate: payload.meta.emissao };
}
fs.writeFileSync(path.join(root, 'build-report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
