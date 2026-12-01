// Cascata da tabela "Onde existe cada produto e referencia de precos".
// Almoxarifado -> grupo -> itens, sem alterar estoque ou custo do ERP.
(function(){
'use strict';
if(window.DB_STOCK_LOCATION_CASCADE)return;
const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
const str=x=>String(x??'');
const esc=x=>str(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const val=x=>Number(x)||0;
const moneyFormat=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const integerFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0});
const qtyFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3});
const money=x=>moneyFormat.format(val(x));
const integer=x=>integerFormat.format(val(x));
const qty=x=>qtyFormat.format(val(x));
const sortBR=(a,b)=>str(a).localeCompare(str(b),'pt-BR');
const state={locals:new Set(),groups:new Set(),products:new Set(),text:'',openLoc:new Set(),openGroup:new Set(),
  showMore:new Map(),initial:false,installed:false,source:[],sourceTick:0};
const getKey=x=>str(x.codigo)+'|'+str(x.un||'')+'|'+str(x.produto||'');
const dollars=x=>val(x.valor_estoque);
let view=null,legacyPanel=null,section=null,timer=0;
const perf={paints:0,hiddenSkips:0,lastMs:0,maxMs:0};
const style=document.createElement('style');style.id='db-stock-cascade-style';style.textContent=[
'#view-estoque .dbsc-panel{border:1px solid #d9e7dc;background:#fff;border-radius:13px;overflow:hidden;margin:11px 0}',
'#view-estoque .dbsc-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:14px 16px;background:#f7faf8;border-bottom:1px solid #dce9df;flex-wrap:wrap}',
'#view-estoque .dbsc-head h2{font-size:14px;color:#145e32;margin:0}',
'#view-estoque .dbsc-count{font-size:11px;color:#5e7567}',
'#view-estoque .dbsc-filter{padding:12px 14px;display:flex;align-items:end;gap:10px;flex-wrap:wrap;border-bottom:1px solid #e0eae2}',
'#view-estoque .dbsc-filter label{display:flex;flex-direction:column;gap:5px;font-size:10px;font-weight:bold;color:#1d5b35;flex:1;min-width:160px}',
'#view-estoque .dbsc-filter select,#view-estoque .dbsc-filter input{width:100%;min-height:35px;border:1px solid #c1d6c6;border-radius:7px;color:#2d4f37;background:#fff;padding:7px;font-size:11px}',
'#view-estoque .dbsc-btn{border:1px solid #bddac5;border-radius:7px;background:#edf7f0;color:#185f36;padding:9px 12px;cursor:pointer;font-size:11px;font-weight:bold}',
'#view-estoque .dbsc-btn:hover{background:#e0f1e5}',
'#view-estoque .dbsc-list{padding:11px 13px}',
'#view-estoque .dbsc-warehouse{border:1px solid #d9e6dd;border-radius:9px;overflow:hidden;margin-bottom:9px}',
'#view-estoque .dbsc-warehouse-toggle{background:#f2f8f4;color:#1a5c35;border:0;width:100%;padding:14px 15px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:12px;text-align:left;flex-wrap:wrap}',
'#view-estoque .dbsc-warehouse-toggle[aria-expanded=true]{background:#e7f4ea;border-bottom:1px solid #cddfd1}',
'#view-estoque .dbsc-warehouse-toggle:hover,#view-estoque .dbsc-group-toggle:hover{background:#e7f2e9}',
'#view-estoque .dbsc-key{font-size:12px;font-weight:850;color:#175b32}',
'#view-estoque .dbsc-minor{display:flex;flex-wrap:wrap;gap:13px;font-size:10px;color:#567660;align-items:center}',
'#view-estoque .dbsc-minor b{font-size:13px;color:#125f33}',
'#view-estoque .dbsc-groups{padding:10px}',
'#view-estoque .dbsc-group{border:1px solid #e0e9e1;border-radius:7px;margin:7px 0;overflow:hidden}',
'#view-estoque .dbsc-group-toggle{border:0;background:#fcfdfc;cursor:pointer;text-align:left;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;width:100%;padding:11px 14px}',
'#view-estoque .dbsc-group-toggle[aria-expanded=true]{background:#edf7f0;border-bottom:1px solid #d3e7d8}',
'#view-estoque .dbsc-group-toggle strong{color:#185b34;font-size:11px}',
'#view-estoque .dbsc-scroll{overflow-x:auto;max-height:455px;overflow-y:auto}',
'#view-estoque .dbsc-scroll table{border-collapse:collapse;width:100%;min-width:1090px;font-size:10px}',
'#view-estoque .dbsc-scroll th,#view-estoque .dbsc-scroll td{padding:9px 8px;border-bottom:1px solid #e7eee9;text-align:left}',
'#view-estoque .dbsc-scroll th{background:#13502f;color:white;position:sticky;top:0;z-index:1;white-space:nowrap}',
'#view-estoque .dbsc-scroll tbody tr:hover{background:#f5faf6}',
'#view-estoque .dbsc-scroll td.num{text-align:right;white-space:nowrap}',
'#view-estoque .dbsc-scroll td.product{min-width:230px}',
'#view-estoque .dbsc-footer{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;color:#648171;font-size:10px}',
'#view-estoque .dbsc-empty{padding:24px;text-align:center;color:#7a8d7f}',
'#view-estoque .dbsc-explain{padding:11px 15px;color:#697d6e;font-size:10px;border-top:1px solid #e6eee9;line-height:1.6}',
'#view-estoque .dbsc-panel{overflow:visible}',
'#view-estoque .dbsc-filter .dbsc-field{display:flex;flex-direction:column;gap:5px;font-size:10px;font-weight:bold;color:#1d5b35;flex:1;min-width:160px}',
'#view-estoque .dbsc-filter .dbsc-multi{position:relative}',
'#view-estoque .dbsc-filter .dbsc-multi-trigger{width:100%;min-height:35px;padding:8px 10px;border:1px solid #c1d6c6;border-radius:7px;color:#2d4f37;background:#fff;display:flex;align-items:center;justify-content:space-between;gap:6px;text-align:left;cursor:pointer;font-size:11px}',
'#view-estoque .dbsc-filter .dbsc-multi-trigger[aria-expanded=true]{outline:2px solid #459766;outline-offset:1px}',
'#view-estoque .dbsc-filter .dbsc-multi-trigger .dbsc-caption{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
'#view-estoque .dbsc-filter .dbsc-multi-menu{position:absolute;top:calc(100% + 4px);left:0;z-index:100;width:max(100%,310px);max-width:calc(100vw - 48px);background:#fff;border:1px solid #b7d4c1;border-radius:9px;box-shadow:0 12px 28px rgba(18,69,38,.18);padding:9px;box-sizing:border-box}',
'#view-estoque .dbsc-filter .dbsc-multi-menu[hidden]{display:none}',
'#view-estoque .dbsc-filter #dbsc-product .dbsc-multi-menu{left:auto;right:0}',
'#view-estoque .dbsc-filter .dbsc-multi-actions{display:flex;gap:6px;justify-content:space-between;margin:8px 0}',
'#view-estoque .dbsc-filter .dbsc-multi-actions button{flex:1;padding:7px;border:1px solid #c7decd;border-radius:6px;background:#f3f8f4;color:#185f36;font-size:10px;font-weight:700;cursor:pointer}',
'#view-estoque .dbsc-filter .dbsc-multi-options{max-height:275px;overflow-y:auto;border-top:1px solid #edf3ee;border-bottom:1px solid #edf3ee}',
'#view-estoque .dbsc-filter .dbsc-multi-option{display:flex;align-items:center;flex-direction:row;gap:8px;min-width:0;flex:none;font-size:11px;font-weight:500;color:#2d4f37;padding:7px 5px;cursor:pointer;border-bottom:1px solid #f0f4f1}',
'#view-estoque .dbsc-filter .dbsc-multi-option:hover{background:#f2f8f4}',
'#view-estoque .dbsc-filter .dbsc-multi-option input{width:15px;min-width:15px;height:15px;min-height:15px;margin:0;padding:0;accent-color:#176a3d}',
'#view-estoque .dbsc-filter .dbsc-multi-option span{white-space:normal;overflow-wrap:anywhere}',
'#view-estoque .dbsc-filter .dbsc-multi-hint{display:block;font-size:10px;font-weight:400;color:#597663;margin-top:7px}',
'#view-estoque .dbsc-filter .dbsc-multi-search{width:100%;min-height:34px}',
'@media(max-width:680px){#view-estoque .dbsc-filter > label,#view-estoque .dbsc-filter .dbsc-field{min-width:100%}#view-estoque .dbsc-minor{width:100%}}'
].join('');
document.head.appendChild(style);

function getSource(){
  try {
    if(typeof stockFiltered==='function'){
      const source=stockFiltered();
      if(Array.isArray(source))return source;
    }
  }catch(e){console.warn('[stock cascade] original filter unavailable',e)}
  if(typeof STOCK!=='undefined'&&Array.isArray(STOCK)){
    const get=id=>document.getElementById(id)?.value||'';
    const e=norm(get('fEmpresa')),l=get('fLocal'),g=get('fGrupo'),u=get('fUn'),f=norm(get('fFornecedor')),q=norm(get('fBusca'));
    return STOCK.filter(x=>(!e||norm(x.empresa).includes(e))&&(!l||x.local===l)&&
      (!g||x.grupo===g)&&(!u||x.un===u)&&(!f||norm(x.forn_min).includes(f))&&
      (!q||norm(x.produto+' '+x.codigo+' '+x.grupo+' '+x.local).includes(q)));
  }
  return [];
}

const multiConfig={
  local:{selected:state.locals,label:'Todos os almoxarifados',items:[],query:''},
  group:{selected:state.groups,label:'Todos os grupos',items:[],query:''},
  product:{selected:state.products,label:'Todos os produtos',items:[],query:''}
};
let openMulti='';
const MAX_OPTIONS_VISIBLE=160;
function multiselectMarkup(key,title){
  const cfg=multiConfig[key];
  return '<div class="dbsc-field"><span>'+esc(title)+'</span><div class="dbsc-multi" id="dbsc-'+key+'">'+
    '<button class="dbsc-multi-trigger" type="button" data-dbsc-open="'+key+'" aria-expanded="false" aria-controls="dbsc-'+key+'-menu">'+
    '<span class="dbsc-caption" data-dbsc-caption>'+esc(cfg.label)+'</span><span aria-hidden="true">▾</span></button>'+
    '<div class="dbsc-multi-menu" id="dbsc-'+key+'-menu" hidden>'+
    '<input type="search" class="dbsc-multi-search" data-dbsc-query="'+key+'" aria-label="Buscar '+esc(title)+'" placeholder="Buscar opção...">'+
    '<div class="dbsc-multi-actions"><button type="button" data-dbsc-all="'+key+'">Marcar todos</button>'+
    '<button type="button" data-dbsc-reset="'+key+'">Limpar seleção</button></div>'+
    '<div class="dbsc-multi-options" data-dbsc-options="'+key+'"></div>'+
    '<span class="dbsc-multi-hint" data-dbsc-hint="'+key+'"></span>'+
    '</div></div></div>';
}
function closeMulti(){
  openMulti='';
  if(!section)return;
  for(const key of Object.keys(multiConfig)){
    const menu=section.querySelector('#dbsc-'+key+'-menu');
    const trigger=section.querySelector('[data-dbsc-open="'+key+'"]');
    if(menu)menu.hidden=true;
    if(trigger)trigger.setAttribute('aria-expanded','false');
  }
}
function toggleMulti(key){
  const wasOpen=openMulti===key;
  closeMulti();
  if(wasOpen)return;
  openMulti=key;
  const menu=section.querySelector('#dbsc-'+key+'-menu');
  const trigger=section.querySelector('[data-dbsc-open="'+key+'"]');
  if(menu)menu.hidden=false;
  if(trigger)trigger.setAttribute('aria-expanded','true');
  renderMultiOptions(key);
  section.querySelector('[data-dbsc-query="'+key+'"]')?.focus();
}
function renderMultiOptions(key){
  if(!section)return;
  const cfg=multiConfig[key],holder=section.querySelector('[data-dbsc-options="'+key+'"]');
  if(!holder)return;
  const needle=norm(cfg.query);
  const matches=cfg.items.filter(x=>!needle||norm(x.text+' '+x.value).includes(needle));
  matches.sort((a,b)=>Number(cfg.selected.has(b.value))-Number(cfg.selected.has(a.value)));
  const visible=matches.slice(0,MAX_OPTIONS_VISIBLE);
  holder.innerHTML=visible.map(item=>
    '<label class="dbsc-multi-option"><input type="checkbox" data-dbsc-choice="'+key+'" value="'+esc(item.value)+'"'+
    (cfg.selected.has(item.value)?' checked':'')+'><span>'+esc(item.text)+'</span></label>'
  ).join('')||'<div class="dbsc-empty">Nenhuma opção encontrada.</div>';
  const hint=section.querySelector('[data-dbsc-hint="'+key+'"]');
  if(hint)hint.textContent=integer(cfg.selected.size)+' marcados · '+integer(matches.length)+' opções'+
    (matches.length>MAX_OPTIONS_VISIBLE?' · Exibindo '+MAX_OPTIONS_VISIBLE+'; use a busca para encontrar outros.':'')+
    ' · Sem marcação = todos';
}
function updateMulti(key,values,textFn){
  const cfg=multiConfig[key];
  cfg.items=values.map(value=>({value,text:textFn?textFn(value):value}));
  const allowed=new Set(values);
  for(const value of cfg.selected)if(!allowed.has(value))cfg.selected.delete(value);
  const btn=section.querySelector('[data-dbsc-open="'+key+'"]');
  if(btn){
    const count=cfg.selected.size;
    const title=!count?cfg.label:count===1?cfg.items.find(x=>cfg.selected.has(x.value))?.text:count+' selecionados';
    const caption=btn.querySelector('[data-dbsc-caption]');
    caption.textContent=title||cfg.label;
    btn.title=!count?cfg.label:[...cfg.selected].map(v=>cfg.items.find(x=>x.value===v)?.text||v).slice(0,15).join(' · ');
  }
  if(openMulti===key)renderMultiOptions(key);
}
function groupRows(rows,selector){
  const map=new Map();
  for(const x of rows){
    const id=selector(x)||'SEM IDENTIFICAÇÃO';
    let item=map.get(id);
    if(!item){item={id,rows:[],value:0};map.set(id,item)}
    item.rows.push(x);item.value+=dollars(x);
  }
  return [...map.values()].sort((a,b)=>b.value-a.value||sortBR(a.id,b.id));
}
const groupId=(local,group)=>local+'|'+group;
function tableRow(x){
  return '<tr><td>'+esc(x.empresa||'—')+'</td><td>'+esc(x.codigo)+'</td>'+
    '<td class="product">'+esc(x.produto)+'</td><td>'+esc(x.un||'—')+'</td>'+
    '<td class="num">'+qty(x.estoque)+'</td><td class="num">'+money(x.custo_estoque)+'</td>'+
    '<td class="num">'+money(x.valor_estoque)+'</td>'+
    '<td class="num">'+(val(x.min_preco)>0?money(x.min_preco):'—')+'</td>'+
    '<td>'+esc(x.forn_min||'—')+'</td></tr>';
}
// Reveal matching places/groups when filter selections change, never while painting.
// A manual click on a warehouse/group remains respected until the next filter action.
function expandForFilterSelection(){
  for(const loc of state.locals)state.openLoc.add(loc);
  if(!state.groups.size&&!state.products.size)return;
  const needle=norm(state.text);
  for(const x of state.source){
    const local=x.local||'SEM ALMOXARIFADO';
    const group=x.grupo||'SEM GRUPO';
    if(state.locals.size&&!state.locals.has(local))continue;
    if(state.groups.size&&!state.groups.has(group))continue;
    if(state.products.size&&!state.products.has(getKey(x)))continue;
    if(needle&&!norm(x.codigo+' '+x.produto+' '+x.local+' '+x.grupo).includes(needle))continue;
    state.openLoc.add(local);
    state.openGroup.add(groupId(local,group));
  }
}
function paint(){
  if(!section||!section.isConnected)return;
  // Nao consultar/recriar milhares de linhas fora da aba Estoque.
  if(!document.querySelector('#view-estoque')?.classList.contains('active')){
    perf.hiddenSkips++;return;
  }
  const started=performance.now();
  const all=getSource();
  state.source=all;
  const locals=[...new Set(all.map(x=>x.local||'SEM ALMOXARIFADO'))].sort(sortBR);
  updateMulti('local',locals);
  const localRows=all.filter(x=>!state.locals.size||state.locals.has(x.local||'SEM ALMOXARIFADO'));
  const groupNames=[...new Set(localRows.map(x=>x.grupo||'SEM GRUPO'))].sort(sortBR);
  updateMulti('group',groupNames);
  const groupData=localRows.filter(x=>!state.groups.size||state.groups.has(x.grupo||'SEM GRUPO'));
  const productsMap=new Map();
  for(const row of groupData)productsMap.set(getKey(row),str(row.codigo)+' · '+str(row.produto)+' ('+str(row.un)+')');
  const productKeys=[...productsMap.keys()].sort((a,b)=>sortBR(productsMap.get(a),productsMap.get(b)));
  updateMulti('product',productKeys,id=>productsMap.get(id));
  const needle=norm(state.text);
  const filtered=groupData.filter(x=>(!state.products.size||state.products.has(getKey(x)))&&
    (!needle||norm(x.codigo+' '+x.produto+' '+x.local+' '+x.grupo).includes(needle)));
  const warehouses=groupRows(filtered,x=>x.local||'SEM ALMOXARIFADO');
  if(!state.initial){
    if(warehouses.length)state.openLoc.add(warehouses[0].id);
    state.initial=true;
  }
  // Open/collapse state is managed only by user actions, not each repaint.
  // This prevents an expanded multiselect from immediately undoing a manual collapse.
  const count=section.querySelector('#dbsc-count');
  if(count)count.textContent=integer(filtered.length)+' de '+integer(all.length)+' posições · '+money(filtered.reduce((sum,x)=>sum+dollars(x),0));
  const markup=warehouses.map(loc=>{
    const expanded=state.openLoc.has(loc.id);
    const grouped=expanded?groupRows(loc.rows,x=>x.grupo||'SEM GRUPO'):[];
    const groupsHtml=grouped.map(gr=>{
      const id=groupId(loc.id,gr.id),open=state.openGroup.has(id);
      const rows=open?gr.rows.slice().sort((a,b)=>dollars(b)-dollars(a)||sortBR(a.produto,b.produto)):[];
      const limit=state.showMore.get(id)||120,shown=open?rows.slice(0,limit):[];
      const th='<thead><tr><th>Empresa fiscal</th><th>Código</th><th>Produto</th><th>UN</th>'+
        '<th>Estoque</th><th>Custo estoque</th><th>Valor estoque</th><th>Menor preço</th><th>Fornecedor menor</th></tr></thead>';
      const body=open?'<div class="dbsc-scroll"><table>'+th+'<tbody>'+shown.map(tableRow).join('')+
        '</tbody></table></div><div class="dbsc-footer"><span>Exibindo '+integer(shown.length)+' de '+integer(rows.length)+
        ' posições do grupo</span>'+(shown.length<rows.length?'<button class="dbsc-btn" type="button" data-dbsc-more="'+esc(id)+
        '">Mostrar mais 120</button>':'')+'</div>':'';
      return '<section class="dbsc-group"><button class="dbsc-group-toggle" type="button" data-dbsc-group="'+esc(id)+
        '" aria-expanded="'+(open?'true':'false')+'"><strong>'+(open?'▾':'▸')+' '+esc(gr.id)+'</strong>'+
        '<span class="dbsc-minor"><span>'+integer(gr.rows.length)+' itens</span>'+
        '<b>'+money(gr.value)+'</b></span></button>'+body+'</section>';
    }).join('');
    return '<section class="dbsc-warehouse"><button class="dbsc-warehouse-toggle" type="button" data-dbsc-loc="'+esc(loc.id)+
      '" aria-expanded="'+(expanded?'true':'false')+'"><span class="dbsc-key">'+(expanded?'▾':'▸')+' '+esc(loc.id)+'</span>'+
      '<span class="dbsc-minor"><span>'+integer(loc.rows.length)+' posições</span><b>'+money(loc.value)+'</b></span></button>'+
      (expanded?'<div class="dbsc-groups">'+groupsHtml+'</div>':'')+'</section>';
  }).join('');
  section.querySelector('#dbsc-list').innerHTML=markup||'<div class="dbsc-empty">Nenhum produto encontrado com os filtros selecionados.</div>';
  perf.paints++;
  perf.lastMs=Math.round((performance.now()-started)*10)/10;
  perf.maxMs=Math.max(perf.maxMs,perf.lastMs);
  window.DB_STOCK_LOCATION_CASCADE.meta={
    rows:all.length,visiblePositions:filtered.length,visibleValue:filtered.reduce((sum,x)=>sum+dollars(x),0),
    warehouses:warehouses.length,groupCount:warehouses.reduce((v,w)=>v+new Set(w.rows.map(x=>x.grupo||'SEM GRUPO')).size,0),
    selectedLocal:state.locals.size===1?[...state.locals][0]:'',
    selectedGroup:state.groups.size===1?[...state.groups][0]:'',
    selectedProduct:state.products.size===1?[...state.products][0]:'',
    selectedLocals:[...state.locals],selectedGroups:[...state.groups],selectedProducts:[...state.products],
    viewLevels:['Almoxarifado','Grupo','Produto'],sort:'valor_estoque_desc',
    preservedFields:['empresa','codigo','produto','un','estoque','custo_estoque','valor_estoque','min_preco','forn_min']
  };
}
function mount(){
  view=document.querySelector('#view-estoque');if(!view)return false;
  const headings=[...view.querySelectorAll('h2,h3')];
  // Evitar selecionar nosso proprio titulo quando mount() for chamado novamente.
  // Caso contrario a cascata se esconderia ao tentar ocultar a tabela antiga.
  const header=headings.find(h=>!h.closest('#db-stock-cascade')&&
    norm(h.textContent).includes('ONDE EXISTE CADA PRODUTO E REFERENCIA DE PRECOS'));
  if(!header)return false;
  const panel=header.closest('.tablepanel')||header.closest('.panel');
  if(!panel)return false;
  legacyPanel=panel;
  if(!section||!section.isConnected){
    section=document.createElement('section');section.id='db-stock-cascade';section.className='dbsc-panel tablepanel';
    section.innerHTML='<div class="dbsc-head"><h2>Onde existe cada produto e referência de preços</h2>'+
      '<span class="dbsc-count" id="dbsc-count"></span></div>'+
      '<div class="dbsc-filter">'+multiselectMarkup('local','1. Almoxarifado')+
      multiselectMarkup('group','2. Grupo')+multiselectMarkup('product','3. Produto')+
      '<label>Busca complementar<input id="dbsc-search" type="search" placeholder="Código ou descrição"></label>'+
      '<button type="button" class="dbsc-btn" id="dbsc-clear">Limpar filtros</button></div>'+
      '<div id="dbsc-list" class="dbsc-list"></div>'+
      '<div class="dbsc-explain">Abra um almoxarifado para ver os grupos; abra o grupo para consultar os produtos. '+
      'Valores e referências preservados da posição ERP. Grupos e itens ordenados pelo maior valor em estoque. '+
      'Os filtros gerais da plataforma continuam valendo.</div>';
    panel.parentNode.insertBefore(section,panel);
    section.addEventListener('click',e=>{
      const trigger=e.target.closest('[data-dbsc-open]');
      if(trigger){toggleMulti(trigger.dataset.dbscOpen);return}
      const mark=e.target.closest('[data-dbsc-all]');
      if(mark){
        const cfg=multiConfig[mark.dataset.dbscAll];
        for(const item of cfg.items)cfg.selected.add(item.value);
        state.openGroup.clear();expandForFilterSelection();paint();return;
      }
      const reset=e.target.closest('[data-dbsc-reset]');
      if(reset){
        multiConfig[reset.dataset.dbscReset].selected.clear();
        state.openGroup.clear();expandForFilterSelection();paint();return;
      }
    });
    section.addEventListener('change',e=>{
      const option=e.target.closest('input[data-dbsc-choice]');
      if(!option)return;
      const set=multiConfig[option.dataset.dbscChoice].selected;
      if(option.checked)set.add(option.value);else set.delete(option.value);
      expandForFilterSelection();paint();
    });
    section.addEventListener('input',e=>{
      const search=e.target.closest('input[data-dbsc-query]');
      if(!search)return;
      multiConfig[search.dataset.dbscQuery].query=search.value;
      renderMultiOptions(search.dataset.dbscQuery);
    });
    document.addEventListener('click',e=>{if(section&&!section.contains(e.target))closeMulti()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMulti()});
    section.querySelector('#dbsc-search').addEventListener('input',e=>{state.text=e.target.value;paint()});
    section.querySelector('#dbsc-clear').addEventListener('click',()=>{
      state.locals.clear();state.groups.clear();state.products.clear();state.text='';
      for(const cfg of Object.values(multiConfig))cfg.query='';
      for(const input of section.querySelectorAll('[data-dbsc-query]'))input.value='';
      closeMulti();
      state.openLoc.clear();state.openGroup.clear();state.initial=false;
      section.querySelector('#dbsc-search').value='';paint();
    });
    section.addEventListener('click',e=>{
      const l=e.target.closest('[data-dbsc-loc]');if(l){
        const id=l.dataset.dbscLoc;if(state.openLoc.has(id))state.openLoc.delete(id);else state.openLoc.add(id);
        paint();return;
      }
      const g=e.target.closest('[data-dbsc-group]');if(g){
        const id=g.dataset.dbscGroup;if(state.openGroup.has(id))state.openGroup.delete(id);else state.openGroup.add(id);
        paint();return;
      }
      const b=e.target.closest('[data-dbsc-more]');if(b){
        const id=b.dataset.dbscMore;state.showMore.set(id,(state.showMore.get(id)||120)+120);
        paint();
      }
    });
  }
  panel.style.display='none';
  return true;
}
function refresh(){
  if(!document.getElementById('view-estoque')?.classList.contains('active')){
    perf.hiddenSkips++;return;
  }
  if(mount())paint();
}
let attempts=0;
function initialize(){
  if(mount()){refresh();return}
  if(attempts++<12)setTimeout(initialize,200);
}
for(const id of ['fEmpresa','fLocal','fGrupo','fUn','fFornecedor','fBusca']){
  const control=document.getElementById(id);
  if(control){control.addEventListener('change',()=>setTimeout(refresh,0));
    if(control.tagName==='INPUT')control.addEventListener('input',()=>setTimeout(refresh,0))}
}
document.addEventListener('click',e=>{
  if(e.target.closest('.tab[data-view="estoque"],.clean-sub-btn[data-view="estoque"]'))setTimeout(refresh,30);
},true);
for(const event of ['stock-position-updated','purchase-updated','stocks-updated'])window.addEventListener(event,()=>setTimeout(refresh,0));
window.DB_STOCK_LOCATION_CASCADE={refresh,meta:null,performance:perf,version:'20261201-multiselect-collapse-v2'};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize,{once:true});else initialize();
})();
