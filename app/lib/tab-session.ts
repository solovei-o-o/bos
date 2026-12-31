import {recordResource} from './record-source.ts'

// Only the cookie selector is visible to JavaScript. The login secret stays HttpOnly.
export const tabHeader = 'X-CRM-Tab';
export const tabKey = 'crm.password.tab';
export const tabParam = 'crmTab';
export const validTab = (value: string | null): value is string => !!value && /^[0-9a-f]{32}$/.test(value);

let pageTab: string | null = null;
let lease: { ready: Promise<string | null>; release(): void } | null = null;

export function activeTab(): string | null {
  if (typeof window === 'undefined') return null;
  if (pageTab) return pageTab;
  try {
    const stored = window.sessionStorage.getItem(tabKey);
    return validTab(stored) ? stored : null;
  } catch { return null; }
}

function freshSelector() {
  const id = crypto.randomUUID().replaceAll('-', '');
  pageTab = id;
  try { window.sessionStorage.setItem(tabKey, id); } catch { /* Keep this page usable when storage is blocked. */ }
  return id;
}

function releaseTab() {
  lease?.release();
  lease = null;
}

export function newPasswordTab() {
  releaseTab();
  freshSelector();
}

export function startPasswordTabFromLocation() {
  const url = new URL(window.location.href);
  if (url.searchParams.get('staffLogin') !== '1') return;
  newPasswordTab();
  url.searchParams.delete('staffLogin');
  window.history.replaceState(window.history.state, '', url);
}

// Chrome copies sessionStorage when a tab is duplicated. Claim its cookie
// selector before any authenticated request, including logout. A copied tab
// starts its own login; a reload can reclaim the selector on pagehide.
export function requestTab(): Promise<string | null> {
  const selected = activeTab();
  if (typeof window === 'undefined') return Promise.resolve(selected);
  if (lease) return lease.ready;
  let locks: LockManager | undefined;
  try { locks = window.navigator.locks; } catch { /* Storage can be blocked in an embedded browser. */ }
  if (!locks) return Promise.resolve(selected);

  const controller = new AbortController();
  const lifetime = new Promise<void>(resolve => controller.signal.addEventListener('abort', () => resolve(), { once: true }));
  const state = { ready: Promise.resolve(selected), release: () => controller.abort() };
  lease = state;
  window.addEventListener('pagehide', releaseTab, { once: true });
  const claim = (slot: string | null) => new Promise<boolean>((resolve, reject) => {
    locks.request(tabKey + ':' + (slot ?? 'default'), { ifAvailable: true }, lock => {
      resolve(!!lock);
      if (lock) return lifetime;
    }).catch(error => error?.name === 'SecurityError' ? resolve(true) : reject(error));
  });
  state.ready = (async () => {
    let slot = selected;
    while (!await claim(slot)) {
      controller.signal.throwIfAborted();
      slot = freshSelector();
    }
    controller.signal.throwIfAborted();
    return slot;
  })();
  return state.ready;
}

// Guides are also loaded as images and downloads, which cannot send a custom header.
export function tabResource(path: string) {
  path = recordResource(path);
  const tab = activeTab();
  if (!tab || !path.startsWith('/') || path.startsWith('//')) return path;
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin) return path;
  url.searchParams.set(tabParam, tab);
  return url.pathname + url.search + url.hash;
}
