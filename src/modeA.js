import '@google/model-viewer';
import modelsData from '../data/models.json';
import { CONFIG } from './config.js';
import { buildPanel, exportGlb } from './panel3d.js';
import { fmt } from './sampleImage.js';

/** 方式A：model-viewer ＋ AR Quick Look */
export function mountModeA(root) {
  const state = {
    modelId: CONFIG.defaultModelId,
    placement: 'stand',
    installHeightMm: CONFIG.defaultInstallHeightMm,
    blackboard: false,
  };
  let currentUrl = null;
  let seq = 0;

  root.innerHTML = `
    <div class="card">
      <h2>方式A：AR Quick Look（iPhoneのカメラ越しに原寸）</h2>
      <div class="row"><label>機種
        <select id="a-model">${modelsData.models
          .map((m) => `<option value="${m.id}">${m.name}</option>`)
          .join('')}</select></label></div>
      <div class="row">
        <div class="seg" id="a-place">
          <button data-v="stand" class="on">A1 スタンド置き</button>
          <button data-v="wall">A2 壁掛け</button>
        </div>
      </div>
      <div class="row" id="a-height-row">
        <label>設置高さ（床から外形の下端、mm・仮）
          <input type="number" id="a-height" inputmode="numeric" min="0" step="10" value="${state.installHeightMm}" /></label>
      </div>
      <div class="row"><label><input type="checkbox" id="a-board" /> A5 黒板の板を横に置く（任意）</label></div>
      <div class="specs" id="a-specs"></div>
      <p class="warn" id="a-warn"></p>
    </div>
    <div style="position:relative">
      <model-viewer id="a-viewer" camera-controls touch-action="pan-y" shadow-intensity="1"
        ar ar-modes="webxr scene-viewer quick-look" ar-scale="fixed" ar-placement="floor"
        alt="LED表示面の検証用モデル（原寸）">
        <button slot="ar-button" class="btn primary arbtn">ARで見る</button>
      </model-viewer>
    </div>
    <p class="sub" id="a-ar-state"></p>
    <div class="card sub">
      <b>見方</b>：「ARで見る」を押すと、iPhoneでは Apple 標準の Quick Look が開きます（HTTPS で公開したページでのみ動きます）。
      スタンド置きは、床を映して置いてから壁際まで動かします。壁掛けは壁に向けてタップします。
      <br />A3 見本画像は板に貼ってあります（500mmごとの格子）。A4 動画・A6 Android は Phase 0 では作っていません（検証結果.md に記録）。
    </div>`;

  const viewer = root.querySelector('#a-viewer');
  const specs = root.querySelector('#a-specs');
  const warn = root.querySelector('#a-warn');
  const heightRow = root.querySelector('#a-height-row');

  const model = () => modelsData.models.find((m) => m.id === state.modelId);

  function renderSpecs() {
    const m = model();
    const top = state.installHeightMm + m.heightMm;
    specs.innerHTML = `${m.name}（${m.code}）<br>
      外形 <b>W ${fmt(m.widthMm)} × H ${fmt(m.heightMm)} × D ${fmt(m.depthMm)} mm</b><br>
      ${
        state.placement === 'stand'
          ? `設置高さ <b>${fmt(state.installHeightMm)} mm</b>（床から下端）／上端 ${fmt(top)} mm`
          : '壁掛け：高さは数値で指定できません。AR画面で位置を合わせます'
      }<br><span class="sub">寸法データ更新：${modelsData.dataUpdated}（目安表示）</span>`;
    warn.textContent =
      state.placement === 'wall'
        ? '壁掛けは、板の中心がタップした位置に来る想定です。向き・位置が想定と違えば結果に記録してください。'
        : '';
    heightRow.classList.toggle('hidden', state.placement !== 'stand');
  }

  async function rebuild() {
    const my = ++seq;
    renderSpecs();
    const obj = buildPanel({
      model: model(),
      installHeightMm: state.installHeightMm,
      placement: state.placement,
      blackboard: state.blackboard,
    });
    const blob = await exportGlb(obj);
    if (my !== seq) return;
    const url = URL.createObjectURL(blob);
    viewer.setAttribute('ar-placement', state.placement === 'wall' ? 'wall' : 'floor');
    viewer.src = url;
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = url;
  }

  let timer = 0;
  const later = () => {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 250);
  };

  root.querySelector('#a-model').addEventListener('change', (e) => { state.modelId = e.target.value; rebuild(); });
  root.querySelectorAll('#a-place button').forEach((b) =>
    b.addEventListener('click', () => {
      state.placement = b.dataset.v;
      root.querySelectorAll('#a-place button').forEach((x) => x.classList.toggle('on', x === b));
      rebuild();
    }),
  );
  root.querySelector('#a-height').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v) && v >= 0) { state.installHeightMm = v; renderSpecs(); later(); }
  });
  root.querySelector('#a-board').addEventListener('change', (e) => { state.blackboard = e.target.checked; rebuild(); });

  const arState = root.querySelector('#a-ar-state');
  // ARの可否は読み込み後に非同期で決まるので、少し待って何度か判定し直す。診断情報も表示する（読み取りのみ・送信なし）。
  const diag = document.createElement('p');
  diag.className = 'sub';
  arState.after(diag);
  const check = () => {
    const quickLook = (() => { try { return document.createElement('a').relList.supports('ar'); } catch { return 'n/a'; } })();
    arState.textContent = viewer.canActivateAR
      ? 'この端末ではARで表示できます。'
      : 'この端末・この接続ではARを開けません（判定中の場合は数秒後に更新されます）。3Dプレビューのみ表示します。';
    diag.textContent = `診断：canActivateAR=${viewer.canActivateAR} / QuickLook(rel=ar)=${quickLook} / HTTPS=${location.protocol === 'https:'} / ${navigator.userAgent}`;
  };
  viewer.addEventListener('load', () => { check(); setTimeout(check, 1500); setTimeout(check, 4000); });
  viewer.addEventListener('ar-status', check);
  viewer.addEventListener('error', (e) => { arState.textContent = `3Dモデルの読み込みに失敗しました：${e.detail?.sourceError?.message ?? ''}`; });

  rebuild();
  return () => { clearTimeout(timer); if (currentUrl) URL.revokeObjectURL(currentUrl); };
}
