(() => {
  const BASE = 'https://www.szoxidy.com/visitor-api/v1/counters/blog';
  const UV_KEY = 'szo-blog-uv-seen';
  let lastData = null;

  function render(data) {
    const uvEl = document.getElementById('blog-site-uv');
    const pvEl = document.getElementById('blog-site-pv');
    if (uvEl) uvEl.textContent = data && Number.isFinite(data.uv) ? String(data.uv) : '—';
    if (pvEl) pvEl.textContent = data && Number.isFinite(data.pv) ? String(data.pv) : '—';
  }

  function isLocalHost() {
    return ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  }

  function readSeenUv() {
    try { return localStorage.getItem(UV_KEY) === '1'; } catch { return true; }
  }

  function markSeenUv() {
    try { localStorage.setItem(UV_KEY, '1'); } catch {}
  }

  async function syncCounter(recordHit) {
    const uvEl = document.getElementById('blog-site-uv');
    const pvEl = document.getElementById('blog-site-pv');
    if (!uvEl && !pvEl) return;

    if (lastData && !recordHit) {
      render(lastData);
      return;
    }

    try {
      let res;
      if (recordHit && !isLocalHost()) {
        const isNewUv = !readSeenUv();
        const params = new URLSearchParams();
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
          params.set('requestId', crypto.randomUUID());
        }
        if (isNewUv) params.set('uv', '1');
        res = await fetch(`${BASE}/hit?${params.toString()}`, { method: 'POST', mode: 'cors', credentials: 'omit' });
        if (res.ok && isNewUv) markSeenUv();
      } else {
        res = await fetch(BASE, { method: 'GET', mode: 'cors', credentials: 'omit' });
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      lastData = data;
      render(data);
    } catch {
      render(lastData);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => void syncCounter(true), { once: true });
  } else {
    void syncCounter(true);
  }
  document.addEventListener('pjax:complete', () => void syncCounter(true));
})();
