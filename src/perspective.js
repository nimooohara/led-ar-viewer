// 遠近補正（v4 D5）。外部ライブラリなし。
//
// 壁の座標（mm。左の付箋の×＝原点、右向きが X、上向きが Y）から写真(px)への射影変換 H を、
// 次の入力から求める。
//   s1, s2 : 基準の付箋の×（写真の px）。s1 が左、s2 が右。同じ高さに貼ってある。
//   s3     : 縦の基準の付箋（左の付箋の真上）。s1 から vertMm 上。
//   hGuides: 壁と平行な水平の線（天井と壁の境目など）。[[p,q], ...]
//   vGuides: 鉛直の線（柱の角、ドア枠など）。[[p,q], ...]
//
// 考え方：壁の「右向き」の平行線は写真の1点（消失点 vh）で交わり、「上向き」の平行線も1点（vv）で交わる。
//   H の列は H = [λ1·vh, λ2·vv, o]（o は原点の写真上の位置）と書ける。
//   λ1 は「右の付箋までの実測距離」、λ2 は「3枚目の付箋までの実測距離」から決まる。
//   斉次座標（x, y, w の3つ組）で計算するので、消失点が無限遠（正面に近い）でも壊れない。

import { applyHomography, invert3x3 } from './homography.js';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
const scale3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const unit3 = (a) => { const n = norm3(a); return n < 1e-300 ? a : scale3(a, 1 / n); };

/** 2点を通る直線（斉次座標の3つ組。長さ1に正規化。法線は(a,b)）。 */
export function lineThrough(p, q) {
  return unit3(cross3([p[0], p[1], 1], [q[0], q[1], 1]));
}

/** 3x3対称行列の最小固有ベクトル（べき乗法で最大固有ベクトルを求めて反転）。 */
function smallestEigenvector(M) {
  // c·I − M の最大固有ベクトル = M の最小固有ベクトル
  const c = M[0][0] + M[1][1] + M[2][2];
  const A = M.map((row, i) => row.map((v, j) => (i === j ? c : 0) - v));
  let v = [0.577, 0.577, 0.577];
  for (let it = 0; it < 200; it++) {
    const w = [dot3(A[0], v), dot3(A[1], v), dot3(A[2], v)];
    const n = norm3(w);
    if (n < 1e-300) break;
    v = scale3(w, 1 / n);
  }
  return v;
}

/** 平行な直線の集まりの消失点（斉次座標。長さ1）。直線が2本未満なら null。最小二乗。 */
export function vanishingPoint(lines) {
  if (lines.length < 2) return null;
  const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const l of lines) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i][j] += l[i] * l[j];
  return smallestEigenvector(M);
}

/** 線分（端点2つ）の向きと、消失点に向かう向きのずれ（度）の最大値。食い違いの目安。 */
export function inconsistencyDeg(segments, vp) {
  let worst = 0;
  for (const [p, q] of segments) {
    const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const d = sub(q, p);
    const dl = Math.hypot(d[0], d[1]);
    if (dl < 1e-9) continue;
    // 線分の中点から消失点へ向かう向き
    let t;
    const w = vp[2];
    const far = Math.abs(w) < 1e-9 * Math.hypot(vp[0], vp[1]);
    if (far) t = [vp[0], vp[1]];
    else t = [vp[0] / w - m[0], vp[1] / w - m[1]];
    const tl = Math.hypot(t[0], t[1]);
    if (tl < 1e-9) continue;
    const c = Math.min(1, Math.abs((d[0] * t[0] + d[1] * t[1]) / (dl * tl)));
    worst = Math.max(worst, (Math.acos(c) * 180) / Math.PI);
  }
  return worst;
}

/** 2本の直線のなす角（度。0〜90） */
function angleBetweenLines(l1, l2) {
  const c = Math.min(1, Math.abs(l1[0] * l2[0] + l1[1] * l2[1]) / (Math.hypot(l1[0], l1[1]) * Math.hypot(l2[0], l2[1]) || 1));
  return (Math.acos(c) * 180) / Math.PI;
}

/**
 * 遠近補正の射影変換を求める。
 * 戻り値 { h, left, right, warnings:[{code,text}], inconsistH, inconsistV, vpH, vpV } または { error }。
 */
export function perspectiveHomography({ s1, s2, s3, distMm, vertMm, hGuides = [], vGuides = [], thresholds = {} }) {
  const th = { inconsistDeg: 1.0, minGuideAngleDeg: 1.0, ...thresholds };
  if (!s1 || !s2 || !s3) return { error: '付箋の×が足りません（左右の2枚と、左の真上の1枚）' };
  if (!(distMm > 0) || !(vertMm > 0)) return { error: '付箋の間の距離（横・縦）を入れてください' };
  if (hGuides.length < 1) return { error: '横のガイド線（天井と壁の境目など）を1本引いてください' };
  if (vGuides.length < 1) return { error: '縦のガイド線（柱の角・ドア枠など）を1本以上引いてください' };

  // 数値を安定させるため、s1 を原点に、距離 |s1s2| を1に正規化した座標で計算する
  const sc = Math.hypot(s2[0] - s1[0], s2[1] - s1[1]);
  if (sc < 1e-9) return { error: '左右の付箋が同じ位置です' };
  const nrm = (p) => [(p[0] - s1[0]) / sc, (p[1] - s1[1]) / sc];
  const nS1 = [0, 0];
  const nS2 = nrm(s2);
  const nS3 = nrm(s3);
  const nSeg = (segs) => segs.map(([p, q]) => [nrm(p), nrm(q)]);
  const hSegs = [[nS1, nS2], ...nSeg(hGuides)];
  const vSegs = [[nS1, nS3], ...nSeg(vGuides)];

  const vh = vanishingPoint(hSegs.map(([p, q]) => lineThrough(p, q)));
  const vv = vanishingPoint(vSegs.map(([p, q]) => lineThrough(p, q)));
  if (!vh || !vv) return { error: '消失点を求められません' };

  const o = [0, 0, 1];
  const solveLambda = (pt, vp, dist) => {
    const P = [pt[0], pt[1], 1];
    const a = scale3(cross3(P, vp), dist);
    const b = cross3(P, o);
    const aa = dot3(a, a);
    if (aa < 1e-300) return null;
    return -dot3(a, b) / aa;
  };
  const l1 = solveLambda(nS2, vh, distMm);
  const l2 = solveLambda(nS3, vv, vertMm);
  if (l1 === null || l2 === null || !Number.isFinite(l1) || !Number.isFinite(l2)) return { error: '計算できません（付箋の位置を確かめてください）' };

  // 正規化座標での H'（列：λ1·vh、λ2·vv、o）
  const Hn = [
    l1 * vh[0], l2 * vv[0], 0,
    l1 * vh[1], l2 * vv[1], 0,
    l1 * vh[2], l2 * vv[2], 1,
  ];
  // 元の写真の座標へ戻す： p_norm = (p − s1)/sc  →  H = T⁻¹ · Hn、T = 正規化
  const Tinv = [sc, 0, s1[0], 0, sc, s1[1], 0, 0, 1];
  const h = mul3(Tinv, Hn);
  const hn = scale3Mat(h, 1 / (Math.abs(h[8]) > 1e-12 ? h[8] : 1));

  // 向きの確認：壁の右向きが写真の右、上向きが写真の上になっているか
  const probe = [[0, 0], [1000, 0], [0, 1000]].map((p) => applyHomography(hn, p));
  const warnings = [];
  if (probe.some((p) => !p)) return { error: '計算できません（無限遠）' };
  if (probe[1][0] <= probe[0][0]) warnings.push({ code: 'flipX', text: '右の付箋が左の付箋より左にあります。左右の付箋を確かめてください。' });
  if (probe[2][1] >= probe[0][1]) warnings.push({ code: 'flipY', text: '3枚目の付箋が左の付箋の真上（上側）にありません。位置を確かめてください。' });

  // 食い違い（F-92）：同じ方向の線が、1点で交わらないほど大きい
  const inconsistH = inconsistencyDeg(hSegs, vh);
  const inconsistV = inconsistencyDeg(vSegs, vv);
  if (inconsistH > th.inconsistDeg) {
    warnings.push({ code: 'inconsistH', text: `横の線が1点に集まりません（最大${inconsistH.toFixed(1)}°のずれ）。ガイド線か付箋の×を引き直してください。` });
  }
  if (inconsistV > th.inconsistDeg) {
    warnings.push({ code: 'inconsistV', text: `縦の線が1点に集まりません（最大${inconsistV.toFixed(1)}°のずれ）。3枚目の付箋が真上からずれているか、ガイド線がずれています。` });
  }
  // 縦のガイド線が1本だけのときは、食い違いを検出できない
  if (vGuides.length < 2) {
    warnings.push({ code: 'singleV', text: '縦のガイド線が1本なので、3枚目の付箋が真上からずれていても気づけません。2本引くと確認できます。' });
  }
  // 付箋の線とガイド線がほぼ同じ向き → 遠近の強さが決まりにくい（正面に近い）
  const nearParallelH = hGuides.every(([p, q]) => angleBetweenLines(lineThrough(nS1, nS2), lineThrough(...nSeg([[p, q]])[0])) < th.minGuideAngleDeg);
  if (nearParallelH) {
    warnings.push({ code: 'frontalH', text: '横の線が付箋の線とほぼ同じ向きです。壁の正面に近い写真なので、遠近補正より簡易モードが向いています。' });
  }

  return { h: hn, left: s1, right: s2, vpH: vh, vpV: vv, inconsistH, inconsistV, warnings };
}

function mul3(a, b) {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
}
function scale3Mat(m, k) { return m.map((v) => v * k); }

/** 壁座標の2点間の距離（mm）。確認機能用。 */
export function wallDistance(h, imgA, imgB) {
  const inv = invert3x3(h);
  if (!inv) return null;
  const a = applyHomography(inv, imgA);
  const b = applyHomography(inv, imgB);
  return a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : null;
}
