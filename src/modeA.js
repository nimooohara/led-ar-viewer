import '@google/model-viewer';
import modelsData from '../data/models.json';
import { CONFIG } from './config.js';
import { buildPanel, exportGlb, exportUsdz } from './panel3d.js';
import { fmt } from './sampleImage.js';
import { hostUsdz, registerUsdzHost } from './usdzHost.js';
import { mountRecordPreview, recordFileName, renderRecordCanvas } from './record.js';
import { mountTitleForm } from './titleblock.js';
import { clearanceText, mountClearance } from './clearance.js';

/** 方式A：model-viewer ＋ AR Quick Look */
export function mountModeA(root) {
  const state = {
    modelId: CONFIG.defaultModelId,
    placement: 'stand',
    installHeightMm: CONFIG.defaultInstallHeightMm,
    usdz: 'own', // 'own'：自前のURLで渡す／'auto'：model-viewer標準（blob）
    fix: 'fixed', // 'fixed'：拡大縮小を止める（通常）／'auto'：止めない（撮影ボタンの切り分け用）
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
      <div class="row">
        <span class="sub">大きさの固定（切り分け用）：</span>
        <div class="seg" id="a-fix">
          <button data-v="fixed" class="on">固定する（通常）</button>
          <button data-v="auto">固定しない（確認用）</button>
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
    <div class="card">
      <h2>置き方（「ARで見る」の前に読む）</h2>
      <ol class="sub" style="margin:4px 0;padding-left:20px;line-height:1.7">
        <li>まず、<b>部屋全体（床と壁）をゆっくり映して</b>、場所をiPhoneに覚えさせます。</li>
        <li><b>壁に近づいてから</b>置きます。</li>
        <li>置いたら、<b>後ろへ下がって全体を見ます。</b></li>
      </ol>
      <p><b>30秒の検算</b></p>
      <ol class="sub" style="margin:4px 0;padding-left:20px;line-height:1.7">
        <li>横に一歩動いても、LEDの角と、壁の付箋（または壁の模様）の位置関係が<b>変わらないか</b>見ます。変わるなら、LEDが壁から浮いています（置き直してください）。</li>
        <li>画面の500mm格子のうち1か所を、<b>メジャーで確かめます。</b></li>
      </ol>
      <p class="warn">天井高・壁の余白がぎりぎりのときは、AR・写真ではなく、メジャーかレーザー距離計の<b>実測</b>で判定してください（下の「余白チェック」）。</p>
      <p class="warn"><b>天井高を見たいときは「スタンド置き」を使います。</b>スタンド置きは、床を基準に、設置高さ（数値）どおりの高さに出ます。壁掛けは高さを指で合わせるので、高さの数値は保証できません。</p>
      <p class="sub">「ARで見る」は<b>Safariアプリ</b>で、HTTPSの公開ページを開いたときだけ動きます（他のアプリの中のブラウザでは動きません）。開かないときは「Quick Lookへの渡し方」を「標準」に切り替えてください。</p>
    </div>

    <div class="card">
      <h2>撮影ボタンが見当たらないとき</h2>
      <p class="sub">Quick Lookの画面には、通常、写真（タップ）・動画（長押し）の撮影ボタンがあります。見当たらない場合：</p>
      <ol class="sub" style="margin:4px 0;padding-left:20px;line-height:1.7">
        <li><b>画面の撮影（スクリーンショット）</b>を使います。サイドボタンと音量を上げるボタンを同時に押します。写真アプリに保存され、下の「表題欄を付ける」にそのまま使えます。</li>
        <li>原因を調べるため、同じiPhoneで<a href="https://developer.apple.com/augmented-reality/quick-look/" target="_blank" rel="noopener">Appleの公式見本（AR Quick Look gallery）</a>を開き、そこでは撮影ボタンが出るか教えてください（公式で出て、このページで出なければ、このページ側の原因です）。</li>
      </ol>
    </div>

    <div id="a-clear"></div>

    <div class="card">
      <h2>Quick Lookで撮った写真に表題欄を付ける</h2>
      <p class="sub">Quick Lookのシャッターで撮った写真や、スクリーンショットを、<b>複数枚まとめて</b>選べます。同じ表題欄を付けた画像にします（LEDは写真にすでに写っているので、描き直しません）。</p>
      <div class="row"><button class="btn" id="a-pick">写真を選ぶ（複数可）</button></div>
      <input type="file" accept="image/*" multiple id="a-file" class="hidden" />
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
  let photos = []; // 選んだ写真のFile（まとめて処理する）

  const model = () => modelsData.models.find((m) => m.id === state.modelId);
  const clear = mountClearance($('#a-clear'), () => ({
    installHeightMm: state.placement === 'stand' ? state.installHeightMm : null,
    model: model(),
  }));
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
    clear.refresh();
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
    viewer.setAttribute('ar-scale', state.fix);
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
  bindSeg('#a-fix', 'fix');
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
    diag.textContent = `診断：canActivateAR=${viewer.canActivateAR} / QuickLook(rel=ar)=${quickLook} / HTTPS=${location.protocol === 'https:'} / USDZの渡し方=${own ? '自前URL' : '標準(blob)'} / 大きさの固定=${viewer.getAttribute('ar-scale')}${hostNote ? `（${hostNote}）` : ''} / ${navigator.userAgent}`;
  }
  viewer.addEventListener('load', () => { check(); setTimeout(check, 1500); setTimeout(check, 4000); });
  viewer.addEventListener('ar-status', check);
  viewer.addEventListener('error', (e) => { arState.textContent = `3Dモデルの読み込みに失敗しました：${e.detail?.sourceError?.message ?? ''}`; });

  // Quick Lookで撮った写真 → 表題欄つき
  $('#a-pick').addEventListener('click', () => $('#a-file').click());
  $('#a-file').addEventListener('change', (e) => {
    photos = [...e.target.files];
    e.target.value = '';
    $('#a-make').disabled = photos.length === 0;
    say(photos.length ? `${photos.length}枚を選びました。表題欄に記入して「作る」を押してください。` : '');
  });
  $('#a-make').addEventListener('click', async () => {
    if (!photos.length) return;
    preview.clear();
    const failed = [];
    for (let i = 0; i < photos.length; i++) {
      say(`作っています…（${i + 1}/${photos.length}）`);
      await new Promise((r) => setTimeout(r, 30));
      let bmp = null;
      try {
        try { bmp = await createImageBitmap(photos[i], { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(photos[i]); }
        const c = renderRecordCanvas({
          source: bmp, overlay: null, model: model(), installHeightMm: state.installHeightMm, heightText: heightText(),
          clearance: clearanceText(clear.compute()),
        });
        const now = new Date();
        await preview.add(c, recordFileName(model(), now, `_A${String(i + 1).padStart(2, '0')}`), bmp.width);
      } catch (err) {
        failed.push(`${photos[i].name}（${err.message || err}）`);
      } finally {
        bmp?.close?.();
      }
    }
    say(failed.length ? `作れなかった写真：${failed.join('、')}` : '', failed.length > 0);
  });

  registerUsdzHost().then((ok) => {
    hostReady = ok;
    if (!ok) hostNote = '自前URLが使えない環境のため標準';
    rebuild();
  });
  return () => { clearTimeout(timer); if (currentUrl) URL.revokeObjectURL(currentUrl); preview.dispose(); };
}
