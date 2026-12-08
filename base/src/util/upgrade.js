function parseEntry(html) {
  return new DOMParser().parseFromString(html, 'text/html');
}

function webVersion(doc) {
  return doc.querySelector('meta[name="x-web-version-hash"]')?.getAttribute('content');
}

export async function getRouterWebEntry(http, options) {
  const response = await http.getHomePage(options);
  if (typeof response.data !== 'string') throw new Error('RouterWeb entry unavailable');
  const entry = parseEntry(response.data);
  if (!webVersion(entry) && !entry.querySelector('#web')) {
    throw new Error('RouterWeb entry unavailable');
  }
  return response.data;
}

export function reloadRouterWeb(indexHtml, force = false) {
  const oldHash = webVersion(document);
  const newHash = indexHtml && webVersion(parseEntry(indexHtml));
  if (force || (newHash && newHash !== oldHash)) {
    window.location.replace(`/web/dashboard?web-reconnect=${Date.now()}`);
    return true;
  }
  return false;
}

export default function upgradeHelper(indexHtml, upgrade, component) {
  const oldHash = webVersion(document);
  if (!oldHash || webVersion(parseEntry(indexHtml)) !== oldHash) {
    window.location.pathname = '/web/dashboard';
  }
  if (upgrade && component) component.close();
}
