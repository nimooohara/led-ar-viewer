import '@google/model-viewer';
import modelsData from '../data/models.json';
import { CONFIG } from './config.js';
import { buildPanel, exportGlb, exportUsdz } from './panel3d.js';
import { fmt } from './sampleImage.js';
import { hostUsdz, registerUsdzHost } from './usdzHost.js';
import { mountRecordPreview, recordFileName, renderRecordCanvas } from './record.js';
import { mountTitleForm } from './titleblock.js';

/** 方式A：model-viewer ＋ AR Quick Look */
export function mountModeA(root) {
  const state = {
    modelId: CONFIG.defaultModelId,
    placement: 'stand',
    installHeightMm: CONFIG.defaultInstallHeightMm,
    usdz: 'own', // 'own'：自前のURLで渡す／'auto'：model-viewer標準（blob）
  };
  let currentUrl = null;
  let seq = 0;
  let hostReady = false;
  let hostNote = '';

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
      <div class="row">
        <span class="sub">Quick Lookへの渡し方：</span>
        <div class="seg" id="a-usdz">
          <button data-v="own" class="on">自前URL（拡大縮小を止める対策）</button>
          <button data-v="auto">標準</button>
        </div>
      </div>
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
      <b>見方</b>：「ARで見る」を押すと、iPhoneでは Apple 標準の Quick Look が開きます（<b>Safariアプリで</b>、HTTPS の公開ページを開いたときだけ動きます。他のアプリの中のブラウザでは動きません）。
      スタンド置きは、床を映して置いてから壁際まで動かします。壁掛けは壁に向けてタップします。
      <br />ARが開かないときは、「Quick Lookへの渡し方」を「標準」に切り替えて試してください。
      <br />A4 動画・A6 Android は Phase 0 では作っていません（検証結果.md に記録）。
    </div>

    <div class="card">
      <h2>Quick Lookで撮った写真に表題欄を付ける</h2>
      <p class="sub">Quick Lookのシャッターで撮った写真を選ぶと、上下に表題欄を付けた1枚の画像にします（LEDは写真にすでに写っているので、描き直しません）。</p>
      <div class="row"><button class="btn" id="a-pick">Quick Lookで撮った写真を選ぶ</button></div>
      <input type="file" accept="image/*" id="a-file" class="hidden" />
      <p class="status hidden" id="a-msg"></p>
      <div id="a-title"></div>
      <div class="row"><button class="btn primary" id="a-make" disabled>表題欄つきの写真を作る</button></div>
      <div id="a-prevbox"></div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const viewer = $('#a-viewer');
  const specs = $('#a-specs');
  const warn = $('#a-warn');
  const heightRow = $('#a-height-row');
  const msg = $('#a-msg');
  mountTitleForm($('#a-title'));
  const preview = mountRecordPreview($('#a-prevbox'), (t) => say(t));
  let photo = null;

  const model = () => modelsData.models.find((m) => m.id === state.modelId);
  const heightText = () =>
    state.placement === 'stand'
      ? `${fmt(state.installHeightMm)} mm（床から外形下端）`
      : '壁掛け（現地で位置を合わせた）';

  function say(t, isWarn) {
    msg.textContent = t;
    msg.classList.toggle('hidden', !t);
    msg.style.background = isWarn ? '#fdecea' : '';
  }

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
    const obj = buildPanel({ model: model(), installHeightMm: state.installHeightMm, placement: state.placement });
    const blob = await exportGlb(obj);
    let usdzUrl = null;
    if (state.usdz === 'own' && hostReady) {
      try {
        const u = await exportUsdz(obj, state.placement);
        usdzUrl = await hostUsdz(u, `${state.placement}-${state.modelId}-${Date.now()}.usdz`);
      } catch (e) {
        hostNote = `自前URLの作成に失敗（${e.message || e}）。標準で渡します`;
      }
    }
    if (my !== seq) return;
    const url = URL.createObjectURL(blob);
    viewer.setAttribute('ar-placement', state.placement === 'wall' ? 'wall' : 'floor');
    if (usdzUrl) viewer.setAttribute('ios-src', usdzUrl);
    else viewer.removeAttribute('ios-src');
    viewer.src = url;
    if (currentUrl) URL.revokeObjectURL(currentUrl);
    currentUrl = url;
    check();
  }

  let timer = 0;
  const later = () => { clearTimeout(timer); timer = setTimeout(rebuild, 250); };

  $('#a-model').addEventListener('change', (e) => { state.modelId = e.target.value; rebuild(); });
  const bindSeg = (sel, key) =>
    root.querySelectorAll(`${sel} button`).forEach((b) =>
      b.addEventListener('click', () => {
        state[key] = b.dataset.v;
        root.querySelectorAll(`${sel} button`).forEach((x) => x.classList.toggle('on', x === b));
        rebuild();
      }),
    );
  bindSeg('#a-place', 'placement');
  bindSeg('#a-usdz', 'usdz');
  $('#a-height').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    if (Number.isFinite(v) && v >= 0) { state.installHeightMm = v; renderSpecs(); later(); }
  });

  // ARの可否は読み込み後に非同期で決まるので、少し待って何度か判定し直す。診断情報も表示する（読み取りのみ・送信なし）。
  const arState = $('#a-ar-state');
  const diag = document.createElement('p');
  diag.className = 'sub';
  arState.after(diag);
  function check() {
    const quickLook = (() => { try { return document.createElement('a').relList.supports('ar'); } catch { return 'n/a'; } })();
    arState.textContent = viewer.canActivateAR
      ? 'この端末ではARで表示できます。'
      : 'この端末・この接続ではARを開けません（判定中の場合は数秒後に更新されます）。3Dプレビューのみ表示します。';
    const own = viewer.getAttribute('ios-src');
    diag.textContent = `診断：canActivateAR=${viewer.canActivateAR} / QuickLook(rel=ar)=${quickLook} / HTTPS=${location.protocol === 'https:'} / USDZの渡し方=${own ? '自前URL' : '標準(blob)'}${hostNote ? `（${hostNote}）` : ''} / ${navigator.userAgent}`;
  }
  viewer.addEventListener('load', () => { check(); setTimeout(check, 1500); setTimeout(check, 4000); });
  viewer.addEventListener('ar-status', check);
  viewer.addEventListener('error', (e) => { arState.textContent = `3Dモデルの読み込みに失敗しました：${e.detail?.sourceError?.message ?? ''}`; });

  // Quick Lookで撮った写真 → 表題欄つき
  $('#a-pick').addEventListener('click', () => $('#a-file').click());
  $('#a-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    say('写真を読み込み中…');
    try {
      try { photo = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { photo = await createImageBitmap(f); }
      $('#a-make').disabled = false;
      say(`写真を読み込みました（${photo.width}×${photo.height}px）。表題欄に記入して「作る」を押してください。`);
    } catch (err) {
      photo = null;
      say(`写真を読み込めませんでした（${err.message || err}）。`, true);
    }
  });
  $('#a-make').addEventListener('click', async () => {
    if (!photo) return;
    say('作っています…');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const c = renderRecordCanvas({ source: photo, overlay: null, model: model(), installHeightMm: state.installHeightMm, heightText: heightText() });
      await preview.show(c, recordFileName(model(), new Date(), '_A'), photo.width);
      say('');
    } catch (err) {
      say(`作れませんでした（${err.message || err}）。`, true);
    }
  });

  registerUsdzHost().then((ok) => {
    hostReady = ok;
    if (!ok) hostNote = '自前URLが使えない環境のため標準';
    rebuild();
  });
  return () => { clearTimeout(timer); if (currentUrl) URL.revokeObjectURL(currentUrl); preview.dispose(); };
}
