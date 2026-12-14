// USDZ を「ページの中で作ったデータのURL（blob:）」ではなく、本物のHTTPS URLで渡すための部品。
// 理由：Quick Lookの拡大縮小を止める指定（URL末尾の #allowsContentScaling=0）が、blob: のURLでは
// 届いていない疑いがあるため（推測。実機で確認する）。

const CACHE = 'led-usdz-v1';

export function usdzHostSupported() {
  return 'serviceWorker' in navigator && typeof caches !== 'undefined' && window.isSecureContext;
}

export async function registerUsdzHost() {
  if (!usdzHostSupported()) return false;
  try {
    await navigator.serviceWorker.register(new URL('sw.js', document.baseURI).href);
    await navigator.serviceWorker.ready;
    return true;
  } catch {
    return false;
  }
}

/** USDZ を Cache に入れ、配信URLを返す。古いものは消す。 */
export async function hostUsdz(blob, name) {
  const cache = await caches.open(CACHE);
  for (const k of await cache.keys()) await cache.delete(k);
  const url = new URL(`__usdz/${name}`, document.baseURI).href;
  await cache.put(url, new Response(blob, { headers: { 'Content-Type': 'model/vnd.usdz+zip' } }));
  return url;
}
