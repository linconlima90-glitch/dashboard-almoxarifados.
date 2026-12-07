import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const history=fs.readFileSync('public/minimum-history-review-20261207.js','utf8');
const farm=fs.readFileSync('public/farm-minimum-from-manager.js','utf8');
const cdi=fs.readFileSync('public/cdi-current-stock-policy-20261126.js','utf8');
const minimumPolicy=fs.readFileSync('public/minimum-policy-2months-20261008.js','utf8');

function ctx(){
  const c={console, STOCK:[], MOVEMENTS:[],MOVEMENTS_YEARLY:[], PURCHASES:[],
    STOCK_MINIMUM_MONTHS:2, MOVEMENTS_REVISED_META:{forMinimum:{months:23}},
    CURRENT_STOCK_META:{emissao:'07/12/2026'},
    minimumBaseRows(){return this.rows||[];},
    minimumRowsForYear(rows){return rows;},
    cdiNetworkAllRows(){return this.cdiRows||[];},
    minimumRoundUp:v=>Math.ceil(v),
    addEventListener(){},renderCDI(){},
    document:{head:{appendChild(){}},createElement(){return {style:{}}},addEventListener(){}}
  };
  c.window=c;
  return vm.createContext(c);
}
const item=(codigo,local='50115',months=[1,0,0,0,0,0,0,0,0,0,0,0])=>({
  year:'2026',codigo,codigo_local:local,un:'PC',local:'LOCAL',grupo:'PECAS',
  produto:'TESTE',months,total:months.reduce((a,b)=>a+b,0),
  avg:2,minimum:4,stock:0,cost:10,need:4,need_value:40,excess:0,status:'SEM ESTOQUE'
});
test('menos de tres meses fechados bloqueia reposicao e transferencias; dezembro aberto nao qualifica',()=>{
  const c=ctx();
  c.MOVEMENTS_YEARLY=[item('A','50115',[1,0,0,0,0,0,0,0,0,0,0,1])];
  c.rows=[item('A')];
  vm.runInContext(history,c);
  const x=c.minimumBaseRows()[0];
  assert.equal(x.status,'CONFERIR NECESSIDADE');
  assert.equal(x.need,0);assert.equal(x.need_value,0);assert.equal(x.excess,0);
  assert.equal(x.history_months,1);
  assert.equal(c.DB_MINIMUM_HISTORY_REVIEW.activeMonths(x),1);
});
test('tres meses distintos permitem planejar e a selecao anual usa apenas meses do ano',()=>{
  const c=ctx();
  c.MOVEMENTS_YEARLY=[item('B','50115',[1,2,3,0,0,0,0,0,0,0,0,0])];
  c.rows=[item('B')];
  vm.runInContext(history,c);
  assert.equal(c.minimumBaseRows()[0].need,4);
  assert.equal(c.minimumRowsForYear(c.rows,'2026')[0].need,4);
});
test('a tela da fazenda nao ressuscita necessidade ou excesso bloqueado',()=>{
  const c=ctx(),source=item('C');
  c.MOVEMENTS_YEARLY=[source];
  c.rows=[{...source,local:'ALMOXARIFADO GERAL F SJ'}];
  c.STOCK=[{codigo:'C',codigo_local:'50115',local:'ALMOXARIFADO GERAL F SJ',un:'PC',
    grupo:'PECAS',produto:'TESTE',estoque:15,valor_estoque:150,custo_estoque:10}];
  vm.runInContext(history,c);vm.runInContext(farm,c);
  const rows=c.FARM_MINIMUM_FROM_MANAGER.getRowsForLocal('50115','ALMOXARIFADO GERAL F SJ').rows;
  assert.equal(rows.length,1);assert.equal(rows[0].status,'CONFERIR NECESSIDADE');
  assert.equal(rows[0].need,0);assert.equal(rows[0].need_value,0);assert.equal(rows[0].excess,0);
});
test('CDI aplica protecao apos leitura do saldo atual sem duplicar posicoes virtuais',()=>{
  const c=ctx(),source=item('D','30115');
  c.MOVEMENTS_YEARLY=[source];
  c.cdiRows=[{...source,network_scope:true,avg:4,total:9,minimum:8}];
  c.STOCK=[{codigo:'D',codigo_local:'30115',local:'ALMOXARIFADO GERAL F CHUA',
     un:'PC',estoque:20,valor_estoque:200,produto:'TESTE',grupo:'PECAS'},
    {codigo:'D',codigo_local:'30115',local:'CDI DE PECAS CHUA',
     network_scope:true,un:'PC',estoque:1000,valor_estoque:10000}];
  vm.runInContext(history,c);vm.runInContext(cdi,c);
  const x=c.cdiNetworkAllRows()[0];
  assert.equal(x.stock,20);assert.equal(x.stock_value,200);
  assert.equal(x.status,'CONFERIR NECESSIDADE');
  assert.equal(x.need,0);assert.equal(x.excess,0);
});
test('resumo executivo nao soma novamente o saldo virtual CDI',()=>{
  assert.match(minimumPolicy,/filter\(x=>x\.network_scope!==true/);
});
test('carregamento registra a regra apos os recalculos antes dos paineis',()=>{
  const src=fs.readFileSync('src/index.js','utf8');
  assert(src.indexOf('/minimum-history-review-20261207.js')>src.indexOf('/cdi-current-stock-policy-20261126.js'));
  const build=fs.readFileSync('scripts/build-fast.mjs','utf8');
  assert(build.includes('CONFERIR NECESSIDADE'));
});
