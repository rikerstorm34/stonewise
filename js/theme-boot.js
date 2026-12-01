// Sets light or dark mode before the page is first drawn (avoids a flash). Loaded as a plain
// script, so the page needs no inline code (see the Content-Security-Policy in index.html).
try {
  var t = localStorage.getItem('gts.theme');
  t = t ? JSON.parse(t) : (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light';
} catch (e) { /* storage blocked: keep the default */ }
