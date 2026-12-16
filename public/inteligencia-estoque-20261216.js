// Central de Inteligencia de Estoque. Somente leitura; movimentacoes permanecem no Sankhya.
(function(){
  'use strict';
  if(window.DB_STOCK_INTELLIGENCE||document.documentElement.dataset.dbPilot==='1')return;
  const tabs=document.querySelector('.tabs'),wrap=document.querySelector('.wrap');
  if(!tabs||!wrap)return;
  const v=document.createElement('section');v.id='view-inteligencia';v.className='view';
  v.innerHTML='<div class="di-header"><div><small>GESTÃO PREVENTIVA</small><h2>Central de Inteligência de Estoque</h2><p>Prioridades calculadas com os relatórios disponíveis. Confirme no Sankhya antes de qualquer operação.</p></div><button type="button" id="di-refresh">Atualizar análise</button></div><div class="di-dates" id="di-dates"></div><div class="di-cards" id="di-cards"></div><div class="di-toolbar"><label>Tipo de análise <select id="di-type"><option value="">Todas as situações</option><option value="repor">Reposição</option><option value="outro">Saldo em outra unidade</option><option value="parado">Sem baixas</option><option value="consumo">Consumo atípico</option><option value="cadastro">Dados a conferir</option></select></label><label>Unidade <select id="di-local"><option value="">Todas as unidades</option></select></label><label>Buscar produto <input id="di-query" type="search" placeholder="Código ou descrição"></label></div><p class="di-description" id="di-info"></p><div class="di-table-wrap"><table class="di-table"><thead><tr><th>Prioridade</th><th>Produto / código</th><th>Unidade</th><th>Situação identificada</th><th>Valor estimado</th><th>Próxima ação</th></tr></thead><tbody id="di-body"></tbody></table></div><p class="di-footnote">Alertas gerenciais, não são solicitações de compra, ajustes de estoque ou transferências autorizadas. Valores são estimativas com base nos custos disponíveis.</p>';
  document.querySelector('#view-geral')?.parentNode.appendChild(v);
  const tab=document.createElement('button');tab.className='tab';tab.type='button';tab.dataset.view='inteligencia';tab.textContent='Inteligência de Estoque';tabs.appendChild(tab);
  const $=id=>document.getElementById(id);
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
  const num=v=>Number(v)||0, brl=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}), qfmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
  const isExcluded=r=>window.DB_MINIMUM_EXCLUDED?.(r)||/\b(PNEUS?|CAMARAS?|CIMENTOS?)\b/.test(norm(r.grupo)+' '+norm(r.produto));
  let findings=[];
  function build(){
    if(typeof STOCK==='undefined'||!Array.isArray(STOCK)||!window.CURRENT_STOCK_META){$('di-info').textContent='Aguardando carregamento dos dados de estoque.';return;}
    const stocks=STOCK.filter(r=>r&&r.local&&r.codigo&&!isExcluded(r));
    const rows=typeof minimumBaseRows==='function'?minimumBaseRows():[];
    const map=new Map(),byProduct=new Map();
    const key=r=>String(r.codigo)+'|'+norm(r.un), pos=r=>String(r.local)+'|'+key(r);
    for(const s of stocks){
      const k=pos(s), old=map.get(k)||{...s,estoque:0,valor_estoque:0};
      old.estoque+=num(s.estoque);old.valor_estoque+=num(s.valor_estoque);map.set(k,old);
      const pk=key(s),a=byProduct.get(pk)||[];if(!a.includes(old))a.push(old);byProduct.set(pk,a);
    }
    const alerts=[],seen=new Set();
    function add(kind,priority,r,detail,action,amount=0){
      const id=kind+'|'+pos(r);if(seen.has(id))return;seen.add(id);
      alerts.push({kind,priority,code:String(r.codigo),product:String(r.produto||''),local:String(r.local||''),detail,action,amount:Math.max(0,num(amount))});
    }
    // Reposicao: somente linhas autorizadas pelas regras do calculo existente.
    for(const r of rows){
      if(!r||!r.codigo||!r.local||isExcluded(r)||r.network_scope===true||r.history_review||r.eligible_for_automatic_planning===false)continue;
      const need=num(r.need),cost=num(r.cost),stock=num(r.stock);
      if(need<=0||num(r.total)<=0)continue;
      add('repor',stock<=0?1:2,r,'Necessidade calculada: '+qfmt.format(need)+' '+escape(r.un||'')+'; saldo '+qfmt.format(stock)+'.','Analisar reposição no Sankhya',need*cost);
      const other=(byProduct.get(key(r))||[]).filter(s=>s.local!==r.local&&num(s.estoque)>0);
      if(other.length){
        const summary=other.sort((a,b)=>num(b.estoque)-num(a.estoque)).slice(0,2).map(s=>s.local+': '+qfmt.format(s.estoque)).join(' · ');
        add('outro',2,r,'Há saldo em outra unidade: '+summary+'. Disponibilidade para transferência não confirmada.','Verificar necessidade e disponibilidade',Math.min(need,other.reduce((a,s)=>a+num(s.estoque),0))*cost);
      }
    }
    // Sem baixa: nao confundir ausencia de registro com estoque excedente.
    const movements=typeof MOVEMENTS_YEARLY==='undefined'?[]:MOVEMENTS_YEARLY;
    const moveSet=new Set();
    for(const m of movements)if((m.months||[]).some(x=>num(x)>0))moveSet.add(String(m.codigo_local)+'|'+String(m.codigo)+'|'+norm(m.un));
    for(const s of map.values()){
      if(num(s.estoque)<0)add('cadastro',1,s,'Saldo negativo na posição carregada: '+qfmt.format(s.estoque)+'.','Conferir movimentos no Sankhya',Math.abs(num(s.valor_estoque)));
      else if(num(s.estoque)>0&&num(s.valor_estoque)>0&&!moveSet.has(String(s.codigo_local)+'|'+key(s)))
        add('parado',3,s,'Nenhuma baixa encontrada no histórico anual carregado; não comprova excesso.','Investigar uso e eventual reaproveitamento',s.valor_estoque);
      if(num(s.estoque)>0&&num(s.valor_estoque)<=0)add('cadastro',2,s,'Estoque positivo sem valor de custo confiável.','Conferir custo e cadastro no Sankhya',0);
    }
    // Comparacao do ultimo mes fechado (novembro de 2026) com agosto-outubro.
    for(const m of movements){
      if(String(m.year)!=='2026'||!Array.isArray(m.months))continue;
      const last=num(m.months[10]),avg=[7,8,9].reduce((a,i)=>a+num(m.months[i]),0)/3;
      if(last<5||avg<=0||last<avg*2)continue;
      const matching=map.get(String(m.local)+'|'+key(m))||map.get(String(m.codigo_local)+'|'+key(m));
      const r=matching||m;
      add('consumo',2,r,'Novembro: '+qfmt.format(last)+'; média ago–out: '+qfmt.format(avg)+' (+ '+Math.round((last/avg-1)*100)+'%).','Conferir baixas e centros de resultado',0);
    }
    findings=alerts.sort((a,b)=>a.priority-b.priority||b.amount-a.amount);
    const locals=[...new Set(findings.map(x=>x.local))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
    const select=$('di-local'),current=select.value;select.innerHTML='<option value="">Todas as unidades</option>'+locals.map(x=>'<option value="'+escape(x)+'">'+escape(x)+'</option>').join('');if(locals.includes(current))select.value=current;
    const meta=window.CURRENT_STOCK_META||{},dates=window.MOVEMENTS_REVISED_META||{};
    $('di-dates').textContent='Estoque: '+String(meta.emissao||'data não informada')+' · Baixas: '+String(dates.to||'data não informada')+' · Alertas calculados a partir dos relatórios carregados.';
    render();
  }
  function render(){
    const typ=$('di-type').value,loc=$('di-local').value,query=norm($('di-query').value);
    const list=findings.filter(r=>(!typ||r.kind===typ)&&(!loc||r.local===loc)&&(!query||norm(r.code+' '+r.product).includes(query)));
    const types=[['repor','Reposição'],['outro','Saldos em outras unidades'],['parado','Sem baixa registrada'],['consumo','Consumo atípico'],['cadastro','Dados a conferir']];
    $('di-cards').innerHTML=types.map(([id,label])=>'<button type="button" data-kind="'+id+'" class="di-card"><span>'+label+'</span><strong>'+findings.filter(r=>r.kind===id).length+'</strong><small>Ver produtos</small></button>').join('');
    $('di-info').textContent=list.length+' situações encontradas no filtro selecionado; ordenadas por prioridade e valor. '+(list.length>300?'Exibindo as primeiras 300.':'');
    $('di-body').innerHTML=list.slice(0,300).map(r=>'<tr><td><b class="di-prio di-p'+r.priority+'">'+(r.priority===1?'Alta':r.priority===2?'Média':'Análise')+'</b></td><td><strong>'+escape(r.product)+'</strong><small>'+escape(r.code)+'</small></td><td>'+escape(r.local)+'</td><td>'+escape(r.detail)+'</td><td>'+brl.format(r.amount)+'</td><td>'+escape(r.action)+'</td></tr>').join('')||'<tr><td colspan="6">Nenhuma situação para estes filtros.</td></tr>';
  }
  const style=document.createElement('style');style.textContent=`
    #view-inteligencia{font-family:inherit} .di-header{display:flex;justify-content:space-between;gap:12px;align-items:start;margin:5px 0 10px}.di-header h2{font-size:23px;color:#164c30;margin:4px 0}.di-header p,.di-footnote,.di-description{font-size:12px;color:#62736a;line-height:1.5}.di-header small{letter-spacing:.1em;font-weight:800;color:#368459}.di-header button{padding:9px 13px;background:#145f35;color:white;border:0;border-radius:9px;cursor:pointer}.di-dates{font-size:11px;color:#586c60;margin-bottom:12px}
    .di-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}.di-card{border:1px solid #d6e4d9;background:#fff;border-radius:12px;text-align:left;padding:13px;cursor:pointer;display:grid;gap:7px;color:#28553b}.di-card strong{font-size:23px}.di-card span{font-size:11px;font-weight:800}.di-card small{font-size:10px;color:#687e6e}
    .di-toolbar{display:flex;gap:12px;flex-wrap:wrap;margin:17px 0 10px}.di-toolbar label{font-size:11px;font-weight:700;color:#465d50;display:grid;gap:5px;flex:1 1 180px}.di-toolbar select,.di-toolbar input{width:100%;font:inherit;padding:9px;border-radius:8px;background:#fff;border:1px solid #cbdcd1}
    .di-table-wrap{overflow:auto;background:#fff;border:1px solid #d6e4d9;border-radius:12px}.di-table{width:100%;border-collapse:collapse;font-size:11px}.di-table th,.di-table td{padding:11px 10px;border-bottom:1px solid #e8eee9;text-align:left;vertical-align:top}.di-table th{background:#eff6f1;white-space:nowrap}.di-table td strong,.di-table td small{display:block}.di-table td small{color:#66766d;margin-top:4px}.di-prio{display:inline-block;padding:4px 6px;border-radius:6px;background:#edf1ef;color:#43544b}.di-p1{background:#fff0e9;color:#a44625}.di-p2{background:#fff8df;color:#8d6200}.di-footnote{margin-top:12px}
    @media(max-width:1050px){.di-cards{grid-template-columns:repeat(3,1fr)}}@media(max-width:680px){.di-cards{grid-template-columns:repeat(2,1fr)}.di-header{display:block}.di-header button{margin-top:10px}}
  `;document.head.appendChild(style);
  tab.addEventListener('click',()=>{document.querySelectorAll('.tab').forEach(t=>t.classList.toggle('active',t===tab));document.querySelectorAll('.view').forEach(x=>x.classList.toggle('active',x===v));window.DB_NAVIGATION?.refresh();build();});
  $('di-refresh').addEventListener('click',build);
  ['di-type','di-local','di-query'].forEach(id=>$(id).addEventListener(id==='di-query'?'input':'change',render));
  $('di-cards').addEventListener('click',e=>{const button=e.target.closest('[data-kind]');if(button){$('di-type').value=button.dataset.kind;render();}});
  let timer;const schedule=()=>{clearTimeout(timer);timer=setTimeout(build,180);};
  for(const event of ['dashboard-ready','stock-position-updated','stocks-updated','movements-updated','minimum-policy-updated'])window.addEventListener(event,schedule);
  window.DB_STOCK_INTELLIGENCE={version:'20261216',refresh:build};
  window.DB_NAVIGATION?.refresh();
  setTimeout(build,600);setTimeout(build,1800);
})();
