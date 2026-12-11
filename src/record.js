import { CONFIG } from './config.js';
import { drawLed } from './composite.js';
import { fmt } from './sampleImage.js';

const FONT = "'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif";

export function pad2(n) { return String(n).padStart(2, '0'); }

export function formatDateTime(d) {
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/**
 * 記録写真（写真＋LED＋記録欄の帯）を1枚のcanvasに描く。
 * 写真の解像度は保つが、iOSのcanvas上限を超える場合だけ縮小する（N-10）。
 */
export function renderRecordCanvas({ source, hWall2Img, led, mode, model, installHeightMm, siteName, author, dataUpdated = '', now = new Date() }) {
  const srcW = source.width;
  const srcH = source.height;
  const bandRatio = CONFIG.record.bandRatio;
  const total = srcW * (srcH + srcW * bandRatio);
  const s = Math.min(1, Math.sqrt(CONFIG.record.maxCanvasPixels / total));
  const W = Math.round(srcW * s);
  const H = Math.round(srcH * s);
  const bandH = Math.round(W * bandRatio);

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H + bandH;
  const g = c.getContext('2d');
  g.drawImage(source, 0, 0, W, H);
  drawLed(g, hWall2Img, led, s, mode, model);

  // 記録欄（工事写真の黒板のような帯）
  g.fillStyle = '#12351f';
  g.fillRect(0, H, W, bandH);
  g.strokeStyle = '#d8c9a3';
  g.lineWidth = Math.max(2, bandH * 0.025);
  g.strokeRect(g.lineWidth / 2, H + g.lineWidth / 2, W - g.lineWidth, bandH - g.lineWidth);

  const fs = bandH / 7.2;
  g.font = `bold ${fs}px ${FONT}`;
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  const left = [
    `${model.name}`,
    `外形 W${fmt(model.widthMm)} × H${fmt(model.heightMm)} mm`,
    `設置高さ ${fmt(installHeightMm)} mm（床から下端）`,
    `現場：${siteName || '—'}`,
  ];
  const right = [
    `記録日時 ${formatDateTime(now)}`,
    `撮影者：${author || '—'}`,
    `寸法データ更新 ${dataUpdated}`,
    '',
  ];
  const x1 = bandH * 0.22;
  const x2 = W * 0.56;
  const y0 = H + bandH * 0.15;
  const lh = (bandH * 0.62) / 3;
  left.forEach((t, i) => g.fillText(t, x1, y0 + lh * i + fs / 2, W * 0.52 - x1));
  right.forEach((t, i) => t && g.fillText(t, x2, y0 + lh * i + fs / 2, W - x2 - x1));
  g.font = `${fs * 0.9}px ${FONT}`;
  g.fillStyle = '#ffd166';
  g.fillText(CONFIG.record.notice, x1, H + bandH - bandH * 0.12, W - x1 * 2);
  return c;
}

export function canvasToJpegBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('JPEGへの変換に失敗しました'))), 'image/jpeg', CONFIG.record.jpegQuality);
  });
}

export function recordFileName(model, now = new Date()) {
  const stamp = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}_${pad2(now.getHours())}${pad2(now.getMinutes())}`;
  return `${CONFIG.record.fileNamePrefix}_${model.code}_${stamp}.jpg`;
}

/** 共有シート（使えなければダウンロード）。ボタンのタップの中で呼ぶこと。 */
export async function shareFile(blob, fileName) {
  const file = new File([blob], fileName, { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'cancelled';
      // それ以外（権限切れなど）はダウンロードに切り替える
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
