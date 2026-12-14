import { CONFIG } from './config.js';

const FONT = "'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif";

/** 板の表示面に貼る仮の見本画像（検証用）。
 *  500mmごとの格子を描くので、実測のときに寸法の目安にもなる。 */
export function drawSampleImage(model) {
  const { width: W, height: H } = CONFIG.sampleImage;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, '#0b3d91');
  grad.addColorStop(1, '#1ba39c');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  const pxPerMm = W / model.widthMm;
  const step = 500 * pxPerMm;
  g.strokeStyle = 'rgba(255,255,255,0.45)';
  g.lineWidth = 2;
  g.font = `bold ${Math.round(H * 0.022)}px ${FONT}`;
  g.fillStyle = 'rgba(255,255,255,0.8)';
  for (let x = 0, i = 0; x <= W + 1; x += step, i++) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    if (i > 0) g.fillText(`${i * 500}`, x + 6, H - 10);
  }
  for (let y = H, i = 0; y >= -1; y -= step, i++) {
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    if (i > 0) g.fillText(`${i * 500}`, 8, y - 6);
  }

  // 外周の枠
  g.strokeStyle = '#fff';
  g.lineWidth = 8;
  g.strokeRect(4, 4, W - 8, H - 8);

  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = `bold ${Math.round(H * 0.12)}px ${FONT}`;
  g.fillText('LED 見本画像（仮）', W / 2, H * 0.45);
  g.font = `${Math.round(H * 0.06)}px ${FONT}`;
  g.fillText(model.name, W / 2, H * 0.58);
  g.fillText(`W ${fmt(model.widthMm)} × H ${fmt(model.heightMm)} mm`, W / 2, H * 0.68);
  g.font = `${Math.round(H * 0.03)}px ${FONT}`;
  g.fillText('格子は500mm間隔（左下が基準）', W / 2, H * 0.78);
  g.textAlign = 'start';
  return c;
}

export function fmt(n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}
