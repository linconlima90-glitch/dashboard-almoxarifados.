// Baixas por data de negociacao, conferidas com Custo_Total do ERP.
// A consulta financeira e independente do algoritmo de estoque minimo/maximo.
(function(){
  'use strict';
  if(window.DB_BAIXAS_ERP_CONFERIDO)return;
  const rootId='db-baixas-erp-conferido';
  const periodSet={all:['2024','2025','2026'],'2024':['2024'],'2025':['2025'],'2026':['2026'],'2025-2026':['2025','2026']};
  const state={period:'all',mode:'local',local:'',group:'',locals:[],groups:[],item:'',itemSearch:'',sort:'value',openMulti:''};
  const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
  // O texto digitado filtra diretamente o historico, sem exigir clique na sugestao.
  const productMatches=(row,q)=>!q||norm(row.codigo).includes(q)||norm(row.produto).includes(q)||
    norm(row.codigo+' · '+row.produto+' ('+row.un+')').includes(q);
  // Excluir apenas desta consulta o posto de combustivel do Bom Retiro; manter a base ERP intacta.
  const outsideScope=v=>['ALMOXARIFADO GERAL G GERIBA','ALMOXARIFADO GERAL G S CRUZ','POSTO COMBUSTIVEL FAZENDA BOM RETIRO'].includes(norm(v));
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
  const integer=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:0});
  const decimals=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:0,maximumFractionDigits:4});
  const brlCents=v=>money.format((Number(v)||0)/100);
  const number=v=>integer.format(Number(v)||0);
  const qty=v=>decimals.format(Number(v)||0);
  let panel=null,rows=null,source=null,filtered=[],companyByLocal=new Map(),localGroups=[],allGroups=[];
  function readSource(){
    const P=window.MOVEMENTS_COMPLETE_20261103;
    if(!P||!P.dict||!Array.isArray(P.rows)||P.meta?.dateBasis!=='Dt.Neg.'||!window.__MOVEMENT_COMPLETE_20261103_APPLIED)return false;
    const D=P.dict;
    if(rows&&source===P)return true;
    const values=[];let count=0,totalCents=0;
    for(const record of P.rows){
      const [mi,li,fi,pi,ui,amount,cents,records]=record;
      const month=D.month?.[mi],local=D.local?.[li],prod=D.product?.[pi];
      const company=D.company?.[fi],un=D.unit?.[ui],grp=D.group?.[prod?.[2]];
      if(!month||!local||!prod||!un||!Number.isInteger(cents)||!Number.isInteger(records)||records<1)return false;
      const name=String(local[1]||'');
      values.push({year:month.slice(0,4),month,local:name,codigoLocal:String(local[0]),
        grupo:String(grp||'SEM GRUPO'),codigo:String(prod[0]),produto:String(prod[1]),un:String(un),
        empresa:String(company||''),quantidade:Number(amount)||0,cents,records});
      count+=records;totalCents+=cents;
    }
    if(count!==Number(P.meta.records)||totalCents!==Math.round(Number(P.meta.value)*100))return false;
    rows=values;source=P;
    companyByLocal=new Map();
    if(typeof MOVEMENTS!=='undefined')for(const x of MOVEMENTS){
      if(!companyByLocal.has(x.local))companyByLocal.set(x.local,String(x.empresa||''));
    }
    return true;
  }
  function criteria(){
    const v=id=>String(document.getElementById(id)?.value||'').trim();
    return {local:v('fLocal'),empresa:v('fEmpresa'),grupo:v('fGrupo'),un:v('fUn'),q:norm(v('fBusca'))};
  }
  function selected(){
    const valid=periodSet[state.period]||periodSet.all,f=criteria();
    return rows.filter(x=>valid.includes(x.year)&&!outsideScope(x.local)&&
      (!f.local||x.local===f.local)&&(!f.grupo||x.grupo===f.grupo)&&(!f.un||x.un===f.un)&&
      (!f.empresa||norm(x.empresa).includes(norm(f.empresa))||norm(companyByLocal.get(x.local)).includes(norm(f.empresa)))&&
      (!f.q||norm([x.codigo,x.produto,x.grupo,x.local].join(' ')).includes(f.q)));
  }
  // Niveis independentes da fonte ERP: ano > almoxarifado > grupo > produto.
  // Cada etapa limita as opcoes da proxima, sem modificar Custo_Total nem o estoque.
  function cascade(){
    const base=selected(),locals=summarize(base,r=>r.local);
    state.locals=state.locals.filter(v=>locals.some(x=>x.key===v));
    const localRows=state.locals.length?base.filter(x=>state.locals.includes(x.local)):base;
    const groups=summarize(localRows,r=>r.grupo);
    state.groups=state.groups.filter(v=>groups.some(x=>x.key===v));
    const groupRows=state.groups.length?localRows.filter(x=>state.groups.includes(x.grupo)):localRows;
    const items=itemRows(groupRows);
    if(state.item&&!items.some(x=>x.key===state.item)){state.item='';state.itemSearch='';}
    const q=norm(state.itemSearch);
    const result=state.item?groupRows.filter(x=>[x.codigo,x.un].join('|')===state.item):
      q?groupRows.filter(x=>productMatches(x,q)):groupRows;
    return {locals,groups,items,data:result};
  }
  function summarize(list,keyFn){
    const output=new Map();
    for(const r of list){
      const key=keyFn(r);let x=output.get(key);
      if(!x){x={key,cents:0,records:0,quantidade:0,rows:[],products:new Set(),groups:new Set(),locals:new Set()};output.set(key,x)}
      x.cents+=r.cents;x.records+=r.records;x.quantidade+=r.quantidade;x.rows.push(r);
      x.products.add([r.local,r.codigo,r.un].join('|'));
      x.groups.add([r.local,r.grupo].join('|'));
      x.locals.add(r.local);
    }
    return [...output.values()].sort((a,b)=>b.cents-a.cents||a.key.localeCompare(b.key,'pt-BR'));
  }
  function totals(list){
    const x={records:0,cents:0,products:new Set(),groups:new Set(),locals:new Set()};
    for(const r of list){x.records+=r.records;x.cents+=r.cents;
      x.products.add([r.local,r.codigo,r.un].join('|'));x.groups.add([r.local,r.grupo].join('|'));x.locals.add(r.local)}
    return x;
  }
  function itemRows(list){
    const items=summarize(list,r=>[r.codigo,r.un].join('|'));
    return items.map(x=>({...x,codigo:x.rows[0].codigo,produto:x.rows[0].produto,un:x.rows[0].un,
      locais:new Set(x.rows.map(r=>r.local)).size}));
  }
  function tableItems(list,withLocals){
    const items=itemRows(list).sort((a,b)=>
      (state.sort==='quantity'?b.quantidade-a.quantidade:b.cents-a.cents)||
      b.cents-a.cents||b.quantidade-a.quantidade||
      a.produto.localeCompare(b.produto,'pt-BR')||a.codigo.localeCompare(b.codigo,'pt-BR'));
    if(!items.length)return '<p class="dbx-muted">Nenhum produto nesta seleção.</p>';
    return '<div class="dbx-sort-row"><label for="dbx-sort-items">Ordenar produtos por</label>'+
      '<select id="dbx-sort-items" aria-label="Ordenar produtos por maior valor ou maior quantidade baixada">'+
      '<option value="value"'+(state.sort==='value'?' selected':'')+'>Maior valor baixado (R$)</option>'+
      '<option value="quantity"'+(state.sort==='quantity'?' selected':'')+'>Maior quantidade baixada</option>'+
      '</select><small>'+(state.sort==='quantity'?'Quantidade do maior para o menor na unidade de cada produto.':'Custo total ERP do maior para o menor.')+
      ' Unidades diferentes não são somadas.</small></div>'+
      '<div class="dbx-scroll"><table class="dbx-table"><thead><tr><th>#</th><th>Código</th><th>Produto</th><th>UN</th><th class="dbx-num">Qtd. baixada</th><th class="dbx-num">Lançamentos</th>'+
      (withLocals?'<th class="dbx-num">Locais</th>':'')+
      '<th class="dbx-num">Custo_Total ERP</th></tr></thead><tbody>'+
      items.map((x,i)=>'<tr class="dbx-item-row'+(state.item===x.key?' dbx-selected':'')+'" data-dbx-action="item" data-dbx-key="'+esc(x.key)+'" tabindex="0" role="button" aria-label="Filtrar pelo produto '+esc(x.produto)+'"><td>'+number(i+1)+'</td><td>'+esc(x.codigo)+'</td><td><button type="button" class="dbx-product-monthly" data-dbx-action="monthly" data-dbx-key="'+esc(x.key)+'" aria-label="Ver consumo mensal, centros de resultado e placas de '+esc(x.produto)+'">'+esc(x.produto)+'</button></td><td>'+esc(x.un)+
      '</td><td class="dbx-num">'+qty(x.quantidade)+'</td><td class="dbx-num">'+number(x.records)+'</td>'+
      (withLocals?'<td class="dbx-num">'+number(x.locais)+'</td>':'')+
      '<td class="dbx-num dbx-value">'+brlCents(x.cents)+'</td></tr>').join('')+'</tbody></table></div>';
  }
  const productLabel=x=>x.codigo+' · '+x.produto+' ('+x.un+')';
  function matchingProducts(items,query){
    const q=norm(query);
    if(!q)return [];
    const matches=[];
    for(const item of items){
      const code=norm(item.codigo),name=norm(item.produto),unit=norm(item.un);
      if(!productMatches(item,q))continue;
      const score=code===q?0:code.startsWith(q)?1:name.startsWith(q)?2:code.includes(q)?3:4;
      matches.push({item,score});
    }
    matches.sort((a,b)=>a.score-b.score||b.item.cents-a.item.cents||a.item.produto.localeCompare(b.item.produto,'pt-BR'));
    return matches.slice(0,25).map(x=>x.item);
  }
  function showProductSuggestions(items,query){
    const list=panel?.querySelector('#dbx-item-options'),input=panel?.querySelector('#dbx-item');
    if(!list||!input)return;
    const q=String(query||'').trim();
    if(!q){list.hidden=true;list.innerHTML='';input.setAttribute('aria-expanded','false');return;}
    const matches=matchingProducts(items,q);
    list.innerHTML=matches.length?matches.map(item=>
      '<button type="button" role="option" aria-selected="false" data-dbx-action="pick-product" data-dbx-key="'+esc(item.key)+'">'+
      '<b>'+esc(item.codigo)+'</b><span>'+esc(item.produto)+'</span><small>'+esc(item.un)+'</small></button>'
    ).join(''):'<p class="dbx-product-empty" role="status">Nenhum produto encontrado.</p>';
    list.hidden=false;
    input.setAttribute('aria-expanded','true');
  }
  function multiChoice(level,options,label){
    const vals=level==='local'?state.locals:state.groups;
    const summary=!vals.length?label:vals.length===1?vals[0]:vals.length+' selecionados';
    return '<details class="dbx-multi" data-dbx-multi="'+level+'" '+(state.openMulti===level?'open':'')+'><summary>'+esc(summary)+'</summary><div class="dbx-multi-menu">'+
      '<label><input type="checkbox" data-dbx-multi-all="'+level+'" '+(!vals.length?'checked':'')+'> Todos</label>'+
      options.map(x=>'<label><input type="checkbox" data-dbx-multi-option="'+level+'" value="'+esc(x.key)+'" '+(vals.includes(x.key)?'checked':'')+'> '+esc(x.key)+'</label>').join('')+'</div></details>';
  }
  function cascadePanel(c){
    // Produtos pesquisaveis pelo codigo ou pela descricao.
    const activeItem=c.items.find(x=>x.key===state.item);
    const trail=[
      state.period==='all'?'2024 a 2026':state.period==='2025-2026'?'2025 e 2026':state.period,
      (state.locals.length?state.locals.join(', '):'Todos os almoxarifados'),(state.groups.length?state.groups.join(', '):'Todos os grupos'),
      activeItem?activeItem.codigo+' · '+activeItem.produto:state.itemSearch?'Busca: '+state.itemSearch:'Todos os produtos'
    ];
    return '<div class="dbx-cascade" aria-label="Filtros em cascata das baixas">'+
      '<div class="dbx-cascade-head"><b>Filtro em cascata</b><span>Período → Almoxarifado → Grupo → Produto</span></div>'+
      '<div class="dbx-cascade-grid">'+
      '<div class="dbx-multi-field"><span>1. Almoxarifado</span>'+multiChoice('local',c.locals,'Todos os almoxarifados')+'</div>'+
      '<div class="dbx-multi-field"><span>2. Grupo</span>'+multiChoice('group',c.groups,'Todos os grupos')+'</div>'+
      '<div class="dbx-product-field"><label for="dbx-item">3. Produto</label><div class="dbx-product-box">'+
      '<input id="dbx-item" type="search" autocomplete="off" spellcheck="false" aria-autocomplete="list" aria-controls="dbx-item-options" aria-expanded="false" placeholder="Digite código ou nome do produto" value="'+esc(activeItem?productLabel(activeItem):state.itemSearch)+'">'+
      '<div class="dbx-product-options" id="dbx-item-options" role="listbox" hidden></div></div></div>'+
      '<button type="button" class="dbx-clear" data-dbx-action="reset" '+(!state.locals.length&&!state.groups.length&&!state.item&&!state.itemSearch?'disabled':'')+'>Limpar seleção</button>'+
      '</div><p class="dbx-cascade-path">Exibindo: '+esc(trail.join(' → '))+'</p></div>';
  }
  function bars(groups,type){
    const max=Math.max(1,...groups.map(x=>x.cents));
    if(!groups.length)return '<p class="dbx-muted">Nenhuma baixa registrada com esses filtros.</p>';
    return groups.map(x=>{
      const active=type==='local'?state.local===x.key:state.group===x.key;
      const width=Math.max(1,Math.round(100*x.cents/max*100)/100);
      return '<button type="button" class="dbx-bar'+(active?' dbx-active':'')+'" data-dbx-action="'+type+'" data-dbx-key="'+esc(x.key)+'" aria-expanded="'+active+'">'+
        '<span class="dbx-name">'+esc(x.key)+'</span><span class="dbx-track"><span class="dbx-fill" style="width:'+width+'%"></span></span>'+
        '<strong class="dbx-money">'+brlCents(x.cents)+'</strong></button>';
    }).join('');
  }
  function productWithdrawalsDetail(list){
    const products=itemRows(list).sort((a,b)=>b.cents-a.cents||a.produto.localeCompare(b.produto,'pt-BR'));
    if(!products.length)return '<div class="dbx-product-drill"><h3>Baixas do produto</h3>'+
      '<p class="dbx-muted">Nenhuma baixa encontrada para a pesquisa e os filtros selecionados.</p></div>';
    if(products.length>1)return '<div class="dbx-product-drill"><h3>Produtos encontrados nas baixas</h3>'+
      '<p>'+number(products.length)+' produtos correspondentes. Clique no item para consultar somente suas baixas.</p>'+
      tableItems(list,true)+'</div>';
    const product=products[0],months=new Map();
    for(const row of list){
      const key=row.month+'|'+row.local;
      const found=months.get(key)||{month:row.month,local:row.local,quantidade:0,records:0,cents:0};
      found.quantidade+=row.quantidade;found.records+=row.records;found.cents+=row.cents;
      months.set(key,found);
    }
    const history=[...months.values()].sort((a,b)=>b.month.localeCompare(a.month)||b.cents-a.cents||
      a.local.localeCompare(b.local,'pt-BR'));
    const label=month=>month.slice(5,7)+'/'+month.slice(0,4);
    const monthlyRows=history.map(row=>'<tr><td>'+esc(label(row.month))+'</td><td>'+
      esc(row.local)+'</td><td class="dbx-num">'+qty(row.quantidade)+' '+esc(product.un)+'</td>'+
      '<td class="dbx-num">'+number(row.records)+'</td><td class="dbx-num dbx-value">'+
      brlCents(row.cents)+'</td></tr>').join('');
    return '<div class="dbx-product-drill" aria-label="Baixas detalhadas do produto">'+
      '<div class="dbx-drill-head"><div><h3>Baixas do produto · '+esc(product.codigo)+'</h3>'+
      '<p><strong>'+esc(product.produto)+'</strong> · Unidade: '+esc(product.un)+'</p></div>'+
      '<button type="button" class="dbx-monthly-open" data-dbx-action="monthly" data-dbx-key="'+esc(product.key)+'">'+
      'Ver consumo mensal, centros e placas</button></div>'+
      '<div class="dbx-drill-totals">'+
      '<span><b>'+qty(product.quantidade)+' '+esc(product.un)+'</b>Quantidade baixada</span>'+
      '<span><b>'+number(product.records)+'</b>Lançamentos ERP</span>'+
      '<span><b>'+number(history.length)+'</b>Posições mensais</span>'+
      '<span><b>'+brlCents(product.cents)+'</b>Valor das baixas</span></div>'+
      '<h4>Histórico de baixas por mês</h4>'+
      '<div class="dbx-scroll dbx-monthly-scroll"><table class="dbx-table dbx-month-table">'+
      '<thead><tr><th>Mês</th><th>Almoxarifado</th><th class="dbx-num">Qtd. baixada</th>'+
      '<th class="dbx-num">Lançamentos</th><th class="dbx-num">Custo_Total ERP</th></tr></thead><tbody>'+
      monthlyRows+'</tbody></table></div>'+
      '<p class="dbx-drill-note">Valores conferidos pela data de negociação (Dt.Neg.). '+
      'Centros de resultado e placas são consultados no histórico complementar, quando disponíveis; '+
      'a cobertura desse detalhamento pode ser anterior à última remessa.</p></div>';
  }
  function localDetails(){
    const local=localGroups.find(x=>x.key===state.local);
    if(!local)return '';
    const groups=summarize(local.rows,r=>r.grupo);
    const group=groups.find(x=>x.key===state.group);
    return '<div class="dbx-details"><div class="dbx-detail-head"><div><h3>'+esc(local.key)+'</h3><p>'+number(local.records)+' baixas · '+brlCents(local.cents)+' · clique no grupo para ver os produtos</p></div>'+
      '<button data-dbx-action="close" type="button">Voltar aos locais</button></div><div class="dbx-groups">'+
      groups.map(g=>'<button type="button" data-dbx-action="local-group" data-dbx-key="'+esc(g.key)+'" class="dbx-group'+(g.key===state.group?' dbx-selected':'')+'">'+
        '<span>'+esc(g.key)+' <small>'+number(g.products.size)+' itens</small></span><b>'+brlCents(g.cents)+'</b></button>').join('')+'</div>'+
      (group?'<h4 class="dbx-section-title">Produtos · '+esc(group.key)+'</h4>'+tableItems(group.rows,false):'')+'</div>';
  }
  function consolidatedDetails(){
    const group=allGroups.find(x=>x.key===state.group);
    if(!group)return '';
    const locals=summarize(group.rows,r=>r.local);
    return '<div class="dbx-details"><div class="dbx-detail-head"><div><h3>Grupo: '+esc(group.key)+'</h3><p>'+number(group.records)+' baixas · '+brlCents(group.cents)+' · '+number(locals.length)+' almoxarifados</p></div>'+
      '<button data-dbx-action="close" type="button">Voltar aos grupos</button></div>'+tableItems(group.rows,true)+
      '<h4 class="dbx-section-title">Distribuição por almoxarifado</h4><div class="dbx-groups">'+
      locals.map(l=>'<div class="dbx-group dbx-static"><span>'+esc(l.key)+'</span><b>'+brlCents(l.cents)+'</b></div>').join('')+'</div></div>';
  }
  function render(){
    if(!panel||!readSource())return;
    const data=cascade();
    filtered=data.data;const stat=totals(filtered);
    localGroups=summarize(filtered,r=>r.local);allGroups=summarize(filtered,r=>r.grupo);
    panel.innerHTML='<div class="dbx-head"><div><h2>Baixas conferidas no ERP</h2><p>Valores efetivos de <b>Custo_Total</b> por <b>data de negociação (Dt.Neg.)</b>, sem transferências e sem estimativas pelo custo do estoque.</p></div>'+
      '<label class="dbx-year">Período<select id="dbx-period"><option value="all">Todo o histórico · 2024 a 2026</option><option value="2025-2026">2025 + 2026</option><option value="2024">Somente 2024</option><option value="2025">Somente 2025</option><option value="2026">Somente 2026</option></select></label></div>'+
      cascadePanel(data)+
      '<div class="dbx-kpis"><div><small>Locais com baixas</small><strong>'+number(stat.locals.size)+'</strong></div>'+ 
      '<div><small>Posições movimentadas</small><strong>'+number(stat.products.size)+'</strong></div>'+ 
      '<div><small>Grupos movimentados</small><strong>'+number(stat.groups.size)+'</strong></div>'+ 
      '<div><small>Lançamentos ERP</small><strong>'+number(stat.records)+'</strong></div>'+ 
      '<div class="dbx-total"><small>Valor efetivo das baixas</small><strong>'+brlCents(stat.cents)+'</strong></div></div>'+ 
      '<div class="dbx-card">'+((state.item||state.itemSearch.trim())?
        productWithdrawalsDetail(filtered):
        '<div class="dbx-toolbar"><div><h3>'+(state.mode==='all'?'Baixas consolidadas por grupo':'Baixas por almoxarifado')+'</h3>'+
        '<p>Clique para abrir grupos e itens · valores ordenados do maior para o menor</p></div>'+
        '<div class="dbx-toggle"><button type="button" data-dbx-action="mode-local" class="'+(state.mode==='local'?'dbx-picked':'')+'">Por almoxarifado</button>'+
        '<button type="button" data-dbx-action="mode-all" class="'+(state.mode==='all'?'dbx-picked':'')+'">Todas as baixas juntas</button></div></div>'+
        '<div class="dbx-bars">'+(state.mode==='all'?bars(allGroups,'group'):bars(localGroups,'local'))+'</div>'+
        (state.mode==='all'?consolidatedDetails():localDetails()))+'</div>'+ 
      '<p class="dbx-audit">Fonte: '+esc(source.meta.sourceFile)+' · histórico até 06/11/2026. '+
      '2024 é consultivo e <b>não entra no cálculo do estoque mínimo</b>. Estoque mínimo: 2025 e janeiro–outubro/2026, cobertura de 2 meses. '+
      'Dados financeiros reconciliados pelo Custo_Total do ERP. Os saldos físicos não são alterados nesta tela.</p>';
    if(typeof window.DB_BAIXAS_EXPORT?.mount==='function'){
      window.DB_BAIXAS_EXPORT.mount(panel,filtered,source,state);
    }
    const sortSelect=panel.querySelector('#dbx-sort-items');
    if(sortSelect)sortSelect.addEventListener('change',event=>{
      state.sort=event.target.value==='quantity'?'quantity':'value';
      render();
    });
    panel.querySelector('#dbx-period').value=state.period;
    panel.querySelector('#dbx-period').addEventListener('change',ev=>{
      state.period=ev.target.value;state.local='';state.group='';state.locals=[];state.groups=[];state.item='';state.itemSearch='';render();
    });
    const productControl=panel.querySelector('#dbx-item');
    productControl.addEventListener('focus',()=>{
      if(state.item)productControl.select();
      else showProductSuggestions(data.items,productControl.value);
    });
    function applyProductSearch(){
      const text=productControl.value,start=productControl.selectionStart,end=productControl.selectionEnd;
      state.itemSearch=text;state.item='';
      render();
      // O painel e reconstruido para atualizar KPIs, grafico e Excel: preservar o foco e o cursor.
      const refreshed=panel.querySelector('#dbx-item');
      if(refreshed){
        refreshed.focus({preventScroll:true});
        if(start!==null&&end!==null)refreshed.setSelectionRange(start,end);
      }
    }
    productControl.addEventListener('input',event=>{
      if(!event.isComposing)applyProductSearch();
    });
    productControl.addEventListener('compositionend',applyProductSearch);
    productControl.addEventListener('keydown',event=>{
      const list=panel.querySelector('#dbx-item-options');
      if(event.key==='Escape'&&list&&!list.hidden){
        event.preventDefault();list.hidden=true;productControl.setAttribute('aria-expanded','false');
      }else if(event.key==='ArrowDown'&&list&&!list.hidden){
        const first=list.querySelector('[data-dbx-action="pick-product"]');
        if(first){event.preventDefault();first.focus();}
      }else if(event.key==='Enter'&&list&&!list.hidden){
        const first=list.querySelector('[data-dbx-action="pick-product"]');
        if(first){event.preventDefault();first.click();}
      }
    });
    if(state.itemSearch&&!state.item)showProductSuggestions(data.items,state.itemSearch);
    panel.querySelectorAll('.dbx-multi').forEach(el=>el.addEventListener('toggle',()=>{
      if(el.open)state.openMulti=el.dataset.dbxMulti;
      else if(state.openMulti===el.dataset.dbxMulti)state.openMulti='';
    }));
    panel.querySelectorAll('[data-dbx-multi-option],[data-dbx-multi-all]').forEach(el=>el.addEventListener('change',()=>{
      const level=el.dataset.dbxMultiOption||el.dataset.dbxMultiAll,key=level==='local'?'locals':'groups';
      if(el.dataset.dbxMultiAll)state[key]=[];
      else if(el.checked){if(!state[key].includes(el.value))state[key].push(el.value);}
      else state[key]=state[key].filter(v=>v!==el.value);
      state.openMulti=level;state.local='';state.group='';state.item='';state.itemSearch='';
      if(level==='local')state.groups=[];
      render();
    }));
  }
  function install(){
    if(panel)return true;
    const view=document.getElementById('view-baixas'),P=window.MOVEMENTS_COMPLETE_20261103;
    if(!view||!P||!readSource())return false;
    const legacyBars=document.getElementById('barsBaixasLocais');
    const cards=view.querySelector('.cards'),legacyChart=legacyBars?.closest('.panel');
    if(!cards||!legacyChart)return false;
    const div=document.createElement('section');div.id=rootId;div.setAttribute('aria-label','Baixas ERP conferidas');
    const style=document.createElement('style');style.id='dbx-audit-styles';style.textContent=`
      #view-baixas .dbx-legacy-hidden,#view-baixas #dbBaixasConsolidated{display:none!important}
      #${rootId}{margin:14px 0 16px;color:#194b30;font-family:inherit}
      #${rootId} *{box-sizing:border-box}
      #${rootId} .dbx-head{background:#fff;border:1px solid #d7e5da;border-left:4px solid #16733b;border-radius:12px;padding:15px 17px;display:flex;justify-content:space-between;gap:16px;align-items:center}
      #${rootId} h2{font-size:17px;margin:0 0 5px;color:#115830;font-weight:900}
      #${rootId} h3{font-size:14px;margin:0 0 5px;color:#115830;font-weight:900}
      #${rootId} p{font-size:11px;line-height:1.5;margin:0;color:#65796b}
      #${rootId} .dbx-year{display:block;min-width:240px;font-size:10px;font-weight:850;color:#536d5c}
      #${rootId} select{display:block;width:100%;margin-top:5px;padding:9px;border:1px solid #c9dfce;background:#fbfdfb;border-radius:8px;color:#125530;font-weight:800;font-size:12px}
      #${rootId} .dbx-cascade{margin:12px 0;background:#fff;border:1px solid #d7e5db;border-radius:12px;padding:13px 16px}
      #${rootId} .dbx-cascade-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px;font-size:12px;color:#115830}
      #${rootId} .dbx-cascade-head span{font-size:10px;color:#718676}
      #${rootId} .dbx-cascade-grid{display:grid;grid-template-columns:1.3fr 1.1fr 1.7fr auto;gap:10px;align-items:end}
      #${rootId} .dbx-cascade-grid label{display:block;min-width:0;font-size:10px;font-weight:800;color:#536d5c}
      #${rootId} .dbx-cascade-grid select{height:38px;white-space:nowrap;text-overflow:ellipsis}
      #${rootId} .dbx-cascade-grid select:disabled{background:#f2f5f2;color:#9aa69e;cursor:not-allowed}
      #${rootId} .dbx-clear{height:38px;white-space:nowrap;padding:0 12px;border:1px solid #bad8c3;border-radius:8px;background:#eaf6ee;color:#115830;font-size:11px;font-weight:800}
      #${rootId} .dbx-clear:disabled{opacity:.42;cursor:default}
      #${rootId} .dbx-cascade-path{margin-top:9px;color:#356a49;font-weight:700;overflow-wrap:anywhere}
      #${rootId} .dbx-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr)) minmax(190px,1.4fr);gap:10px;margin:12px 0}
      #${rootId} .dbx-kpis>div{padding:13px 12px;border:1px solid #d7e6dc;border-radius:12px;background:#fff;min-width:0;box-shadow:0 3px 15px #14371c09}
      #${rootId} .dbx-kpis small{display:block;text-transform:uppercase;font-size:9px;letter-spacing:.02em;font-weight:850;color:#6a7a6f;margin-bottom:6px}
      #${rootId} .dbx-kpis strong{display:block;font-size:21px;color:#0d512b;overflow-wrap:anywhere}
      #${rootId} .dbx-kpis .dbx-total{border-left:4px solid #f4c530}
      #${rootId} .dbx-kpis .dbx-total strong{font-size:18px}
      #${rootId} .dbx-card{background:#fff;border:1px solid #d7e5db;border-radius:14px;padding:14px 16px;overflow:hidden}
      #${rootId} .dbx-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:15px}
      #${rootId} .dbx-toggle{display:inline-flex;align-items:center;border:1px solid #b5dac5;border-radius:9px;overflow:hidden}
      #${rootId} button{font:inherit;cursor:pointer}
      #${rootId} .dbx-toggle button{background:#f4f9f5;color:#17623b;border:0;padding:9px 12px;font-size:11px;font-weight:800}
      #${rootId} .dbx-toggle button+button{border-left:1px solid #c7dfcf}
      #${rootId} .dbx-toggle .dbx-picked{background:#146a3b;color:white}
      #${rootId} .dbx-bars{display:grid;gap:7px}
      #${rootId} .dbx-bar{display:grid;grid-template-columns:minmax(220px,31%) minmax(170px,1fr) minmax(105px,135px);align-items:center;gap:15px;padding:8px;border:1px solid transparent;background:transparent;border-radius:8px;text-align:left;width:100%}
      #${rootId} .dbx-bar:hover,#${rootId} .dbx-bar.dbx-active{background:#f1f8f3;border-color:#c7e1d0}
      #${rootId} .dbx-bar.dbx-active{background:#f1f8f3;border-color:#c7e1d0}
      #${rootId} .dbx-name{font-size:11px;color:#37493d;overflow-wrap:anywhere}
      #${rootId} .dbx-track{height:13px;border-radius:20px;background:#e9f0f5;overflow:hidden}
      #${rootId} .dbx-fill{display:block;height:100%;background:linear-gradient(90deg,#49b6ad,#078b84);border-radius:20px}
      #${rootId} .dbx-money{text-align:right;font-size:11px;white-space:nowrap;color:#214969}
      #${rootId} .dbx-details{margin-top:16px;background:#f8fbf9;border:1px solid #d9e9df;border-radius:11px;padding:15px}
      #${rootId} .dbx-detail-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:12px}
      #${rootId} .dbx-detail-head button{font-size:11px;font-weight:800;border:1px solid #b6d6c4;color:#156038;background:#ebf7ef;padding:8px 11px;border-radius:8px}
      #${rootId} .dbx-groups{display:grid;gap:7px}
      #${rootId} .dbx-group{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #d4e3d9;border-radius:9px;background:white;padding:11px 13px;color:#195331;text-align:left;font-size:12px}
      #${rootId} .dbx-group b{white-space:nowrap}
      #${rootId} .dbx-group small{font-size:10px;color:#7a897f;margin-left:8px}
      #${rootId} .dbx-group:hover,#${rootId} .dbx-group.dbx-selected{background:#eef8f2;border-color:#9eceb0}
      #${rootId} .dbx-section-title{font-size:13px;margin:16px 0 10px;color:#135732}
      #${rootId} .dbx-sort-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:12px 0 10px;font-size:11px;color:#1a6339;font-weight:800}
      #${rootId} .dbx-sort-row select{width:auto;min-width:210px;max-width:100%;margin:0}
      #${rootId} .dbx-sort-row small{font-size:10px;color:#65796b;font-weight:500}
      #${rootId} .dbx-scroll{overflow:auto;max-height:500px;border:1px solid #e0eae2;border-radius:8px}
      #${rootId} .dbx-table{width:100%;min-width:800px;border-collapse:collapse;font-size:11px;background:white}
      #${rootId} .dbx-table th{position:sticky;top:0;text-align:left;background:#17613b;color:white;font-size:10px;padding:10px 8px;white-space:nowrap}
      #${rootId} .dbx-table td{padding:10px 8px;border-bottom:1px solid #e9efeb}
      #${rootId} .dbx-table .dbx-num{text-align:right;white-space:nowrap}
      #${rootId} .dbx-table .dbx-value{font-weight:800;color:#145f35}
      #${rootId} .dbx-product-monthly{border:0;background:transparent;padding:2px 0;text-align:left;font-size:11px;color:#125832;font-weight:800;text-decoration:underline;text-underline-offset:3px;text-decoration-color:#9ccdad;cursor:pointer}
      #${rootId} .dbx-product-monthly:hover{color:#168147;text-decoration-color:#168147}
      #${rootId} .dbx-product-monthly:focus-visible{outline:3px solid #d5a80d;outline-offset:2px}
      #${rootId} .dbx-item-row{cursor:pointer}
      #${rootId} .dbx-item-row:hover,#${rootId} .dbx-item-row.dbx-selected{background:#edf7f0}
      #${rootId} .dbx-muted{padding:15px 2px}
      #${rootId} .dbx-audit{margin-top:11px;padding:12px 14px;background:#f7fbf8;border:1px solid #dcece0;border-left:3px solid #1a8a4a;border-radius:8px}
      #${rootId} button:focus-visible{outline:3px solid #d5a80d;outline-offset:2px}
      @media(max-width:1100px){#${rootId} .dbx-cascade-grid{grid-template-columns:repeat(2,minmax(0,1fr))}#${rootId} .dbx-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}#${rootId} .dbx-bar{grid-template-columns:minmax(160px,35%) minmax(120px,1fr) minmax(100px,125px);gap:8px}}
      @media(max-width:700px){#${rootId} .dbx-cascade-grid{grid-template-columns:1fr}#${rootId} .dbx-head{flex-direction:column;align-items:stretch}#${rootId} .dbx-year{min-width:0}#${rootId} .dbx-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}#${rootId} .dbx-kpis .dbx-total{grid-column:1/-1}#${rootId} .dbx-bar{grid-template-columns:minmax(0,1fr) minmax(90px,120px);gap:8px}#${rootId} .dbx-track{grid-row:2;grid-column:1/-1}#${rootId} .dbx-money{grid-column:2;grid-row:1}}
    `;
    style.textContent+=`
       #${rootId} .dbx-multi-field>span{font-size:10px;font-weight:800;display:block;color:#536d5c}
       #${rootId} .dbx-multi{position:relative;margin-top:5px}
       #${rootId} .dbx-multi summary{list-style:none;cursor:pointer;height:38px;border:1px solid #c9dfce;border-radius:8px;padding:10px 28px 9px 12px;background:#fbfdfb;color:#125530;font-size:12px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
       #${rootId} .dbx-multi summary::-webkit-details-marker{display:none}
       #${rootId} .dbx-multi summary:after{content:'⌄';position:absolute;right:12px;top:6px;font-size:19px}
       #${rootId} .dbx-multi-menu{position:absolute;z-index:80;top:39px;left:0;right:0;background:#fff;border:1px solid #c9dfce;border-radius:9px;box-shadow:0 12px 22px #163d2d30;max-height:260px;overflow:auto;padding:5px}
       #${rootId} .dbx-multi-menu label{display:flex;align-items:center;gap:8px;cursor:pointer;padding:7px;font-size:12px;font-weight:650}
       #${rootId} .dbx-multi-menu label:hover{background:#eef8f2}
       #${rootId} .dbx-multi-menu input{width:15px;height:15px;flex-shrink:0;accent-color:#16733b}
`;
    style.textContent+=`
        #${rootId} .dbx-product-field{min-width:0}
        #${rootId} .dbx-product-field>label{display:block;font-size:10px;font-weight:800;color:#536d5c}
        #${rootId} .dbx-product-box{position:relative;margin-top:5px;min-width:0}
        #${rootId} #dbx-item{display:block;width:100%;height:38px;margin:0;padding:9px 12px;border:1px solid #c9dfce;background:#fbfdfb;border-radius:8px;color:#125530;font-family:inherit;font-size:12px;font-weight:800;box-sizing:border-box;outline-offset:2px}
        #${rootId} #dbx-item::placeholder{color:#698473;font-weight:600;opacity:1}
        #${rootId} #dbx-item:focus{border-color:#178047;outline:2px solid #caead5}
        #${rootId} .dbx-product-options{position:absolute;z-index:100;top:calc(100% + 4px);left:0;right:0;max-height:255px;overflow:auto;background:#fff;border:1px solid #c9dfce;box-shadow:0 12px 24px #163d2d2b;border-radius:9px;padding:4px}
        #${rootId} .dbx-product-options[hidden]{display:none}
        #${rootId} .dbx-product-options button{display:flex;align-items:center;gap:8px;width:100%;border:0;border-radius:6px;padding:9px;background:transparent;text-align:left;color:#24543a;font-size:12px;font-weight:550;cursor:pointer}
        #${rootId} .dbx-product-options button:hover,#${rootId} .dbx-product-options button:focus-visible{background:#ebf7ef;outline:1px solid #b4dcca}
        #${rootId} .dbx-product-options button>b{font-weight:850;color:#136037;white-space:nowrap}
        #${rootId} .dbx-product-options button>span{flex:1;min-width:0;overflow-wrap:anywhere}
        #${rootId} .dbx-product-options button>small{color:#718676;white-space:nowrap}
        #${rootId} .dbx-product-empty{padding:10px}
`;
     style.textContent+=`
       #${rootId} .dbx-product-drill h3{margin:0 0 5px;color:#135c34;font-size:15px}
       #${rootId} .dbx-product-drill h4{font-size:12px;color:#125832;margin:13px 0 8px}
       #${rootId} .dbx-drill-head{display:flex;gap:12px;justify-content:space-between;align-items:center;flex-wrap:wrap;margin-bottom:12px}
       #${rootId} .dbx-drill-head p{font-size:12px;line-height:1.6}
       #${rootId} .dbx-monthly-open{border:1px solid #bad8c3;border-radius:8px;padding:10px 12px;background:#e8f5ec;color:#115830;font-weight:800;font-size:12px}
       #${rootId} .dbx-monthly-open:hover{background:#d8eedd}
       #${rootId} .dbx-drill-totals{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
       #${rootId} .dbx-drill-totals>span{display:flex;flex-direction:column;gap:3px;padding:10px;background:#f3f9f5;border:1px solid #d5e7da;border-radius:8px;color:#6a806f;font-size:10px;font-weight:700}
       #${rootId} .dbx-drill-totals b{font-size:15px;color:#105631;overflow-wrap:anywhere}
       #${rootId} .dbx-monthly-scroll{max-height:410px;overflow:auto}
       #${rootId} .dbx-month-table{min-width:650px}
       #${rootId} .dbx-drill-note{margin-top:10px;font-size:10px;color:#677c6a}
       @media(max-width:700px){#${rootId} .dbx-drill-totals{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
     document.head.appendChild(style);
    const summary=document.getElementById('baixas-snapshot-2024-2026');
    if(summary?.parentElement===view)summary.after(div);else view.insertBefore(div,cards);
    [cards,legacyChart,document.getElementById('movementDrilldownPanel')].filter(Boolean).forEach(x=>x.classList.add('dbx-legacy-hidden'));
    const legacyNotice=[...view.querySelectorAll('.notice')].find(x=>x.textContent.includes('Leitura das baixas:'));
    if(legacyNotice)legacyNotice.classList.add('dbx-legacy-hidden');
    panel=div;
    panel.addEventListener('click',event=>{
      const btn=event.target.closest('[data-dbx-action]');if(!btn||!panel.contains(btn))return;
      const action=btn.dataset.dbxAction,key=btn.dataset.dbxKey||'';
      if(action==='pick-product'){
        state.item=key;state.itemSearch='';render();panel.querySelector('#dbx-item')?.focus();
        return;
      }
      if(action==='monthly'){
        const record=filtered.find(r=>[r.codigo,r.un].join('|')===key);
        const subset=filtered.filter(r=>[r.codigo,r.un].join('|')===key);
        const names={};
        for(const row of subset)names[row.codigoLocal]=row.local;
        if(record&&subset.length&&typeof window.DB_MOVEMENT_MONTHLY?.open==='function'){
          window.DB_MOVEMENT_MONTHLY.open({
            codigo:record.codigo,produto:record.produto,un:record.un,
            period:state.period,localCodes:[...new Set(subset.map(r=>r.codigoLocal))],
            localNames:names,localLabel:state.local||'Todos os almoxarifados',
            rows:subset
          },btn);
        }
        return;
      }
      if(action==='mode-local'||action==='mode-all'){
        state.mode=action==='mode-all'?'all':'local';state.local='';state.group='';state.item='';
      }else if(action==='local'){
        state.local=state.local===key?'':key;state.locals=state.local?[state.local]:[];state.groups=[];state.group='';state.item='';state.itemSearch='';
      }else if(action==='group'||action==='local-group'){
        state.group=state.group===key?'':key;state.groups=state.group?[state.group]:[];state.item='';state.itemSearch='';
      }else if(action==='item'){
        state.item=state.item===key?'':key;state.itemSearch='';
      }else if(action==='reset'||action==='close'){
        state.local='';state.group='';state.locals=[];state.groups=[];state.item='';state.itemSearch='';
      }
      render();
    });
    document.addEventListener('click',event=>{
      const box=panel?.querySelector('.dbx-product-box');
      if(!box||box.contains(event.target))return;
      const list=box.querySelector('#dbx-item-options');
      if(list)list.hidden=true;
      const input=box.querySelector('#dbx-item');
      if(input)input.setAttribute('aria-expanded','false');
    });
    panel.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&event.target.matches('[data-dbx-action="pick-product"]')){
        event.preventDefault();panel.querySelector('#dbx-item-options').hidden=true;panel.querySelector('#dbx-item').focus();
      }

      if((event.key==='Enter'||event.key===' ')&&event.target.matches('.dbx-item-row')){
        event.preventDefault();event.target.click();
      }
    });
    ['fEmpresa','fLocal','fGrupo','fUn','fBusca'].forEach(id=>{
      const input=document.getElementById(id);if(input){input.addEventListener('change',render);if(id==='fBusca')input.addEventListener('input',render)}
    });
    window.DB_BAIXAS_ERP_CONFERIDO={getMeta:()=>({dateBasis:'Dt.Neg.',records:source.meta.records,cents:Math.round(source.meta.value*100),period:state.period,
       filteredRecords:totals(filtered).records,filteredCents:totals(filtered).cents,localCount:totals(filtered).locals.size}),refresh:render,setPeriod:p=>{if(periodSet[p]){state.period=p;state.local='';state.group='';state.locals=[];state.groups=[];state.item='';state.itemSearch='';render()}}};
    render();return true;
  }
  if(!install()){
    document.addEventListener('DOMContentLoaded',install,{once:true});
    window.addEventListener('dashboard-ready',install);
    window.addEventListener('movements-updated',install);
    window.addEventListener('stock-position-updated',install);
  }
})();