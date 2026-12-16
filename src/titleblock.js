// 表題欄（方式A・B共通）。入力欄の状態は1つだけ持ち、方式を切り替えても残る（F-43'）。
// 担当・販売店名は端末のブラウザ（localStorage）に覚える。保存できない環境でも動く。外へは送らない。

import { CONFIG } from './config.js';

const STORE_KEY = 'led-ar-viewer:titleblock:v1';
const REMEMBER = ['dealer', 'person'];
const FONT = "'Hiragino Sans','Yu Gothic UI','Meiryo',sans-serif";

function pad2(n) { return String(n).padStart(2, '0'); }
export function todayText(d = new Date()) {
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

function readStore() {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
function writeStore(values) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(values));
  } catch {
    /* 保存できなくても動く */
  }
}

const saved = readStore();
export const titleState = {
  project: '',
  dealer: typeof saved.dealer === 'string' ? saved.dealer : '',
  person: typeof saved.person === 'string' ? saved.person : '',
  date: todayText(),
  note: '',
};

/** 入力欄を container に作る。値は titleState に反映される。 */
export function mountTitleForm(container) {
  container.innerHTML = `
    <div class="card">
      <h2>表題欄（写真の上下に入ります）</h2>
      <div class="row"><input type="text" data-k="project" placeholder="案件名" autocomplete="off" /></div>
      <div class="row"><input type="text" data-k="dealer" placeholder="販売店名" autocomplete="off" /></div>
      <div class="row"><input type="text" data-k="person" placeholder="担当" autocomplete="off" /></div>
      <div class="row"><input type="text" data-k="date" placeholder="日付（例 2026/12/14）" autocomplete="off" /></div>
      <div class="row"><input type="text" data-k="note" placeholder="備考（任意）" autocomplete="off" /></div>
      <p class="sub">担当・販売店名はこの端末のブラウザに覚えます（外へは送りません）。</p>
    </div>`;
  container.querySelectorAll('input[data-k]').forEach((el) => {
    const k = el.dataset.k;
    el.value = titleState[k] ?? '';
    el.addEventListener('input', () => {
      titleState[k] = el.value;
      if (REMEMBER.includes(k)) {
        writeStore({ dealer: titleState.dealer, person: titleState.person });
      }
    });
  });
}

/** 文字の高さの最小値（写真の短辺の割合）。縮小して見ても読める大きさ。 */
export const MIN_TEXT_RATIO = 0.025;

/** 写真の大きさから、帯の高さを決める（描かずに寸法だけ必要なとき用）。 */
export function layoutFor(photoW, photoH, rows = 5) {
  const short = Math.min(photoW, photoH);
  const fs = Math.max(short * MIN_TEXT_RATIO, 14);
  const pad = fs * 0.5;
  const topFs = fs * 1.25;
  const top = Math.round(pad + topFs * 1.25 + fs * 1.2 + pad);
  const rowH = fs * 1.6;
  const bottom = Math.round(rowH * rows);
  return { fs, topFs, pad, rowH, top, bottom };
}

/**
 * 写真（drawPhoto で描く）の上下に帯を付けた1枚のcanvasを作る。
 *   photoW/photoH : 写真部分の大きさ（出力のpx）
 *   drawPhoto(ctx, offsetY) : 写真とLEDを描く（offsetY は上の帯の高さ）
 *   info : { modelName, sizeText, heightText }
 */
export function rowCountFor(info) {
  return 5 + (info.clearance ? 1 : 0);
}

export function renderTitled({ photoW, photoH, drawPhoto, info, fields = titleState }) {
  const L = layoutFor(photoW, photoH, rowCountFor(info));
  const c = document.createElement('canvas');
  c.width = photoW;
  c.height = L.top + photoH + L.bottom;
  const g = c.getContext('2d');

  // --- 上の帯 ---
  g.fillStyle = '#12351f';
  g.fillRect(0, 0, photoW, L.top);
  g.fillStyle = '#fff';
  g.textBaseline = 'middle';
  g.font = `bold ${L.topFs}px ${FONT}`;
  g.fillText(CONFIG.titleblock.heading, L.pad * 1.5, L.pad + (L.topFs * 1.25) / 2, photoW - L.pad * 3);
  g.font = `${L.fs}px ${FONT}`;
  g.fillStyle = '#e8f0e8';
  g.fillText(`${info.modelName}　${info.sizeText}`, L.pad * 1.5, L.pad + L.topFs * 1.25 + (L.fs * 1.2) / 2, photoW - L.pad * 3);

  // --- 写真 ---
  drawPhoto(g, L.top);

  // --- 下の表 ---
  const y0 = L.top + photoH;
  g.fillStyle = '#fff';
  g.fillRect(0, y0, photoW, L.bottom);
  g.strokeStyle = '#222';
  g.lineWidth = Math.max(2, L.fs * 0.06);
  g.strokeRect(g.lineWidth / 2, y0 + g.lineWidth / 2, photoW - g.lineWidth, L.bottom - g.lineWidth);

  const v = (s) => (s && String(s).trim()) || '—';
  const half = photoW / 2;
  const noteCell = [fields.note, ...(info.flags ?? [])].filter((s) => s && String(s).trim()).join('　／　');
  const rows = [
    [['案件名', v(fields.project)], ['販売店名', v(fields.dealer)]],
    [['担当', v(fields.person)], ['日付', v(fields.date)]],
    [['機種・外形寸法', `${info.modelName}　${info.sizeText}`]],
    [['設置高さ', info.heightText], ['備考', v(noteCell)]],
    ...(info.clearance ? [[['余白（実測）', info.clearance]]] : []),
    [['注記', CONFIG.titleblock.notice]],
  ];
  g.font = `${L.fs}px ${FONT}`;
  rows.forEach((cells, r) => {
    const top = y0 + r * L.rowH;
    const cy = top + L.rowH / 2;
    if (r > 0) line(g, 0, top, photoW, top);
    const cw = photoW / cells.length;
    cells.forEach(([label, value], i) => {
      const x = i * cw;
      if (i > 0) line(g, x, top, x, top + L.rowH);
      const labelW = Math.min(L.fs * 8.5, cw * 0.36);
      g.fillStyle = '#eef1ee';
      g.fillRect(x + g.lineWidth, top + g.lineWidth / 2, labelW, L.rowH - g.lineWidth);
      g.fillStyle = '#222';
      g.font = `bold ${L.fs}px ${FONT}`;
      g.fillText(label, x + L.pad, cy, labelW - L.pad * 1.5);
      g.font = `${L.fs}px ${FONT}`;
      g.fillText(value, x + labelW + L.pad, cy, cw - labelW - L.pad * 2);
    });
  });
  void half;
  return c;
}

function line(g, x1, y1, x2, y2) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}
