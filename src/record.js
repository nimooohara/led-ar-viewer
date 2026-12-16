import { CONFIG } from './config.js';
import { drawLed } from './composite.js';
import { fmt } from './sampleImage.js';
import { layoutFor, renderTitled, rowCountFor, todayText } from './titleblock.js';

function pad2(n) { return String(n).padStart(2, '0'); }

/** 写真部分のサイズを決める。元の解像度を保ち、iOSのcanvas上限を超えるときだけ縮小する（N-10）。 */
export function fitPhotoSize(srcW, srcH, rows = 5) {
  let s = 1;
  for (let i = 0; i < 20; i++) {
    const w = Math.round(srcW * s);
    const h = Math.round(srcH * s);
    const L = layoutFor(w, h, rows);
    if (w * (h + L.top + L.bottom) <= CONFIG.record.maxCanvasPixels) {
      return { w, h, scale: s };
    }
    s *= 0.95;
  }
  return { w: Math.round(srcW * s), h: Math.round(srcH * s), scale: s };
}

export function infoFor(model, installHeightMm, heightText, clearance = null, flags = []) {
  return {
    modelName: model.name,
    sizeText: `外形 W${fmt(model.widthMm)} × H${fmt(model.heightMm)} mm`,
    heightText: heightText ?? `${fmt(installHeightMm)} mm（床から外形下端）`,
    clearance,
    flags,
  };
}

/**
 * 表題欄つきの記録写真を作る。
 *   overlay が null のときは、LEDを描かない（方式A：Quick Lookで撮った写真）。
 *   overlay = { hWall2Img, led, mode }
 */
export function renderRecordCanvas({ source, overlay, model, installHeightMm, heightText, clearance = null, flags = [] }) {
  const info = infoFor(model, installHeightMm, heightText, clearance, flags);
  const { w, h, scale } = fitPhotoSize(source.width, source.height, rowCountFor(info));
  return renderTitled({
    photoW: w,
    photoH: h,
    info,
    drawPhoto: (g, offsetY) => {
      // LEDは写真だけのcanvasに描いてから帯の間に置く（はみ出しと座標のずれを防ぐ）
      const pc = document.createElement('canvas');
      pc.width = w;
      pc.height = h;
      const pg = pc.getContext('2d');
      pg.drawImage(source, 0, 0, w, h);
      if (overlay) drawLed(pg, overlay.hWall2Img, overlay.led, scale, overlay.mode, model);
      g.drawImage(pc, 0, offsetY);
    },
  });
}

export function canvasToJpegBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEGへの変換に失敗しました'))), 'image/jpeg', CONFIG.record.jpegQuality);
  });
}

export function recordFileName(model, now = new Date(), tag = '') {
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  return `${CONFIG.record.fileNamePrefix}${tag}_${model.code}_${stamp}.jpg`;
}

export { todayText };

/** 共有シート（使えなければダウンロード）。ボタンのタップの中で呼ぶこと。 */
export async function shareFile(blob, fileName) {
  const file = new File([blob], fileName, { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
    }
  }
  downloadFile(blob, fileName);
  return 'downloaded';
}

export function downloadFile(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}


/** 複数のファイルを共有シートで一度に渡す。使えなければ順にダウンロード。 */
export async function shareFiles(items) {
  const files = items.map((it) => new File([it.blob], it.name, { type: 'image/jpeg' }));
  if (navigator.canShare && navigator.canShare({ files })) {
    try {
      await navigator.share({ files, title: files.length > 1 ? `${files.length}枚` : files[0].name });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
    }
  }
  items.forEach((it, i) => setTimeout(() => downloadFile(it.blob, it.name), i * 400));
  return 'downloaded';
}

/**
 * 記録写真のプレビュー部品（方式A・B共通）。1枚でも複数枚でも使える。
 *   show(canvas, name, srcW)  : 1枚だけ表示（それまでの分は消す）
 *   add(canvas, name, srcW)   : 1枚追加（複数枚をまとめて作るとき）
 */
export function mountRecordPreview(container, onMessage) {
  container.innerHTML = `
    <div class="preview hidden">
      <div data-list></div>
      <div class="row">
        <button class="btn primary" data-a="share">共有・保存</button>
        <button class="btn" data-a="dl">ダウンロード</button>
      </div>
    </div>`;
  const box = container.querySelector('.preview');
  const list = box.querySelector('[data-list]');
  let items = []; // { blob, name, url }

  const clear = () => {
    items.forEach((it) => URL.revokeObjectURL(it.url));
    items = [];
    list.innerHTML = '';
  };
  const refreshButtons = () => {
    box.querySelector('[data-a=share]').textContent = items.length > 1 ? `${items.length}枚を共有・保存` : '共有・保存';
    box.querySelector('[data-a=dl]').textContent = items.length > 1 ? `${items.length}枚をダウンロード` : 'ダウンロード';
  };
  box.querySelector('[data-a=share]').addEventListener('click', async () => {
    if (!items.length) return;
    const r = await shareFiles(items);
    if (r === 'downloaded') onMessage?.('共有シートが使えないため、ダウンロードしました。');
  });
  box.querySelector('[data-a=dl]').addEventListener('click', () => {
    items.forEach((it, i) => setTimeout(() => downloadFile(it.blob, it.name), i * 400));
  });

  async function add(canvas, name, srcW) {
    const blob = await canvasToJpegBlob(canvas);
    const url = URL.createObjectURL(blob);
    items.push({ blob, name, url });
    const shrunk = canvas.width !== srcW;
    const el = document.createElement('div');
    el.innerHTML = `<img alt="記録写真のプレビュー" /><p class="sub"></p>`;
    el.querySelector('img').src = url;
    el.querySelector('p').textContent = `${name}（${canvas.width}×${canvas.height}px、${(blob.size / 1048576).toFixed(1)}MB）${shrunk ? '※端末の上限のため元の写真より縮小しています' : '／元の写真の解像度のまま'}`;
    el.style.marginBottom = '10px';
    list.appendChild(el);
    box.classList.remove('hidden');
    refreshButtons();
  }
  return {
    async show(canvas, name, srcW) {
      clear();
      await add(canvas, name, srcW);
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    add,
    clear,
    dispose: clear,
  };
}
