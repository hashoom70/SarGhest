// Optional bank logos. The app ships none: a bank's badge shows its logo only when a file for it
// has been put in www/banks/ (named after the bank's id; see docs/bank-logos.md). Otherwise the
// badge keeps the bank's initial. Everything is read from the app's own files, offline.

const EXTENSIONS = ['svg', 'png', 'webp', 'jpg'];
const found = new Map(); // bank id -> Promise of the file's URL, or null

const canLoad = url => new Promise(done => {
  const img = new Image();
  img.onload = () => done(true);
  img.onerror = () => done(false);
  img.src = url;
});

function logoOf(id) {
  if (!found.has(id)) {
    found.set(id, (async () => {
      for (const ext of EXTENSIONS) {
        const url = `banks/${id}.${ext}`;
        if (await canLoad(url)) return url;
      }
      return null;
    })());
  }
  return found.get(id);
}

async function hydrate() {
  const badges = [...document.querySelectorAll('.bk[data-bank]:not([data-logo])')];
  for (const el of badges) el.dataset.logo = '0';
  await Promise.all(badges.map(async el => {
    const url = await logoOf(el.dataset.bank);
    if (!url || !el.isConnected) return;
    el.dataset.logo = '1';
    el.classList.add('logo');
    el.replaceChildren(Object.assign(new Image(), { src: url, alt: '' }));
  }));
}

export function initLogos() {
  hydrate();
  new MutationObserver(hydrate).observe(document.body, { childList: true, subtree: true });
}
