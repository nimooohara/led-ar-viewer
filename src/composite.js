import { applyHomography, invert3x3 } from './homography.js';
import { CONFIG } from './config.js';
import { drawSampleImage } from './sampleImage.js';

/**
 * LEDを写真に重ねる。
 *  ctx      : 描き込み先（写真が既に描かれている canvas の 2D コンテキスト）
 *  hWall2Img: 壁(mm)→写真(px) の変換
 *  led      : { x0, y0, w, h }  壁座標(mm)。x0,y0 は左下
 *  scale    : 写真(px)→ctxの座標 の倍率（プレビューは縮小、書き出しは1）
 *  mode     : 'fill' | 'frame'
 */
export function drawLed(ctx, hWall2Img, led, scale, mode, model) {
  const { x0, y0, w, h } = led;
  const corners = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]]
    .map((p) => applyHomography(hWall2Img, p));
  if (corners.some((p) => !p)) return null;
  const pts = corners.map(([x, y]) => [x * scale, y * scale]);

  if (mode === 'fill') {
    fillWarped(ctx, hWall2Img, led, scale, model);
  }
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = mode === 'fill' ? 'rgba(255,255,255,0.9)' : '#ff3b30';
  ctx.lineWidth = Math.max(2, 3 * Math.max(scale, 0.5) * (mode === 'fill' ? 0.6 : 1.2));
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
  return pts;
}

let texCache = { key: '', data: null };

function textureFor(model) {
  const key = model.id;
  if (texCache.key !== key) {
    const c = drawSampleImage(model);
    const g = c.getContext('2d');
    texCache = { key, data: g.getImageData(0, 0, c.width, c.height) };
  }
  return texCache.data;
}

/** 四角形の内側を、壁座標→テクスチャで逆引きして塗る（遠近をそのまま反映）。 */
function fillWarped(ctx, hWall2Img, led, scale, model) {
  const inv = invert3x3(hWall2Img);
  if (!inv) return;
  const tex = textureFor(model);
  const corners = [[led.x0, led.y0], [led.x0 + led.w, led.y0], [led.x0 + led.w, led.y0 + led.h], [led.x0, led.y0 + led.h]]
    .map((p) => applyHomography(hWall2Img, p).map((v) => v * scale));
  const minX = Math.max(0, Math.floor(Math.min(...corners.map((p) => p[0]))));
  const maxX = Math.min(ctx.canvas.width, Math.ceil(Math.max(...corners.map((p) => p[0]))));
  const minY = Math.max(0, Math.floor(Math.min(...corners.map((p) => p[1]))));
  const maxY = Math.min(ctx.canvas.height, Math.ceil(Math.max(...corners.map((p) => p[1]))));
  const bw = maxX - minX;
  const bh = maxY - minY;
  if (bw <= 0 || bh <= 0) return;

  const img = ctx.getImageData(minX, minY, bw, bh);
  const d = img.data;
  const t = tex.data;
  const tw = tex.width;
  const th = tex.height;
  const alpha = CONFIG.view.ledFillAlpha;
  const [i0, i1, i2, i3, i4, i5, i6, i7, i8] = inv;
  for (let py = 0; py < bh; py++) {
    const y = (py + minY + 0.5) / scale;
    for (let px = 0; px < bw; px++) {
      const x = (px + minX + 0.5) / scale;
      const wgt = i6 * x + i7 * y + i8;
      const wx = (i0 * x + i1 * y + i2) / wgt;
      const wy = (i3 * x + i4 * y + i5) / wgt;
      const u = (wx - led.x0) / led.w;
      const v = 1 - (wy - led.y0) / led.h; // 壁は上向きが正、画像は下向きが正
      if (u < 0 || u >= 1 || v < 0 || v >= 1) continue;
      const tx = Math.min(tw - 1, (u * tw) | 0);
      const ty = Math.min(th - 1, (v * th) | 0);
      const ti = (ty * tw + tx) * 4;
      const di = (py * bw + px) * 4;
      d[di] = d[di] * (1 - alpha) + t[ti] * alpha;
      d[di + 1] = d[di + 1] * (1 - alpha) + t[ti + 1] * alpha;
      d[di + 2] = d[di + 2] * (1 - alpha) + t[ti + 2] * alpha;
    }
  }
  ctx.putImageData(img, minX, minY);
}
