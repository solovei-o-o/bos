import { tabHeader, tabKey, tabParam, validTab } from '../lib/tab-session.ts';

const cookieName = '__Host-leadgen_session';
const scopedPrefix = cookieName + '-';
const privateDocument = /^\/(?:api\/(?:core|leadgen|admin)\/|guides\/|design\/|vault$|insights$|office(?:\/|$)|map\.html$|dot-connect$|platinum\/mcp$)/;
const standalone = /^\/(?:design\/|vault$|insights$|office\/?$|map\.html$|dot-connect$)/;

// For direct document navigation the browser cannot add X-CRM-Tab. Look up the
// selector in this tab, including on a return from an external OAuth provider.
function chooseDocumentTab() {
  const nonce = crypto.randomUUID();
  const script = `const url=new URL(location.href);let slot='default';try{slot=sessionStorage.getItem('${tabKey}')||slot}catch{}url.searchParams.set('${tabParam}',slot);location.replace(url.href)`;
  return new Response('<!doctype html><meta charset="utf-8"><script nonce="'+nonce+'">'+script+'</script>', {headers:{
    'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'private, no-store', 'Referrer-Policy':'no-referrer',
    'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; base-uri 'none'",
  }});
}

export async function withTabSession(request: Request, handle: (request: Request) => Promise<Response>): Promise<Response> {
  const url = new URL(request.url);
  const cookies = (request.headers.get('cookie') || '').split(';').map(s => s.trim()).filter(Boolean);
  const hasScoped = cookies.some(entry => entry.startsWith(scopedPrefix));
  const selected = request.headers.get(tabHeader) ?? url.searchParams.get(tabParam);
  if (selected === null && !hasScoped) return handle(request);
  let tab = selected;
  if (tab === null && request.method === 'GET' && (request.headers.get('sec-fetch-mode') === 'navigate' || request.headers.get('accept')?.includes('text/html')) && privateDocument.test(url.pathname))
    return chooseDocumentTab();
  if (tab === null) {
    const source = URL.parse(request.headers.get('referer') || '');
    // Standalone office screens also load protected scripts, styles and data.
    if (source?.origin === url.origin && standalone.test(source.pathname)) tab = source.searchParams.get(tabParam);
  }
  if (tab === null) return handle(request); // Existing clients continue to use their original cookie.
  if (tab !== 'default' && !validTab(tab)) return new Response(null,{status:400,headers:{'Cache-Control':'no-store'}});
  const headers = new Headers(request.headers);
  url.searchParams.delete(tabParam);
  headers.delete(tabHeader);
  if (tab !== 'default') {
    const selectedCookie = scopedPrefix + tab + '=';
    const kept = cookies.filter(entry => !entry.startsWith(cookieName+'=') && !entry.startsWith(scopedPrefix));
    for (const entry of cookies) if (entry.startsWith(selectedCookie)) kept.push(cookieName+'='+entry.slice(selectedCookie.length));
    headers.set('cookie', kept.join('; '));
    // An expired password tab must authenticate again, including on a site with native SSO.
    for (const header of [...headers.keys()]) if (header.startsWith('oai-authenticated-')) headers.delete(header);
  }
  // Keep the original disconnect signal. The temporary URL-rewritten
  // request may be garbage-collected while the selected tab is waiting.
  const response = await handle(new Request(new Request(url, request), {headers, signal:request.signal}));
  const setCookies = response.headers.getSetCookie();
  const privateHtml = tab !== 'default' && standalone.test(url.pathname) && response.headers.get('content-type')?.startsWith('text/html');
  if (tab === 'default' || (!privateHtml && !setCookies.some(value => value.startsWith(cookieName+'=')))) return response;
  const result = new Response(response.body, response);
  if (privateHtml) result.headers.set('Referrer-Policy','same-origin');
  if (setCookies.length) {
    result.headers.delete('Set-Cookie');
    for (const cookie of setCookies) result.headers.append('Set-Cookie',cookie.startsWith(cookieName+'=') ? scopedPrefix+tab+cookie.slice(cookieName.length) : cookie);
  }
  return result;
}
