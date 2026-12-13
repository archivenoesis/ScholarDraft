// A plain HTTP server cannot transform TSX. Stay on the same origin so
// saved papers are available when switching between the preview URLs.
const target = new URL('./dist/index.html', location.href);
target.search = location.search;
target.hash = location.hash;
if (location.pathname.endsWith('/pages.html')) target.searchParams.set('view', 'overview');

async function openPreview() {
  try {
    const response = await fetch(target, { cache: 'no-store' });
    // Some preview servers return the source index.html for missing files.
    const html = await response.text();
    if (response.ok && !html.includes('scripts/live-preview.js')) {
      location.replace(target);
      return;
    }
  } catch {
    // The preview pane may not have access to the output directory.
  }
  document.getElementById('root').innerHTML = `
    <main style="max-width:36rem;margin:12vh auto;padding:2rem;font:16px/1.6 system-ui;color:#172554">
      <h1>Preview ScholarDraft</h1>
      <p>Run <code>npm install</code> and <code>npm run build</code> in the project folder,
      then reload this page.</p>
      <p>For live edits, run <code>npm run dev</code> and open the URL Vite prints.</p>
    </main>`;
}

openPreview();
