// 余白の数値チェック（v4 D6）。AR・写真の誤差とは関係なく、実測した値だけで計算する。
import { CONFIG } from './config.js';
import { fmt } from './sampleImage.js';

/** 入力の状態（方式A・Bで共通。切り替えても残る） */
export const clearanceState = { ceilingMm: '', wallWidthMm: '' };

const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * 余白を計算する（実測値から）。
 *  ceilingMm   : 実測した天井高
 *  wallWidthMm : LEDを置ける壁の幅（実測。LEDが真ん中の場合の左右の余白を出す）
 *  installHeightMm : 設置高さ（床から外形の下端）。null なら上の余白は出さない（壁掛け等）
 *  warnMm      : これより小さい余白は警告
 */
export function computeClearance({ ceilingMm, wallWidthMm, installHeightMm, model, warnMm = CONFIG.clearance.warnMm }) {
  const out = { top: null, side: null, warnings: [] };
  const ceil = num(ceilingMm);
  const wall = num(wallWidthMm);
  if (ceil !== null) {
    if (installHeightMm === null || installHeightMm === undefined) {
      out.warnings.push({ code: 'noHeight', level: 'info', text: '壁掛けは設置高さを数値で決められないため、上の余白は計算できません（スタンド置き、または設置高さを入れたときに計算します）。' });
    } else {
      out.top = ceil - installHeightMm - model.heightMm;
      if (out.top < 0) out.warnings.push({ code: 'topOver', level: 'error', text: `天井を${fmt(Math.round(-out.top))}mm超えています。置けません。` });
      else if (out.top < warnMm) out.warnings.push({ code: 'topTight', level: 'warn', text: `上の余白が${fmt(Math.round(out.top))}mmしかありません（${warnMm}mm未満）。メジャーで実測して確かめてください。` });
    }
  }
  if (wall !== null) {
    out.side = (wall - model.widthMm) / 2;
    if (out.side < 0) out.warnings.push({ code: 'sideOver', level: 'error', text: `壁の幅を${fmt(Math.round(-out.side * 2))}mm超えています。置けません。` });
    else if (out.side < warnMm) out.warnings.push({ code: 'sideTight', level: 'warn', text: `左右の余白が各${fmt(Math.round(out.side))}mmしかありません（${warnMm}mm未満）。` });
  }
  return out;
}

/** 表題欄に入れる文章（実測値から計算したことを明記）。余白を出せないときは null */
export function clearanceText(c) {
  const parts = [];
  if (c.top !== null) parts.push(`天井まで残り${fmt(Math.round(c.top))}mm（実測値から計算）`);
  if (c.side !== null) parts.push(`左右各${fmt(Math.round(c.side))}mm（壁の中央に置いた場合）`);
  return parts.length ? parts.join('　') : null;
}

/**
 * 入力欄と結果を container に作る。
 *   getParams() → { installHeightMm（数値 or null）, model }
 */
export function mountClearance(container, getParams) {
  container.innerHTML = `
    <div class="card">
      <h2>余白チェック（実測した値から計算）</h2>
      <p class="sub">置けるかどうかぎりぎりのときは、AR・写真ではなく、メジャーかレーザー距離計で測った値で判定します。</p>
      <div class="row">
        <label>天井高 mm（実測）<input type="number" inputmode="numeric" data-k="ceilingMm" step="10" /></label>
        <label>壁の幅 mm（実測・任意）<input type="number" inputmode="numeric" data-k="wallWidthMm" step="10" /></label>
      </div>
      <div class="specs" data-r></div>
    </div>`;
  const box = container.querySelector('[data-r]');
  const refresh = () => {
    const p = getParams();
    const c = computeClearance({ ...clearanceState, ...p });
    const lines = [];
    if (c.top !== null) lines.push(`上の余白：<b>${fmt(Math.round(c.top))} mm</b>（天井高 ${fmt(Number(clearanceState.ceilingMm))} − 設置高さ ${fmt(p.installHeightMm)} − 外形の高さ ${fmt(p.model.heightMm)}）`);
    if (c.side !== null) lines.push(`左右の余白：各 <b>${fmt(Math.round(c.side))} mm</b>（壁の幅 ${fmt(Number(clearanceState.wallWidthMm))} − 外形の幅 ${fmt(p.model.widthMm)}、を2で割る。LEDが壁の真ん中の場合）`);
    for (const w of c.warnings) {
      const color = w.level === 'error' ? '#c62828' : w.level === 'warn' ? '#b25b00' : '#5d6470';
      lines.push(`<span style="color:${color};font-weight:${w.level === 'info' ? 400 : 700}">${w.level === 'info' ? '' : '⚠ '}${w.text}</span>`);
    }
    if (!lines.length) lines.push('<span class="sub">天井高を入れると、上の余白を出します。</span>');
    box.innerHTML = lines.join('<br>');
    return c;
  };
  container.querySelectorAll('input[data-k]').forEach((el) => {
    el.value = clearanceState[el.dataset.k];
    el.addEventListener('input', () => { clearanceState[el.dataset.k] = el.value; refresh(); });
  });
  refresh();
  return { refresh, compute: () => computeClearance({ ...clearanceState, ...getParams() }) };
}
