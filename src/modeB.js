import modelsData from '../data/models.json';
import { CONFIG } from './config.js';
import { applyHomography, distance, invert3x3, isConvexQuad, wallToImageFromMarker } from './homography.js';
import { drawLed } from './composite.js';
import { canvasToJpegBlob, downloadFile, recordFileName, renderRecordCanvas, shareFile } from './record.js';
import { cameraAvailable, snapshot, startCamera, stopCamera } from './camera.js';
import { fmt } from './sampleImage.js';

const CORNER_NAMES = ['左下', '右下', '右上', '左上'];

/** 方式B：マーカー写真方式 */
export function mountModeB(root) {
  const st = {
    source: null, // ImageBitmap または canvas（元の解像度）
    preview: null, // 画面用に縮小した canvas
    pscale: 1, // 元→画面用 の倍率
    corners: [], // 元の写真の px。[左下, 右下, 右上, 左上]
    marker: CONFIG.defaultMarker,
    orientation: CONFIG.defaultMarkerOrientation,
    markerBottomMm: CONFIG.defaultMarkerBottomHeightMm,
    modelId: CONFIG.defaultModelId,
    installHeightMm: CONFIG.defaultInstallHeightMm,
    ledX: 0, // LED左端（目印の左下角から、右向き mm）
    display: 'fill', // 'fill' | 'frame'
    tool: 'corners', // 'corners' | 'led' | 'measure'
    measure: [], // 元の写真の px × 最大2
  };
  let drag = null; // { kind:'corner'|'measure'|'led', index, lastWall }
  let stream = null;
  let raf = 0;
  let recordUrl = null;

  root.innerHTML = `
    <div class="card">
      <h2>方式B：マーカー写真</h2>
      <p class="sub">壁に貼ったA4用紙（またはA3）が写った写真を使います。①写真を用意 → ②用紙の4つの角を指定 → ③LEDが原寸で重なる → ④記録写真を保存。</p>
      <div class="row">
        <button class="btn primary" id="b-take">B1 写真を撮る</button>
        <button class="btn" id="b-pick">写真を選ぶ</button>
        <button class="btn hidden" id="b-cam">PCカメラ（B7）</button>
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
          <label>目印
            <span class="seg" id="b-marker"><button data-v="A4" class="on">A4</button><button data-v="A3">A3</button></span></label>
          <label>向き
            <span class="seg" id="b-orient"><button data-v="portrait" class="on">縦</button><button data-v="landscape">横</button></span></label>
        </div>
        <div class="row">
          <label>目印の下端の床からの高さ（mm）
            <input type="number" id="b-mh" inputmode="numeric" step="10" /></label>
        </div>
        <div class="row">
          <label>機種
            <select id="b-model">${modelsData.models.map((m) => `<option value="${m.id}">${m.name}</option>`).join('')}</select></label>
          <label>設置高さ（床から下端・仮）
            <input type="number" id="b-ih" inputmode="numeric" step="10" /></label>
        </div>
        <div class="row">
          <span class="seg" id="b-disp"><button data-v="fill" class="on">画面を塗る</button><button data-v="frame">枠線のみ</button></span>
        </div>
      </div>

      <div class="row">
        <span class="seg" id="b-tool">
          <button data-v="corners" class="on">① 角を指定</button>
          <button data-v="led">② LEDを動かす</button>
          <button data-v="measure">③ 距離を測る</button>
        </span>
      </div>
      <p class="status" id="b-guide"></p>
      <div class="stage" id="b-stage">
        <canvas id="b-canvas"></canvas>
        <div class="magnifier" id="b-mag"><canvas width="240" height="240"></canvas></div>
      </div>
      <div class="row">
        <button class="btn" id="b-undo">最後の角を消す</button>
        <button class="btn" id="b-reset">角をやり直す</button>
      </div>
      <div class="specs" id="b-specs"></div>

      <div class="card">
        <h2>B5 記録写真</h2>
        <div class="row"><input type="text" id="b-site" placeholder="現場名（任意）" autocomplete="off" /></div>
        <div class="row"><input type="text" id="b-author" placeholder="撮影者（任意）" autocomplete="off" /></div>
        <div class="row"><button class="btn primary" id="b-make">記録写真を作る</button></div>
        <div class="preview hidden" id="b-prev">
          <img id="b-prev-img" alt="記録写真のプレビュー" />
          <p class="sub" id="b-prev-info"></p>
          <div class="row">
            <button class="btn primary" id="b-share">共有・保存</button>
            <button class="btn" id="b-dl">ダウンロード</button>
          </div>
        </div>
      </div>
    </div>`;

  const $ = (s) => root.querySelector(s);
  const canvas = $('#b-canvas');
  const ctx = canvas.getContext('2d');
  const mag = $('#b-mag');
  const magCtx = mag.querySelector('canvas').getContext('2d');
  const stage = $('#b-stage');
  const msg = $('#b-msg');
  const guide = $('#b-guide');

  const model = () => modelsData.models.find((m) => m.id === st.modelId);
  const markerDims = () => {
    const m = CONFIG.markers[st.marker];
    return st.orientation === 'portrait' ? [m.widthMm, m.heightMm] : [m.heightMm, m.widthMm];
  };
  function homography() {
    if (st.corners.length !== 4) return null;
    const [w, h] = markerDims();
    return wallToImageFromMarker(st.corners, w, h);
  }
  function led() {
    const m = model();
    return { x0: st.ledX, y0: st.installHeightMm - st.markerBottomMm, w: m.widthMm, h: m.heightMm };
  }
  function centerLed() {
    st.ledX = markerDims()[0] / 2 - model().widthMm / 2;
  }

  function say(t, warn) {
    msg.textContent = t;
    msg.classList.toggle('hidden', !t);
    msg.style.background = warn ? '#fdecea' : '';
  }

  // ---------- 写真の読み込み（B1） ----------
  async function loadFile(file) {
    if (!file) return;
    say('写真を読み込み中…');
    try {
      let bmp;
      try {
        bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      } catch {
        bmp = await createImageBitmap(file);
      }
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
    st.corners = [];
    st.measure = [];
    st.tool = 'corners';
    centerLed();
    syncControls();
    $('#b-work').classList.remove('hidden');
    $('#b-prev').classList.add('hidden');
    render();
    $('#b-work').scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  $('#b-take').addEventListener('click', () => $('#b-file-cam').click());
  $('#b-pick').addEventListener('click', () => $('#b-file').click());
  for (const id of ['#b-file-cam', '#b-file']) {
    $(id).addEventListener('change', (e) => { loadFile(e.target.files[0]); e.target.value = ''; });
  }

  // ---------- USBカメラ（B7） ----------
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
        root.querySelectorAll(`${sel} button`).forEach((x) => x.classList.toggle('on', x === b));
        after?.();
        render();
      }),
    );
  }
  seg('#b-marker', 'marker', () => { st.corners = []; st.tool = 'corners'; centerLed(); syncControls(); });
  seg('#b-orient', 'orientation', () => { st.corners = []; st.tool = 'corners'; centerLed(); syncControls(); });
  seg('#b-disp', 'display');
  seg('#b-tool', 'tool', () => { drag = null; mag.style.display = 'none'; });

  $('#b-mh').addEventListener('input', (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) { st.markerBottomMm = v; render(); } });
  $('#b-ih').addEventListener('input', (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) { st.installHeightMm = v; render(); } });
  $('#b-model').addEventListener('change', (e) => {
    // LEDの中心を保ったまま、サイズだけ切り替える（B4。撮り直し不要）
    const old = model();
    const cx = st.ledX + old.widthMm / 2;
    st.modelId = e.target.value;
    st.ledX = cx - model().widthMm / 2;
    render();
  });
  $('#b-undo').addEventListener('click', () => { st.corners.pop(); st.tool = 'corners'; syncControls(); render(); });
  $('#b-reset').addEventListener('click', () => { st.corners = []; st.tool = 'corners'; syncControls(); render(); });

  function syncControls() {
    $('#b-mh').value = st.markerBottomMm;
    $('#b-ih').value = st.installHeightMm;
    $('#b-model').value = st.modelId;
    root.querySelectorAll('#b-tool button').forEach((x) => x.classList.toggle('on', x.dataset.v === st.tool));
    root.querySelectorAll('#b-marker button').forEach((x) => x.classList.toggle('on', x.dataset.v === st.marker));
    root.querySelectorAll('#b-orient button').forEach((x) => x.classList.toggle('on', x.dataset.v === st.orientation));
  }

  // ---------- 描画 ----------
  function schedule() {
    if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); });
  }

  function render() {
    if (!st.preview) return;
    const h = homography();
    ctx.drawImage(st.preview, 0, 0);
    const s = st.pscale;
    if (h && st.tool !== 'corners') drawLed(ctx, h, led(), s, st.display, model());
    else if (h) drawLed(ctx, h, led(), s, 'frame', model());

    // 目印の枠と角
    if (st.corners.length) {
      ctx.save();
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2;
      ctx.beginPath();
      st.corners.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
      if (st.corners.length === 4) ctx.closePath();
      ctx.stroke();
      st.corners.forEach(([x, y], i) => {
        ctx.beginPath();
        ctx.arc(x * s, y * s, CONFIG.view.handleRadiusPx, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0,229,255,.25)';
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#000';
        ctx.font = 'bold 20px sans-serif';
        ctx.fillText(String(i + 1), x * s + 16, y * s - 16);
        ctx.fillStyle = '#fff';
        ctx.fillText(String(i + 1), x * s + 15, y * s - 17);
      });
      ctx.restore();
    }

    // 距離の計測
    if (st.measure.length && st.tool === 'measure') {
      ctx.save();
      ctx.strokeStyle = '#ffeb3b';
      ctx.fillStyle = '#ffeb3b';
      ctx.lineWidth = 3;
      if (st.measure.length === 2) {
        ctx.beginPath();
        ctx.moveTo(st.measure[0][0] * s, st.measure[0][1] * s);
        ctx.lineTo(st.measure[1][0] * s, st.measure[1][1] * s);
        ctx.stroke();
      }
      st.measure.forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x * s, y * s, 9, 0, Math.PI * 2); ctx.fill(); });
      ctx.restore();
    }
    updateTexts(h);
  }

  function measureResult(h) {
    if (!h || st.measure.length !== 2) return null;
    const inv = invert3x3(h);
    const a = applyHomography(inv, st.measure[0]);
    const b = applyHomography(inv, st.measure[1]);
    if (!a || !b) return null;
    return { d: distance(a, b), dx: Math.abs(b[0] - a[0]), dy: Math.abs(b[1] - a[1]) };
  }

  function updateTexts(h) {
    const m = model();
    const L = led();
    const [mw, mh] = markerDims();
    let g;
    if (st.tool === 'corners') {
      if (st.corners.length < 4) {
        g = `目印（${st.marker}・${st.orientation === 'portrait' ? '縦' : '横'}）の角を、写真に写っている向きのまま「${CORNER_NAMES[st.corners.length]}」から順に、押さえたまま拡大鏡で合わせて離します（${st.corners.length}/4）。`;
      } else if (!isConvexQuad(st.corners)) {
        g = '角の順番が違うようです。左下→右下→右上→左上の順に指定し直してください。';
      } else {
        g = '4つの角を指定しました。丸い印をドラッグして微調整できます。';
      }
    } else if (!h) {
      g = '先に「① 角を指定」で目印の4つの角を指定してください。';
    } else if (st.tool === 'led') {
      g = '写真の上を左右にドラッグすると、LEDが壁に沿って動きます。';
    } else {
      const r = measureResult(h);
      g = r
        ? `距離 ${fmt(Math.round(r.d))} mm（横 ${fmt(Math.round(r.dx))} / 縦 ${fmt(Math.round(r.dy))}）`
        : '写真の上の2点をタップします（押さえたまま拡大鏡で合わせて離す）。壁の上での距離が出ます。';
    }
    guide.textContent = g;
    guide.classList.toggle('result', st.tool === 'measure' && !!measureResult(h));
    $('#b-specs').innerHTML = `${m.name}：外形 <b>W ${fmt(m.widthMm)} × H ${fmt(m.heightMm)} mm</b><br>
      設置高さ <b>${fmt(st.installHeightMm)} mm</b>（床から下端）／ 目印の下端 ${fmt(st.markerBottomMm)} mm ／ 目印 ${fmt(mw)}×${fmt(mh)} mm<br>
      LED左端：目印の左端から <b>${fmt(Math.round(L.x0))} mm</b>`;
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

  // 近くの点をつかむ。隣の点との距離の半分までに絞る（目印が小さく写っていても隣の角をつかまない）。
  function nearest(list, p, maxCssPx = CONFIG.view.grabRadiusPx) {
    let best = -1;
    let limit = (maxCssPx * p.k) / st.pscale;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        limit = Math.min(limit, Math.hypot(list[i][0] - list[j][0], list[i][1] - list[j][1]) / 2);
      }
    }
    let bd = limit;
    list.forEach(([x, y], i) => {
      const d = Math.hypot(x - p.sx, y - p.sy);
      if (d <= bd) { bd = d; best = i; }
    });
    return best;
  }

  function showMagnifier(p) {
    const { sizePx, zoom, offsetPx } = CONFIG.view.magnifier;
    const src = st.source;
    // 画面の1CSSピクセル = 元写真の (srcW / 表示幅) ピクセル
    const cssW = canvas.getBoundingClientRect().width;
    const srcPerCss = src.width / cssW;
    const cropW = (sizePx / zoom) * srcPerCss;
    const mc = magCtx.canvas;
    magCtx.clearRect(0, 0, mc.width, mc.height);
    magCtx.drawImage(src, p.sx - cropW / 2, p.sy - cropW / 2, cropW, cropW, 0, 0, mc.width, mc.height);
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
    const h = homography();
    const inv = h && invert3x3(h);
    return inv ? applyHomography(inv, [sx, sy]) : null;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!st.preview) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    const p = eventPoints(e);
    if (st.tool === 'corners') {
      // 4つ揃うまでは、ほぼ真上を押したときだけ既存の角をつかむ（それ以外は次の角を追加）
      let i = nearest(st.corners, p, st.corners.length < 4 ? CONFIG.view.grabRadiusPx / 3 : undefined);
      if (i < 0 && st.corners.length < 4) { st.corners.push([p.sx, p.sy]); i = st.corners.length - 1; }
      if (i < 0) return;
      st.corners[i] = [p.sx, p.sy];
      drag = { kind: 'corner', index: i };
      showMagnifier(p);
    } else if (st.tool === 'measure') {
      if (!homography()) return;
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
    if (drag.kind === 'corner') { st.corners[drag.index] = [p.sx, p.sy]; showMagnifier(p); }
    else if (drag.kind === 'measure') { st.measure[drag.index] = [p.sx, p.sy]; showMagnifier(p); }
    else if (drag.kind === 'led') {
      const w = wallAt(p.sx, p.sy);
      if (w) { st.ledX += w[0] - drag.lastX; drag.lastX = w[0]; }
    }
    schedule();
  });

  const endDrag = () => {
    if (!drag) return;
    const wasCorner = drag.kind === 'corner';
    drag = null;
    mag.style.display = 'none';
    if (wasCorner && st.corners.length === 4 && isConvexQuad(st.corners) && st.tool === 'corners') {
      st.tool = 'led';
      syncControls();
    }
    schedule();
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // ---------- 記録写真（B5） ----------
  let lastBlob = null;
  let lastName = '';
  $('#b-make').addEventListener('click', async () => {
    const h = homography();
    if (!h) { say('先に目印の4つの角を指定してください。', true); return; }
    say('記録写真を作っています…');
    await new Promise((r) => setTimeout(r, 30)); // 「作っています」を先に描く
    try {
      const now = new Date();
      const c = renderRecordCanvas({
        source: st.source, hWall2Img: h, led: led(), mode: st.display, model: model(),
        installHeightMm: st.installHeightMm, siteName: $('#b-site').value.trim(), author: $('#b-author').value.trim(),
        dataUpdated: modelsData.dataUpdated, now,
      });
      lastBlob = await canvasToJpegBlob(c);
      lastName = recordFileName(model(), now);
      if (recordUrl) URL.revokeObjectURL(recordUrl);
      recordUrl = URL.createObjectURL(lastBlob);
      $('#b-prev-img').src = recordUrl;
      const shrunk = c.width !== st.source.width;
      $('#b-prev-info').textContent = `${lastName}（${c.width}×${c.height}px、${(lastBlob.size / 1048576).toFixed(1)}MB）${shrunk ? '※端末の上限のため元の写真より縮小しています' : '／元の写真の解像度のまま'}`;
      $('#b-prev').classList.remove('hidden');
      say('');
      $('#b-prev').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (e) {
      say(`記録写真を作れませんでした（${e.message || e}）。写真が大きすぎる可能性があります。`, true);
    }
  });
  $('#b-share').addEventListener('click', async () => {
    if (!lastBlob) return;
    const r = await shareFile(lastBlob, lastName);
    if (r === 'downloaded') say('共有シートが使えないため、ダウンロードしました。');
  });
  $('#b-dl').addEventListener('click', () => lastBlob && downloadFile(lastBlob, lastName));

  syncControls();
  return () => {
    closeCam();
    cancelAnimationFrame(raf);
    if (recordUrl) URL.revokeObjectURL(recordUrl);
  };
}
