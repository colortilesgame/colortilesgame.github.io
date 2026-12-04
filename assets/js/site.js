const button = document.getElementById('theme-toggle');
if (button) {
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : media.matches);
  const sync = () => button.setAttribute('aria-pressed', String(isDark()));
  button.addEventListener('click', () => {
    root.dataset.theme = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('tn:theme', root.dataset.theme); } catch { /* storage blocked */ }
    sync();
  });
  media.addEventListener('change', sync);
  sync();
  button.hidden = false;
}

// Offline play (rencana 6.6): register the service worker after load and idle time, so it never competes with
// the first paint or the first tap. Then hand it the files this page used so the game opens offline next time.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const later = window.requestIdleCallback ? (fn) => requestIdleCallback(fn, { timeout: 4000 }) : (fn) => setTimeout(fn, 2000);
  addEventListener('load', () => later(async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      const worker = (await navigator.serviceWorker.ready).active || registration.active;
      const urls = [...document.querySelectorAll('script[src], [data-precache]')]
        .map((node) => node.getAttribute('src') || node.getAttribute('data-precache'))
        .filter(Boolean);
      if (worker && urls.length) worker.postMessage({ type: 'precache', urls });
    } catch { /* no offline mode in this browser; the site works as before */ }
  }));
}
