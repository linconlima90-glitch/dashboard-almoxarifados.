function unauthorized() {
  return new Response('Acesso restrito.', {
    status: 401,
    headers: {
      'WWW-Authenticate': 'Basic realm="Dashboard de Almoxarifados", charset="UTF-8"',
      'Cache-Control': 'no-store'
    }
  });
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

class DashboardHeadInjector {
  constructor(pilot = false) { this.pilot = pilot; this.chua = pilot === 'chua'; }
  element(element) {
    element.append(`
      <script>document.documentElement.classList.add('db-booting');</script>
      <style id="db-boot-style">
        html.db-booting body{margin:0;background:#f2f6f3;overflow:hidden}
        html.db-booting body>*:not(#db-boot-screen){visibility:hidden!important}
        #db-boot-screen{display:none}
        html.db-booting #db-boot-screen{
          position:fixed;inset:0;z-index:2147483647;display:flex;align-items:flex-start;justify-content:center;
          background:#f2f6f3;padding:0;font-family:Arial,Helvetica,sans-serif;color:#2a2a29
        }
        .db-boot-shell{width:100%}
        .db-boot-head{
          height:92px;background:linear-gradient(112deg,#0d4726,#16733b);border-bottom:4px solid #faca04;
          box-shadow:0 6px 20px rgba(13,71,38,.22);display:flex;align-items:center;padding:0 26px;box-sizing:border-box
        }
        .db-boot-mark{
          width:86px;height:48px;border-radius:11px;background:#fff;display:grid;place-items:center;
          font-size:25px;font-weight:900;color:#1e8747;box-shadow:0 5px 16px rgba(0,0,0,.14)
        }
        .db-boot-title{margin-left:17px;color:#fff;font-size:21px;font-weight:900}
        .db-boot-sub{display:block;margin-top:4px;font-size:10px;font-weight:600;opacity:.82}
        .db-boot-content{max-width:1680px;margin:0 auto;padding:16px 22px}
        .db-boot-nav{height:53px;border:1px solid #cdded3;border-radius:14px;background:#fff;box-shadow:0 7px 22px rgba(13,71,38,.08)}
        .db-boot-card{margin-top:12px;height:360px;border:1px solid #d5e3d9;border-radius:14px;background:#fff;box-shadow:0 7px 24px rgba(17,92,49,.07);position:relative;overflow:hidden}
        .db-boot-card:before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:#1e8747}
        .db-boot-line{height:10px;border-radius:999px;background:#edf3ef;margin:18px 20px 0}
        .db-boot-line.short{width:34%}.db-boot-line.mid{width:62%}
        .db-boot-status{margin:18px 2px 0;color:#617066;font-size:11px;font-weight:700}
        @media(max-width:760px){
          .db-boot-head{height:78px;padding:0 14px}.db-boot-mark{width:68px;height:40px;font-size:21px}
          .db-boot-title{font-size:17px;margin-left:11px}.db-boot-content{padding:11px 10px}.db-boot-card{height:300px}
        }
      </style>
      <link rel="preload" href="/layout-clean-v2.js?v=20261126-navigation-1" as="script">
      <link rel="preload" href="/db-brand-theme.js?v=20261008-1" as="script">
      <link rel="preload" href="/db-brand-fixes.js?v=20261008-1" as="script">
    `, { html: true });
  }
}

class DashboardInjector {
  constructor(pilot = false) { this.pilot = pilot; this.chua = pilot === 'chua'; }
  element(element) {
    element.prepend(`
      <div id="db-boot-screen" aria-live="polite">
        <div class="db-boot-shell">
          <div class="db-boot-head">
            <div class="db-boot-mark">DB</div>
            <div class="db-boot-title">${this.chua ? "Almoxarifado Chuá" : this.pilot ? "Almoxarifado São João" : "Gestão de Almoxarifados"}<span class="db-boot-sub">${this.pilot ? "Carregando a visão operacional do local..." : "Carregando a visão atualizada do dashboard..."}</span></div>
          </div>
          <div class="db-boot-content">
            <div class="db-boot-nav"></div>
            <div class="db-boot-card">
              <div class="db-boot-line short"></div>
              <div class="db-boot-line mid"></div>
              <div class="db-boot-line"></div>
            </div>
            <div class="db-boot-status">Preparando estoque, baixas e indicadores.</div>
          </div>
        </div>
      </div>
    `, { html: true });

    element.append(
      (this.pilot ? '' : '<script src="/stock-no-withdrawals-tab-20261015.js?v=20261126-navigation-1"></script>') +
      (this.pilot ? '' : '<script src="/inventory-audit-data.js?v=20261030-sj-cor-final"></script><script src="/inventory-history-tab.js?v=20261030-sj-cor-final"></script>') +
      (this.pilot ? '' : '<script src="/cdi-sankhya-requests-data.js?v=20261112-correias-110998"></script><script src="/cdi-sankhya-control.js?v=20261112-historico-sankhya-v1"></script>') +
      (this.pilot ? '' : '<script src="/stock-location-group-product-cascade.js?v=20261112-cascata-posicoes-v1"></script>') +
      '<script src="/layout-clean-v2.js?v=20261126-navigation-1"></script>' +
      '<script src="/db-brand-theme.js?v=20261008-1"></script>' +
      '<script src="/db-brand-fixes.js?v=20261008-1"></script>' +
      (this.pilot ? `<script src="/${this.chua ? 'chua-no-withdrawals' : 'sao-joao-no-withdrawals'}.js?v=20261103-full-history"></script>` : '') +
      (this.pilot ? '<script src="/farm-minimum-from-manager.js?v=20261103-full-history"></script>' : '') +
      (this.pilot ? `<script src="/${this.chua ? 'chua-pilot' : 'sao-joao-pilot'}.js?v=20261015-1"></script>` : '') +
      '<script>(function(){var s=document.getElementById("db-boot-screen");if(s)s.remove();document.documentElement.classList.remove("db-booting");})();</script>' +
      '<script src="/approved-product-costs-20261113.js?v=124928-798258"></script>' +
      '<script src="/approved-stock-units-20261126.js?v=20261126-wire-rolls-v1"></script>' +
      '<script src="/stock-update.js?v=20260908"></script>' +
      '<script src="/stock-latest-data.js?v=20260908-1530"></script>' +
      '<script src="/stock-latest.js?v=20260908-1530"></script>' +
      '<script src="/purchase-data-20261030.js?v=20261030-1553"></script>' +
      '<script src="/audited-purchases-20261103-data.js?v=20261103-auditoria-aprovada"></script>' +
      '<script src="/purchase-update.js?v=20261103-auditoria-aprovada"></script>' +
      '<script src="/xlsx-export.js?v=20261126-1"></script>' +
      '<script src="/baixas-export-excel.js?v=20261201-excel-baixas-1"></script>' +
      '<script src="/purchase-variation.js?v=20261126-excel-1"></script>' +
      '<script src="/purchase-savings-detail.js?v=20261103-1"></script>' +
      '<script src="/quote-update-newfix-45978601.js?v=20260908"></script>' +
      '<script src="/quote-update-lima-ferramentas-03092026.js?v=20260908"></script>' +
      '<script src="/quote-update-casa-parafusos-24796.js?v=20260908"></script>' +
      '<script src="/quote-update-amev-26093.js?v=20260908"></script>' +
      '<script src="/economy-potential-init.js?v=20260909"></script>' +
      '<script src="/econ-chunk-1.js?v=20260909"></script>' +
      '<script src="/econ-chunk-2.js?v=20260909"></script>' +
      '<script src="/econ-chunk-3.js?v=20260909"></script>' +
      '<script src="/econ-chunk-4.js?v=20260909"></script>' +
      '<script src="/econ-chunk-5.js?v=20260909"></script>' +
      '<script src="/econ-chunk-6.js?v=20260909"></script>' +
      '<script src="/econ-chunk-7.js?v=20260909"></script>' +
      '<script src="/economy-potential-full-loader.js?v=20260910-fast"></script>' +
      '<script src="/economy-potential-ui.js?v=20260910-fast"></script>' +
      '<script src="/policy-rules-0909.js?v=20260909-3"></script>' +
      '<script src="/executive-board-v3.js?v=20261008-2"></script>' +
      '<script src="/executive-product-filter.js?v=20260909"></script>' +
      '<script src="/executive-interactive.js?v=20261028-capital-nav-fix"></script>' +
      '<script src="/capital-hierarchy.js?v=20261126-navigation-1"></script>' +
      '<script src="/executive-only-capital.js?v=20260911-1"></script>' +
      '<script src="/cdi-minimum-layout.js?v=20261103-full-history"></script>' +
      '<script src="/minimum-policy-2months-20261008.js?v=20261103-graficos-topo-safe"></script>' +
      '<script src="/stock-current-b64-init.js?v=20261008-1"></script>' +
      '<script src="/stock-current-20261103-1558-01.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-02.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-03.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-04.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-05.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-06.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-07.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-08.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-09.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-10.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-11.js?v=20261103-1558"></script>' +
      '<script src="/stock-current-20261103-1558-12.js?v=20261103-1558"></script>' +





      '<script src="/current-stock-loader-20260911.js?v=20261126-wire-rolls-v1"></script>' +
      '<script src="/movement-full-base-20261103.js?v=20261103-1525"></script>' +
      '<script src="/movement-full-01-20261103.js?v=20261103-1525"></script>' +
      '<script src="/movement-full-02-20261103.js?v=20261103-1525"></script>' +
      '<script src="/movement-full-03-20261103.js?v=20261103-1525"></script>' +
      '<script src="/movement-full-04-20261103.js?v=20261103-1525"></script>' +
      '<script src="/movement-reconcile-full-20261103.js?v=20261103-1525"></script>' +
      '<script src="/cdi-current-stock-policy-20261126.js?v=20261126-current-stock-v1"></script>' +
      '<script src="/minimum-history-review-20261207.js?v=20261207-historico-unificado-v2"></script>' +
      (this.pilot ? '' : '<script src="/movement-history-ui-20261103.js?v=20261103-1525"></script>' +
        '<script src="/baixas-consolidadas-20261103.js?v=20261103-1"></script>' +
        '<script src="/stock-min-max-unified-20261103.js?v=20261126-centros-placas-v2"></script>' +
        '<script src="/baixas-erp-conferido-20261106.js?v=20261106-custo-total-erp"></script>'+
        '<script src="/movement-monthly-drilldown-20261126.js?v=20261126-centros-placas-movimentos-v1"></script>'+
        '<script src="/cdi-transfer-data.js?v=20261106-cdi-aprovacao"></script>'+
        '<script src="/cdi-transfer-savings.js?v=20261106-cdi-aprovacao"></script>'+ 
        '<script src="/reallocation-reuse-data-20261109.js?v=20261109-uso-final-chua"></script>'+ 
        '<script src="/reallocation-reuse-ui-20261109.js?v=20261109-uso-final-chua"></script>'+ 
        '<script src="/cdi-bulk-audit-data-20261109.js?v=20261109-compra-consumo"></script>'+ 
        '<script src="/cdi-allocation-ui-20261126.js?v=20261126-allocation-1"></script>'+
        '<script src="/cdi-distribution-purchases.js?v=20261106-distribuicao-30115"></script>'+ 
        '<script src="/cdi-distribution-detail-data-20261106.js?v=20261106-cascata-30115"></script>'+ 
        '<script src="/cdi-distribution-cascade-ui.js?v=20261106-cascata-30115"></script>' +
        '<script src="/economia-tabela-custo-aprovada-data-20261109.js?v=20261109-custo-corrigido"></script>'+ 
        '<script src="/economia-tabela-custo-aprovada-ui-20261109.js?v=20261109-custo-corrigido"></script>'+
        '<script src="/economia-unificada-20261109.js?v=20261109-painel-unico-v1"></script>'+ 
        '<script src="/cost-reference-update-tab.js?v=20261113-auditoria-custos-v1"></script>'+
        '<script src="/management-overview-20261126.js?v=20261126-navigation-1"></script>'+
        '<script src="/purchase-workspace-20261126.js?v=20261126-navigation-1"></script>') +
      '<script src="/location-labels.js?v=20261201-global-v4"></script>',
      { html: true }
    );
  }
}

export default {
  async fetch(request, env) {
    if (env.DASHBOARD_PASSWORD) {
      const auth = request.headers.get('Authorization') || '';
      if (!auth.startsWith('Basic ')) return unauthorized();

      let decoded = '';
      try {
        decoded = atob(auth.slice(6));
      } catch {
        return unauthorized();
      }

      const sep = decoded.indexOf(':');
      if (sep < 0) return unauthorized();

      const user = decoded.slice(0, sep);
      const password = decoded.slice(sep + 1);
      const expectedUser = env.DASHBOARD_USER || 'gestao';

      if (!safeEqual(user, expectedUser) || !safeEqual(password, env.DASHBOARD_PASSWORD)) {
        return unauthorized();
      }
    }

    const url = new URL(request.url);
    const isSaoJoao = url.pathname === '/sao-joao' || url.pathname === '/sao-joao/';
    const isChua = ['/chua', '/chua/', '/fazenda-chua', '/fazenda-chua/'].includes(url.pathname);
    const isPilot = isSaoJoao || isChua;
    const pilotType = isChua ? 'chua' : isSaoJoao;
    let response;
    if (isPilot) {
      const assetUrl = new URL(request.url);
      assetUrl.pathname = '/';
      assetUrl.search = '';
      response = await env.ASSETS.fetch(new Request(assetUrl.toString(), request));
    } else {
      response = await env.ASSETS.fetch(request);
    }

    const contentType = response.headers.get('content-type') || '';
    const isHtml = (isPilot || url.pathname === '/' || url.pathname.endsWith('.html')) && contentType.includes('text/html');

    if (isHtml) {
      response = new HTMLRewriter()
        .on('head', new DashboardHeadInjector(pilotType))
        .on('body', new DashboardInjector(pilotType))
        .transform(response);
    }

    const headers = new Headers(response.headers);
    const fastUiAsset = /^\/(?:layout-clean-v2|db-brand-theme|db-brand-fixes|sao-joao-pilot|chua-pilot)\.js$/.test(url.pathname) || url.pathname === '/db-logo.svg';
    if (isHtml) {
      headers.set('Cache-Control', 'private, no-store');
    } else if (fastUiAsset) {
      headers.set('Cache-Control', 'private, max-age=604800, immutable');
    } else {
      headers.set('Cache-Control', 'private, no-store');
    }
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
};
