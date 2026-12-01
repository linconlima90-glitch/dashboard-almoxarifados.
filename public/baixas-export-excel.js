// Filtro de exportacao XLSX das baixas ERP por grupos e produtos.
(function(){
  'use strict';
  if(window.DB_BAIXAS_EXPORT)return;
  const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
  const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const int=x=>new Intl.NumberFormat('pt-BR').format(Number(x)||0);
  const brl=x=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format((Number(x)||0)/100);
  const localName=x=>window.DB_LOCATION_LABELS?.format?.(x)||x;
  const state={groups:new Set(),products:new Set(),format:'all',busy:false,search:{group:'',product:''}};
  let box=null,monthly=[],source=null,filters=null,groupOptions=[],productOptions=[];
  const codeKey=x=>String(x.codigo)+'|'+String(x.un);
  function available(){
    groupOptions=[...new Set(monthly.map(x=>x.grupo))].sort((a,b)=>a.localeCompare(b,'pt-BR'))
      .map(value=>({value,label:value}));
    const codes=new Map();
    for(const x of monthly){
      const key=codeKey(x);
      if(!codes.has(key))codes.set(key,{value:key,label:x.codigo+' · '+x.produto+' ('+x.un+')'});
    }
    productOptions=[...codes.values()].sort((a,b)=>a.label.localeCompare(b.label,'pt-BR'));
    for(const x of state.groups)if(!groupOptions.some(o=>o.value===x))state.groups.delete(x);
    for(const x of state.products)if(!productOptions.some(o=>o.value===x))state.products.delete(x);
  }
  function choices(kind){
    const set=kind==='group'?state.groups:state.products;
    const query=norm(state.search[kind]);
    const list=(kind==='group'?groupOptions:productOptions).filter(x=>
      !query||norm(x.label+' '+x.value).includes(query));
    list.sort((a,b)=>Number(set.has(b.value))-Number(set.has(a.value)));
    return list;
  }
  function selectHtml(kind){
    const set=kind==='group'?state.groups:state.products;
    const list=choices(kind),shown=list.slice(0,150);
    return shown.map(x=>'<label class="dbxe-option"><input type="checkbox" data-dbxe-check="'+kind+
      '" value="'+esc(x.value)+'"'+(set.has(x.value)?' checked':'')+'><span>'+
      esc(x.label)+'</span></label>').join('')||'<p>Nenhuma opção.</p>';
  }
  function filterHtml(kind,label){
    const set=kind==='group'?state.groups:state.products;
    return '<details class="dbxe-select" data-dbxe-menu="'+kind+'"><summary>'+
      esc(label)+' · <b data-dbxe-selected="'+kind+'">'+(set.size?int(set.size)+' selecionados':'Todos')+
      '</b></summary><div class="dbxe-menu"><input type="search" data-dbxe-search="'+kind+
      '" placeholder="Buscar '+esc(label.toLowerCase())+'..." value="'+esc(state.search[kind])+'">'+
      '<div class="dbxe-actions"><button type="button" data-dbxe-all="'+kind+'">Marcar resultados</button>'+
      '<button type="button" data-dbxe-none="'+kind+'">Limpar seleção</button></div>'+
      '<div class="dbxe-options" data-dbxe-options="'+kind+'">'+selectHtml(kind)+'</div>'+
      '<small data-dbxe-count="'+kind+'">'+int(choices(kind).length)+' opções'+
      (choices(kind).length>150?' (150 exibidas, use a busca)':'')+'</small></div></details>';
  }
  function selected(){
    return monthly.filter(x=>(!state.groups.size||state.groups.has(x.grupo))&&
      (!state.products.size||state.products.has(codeKey(x))));
  }
  function summary(){
    const rows=selected(),records=rows.reduce((n,r)=>n+r.records,0);
    const cents=rows.reduce((n,r)=>n+r.cents,0);
    if(!box)return;
    for(const kind of ['group','product']){
      const tag=box.querySelector('[data-dbxe-selected="'+kind+'"]');
      if(tag)tag.textContent=(kind==='group'?state.groups:state.products).size
        ?int((kind==='group'?state.groups:state.products).size)+' selecionados':'Todos';
    }
    const label=box.querySelector('[data-dbxe-summary]');
    if(label)label.textContent=int(records)+' lançamentos · '+int(rows.length)+
      ' posições mensais · '+brl(cents);
    const button=box.querySelector('[data-dbxe-export]');
    if(button)button.disabled=state.busy||!rows.length;
  }
  function refreshList(kind){
    const list=box.querySelector('[data-dbxe-options="'+kind+'"]');
    if(list)list.innerHTML=selectHtml(kind);
    const count=box.querySelector('[data-dbxe-count="'+kind+'"]');
    if(count){const n=choices(kind).length;
      count.textContent=int(n)+' opções'+(n>150?' (150 exibidas, use a busca)':'');}
  }
  function grouped(list,mode){
    const map=new Map();
    for(const r of list){
      const info=mode==='group'?[r.grupo,r.codigoLocal,r.local,r.empresa,r.un]:
        [r.codigo,r.produto,r.grupo,r.codigoLocal,r.local,r.empresa,r.un];
      const key=JSON.stringify(info);let obj=map.get(key);
      if(!obj){obj={info,qty:0,cents:0,records:0};map.set(key,obj);}
      obj.qty+=r.qty;obj.cents+=r.cents;obj.records+=r.records;
    }
    return [...map.values()].sort((a,b)=>b.cents-a.cents);
  }
  function workbook(detail,selection,options,meta){
    const col=(header,type='text',width=25)=>({header,type,width});
    const sheets=[];
    if(state.format==='all'||state.format==='daily')sheets.push({
      name:'Baixas por dia',columns:[
        col('Data negociação','date',18),col('Empresa fiscal','text',42),
        col('Código local','text',17),col('Almoxarifado','text',46),col('Grupo','text',34),
        col('Código produto','text',18),col('Produto','text',63),col('UN','text',10),
        col('Quantidade','number',20),col('Custo_Total ERP (R$)','currency',24),
        col('Lançamentos ERP','integer',18),col('Divergências custo','integer',22)],
      rows:detail.map(r=>[r.date,r.empresa,r.codigoLocal,localName(r.local),r.grupo,
        r.codigo,r.produto,r.un,r.qty,r.cents/100,r.records,r.diff])
    });
    if(state.format==='all'||state.format==='group')sheets.push({
      name:'Resumo por grupo',columns:[
        col('Grupo','text',36),col('Código local','text',18),col('Almoxarifado','text',46),
        col('Empresa fiscal','text',42),col('UN','text',10),
        col('Quantidade','number',20),col('Custo_Total ERP (R$)','currency',24),
        col('Lançamentos ERP','integer',18)],
      rows:grouped(detail,'group').map(x=>[x.info[0],x.info[1],localName(x.info[2]),
        x.info[3],x.info[4],x.qty,x.cents/100,x.records])
    });
    if(state.format==='all'||state.format==='product')sheets.push({
      name:'Resumo por produto',columns:[
        col('Código produto','text',18),col('Produto','text',63),col('Grupo','text',35),
        col('Código local','text',18),col('Almoxarifado','text',46),
        col('Empresa fiscal','text',42),col('UN','text',10),
        col('Quantidade','number',20),col('Custo_Total ERP (R$)','currency',24),
        col('Lançamentos ERP','integer',18)],
      rows:grouped(detail,'product').map(x=>[x.info[0],x.info[1],x.info[2],x.info[3],
        localName(x.info[4]),x.info[5],x.info[6],x.qty,x.cents/100,x.records])
    });
    const records=selection.reduce((n,r)=>n+r.records,0),cents=selection.reduce((n,r)=>n+r.cents,0);
    sheets.push({name:'Critérios',autoFilter:false,
      columns:[col('Critério','text',35),col('Informação','text',96)],rows:[
        ['Fonte ERP',String(meta.sourceFile||'Custo_Total')],
        ['Data base','Data de negociação (Dt.Neg.)'],
        ['Período',options.period],['Almoxarifado da consulta',options.local||'Todos'],
        ['Grupo da consulta',options.group||'Todos'],
        ['Produto da consulta',options.item||'Todos'],
        ['Grupos exportados',options.groups.join(', ')||'Todos'],
        ['Produtos exportados',options.products.join(', ')||'Todos'],
        ['Total de lançamentos',String(records)],['Custo_Total ERP',brl(cents)],
        ['Atualizado até',String(meta.to||'Não informado')],
        ['Transferências','Excluídas'],
        ['Granularidade','Baixas agrupadas por dia, local, empresa, produto e unidade; pode haver vários lançamentos por linha'],
        ['Unidades','Quantidades não são somadas entre unidades diferentes']
      ]});
    return sheets;
  }
  async function download(){
    if(state.busy||!source)return;
    const selection=selected().slice();if(!selection.length)return;
    const status=()=>box?.querySelector('[data-dbxe-status]');
    if(typeof window.DB_CREATE_XLSX!=='function'){
      if(status())status().textContent='Gerador Excel não carregado.';return;
    }
    const D=source.dict,meta=source.meta,expectedRecords=selection.reduce((n,r)=>n+r.records,0);
    const expectedCents=selection.reduce((n,r)=>n+r.cents,0);
    const wanted=new Set(selection.map(x=>[x.month,x.codigoLocal,x.empresa,x.codigo,x.un].join('|')));
    const years=[...new Set(selection.map(x=>x.year))].sort();
    const settings={
      period:filters?.period||'all',local:filters?.local||'',group:filters?.group||'',
      item:filters?.item||'',groups:[...state.groups],products:[...state.products]
    };
    state.busy=true;summary();
    try {
      const rows=[];
      for(const year of years){
        if(status())status().textContent='Carregando histórico diário de '+year+'...';
        const url='/baixas-detalhe-'+year+'.json.gz?v='+encodeURIComponent(String(meta.to||'atual'));
        const response=await fetch(url,{cache:'no-store'});
        if(!response.ok)throw Error('Arquivo detalhado de '+year+' não disponível.');
        if(typeof DecompressionStream!=='function')throw Error('Navegador não suporta GZIP.');
        const file=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
        if(String(file.year)!==year||!Array.isArray(file.rows))throw Error('Formato inválido: '+year);
        const total=file.rows.reduce((n,r)=>n+Number(r[7]||0),0);
        const cents=file.rows.reduce((n,r)=>n+Number(r[6]||0),0);
        const check=meta.years?.[year];
        if(!check||total!==Number(check.records)||cents!==Math.round(Number(check.value)*100))
          throw Error('Histórico de '+year+' não confere com os totais do ERP.');
        for(const r of file.rows){
          const [date,li,fi,pi,ui,amount,cost,count,diff]=r;
          const l=D.local?.[li],p=D.product?.[pi];
          if(!l||!p)throw Error('Dicionário do ERP incompatível.');
          const x={date:String(date),month:String(date).slice(0,7),
            codigoLocal:String(l[0]),local:String(l[1]),empresa:String(D.company?.[fi]||''),
            codigo:String(p[0]),produto:String(p[1]),grupo:String(D.group?.[p[2]]||'SEM GRUPO'),
            un:String(D.unit?.[ui]||''),qty:Number(amount)||0,cents:Number(cost)||0,
            records:Number(count)||0,diff:Number(diff)||0};
          if(wanted.has([x.month,x.codigoLocal,x.empresa,x.codigo,x.un].join('|')))rows.push(x);
        }
      }
      const records=rows.reduce((n,r)=>n+r.records,0),cents=rows.reduce((n,r)=>n+r.cents,0);
      if(records!==expectedRecords||cents!==expectedCents)
        throw Error('Histórico diário divergente das baixas selecionadas. Exportação cancelada.');
      rows.sort((a,b)=>b.date.localeCompare(a.date)||a.local.localeCompare(b.local,'pt-BR'));
      if(status())status().textContent='Gerando Excel...';
      const bytes=window.DB_CREATE_XLSX({sheets:workbook(rows,selection,settings,meta)});
      const url=URL.createObjectURL(new Blob([bytes],
        {type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const a=document.createElement('a');a.href=url;
      a.download='Baixas_ERP_'+settings.period+'_'+state.format+'_DtNeg.xlsx';
      document.body.appendChild(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),30000);
      if(status())status().textContent='Excel gerado: '+int(records)+' lançamentos, '+
        int(rows.length)+' linhas diárias, '+brl(cents)+'.';
    }catch(error){
      console.error('[Excel baixas ERP]',error);
      if(status())status().textContent='Não foi possível exportar: '+String(error.message||error);
    }finally{state.busy=false;summary();}
  }
  function installEvents(){
    box.addEventListener('click',e=>{
      const all=e.target.closest('[data-dbxe-all]');
      if(all){const kind=all.dataset.dbxeAll;for(const x of choices(kind))
        (kind==='group'?state.groups:state.products).add(x.value);
        refreshList(kind);summary();return;}
      const none=e.target.closest('[data-dbxe-none]');
      if(none){const kind=none.dataset.dbxeNone;
        (kind==='group'?state.groups:state.products).clear();
        refreshList(kind);summary();return;}
      if(e.target.closest('[data-dbxe-clear]')){
        state.groups.clear();state.products.clear();state.search.group='';state.search.product='';
        box.querySelectorAll('[data-dbxe-search]').forEach(x=>x.value='');
        for(const kind of ['group','product'])refreshList(kind);
        summary();return;
      }
      if(e.target.closest('[data-dbxe-export]'))download();
    });
    box.addEventListener('change',e=>{
      const x=e.target.closest('[data-dbxe-check]');
      if(x){const set=x.dataset.dbxeCheck==='group'?state.groups:state.products;
        if(x.checked)set.add(x.value);else set.delete(x.value);
        summary();return;}
      if(e.target.id==='dbxe-format')state.format=e.target.value;
    });
    box.addEventListener('input',e=>{
      const x=e.target.closest('[data-dbxe-search]');
      if(x){const kind=x.dataset.dbxeSearch;state.search[kind]=x.value;refreshList(kind);}
    });
  }
  function mount(host,rows,P,query){
    if(!host||!Array.isArray(rows)||!P?.dict)return;
    monthly=rows;source=P;filters=query;available();
    box=document.createElement('section');box.id='db-baixas-export-excel';
    box.className='dbxe';box.innerHTML=
      '<div class="dbxe-head"><h3>Exportar baixas para Excel</h3>'+
      '<p>Selecione vários grupos ou produtos. Respeita o período e os filtros da consulta.</p></div>'+
      '<div class="dbxe-grid">'+filterHtml('group','Grupos para exportar')+
      filterHtml('product','Produtos para exportar')+
      '<label>Tipo de relatório<select id="dbxe-format">'+
      [['all','Completo (3 abas)'],['daily','Baixas por dia'],
        ['group','Resumo por grupo'],['product','Resumo por produto']].map(([v,label])=>
        '<option value="'+v+'"'+(state.format===v?' selected':'')+'>'+label+'</option>').join('')+
      '</select></label>'+
      '<button class="dbxe-export" data-dbxe-export type="button">Exportar Excel (.xlsx)</button>'+
      '<button class="dbxe-clear" data-dbxe-clear type="button">Limpar</button></div>'+
      '<p class="dbxe-summary" data-dbxe-summary></p>'+
      '<p data-dbxe-status class="dbxe-status" aria-live="polite"></p>';
    const parent=host.querySelector('.dbx-cascade');
    if(parent)parent.after(box);else host.prepend(box);
    if(!document.getElementById('dbxe-style')){
      const style=document.createElement('style');style.id='dbxe-style';
      style.textContent=
        '.dbxe{margin:12px 0;padding:14px;border:1px solid #cce1d1;border-left:4px solid #15753d;border-radius:10px;background:#f8fcf9;color:#205936;position:relative;z-index:4}'+
        '.dbxe h3{font-size:14px;color:#145c35;margin:0 0 4px}.dbxe p{font-size:11px;line-height:1.5;color:#5e7564;margin:0}'+
        '.dbxe-grid{display:grid;grid-template-columns:1fr 1.3fr 1fr auto auto;align-items:end;gap:9px;margin-top:12px}'+
        '.dbxe-grid>label{min-width:0;font-size:10px;font-weight:800}.dbxe-grid>label select{min-height:37px;font-size:11px}'+
        '.dbxe-select{position:relative;min-width:0;font-size:10px}.dbxe-select>summary{padding:11px;border:1px solid #bcd8c5;border-radius:7px;background:#fff;cursor:pointer;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'+
        '.dbxe-menu{position:absolute;z-index:100;top:100%;left:0;width:max(100%,330px);max-width:calc(100vw - 40px);box-sizing:border-box;background:#fff;border:1px solid #bcd8c5;border-radius:7px;padding:9px;box-shadow:0 12px 25px #12391b22}'+
        '.dbxe-select:nth-child(2) .dbxe-menu{left:auto;right:0}.dbxe-menu input[type=search]{box-sizing:border-box;width:100%;padding:7px;border:1px solid #c8decf;border-radius:6px}'+
        '.dbxe-actions{display:flex;gap:6px;margin:7px 0}.dbxe-actions button{flex:1;font-size:10px;color:#155c36;background:#eaf7ed;border:1px solid #c5decc;border-radius:6px;padding:7px;cursor:pointer}'+
        '.dbxe-options{max-height:270px;overflow-y:auto}.dbxe-option{display:flex!important;flex-direction:row!important;align-items:center;gap:8px;padding:6px;min-width:0!important;font-size:11px;font-weight:500;cursor:pointer;border-bottom:1px solid #edf5ef}'+
        '.dbxe-option input{width:16px;min-width:16px;height:16px;margin:0;accent-color:#16733b}.dbxe-option span{overflow-wrap:anywhere}'+
        '.dbxe-menu small{color:#708276;font-size:10px}.dbxe-export,.dbxe-clear{height:37px;padding:7px 10px;border-radius:7px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap}'+
        '.dbxe-export{color:#fff;background:#116c3c;border:1px solid #0f5a32}.dbxe-clear{color:#155c34;background:#ebf7ef;border:1px solid #c3ddca}'+
        '.dbxe-export:disabled{opacity:.45;cursor:default}.dbxe-summary{margin-top:10px!important}.dbxe-status{font-weight:700;color:#175f36;margin-top:7px!important}'+
        '@media(max-width:1050px){.dbxe-grid{grid-template-columns:repeat(3,minmax(160px,1fr))}}'+
        '@media(max-width:650px){.dbxe-grid{grid-template-columns:1fr}.dbxe-menu{width:100%;max-width:100%}}';
      document.head.appendChild(style);
    }
    installEvents();summary();
  }
  window.DB_BAIXAS_EXPORT={mount,getMeta:()=>({
    groups:[...state.groups],products:[...state.products],
    availableRecords:selected().reduce((n,x)=>n+x.records,0),
    availableCents:selected().reduce((n,x)=>n+x.cents,0),busy:state.busy
  })};
})();