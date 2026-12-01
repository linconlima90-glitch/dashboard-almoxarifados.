import legacyWorker from './index.js';

function unauthorized() {
  return new Response('Acesso restrito.', { status: 401, headers: {
    'WWW-Authenticate': 'Basic realm="Dashboard de Almoxarifados", charset="UTF-8"',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'
  }});
}
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}
export default {
  async fetch(request, env) {
    if (env.DASHBOARD_PASSWORD) {
      const auth = request.headers.get('Authorization') || '';
      if (!auth.startsWith('Basic ')) return unauthorized();
      let decoded;
      try { decoded = atob(auth.slice(6)); } catch { return unauthorized(); }
      const colon = decoded.indexOf(':');
      if (colon < 0 || !safeEqual(decoded.slice(0, colon), env.DASHBOARD_USER || 'gestao') ||
          !safeEqual(decoded.slice(colon + 1), env.DASHBOARD_PASSWORD)) return unauthorized();
    }
    const url = new URL(request.url);
    const isManagement = ['/', '/almoxarifados', '/almoxarifados/'].includes(url.pathname);
    const isRetired = /^\/(?:portal|combustiveis)(?:\/|\.html)?$/.test(url.pathname);
    const chua = ['/chua', '/chua/', '/fazenda-chua', '/fazenda-chua/'].includes(url.pathname);
    const pilot = chua || url.pathname === '/sao-joao' || url.pathname === '/sao-joao/';
    // Recovery route retains the original page and injector, with the same auth.
    if (url.searchParams.get('legacy') === '1' && (isManagement || pilot)) {
      const originalAssets = env.ASSETS;
      const legacyUrl = new URL(request.url);
      if (isManagement) legacyUrl.pathname = '/';
      return legacyWorker.fetch(new Request(legacyUrl, request), { ...env, ASSETS: { fetch(assetRequest) {
        const assetUrl = new URL(assetRequest.url);
        if (assetUrl.pathname === '/') { assetUrl.pathname = '/_legacy/'; assetUrl.search = ''; }
        return originalAssets.fetch(new Request(assetUrl, assetRequest));
      }}});
    }
    let response;
    if (isRetired) {
      // Keep saved links working after retiring the dashboard selector and fuel panel.
      const destination = new URL(request.url);
      destination.pathname = '/';
      response = Response.redirect(destination.toString(), 302);
    } else {
      const assetUrl = new URL(request.url);
      if (isManagement) { assetUrl.pathname = '/'; assetUrl.search = ''; }
      else if (chua) { assetUrl.pathname = '/_fast-chua/'; assetUrl.search = ''; }
      else if (pilot) { assetUrl.pathname = '/_fast-sao-joao/'; assetUrl.search = ''; }
      response = await env.ASSETS.fetch(new Request(assetUrl, request));
    }
    // Local warehouse views return directly to the management dashboard.
    if (pilot && response.headers.get('content-type')?.includes('text/html')) {
      response = new HTMLRewriter().on('body', {
        element(el) {
          el.prepend('<a href="/" aria-label="Voltar à Gestão de Almoxarifados" style="position:fixed;right:18px;bottom:17px;z-index:2147483640;background:#0d4726;color:#fff;border:2px solid #faca04;border-radius:999px;padding:11px 17px;font:700 13px Arial,sans-serif;text-decoration:none;box-shadow:0 6px 20px rgba(0,0,0,.2)">&#8592; Gestão de Almoxarifados</a>', { html: true });
        }
      }).transform(response);
    }

    // Display-only location names shared by all management and farm views.
    // Never rewrite ERP identifiers, stock records, filter values, or financial data.
    if (response.headers.get('content-type')?.includes('text/html')) {
      response = new HTMLRewriter().on('body', {
        element(el) {
          el.append(`<script>
          (() => {
            const aliases = [
              [/\\\bF\\\s+SS\\\s+FRANCISCO\\\b/gi, 'FAZENDA SACO SÃO FRANCISCO'],
              [/\\\bF\\\s+S\\\s+TAPERA\\\b/gi, 'FAZENDA SACO DA TAPERA'],
              [/\\\bF\\\s+SJ\\\b/gi, 'FAZENDA SÃO JOÃO'],
              [/\\\bF\\\s+CHUA\\\b/gi, 'FAZENDA CHUÁ'],
              [/\\\bF\\\s+B\\\s+RETIRO\\\b/gi, 'FAZENDA BOM RETIRO'],
              [/\\\bF\\\s+PONTAL\\\b/gi, 'FAZENDA PONTAL'],
              [/\\\bG\\\s+B\\\s+RETIRO\\\b/gi, 'GRANJA BOM RETIRO'],
              [/\\\bG\\\s+GERIBA\\\b/gi, 'GRANJA GERIBÁ'],
              [/\\\bG\\\s+S\\\s+CRUZ\\\b/gi, 'GRANJA SANTA CRUZ']
            ];
            const normalize = (value) => aliases.reduce((s, [pattern, name]) => s.replace(pattern, name), value);
            const skip = new Set(['SCRIPT','STYLE','NOSCRIPT','TEXTAREA','CODE','PRE','SVG']);
            let running = false;
            function update(node) {
              if (!node || node.nodeType !== 1 || skip.has(node.tagName)) return;
              if (node.hasAttribute('title')) {
                const v = node.getAttribute('title');
                const n = normalize(v); if (n !== v) node.setAttribute('title', n);
              }
              if (node.hasAttribute('aria-label')) {
                const v = node.getAttribute('aria-label');
                const n = normalize(v); if (n !== v) node.setAttribute('aria-label', n);
              }
              const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
                acceptNode(t) {
                  const parent = t.parentElement;
                  return parent && !skip.has(parent.tagName) && !parent.closest('script,style,noscript,textarea,code,pre,svg')
                    ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                }
              });
              let t;
              while ((t = walker.nextNode())) {
                const n = normalize(t.nodeValue);
                if (n !== t.nodeValue) t.nodeValue = n;
              }
              if (node.querySelectorAll) node.querySelectorAll('[title],[aria-label]').forEach(child => {
                for (const attr of ['title','aria-label']) {
                  if (!child.hasAttribute(attr)) continue;
                  const v=child.getAttribute(attr), n=normalize(v);
                  if (n!==v) child.setAttribute(attr,n);
                }
              });
            }
            function sync() {
              if (running) return;
              running = true;
              try { update(document.body); } finally { running = false; }
            }
            const observer = new MutationObserver((records) => {
              if (running) return;
              for (const record of records) {
                if (record.type === 'characterData') {
                  const t=record.target, parent=t.parentElement;
                  if (parent && !parent.closest('script,style,noscript,textarea,code,pre,svg')) {
                    const n=normalize(t.nodeValue);
                    if (n!==t.nodeValue) t.nodeValue=n;
                  }
                } else if (record.type === 'childList') {
                  record.addedNodes.forEach(n => {
                    if (n.nodeType === 3) {
                      const v=normalize(n.nodeValue);
                      if (v!==n.nodeValue) n.nodeValue=v;
                    } else update(n);
                  });
                }
              }
            });
            sync();
            observer.observe(document.body, { subtree:true, childList:true, characterData:true });
          })();
          </script>`, { html: true });
        }
      }).transform(response);
    }

    const headers = new Headers(response.headers);
    const hashedAsset = /^\/_fast\/[a-z0-9-]+-[0-9a-f]{16}\.js$/.test(url.pathname);
    const cacheable = hashedAsset && (response.status === 200 || response.status === 304);
    // HTML stays fresh; only content-addressed files receive a long private cache.
    headers.set('Cache-Control', cacheable ? 'private, max-age=31536000, immutable' : 'private, no-store');
    headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Referrer-Policy', 'no-referrer');
    headers.set('X-Dashboard-Build', 'fast-20261008');
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
};
