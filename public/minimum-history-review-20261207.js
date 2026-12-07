// Regra unica: historico com menos de tres meses distintos de baixas nao
// autoriza compra, reposicao nem transferencia automatica.
// A demanda estimada (minimo) continua visivel, mas precisa de conferencia.
(function(){
  'use strict';
  if(window.DB_MINIMUM_HISTORY_REVIEW)return;
  const norm=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
  const value=x=>Number(x)||0;
  const requiredMonths=3;
  let lastSource=null,lastCount=-1,cache=null;

  function index(){
    const source=typeof MOVEMENTS_YEARLY==='undefined'?[]:MOVEMENTS_YEARLY;
    if(source===lastSource&&source.length===lastCount&&cache)return cache;
    const local=new Map(),network=new Map();
    const insert=(map,k,stamp)=>{
      let months=map.get(k);if(!months){months=new Set();map.set(k,months)}
      months.add(stamp);
    };
    for(const row of source){
      const year=String(row.year);
      if(year!=='2025'&&year!=='2026')continue;
      // Apenas os 23 meses fechados servem de base para planejamento; dezembro
      // em aberto integra o total, mas nao qualifica historico confiavel.
      const limit=year==='2026'?11:12,unit=norm(row.un),
        code=String(row.codigo),warehouse=String(row.codigo_local);
      for(let i=0;i<limit;i++){
        if(!(value(row.months?.[i])>0))continue;
        const stamp=year+'-'+String(i+1).padStart(2,'0');
        insert(local,warehouse+'|'+code+'|'+unit,stamp);
        insert(network,code+'|'+unit,stamp);
      }
    }
    lastSource=source;lastCount=source.length;
    cache={local,network};
    return cache;
  }
  function activeMonths(row,year=''){
    const {local,network}=index(),code=String(row.codigo),
      unit=norm(row.un),isNetwork=row.network_scope===true||
        norm(row.local)==='CDI DE PECAS CHUA';
    const k=isNetwork?code+'|'+unit:String(row.codigo_local)+'|'+code+'|'+unit;
    const set=(isNetwork?network:local).get(k);
    if(!set||!set.size){
      // A linha anual possui meses exatos e pode validar ate o ano filtrado.
      if(year&&Array.isArray(row.months)){
        const limit=String(year)==='2026'?11:12;
        return row.months.slice(0,limit).filter(x=>value(x)>0).length;
      }
      return Number.isInteger(row.active_month_buckets)?
        Math.max(0,row.active_month_buckets):0;
    }
    if(!year)return set.size;
    let n=0;
    for(const month of set)if(month.startsWith(String(year)+'-'))n++;
    return n;
  }
  function protect(row,year=''){
    if(!row||typeof row!=='object')return row;
    if(row.status==='FORA DO ESCOPO'||window.DB_MINIMUM_EXCLUDED?.(row))return row;
    const total=value(row.total);
    const months=activeMonths(row,year||row.year||'');
    if(total>0 && months>=requiredMonths){
      if(!row.history_review)return row;
      const restored={...row};
      delete restored.history_review;
      delete restored.review_reason;
      delete restored.history_months;
      delete restored.eligible_for_automatic_planning;
      return restored;
    }
    const hasHistory=total>0;
    return {...row,
      need:0,need_value:0,excess:0,
      status:hasHistory?'CONFERIR NECESSIDADE':'SEM DADOS DE BAIXA',
      history_review:true,
      history_months:months,
      review_reason:hasHistory?
        'Histórico insuficiente: '+months+' mês(es) com baixas; mínimo necessário: 3.':
        'Sem baixas comprovadas para gerar reposição ou transferência.',
      eligible_for_automatic_planning:false};
  }
  const nativeBase=window.minimumBaseRows;
  if(typeof nativeBase==='function'){
    window.minimumBaseRows=function(){
      return nativeBase.apply(this,arguments).map(row=>protect(row));
    };
  }
  const nativeYear=window.minimumRowsForYear;
  if(typeof nativeYear==='function'){
    window.minimumRowsForYear=function(baseRows,year){
      return nativeYear(baseRows,year).map(row=>protect(row,year));
    };
  }
  const reset=()=>{lastSource=null;cache=null;lastCount=-1};
  window.addEventListener('movements-updated',reset);
  window.DB_MINIMUM_HISTORY_REVIEW={version:'20261207-3-months',requiredMonths,activeMonths,protect,reset};
})();
