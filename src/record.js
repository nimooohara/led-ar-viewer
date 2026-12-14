import { CONFIG } from './config.js';
import { drawLed } from './composite.js';
import { fmt } from './sampleImage.js';
import { layoutFor, renderTitled, todayText } from './titleblock.js';

function pad2(n) { return String(n).padStart(2, '0'); }

/** 写真部分のサイズを決める。元の解像度を保ち、iOSのcanvas上限を超えるときだけ縮小する（N-10）。 */
export function fitPhotoSize(srcW, srcH) {
  let s = 1;
  for (let i = 0; i < 20; i++) {
    const w = Math.round(srcW * s);
    const h = Math.round(srcH * s);
    const L = layoutFor(w, h);
    if (w * (h + L.top + L.bottom) <= CONFIG.record.maxCanvasPixels) {
      return { w, h, scale: s };
    }
    s *= 0.95;
  }
  return { w: Math.round(srcW * s), h: Math.round(srcH * s), scale: s };
}

export function infoFor(model, installHeightMm, heightText) {
  return {
    modelName: model.name,
    sizeText: `外形 W${fmt(model.widthMm)} × H${fmt(model.heightMm)} mm`,
    heightText: heightText ?? `${fmt(installHeightMm)} mm（床から外形下端）`,
  };
}

/**
 * 表題欄つきの記録写真を作る。
 *   overlay が null のときは、LEDを描かない（方式A：Quick Lookで撮った写真）。
 *   overlay = { hWall2Img, led, mode }
 */
export function renderRecordCanvas({ source, overlay, model, installHeightMm, heightText }) {
  const { w, h, scale } = fitPhotoSize(source.width, source.height);
  return renderTitled({
    photoW: w,
    photoH: h,
    info: infoFor(model, installHeightMm, heightText),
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

/**
 * 記録写真のプレビュー部品（方式A・B共通）。container に作り、make(canvasPromiseFn) で生成する。
 */
export function mountRecordPreview(container, onMessage) {
  container.innerHTML = `
    <div class="preview hidden">
      <img alt="記録写真のプレビュー" />
      <p class="sub"></p>
      <div class="row">
        <button class="btn primary" data-a="share">共有・保存</button>
        <button class="btn" data-a="dl">ダウンロード</button>
      </div>
    </div>`;
  const box = container.querySelector('.preview');
  const img = box.querySelector('img');
  const info = box.querySelector('.sub');
  let blob = null;
  let name = '';
  let url = null;
  box.querySelector('[data-a=share]').addEventListener('click', async () => {
    if (!blob) return;
    const r = await shareFile(blob, name);
    if (r === 'downloaded') onMessage?.('共有シートが使えないため、ダウンロードしました。');
  });
  box.querySelector('[data-a=dl]').addEventListener('click', () => blob && downloadFile(blob, name));
  return {
    async show(canvas, fileName, srcW) {
      blob = await canvasToJpegBlob(canvas);
      name = fileName;
      if (url) URL.revokeObjectURL(url);
      url = URL.createObjectURL(blob);
      img.src = url;
      const shrunk = canvas.width !== srcW;
      info.textContent = `${name}（${canvas.width}×${canvas.height}px、${(blob.size / 1048576).toFixed(1)}MB）${shrunk ? '※端末の上限のため元の写真より縮小しています' : '／元の写真の解像度のまま'}`;
      box.classList.remove('hidden');
      box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    dispose() { if (url) URL.revokeObjectURL(url); },
  };
}
