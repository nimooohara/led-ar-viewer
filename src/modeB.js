import modelsData from '../data/models.json';
import { CONFIG } from './config.js';
import { applyHomography, distance, invert3x3, similarityFromTwoPoints } from './homography.js';
import { drawLed } from './composite.js';
import { mountRecordPreview, recordFileName, renderRecordCanvas } from './record.js';
import { mountTitleForm } from './titleblock.js';
import { cameraAvailable, snapshot, startCamera, stopCamera } from './camera.js';
import { fmt } from './sampleImage.js';

/** 方式B：付箋2枚＋実測距離で縮尺を決める写真合成（v3） */
export function mountModeB(root) {
  const st = {
    source: null, // ImageBitmap または canvas（元の解像度）
    preview: null, // 画面用に縮小した canvas
    pscale: 1, // 元→画面用 の倍率
    refs: [], // 基準点（付箋の×）。元の写真の px。最大2
    refMm: CONFIG.sticky.defaultDistanceMm, // 2つの×の間の実測距離
    refHeightMm: CONFIG.sticky.defaultHeightMm, // ×の床からの高さ
    modelId: CONFIG.defaultModelId,
    installHeightMm: CONFIG.defaultInstallHeightMm,
    align: 'center', // 'left' | 'center' | 'right'
    offsetMm: 0, // 選んだ位置からの微調整（右が正）
    display: 'fill',
    tool: 'ref', // 'ref' | 'led' | 'measure'
    measure: [],
  };
  let drag = null;
  let stream = null;
  let raf = 0;

  root.innerHTML = `
    <div class="card">
      <h2>方式B：付箋2枚で原寸を合わせる写真</h2>
      <p><b>撮る前に</b></p>
      <ol class="sub" style="margin:4px 0 8px;padding-left:20px;line-height:1.7">
        <li>壁に付箋を2枚、<b>同じ高さで横に並べて</b>貼り、それぞれに×印を書きます（おすすめ：間隔${CONFIG.sticky.defaultDistanceMm}mm、床から${CONFIG.sticky.defaultHeightMm}mm）。</li>
        <li>メジャーで「×と×の間の距離」と「×の床からの高さ」を測っておきます。</li>
        <li><b>壁の正面に立ち、iPhoneを水平・垂直に構えて</b>撮ります。2枚の付箋とLEDを置きたい範囲が入るように。斜めから撮ると、LEDの端で誤差が出ます。</li>
        <li>カメラの設定で「グリッド」をオンにすると、水平が合わせやすくなります（設定 → カメラ → グリッド）。</li>
      </ol>
      <div class="row">
        <button class="btn primary" id="b-take">写真を撮る</button>
        <button class="btn" id="b-pick">写真を選ぶ</button>
        <button class="btn hidden" id="b-cam">PCカメラ</button>
      </div>
      <input type="file" accept="image/*" capture="environment" id="b-file-cam" class="hidden" />
      <input type="file" accept="image/*" id="b-file" class="hidden" />
      <div class="stage hidden" id="b-camstage">
        <video id="b-video" playsinline muted></video>
        <div class="row"><button class="btn primary" id="b-snap">この映像で撮影</button><button class="btn" id="b-camclose">閉じる</button></div>
      </div>
      <p class="status hidden" id="b-msg"></p>
    </div>

    <div id="b-work" class="hidden">
      <div class="card">
        <div class="row">
          <label>付箋（×）の間の距離 mm
            <input type="number" id="b-dist" inputmode="numeric" step="10" /></label>
          <label>×の床からの高さ mm
            <input type="number" id="b-rh" inputmode="numeric" step="10" /></label>
        </div>
        <div class="row">
          <label>機種
            <select id="b-model">${modelsData.models.map((m) => `<option value="${m.id}">${m.name}</option>`).join('')}</select></label>
          <label>設置高さ mm（床から下端・仮）
            <input type="number" id="b-ih" inputmode="numeric" step="10" /></label>
        </div>
        <div class="row">
          <span class="seg" id="b-disp"><button data-v="fill" class="on">画面を塗る</button><button data-v="frame">枠線のみ</button></span>
        </div>
      </div>

      <div class="row">
        <span class="seg" id="b-tool">
          <button data-v="ref" class="on">① ×を2つ指定</button>
          <button data-v="led">② LEDの位置</button>
          <button data-v="measure">③ 距離の確認</button>
        </span>
      </div>
      <p class="status" id="b-guide"></p>
      <div class="stage" id="b-stage">
        <canvas id="b-canvas"></canvas>
        <div class="magnifier" id="b-mag"><canvas width="240" height="240"></canvas></div>
      </div>
      <div class="row" id="b-refbtns">
        <button class="btn" id="b-reset">×をやり直す</button>
      </div>

      <div class="card hidden" id="b-ledctl">
        <div class="row"><span class="seg" id="b-align">
          <button data-v="left">左の付箋に左端</button>
          <button data-v="center" class="on">真ん中</button>
          <button data-v="right">右の付箋に右端</button></span></div>
        <div class="row">
          <button class="btn" id="b-nl">◀ ${CONFIG.sticky.nudgeStepMm}mm</button>
          <button class="btn" id="b-nr">${CONFIG.sticky.nudgeStepMm}mm ▶</button>
          <button class="btn" id="b-n0">微調整を戻す</button>
        </div>
        <p class="sub">写真の上を左右にドラッグしても動かせます。LEDの大きさは機種で決まり、指では変わりません。</p>
      </div>
      <div class="specs" id="b-specs"></div>

      <div id="b-title"></div>
      <div class="card">
        <h2>記録写真（表題欄つき）</h2>
        <div class="row"><button class="btn primary" id="b-make">記録写真を作る</button></div>
        <div id="b-prevbox"></div>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#b-canvas');
  const ctx = canvas.getContext('2d');
  const mag = $('#b-mag');
  const magCtx = mag.querySelector('canvas').getContext('2d');
  const msg = $('#b-msg');
  const guide = $('#b-guide');
  mountTitleForm($('#b-title'));
  const preview = mountRecordPreview($('#b-prevbox'), (t) => say(t));

  const model = () => modelsData.models.find((m) => m.id === st.modelId);
  const sim = () => (st.refs.length === 2 ? similarityFromTwoPoints(st.refs[0], st.refs[1], st.refMm) : null);
  function led() {
    const m = model();
    const base = st.align === 'left' ? 0 : st.align === 'right' ? st.refMm - m.widthMm : st.refMm / 2 - m.widthMm / 2;
    return { x0: base + st.offsetMm, y0: st.installHeightMm - st.refHeightMm, w: m.widthMm, h: m.heightMm };
  }

  function say(t, warn) {
    msg.textContent = t;
    msg.classList.toggle('hidden', !t);
    msg.style.background = warn ? '#fdecea' : '';
  }

  // ---------- 写真の読み込み ----------
  async function loadFile(file) {
    if (!file) return;
    say('写真を読み込み中…');
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(file); }
      setSource(bmp);
      say('');
    } catch (e) {
      say(`写真を読み込めませんでした（${e.message || e}）。JPEG／PNGの写真を選んでください。`, true);
    }
  }

  function setSource(src) {
    st.source = src;
    const long = Math.max(src.width, src.height);
    st.pscale = Math.min(1, CONFIG.view.previewMaxPx / long);
    const pc = document.createElement('canvas');
    pc.width = Math.round(src.width * st.pscale);
    pc.height = Math.round(src.height * st.pscale);
    pc.getContext('2d').drawImage(src, 0, 0, pc.width, pc.height);
    st.preview = pc;
    canvas.width = pc.width;
    canvas.height = pc.height;
    st.refs = [];
    st.measure = [];
    st.tool = 'ref';
    st.offsetMm = 0;
    syncControls();
    $('#b-work').classList.remove('hidden');
    render();
    $('#b-work').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('#b-take').addEventListener('click', () => $('#b-file-cam').click());
  $('#b-pick').addEventListener('click', () => $('#b-file').click());
  for (const id of ['#b-file-cam', '#b-file']) {
    $(id).addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
  }

  // ---------- USBカメラ ----------
  if (cameraAvailable()) $('#b-cam').classList.remove('hidden');
  $('#b-cam').addEventListener('click', async () => {
    try {
      stream = await startCamera($('#b-video'));
      $('#b-camstage').classList.remove('hidden');
    } catch (e) {
      say(`カメラを開けませんでした（${e.name || e}）。カメラの許可と接続を確認してください。`, true);
    }
  });
  const closeCam = () => {
    stopCamera(stream, $('#b-video'));
    stream = null;
    $('#b-camstage').classList.add('hidden');
  };
  $('#b-camclose').addEventListener('click', closeCam);
  $('#b-snap').addEventListener('click', () => {
    const v = $('#b-video');
    if (!v.videoWidth) return;
    setSource(snapshot(v));
    closeCam();
  });

  // ---------- 設定UI ----------
  function seg(sel, key, after) {
    root.querySelectorAll(`${sel} button`).forEach((b) =>
      b.addEventListener('click', () => {
        st[key] = b.dataset.v;
        after?.();
        syncControls();
        render();
      }),
    );
  }
  seg('#b-disp', 'display');
  seg('#b-tool', 'tool', () => { drag = null; mag.style.display = 'none'; });
  seg('#b-align', 'align', () => { st.offsetMm = 0; });

  const num = (sel, key) =>
    $(sel).addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (Number.isFinite(v)) { st[key] = v; render(); }
    });
  num('#b-dist', 'refMm');
  num('#b-rh', 'refHeightMm');
  num('#b-ih', 'installHeightMm');
  $('#b-model').addEventListener('change', (e) => { st.modelId = e.target.value; render(); });
  $('#b-nl').addEventListener('click', () => { st.offsetMm -= CONFIG.sticky.nudgeStepMm; render(); });
  $('#b-nr').addEventListener('click', () => { st.offsetMm += CONFIG.sticky.nudgeStepMm; render(); });
  $('#b-n0').addEventListener('click', () => { st.offsetMm = 0; render(); });
  $('#b-reset').addEventListener('click', () => { st.refs = []; st.tool = 'ref'; syncControls(); render(); });

  function syncControls() {
    $('#b-dist').value = st.refMm;
    $('#b-rh').value = st.refHeightMm;
    $('#b-ih').value = st.installHeightMm;
    $('#b-model').value = st.modelId;
    for (const [sel, key] of [['#b-tool', 'tool'], ['#b-align', 'align'], ['#b-disp', 'display']]) {
      root.querySelectorAll(`${sel} button`).forEach((x) => x.classList.toggle('on', x.dataset.v === st[key]));
    }
    $('#b-ledctl').classList.toggle('hidden', st.tool !== 'led');
  }

  // ---------- 描画 ----------
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); }

  function drawRef(p, label) {
    const [x, y] = [p[0] * st.pscale, p[1] * st.pscale];
    ctx.save();
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(x, y, CONFIG.view.handleRadiusPx, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 24, y); ctx.lineTo(x + 24, y); ctx.moveTo(x, y - 24); ctx.lineTo(x, y + 24);
    ctx.stroke();
    ctx.font = 'bold 22px sans-serif';
    ctx.fillStyle = '#000'; ctx.fillText(label, x + 19, y - 19);
    ctx.fillStyle = '#fff'; ctx.fillText(label, x + 18, y - 20);
    ctx.restore();
  }

  function render() {
    if (!st.preview) return;
    const S = sim();
    ctx.drawImage(st.preview, 0, 0);
    if (S && st.tool !== 'ref') drawLed(ctx, S.h, led(), st.pscale, st.display, model());
    else if (S) drawLed(ctx, S.h, led(), st.pscale, 'frame', model());
    if (st.refs.length === 2) {
      const [l, r] = S ? [S.left, S.right] : st.refs;
      drawRef(l, '左'); drawRef(r, '右');
    } else {
      st.refs.forEach((p, i) => drawRef(p, String(i + 1)));
    }
    if (st.measure.length && st.tool === 'measure') {
      ctx.save();
      ctx.strokeStyle = '#ffeb3b'; ctx.fillStyle = '#ffeb3b'; ctx.lineWidth = 3;
      const s = st.pscale;
      if (st.measure.length === 2) {
        ctx.beginPath();
        ctx.moveTo(st.measure[0][0] * s, st.measure[0][1] * s);
        ctx.lineTo(st.measure[1][0] * s, st.measure[1][1] * s);
        ctx.stroke();
      }
      st.measure.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * s, y * s, 9, 0, Math.PI * 2); ctx.fill(); });
      ctx.restore();
    }
    updateTexts(S);
  }

  function measureResult(S) {
    if (!S || st.measure.length !== 2) return null;
    const inv = invert3x3(S.h);
    const a = applyHomography(inv, st.measure[0]);
    const b = applyHomography(inv, st.measure[1]);
    if (!a || !b) return null;
    return { d: distance(a, b), dx: Math.abs(b[0] - a[0]), dy: Math.abs(b[1] - a[1]) };
  }

  function updateTexts(S) {
    const m = model();
    const L = led();
    let g;
    if (st.tool === 'ref') {
      if (!(st.refMm > 0)) g = '先に「付箋（×）の間の距離」を入れてください。';
      else if (st.refs.length < 2) g = `付箋の×を押さえたまま、拡大鏡の十字を×の交点に合わせて離します（${st.refs.length}/2）。順番は問いません。`;
      else g = '2つの×を指定しました。丸い印をドラッグして微調整できます。② でLEDの位置を決めます。';
    } else if (!S) {
      g = '先に「① ×を2つ指定」で付箋の×を2つ指定してください。';
    } else if (st.tool === 'led') {
      g = '「左の付箋に左端／真ん中／右の付箋に右端」から選び、ドラッグか ◀ ▶ で微調整します。';
    } else {
      const r = measureResult(S);
      g = r
        ? `距離 ${fmt(Math.round(r.d))} mm（横 ${fmt(Math.round(r.dx))} / 縦 ${fmt(Math.round(r.dy))}）`
        : '基準とは別の「3枚目の付箋」の×を2点タップして、メジャーの値と比べます。基準の2点どうしを測っても、入れた値が出るだけです。';
    }
    guide.textContent = g;
    guide.classList.toggle('result', st.tool === 'measure' && !!measureResult(S));
    const where = st.align === 'left' ? '左の付箋に左端' : st.align === 'right' ? '右の付箋に右端' : '2枚の真ん中に中心';
    $('#b-specs').innerHTML = `${m.name}：外形 <b>W ${fmt(m.widthMm)} × H ${fmt(m.heightMm)} mm</b><br>
      設置高さ <b>${fmt(st.installHeightMm)} mm</b>（床から下端）／ ×の高さ ${fmt(st.refHeightMm)} mm／ ×の間 ${fmt(st.refMm)} mm<br>
      位置：${where}、微調整 <b>${st.offsetMm >= 0 ? '+' : ''}${fmt(st.offsetMm)} mm</b>（LED左端：左の×から ${fmt(Math.round(L.x0))} mm）`;
  }

  // ---------- 指の操作 ----------
  function eventPoints(e) {
    const r = canvas.getBoundingClientRect();
    const k = canvas.width / r.width;
    return {
      cx: e.clientX - r.left,
      cy: e.clientY - r.top,
      sx: ((e.clientX - r.left) * k) / st.pscale,
      sy: ((e.clientY - r.top) * k) / st.pscale,
      k,
    };
  }

  function nearest(list, p, maxCssPx = CONFIG.view.grabRadiusPx) {
    let limit = (maxCssPx * p.k) / st.pscale;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        limit = Math.min(limit, Math.hypot(list[i][0] - list[j][0], list[i][1] - list[j][1]) / 2);
      }
    }
    let best = -1;
    let bd = limit;
    list.forEach(([x, y], i) => {
      const d = Math.hypot(x - p.sx, y - p.sy);
      if (d <= bd) { bd = d; best = i; }
    });
    return best;
  }

  function showMagnifier(p) {
    const { sizePx, zoom, offsetPx } = CONFIG.view.magnifier;
    const cssW = canvas.getBoundingClientRect().width;
    const cropW = (sizePx / zoom) * (st.source.width / cssW);
    const mc = magCtx.canvas;
    magCtx.clearRect(0, 0, mc.width, mc.height);
    magCtx.drawImage(st.source, p.sx - cropW / 2, p.sy - cropW / 2, cropW, cropW, 0, 0, mc.width, mc.height);
    magCtx.strokeStyle = '#ff1744';
    magCtx.lineWidth = 2;
    const c = mc.width / 2;
    magCtx.beginPath();
    magCtx.moveTo(c, 0); magCtx.lineTo(c, mc.height);
    magCtx.moveTo(0, c); magCtx.lineTo(mc.width, c);
    magCtx.stroke();
    const top = p.cy - offsetPx - sizePx / 2;
    mag.style.display = 'block';
    mag.style.left = `${Math.min(Math.max(p.cx - sizePx / 2, 0), cssW - sizePx)}px`;
    mag.style.top = `${top < 0 ? p.cy + offsetPx - sizePx / 2 : top}px`;
  }

  function wallAt(sx, sy) {
    const S = sim();
    const inv = S && invert3x3(S.h);
    return inv ? applyHomography(inv, [sx, sy]) : null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!st.preview) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = eventPoints(e);
    if (st.tool === 'ref') {
      let i = nearest(st.refs, p, st.refs.length < 2 ? CONFIG.view.grabRadiusPx / 3 : undefined);
      if (i < 0 && st.refs.length < 2) { st.refs.push([p.sx, p.sy]); i = st.refs.length - 1; }
      if (i < 0) return;
      st.refs[i] = [p.sx, p.sy];
      drag = { kind: 'ref', index: i };
      showMagnifier(p);
    } else if (st.tool === 'measure') {
      if (!sim()) return;
      let i = nearest(st.measure, p);
      if (i < 0) {
        if (st.measure.length >= 2) st.measure = [];
        st.measure.push([p.sx, p.sy]);
        i = st.measure.length - 1;
      }
      st.measure[i] = [p.sx, p.sy];
      drag = { kind: 'measure', index: i };
      showMagnifier(p);
    } else if (st.tool === 'led') {
      const w = wallAt(p.sx, p.sy);
      if (w) drag = { kind: 'led', lastX: w[0] };
    }
    schedule();
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    e.preventDefault();
    const p = eventPoints(e);
    if (drag.kind === 'ref') { st.refs[drag.index] = [p.sx, p.sy]; showMagnifier(p); }
    else if (drag.kind === 'measure') { st.measure[drag.index] = [p.sx, p.sy]; showMagnifier(p); }
    else if (drag.kind === 'led') {
      const w = wallAt(p.sx, p.sy);
      if (w) { st.offsetMm += w[0] - drag.lastX; drag.lastX = w[0]; }
    }
    schedule();
  });

  const endDrag = () => {
    if (!drag) return;
    const wasRef = drag.kind === 'ref';
    drag = null;
    mag.style.display = 'none';
    if (wasRef && st.refs.length === 2 && st.tool === 'ref' && st.refMm > 0) {
      st.tool = 'led';
      syncControls();
    }
    schedule();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---------- 記録写真 ----------
  $('#b-make').addEventListener('click', async () => {
    const S = sim();
    if (!S) { say('先に付箋の×を2つ指定してください。', true); return; }
    say('記録写真を作っています…');
    await new Promise((r) => setTimeout(r, 30));
    try {
      const now = new Date();
      const c = renderRecordCanvas({
        source: st.source,
        overlay: { hWall2Img: S.h, led: led(), mode: st.display },
        model: model(),
        installHeightMm: st.installHeightMm,
      });
      await preview.show(c, recordFileName(model(), now, '_B'), st.source.width);
      say('');
    } catch (e) {
      say(`記録写真を作れませんでした（${e.message || e}）。写真が大きすぎる可能性があります。`, true);
    }
  });

  syncControls();
  return () => {
    closeCam();
    cancelAnimationFrame(raf);
    preview.dispose();
  };
}
