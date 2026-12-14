import { describe, it, expect } from 'vitest';
import {
  computeHomography,
  applyHomography,
  invert3x3,
  distance,
  isConvexQuad,
  markerWallCorners,
  wallToImageFromMarker,
  orderCorners,
  similarityFromTwoPoints,
} from '../src/homography.js';

// 「正解」の射影変換（壁mm → 写真px）。斜めから撮った写真を想像した値。
const TRUE_H = [0.9, 0.12, 1500, -0.08, -0.85, 2600, 0.00002, -0.000015, 1];

const near = (a, b, tol) => Math.abs(a - b) <= tol;

describe('computeHomography', () => {
  it('既知の射影で写した点から、同じ変換が復元できる', () => {
    const wall = markerWallCorners(210, 297);
    const img = wall.map((p) => applyHomography(TRUE_H, p));
    const h = computeHomography(wall, img);
    // 目印の外（LEDの端 3612x2037mm 級）でも、正解と同じ位置に写るか
    for (const p of [[0, 0], [3612, 0], [3612, 2037], [0, 2037], [1800, 900], [-500, 1200]]) {
      const a = applyHomography(TRUE_H, p);
      const b = applyHomography(h, p);
      expect(near(a[0], b[0], 1e-6)).toBe(true);
      expect(near(a[1], b[1], 1e-6)).toBe(true);
    }
  });

  it('恒等変換（写真＝壁）を復元できる', () => {
    const pts = [[0, 0], [100, 0], [100, 200], [0, 200]];
    const h = computeHomography(pts, pts);
    expect(near(h[0], 1, 1e-9) && near(h[4], 1, 1e-9) && near(h[8], 1, 1e-9)).toBe(true);
    expect(near(h[2], 0, 1e-9) && near(h[5], 0, 1e-9)).toBe(true);
  });

  it('拡大・平行移動だけの場合、壁の寸法がそのまま px の比になる', () => {
    // 1mm = 2px、(100,50)px にずらす
    const wall = markerWallCorners(210, 297);
    const img = wall.map(([x, y]) => [100 + 2 * x, 50 + 2 * y]);
    const h = computeHomography(wall, img);
    const p = applyHomography(h, [3612, 2037]);
    expect(near(p[0], 100 + 2 * 3612, 1e-6)).toBe(true);
    expect(near(p[1], 50 + 2 * 2037, 1e-6)).toBe(true);
  });

  it('一直線上に並ぶなど解けない点は null', () => {
    const line = [[0, 0], [1, 1], [2, 2], [3, 3]];
    expect(computeHomography(line, line)).toBeNull();
  });

  it('点の数が4でなければエラー', () => {
    expect(() => computeHomography([[0, 0]], [[0, 0]])).toThrow();
  });
});

describe('逆変換と距離（確認機能 F-26）', () => {
  it('写真上の2点から、壁の上の距離mmが出る', () => {
    const wall = markerWallCorners(210, 297);
    const img = wall.map((p) => applyHomography(TRUE_H, p));
    const h = computeHomography(wall, img);
    const inv = invert3x3(h);
    // 壁の上で3000mm離れた2点（付箋のつもり）を写す
    const a = [-400, 150];
    const b = [2600, 150];
    const pa = applyHomography(TRUE_H, a);
    const pb = applyHomography(TRUE_H, b);
    const d = distance(applyHomography(inv, pa), applyHomography(inv, pb));
    expect(near(d, 3000, 1e-6)).toBe(true);
  });

  it('invert3x3：行列×逆行列 = 単位行列', () => {
    const inv = invert3x3(TRUE_H);
    const p = [1234, 567];
    const q = applyHomography(inv, applyHomography(TRUE_H, p));
    expect(near(q[0], 1234, 1e-6) && near(q[1], 567, 1e-6)).toBe(true);
  });

  it('特異行列の逆は null', () => {
    expect(invert3x3([1, 2, 3, 2, 4, 6, 1, 1, 1])).toBeNull();
  });
});

describe('目印の角の指定', () => {
  it('凸四角形の判定', () => {
    expect(isConvexQuad([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(true);
    expect(isConvexQuad([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(false); // 8の字
  });

  it('角をどの順番でタップしても、同じ変換になる（F-28）', () => {
    const wall = markerWallCorners(210, 297);
    const img = wall.map((p) => applyHomography(TRUE_H, p));
    expect(wallToImageFromMarker(img, 210, 297)).not.toBeNull();
    // 以前は、逆回りにタップすると縦横が入れ替わった。今は並べ直すので、24通りの順番で同じ結果になる。
    const base = wallToImageFromMarker(img, 210, 297);
    for (const perm of permutations([0, 1, 2, 3])) {
      const h = wallToImageFromMarker(perm.map((i) => img[i]), 210, 297);
      expect(h).not.toBeNull();
      h.forEach((v, i) => expect(near(v, base[i], 1e-6 * Math.max(1, Math.abs(base[i])))).toBe(true));
    }
  });
});

function permutations(arr) {
  if (arr.length <= 1) return [arr];
  return arr.flatMap((x, i) => permutations([...arr.slice(0, i), ...arr.slice(i + 1)]).map((p) => [x, ...p]));
}

describe('orderCorners（角の並べ直し）', () => {
  it('24通りの順番で渡しても [左下,右下,右上,左上] に並ぶ', () => {
    const want = [[100, 400], [300, 410], [310, 200], [90, 190]]; // 写真の上の見た目（y は下向き）
    for (const perm of permutations([0, 1, 2, 3])) {
      expect(orderCorners(perm.map((i) => want[i]))).toEqual(want);
    }
  });
  it('4点でなければエラー', () => {
    expect(() => orderCorners([[0, 0]])).toThrow();
  });
});

describe('similarityFromTwoPoints（付箋2枚＋実測距離）', () => {
  it('回転・縮尺が分かっている2点から、3枚目の付箋までの距離が元に戻る', () => {
    // 壁の上の3枚の付箋（mm）。左(0,0)、右(3000,0)、3枚目(1500,0)
    const ang = (7 * Math.PI) / 180; // 写真が7°傾いている
    const s = 0.4; // px/mm
    const toImg = ([x, y]) => [
      500 + s * (Math.cos(ang) * x + Math.sin(ang) * y),
      900 + s * (Math.sin(ang) * x - Math.cos(ang) * y),
    ];
    const A = toImg([0, 0]);
    const B = toImg([3000, 0]);
    const C = toImg([1500, 0]);
    for (const [p, q] of [[A, B], [B, A]]) {
      // 2点をタップする順番は問わない
      const sim = similarityFromTwoPoints(p, q, 3000);
      expect(near(sim.pxPerMm, s, 1e-9)).toBe(true);
      const inv = invert3x3(sim.h);
      const c = applyHomography(inv, C);
      expect(near(c[0], 1500, 1e-6) && near(c[1], 0, 1e-6)).toBe(true);
      const d = distance(applyHomography(inv, A), applyHomography(inv, C));
      expect(near(d, 1500, 1e-6)).toBe(true);
    }
  });
  it('壁の上向きが画面の上になる（y が増えると写真では上へ）', () => {
    const sim = similarityFromTwoPoints([100, 500], [400, 500], 3000);
    const o = applyHomography(sim.h, [0, 0]);
    const up = applyHomography(sim.h, [0, 1000]);
    expect(up[1]).toBeLessThan(o[1]);
    const right = applyHomography(sim.h, [1000, 0]);
    expect(right[0]).toBeGreaterThan(o[0]);
  });
  it('同じ点・距離0は null', () => {
    expect(similarityFromTwoPoints([1, 1], [1, 1], 3000)).toBeNull();
    expect(similarityFromTwoPoints([1, 1], [5, 1], 0)).toBeNull();
  });
});

// 正面から外れて撮ったときの誤差の目安（合成データ。ピンホールカメラ）
function camera(yawDeg) {
  const th = (yawDeg * Math.PI) / 180;
  const D = 4500;
  const T = [1500, 1300, 0];
  const C = [T[0] + D * Math.sin(th), T[1], T[2] - D * Math.cos(th)];
  const f = [-Math.sin(th), 0, Math.cos(th)];
  const r = [Math.cos(th), 0, Math.sin(th)];
  const F = 2900;
  return ([x, y]) => {
    const P = [x - C[0], y - C[1], 0 - C[2]];
    const z = P[0] * f[0] + P[2] * f[2];
    return [2016 + (F * (P[0] * r[0] + P[2] * r[2])) / z, 1512 - (F * P[1]) / z];
  };
}

describe('正面から外れて撮ったときの誤差の目安（付箋2枚の相似変換）', () => {
  it.each([0, 5, 10, 15, 20])('カメラが壁の正面から %d° ずれた場合', (yaw) => {
    const toImg = camera(yaw);
    // 付箋：高さ1000mm、横3000mm離す。LED：162型 Lite（3612×2037）、下端800mm、付箋の真ん中に中心を合わせる
    const A = toImg([0, 1000]);
    const B = toImg([3000, 1000]);
    const sim = similarityFromTwoPoints(A, B, 3000);
    const inv = invert3x3(sim.h);
    const W = 3612, H = 2037, x0 = 1500 - W / 2, y0 = 800 - 1000; // 壁座標（左の付箋が原点）で、左の付箋を基準にした値
    // 「正しいLEDの角」を写真に写した位置を、相似変換でLEDの位置として解釈し直したときのずれ（mm）
    const trueCorners = [[x0, y0], [x0 + W, y0], [x0 + W, y0 + H], [x0, y0 + H]].map(([x, y]) => [x, y + 1000]);
    let maxErr = 0;
    for (const c of trueCorners) {
      const img = toImg(c);
      const w = applyHomography(inv, img);
      maxErr = Math.max(maxErr, distance(w, [c[0], c[1] - 1000]));
    }
    // 3枚目の付箋（中央）の距離確認の誤差
    const mid = applyHomography(inv, toImg([1500, 1000]));
    const midErr = Math.abs(distance(applyHomography(inv, A), mid) - 1500);
    console.log(`正面から${yaw}°：LEDの角で最大 約${maxErr.toFixed(0)}mm（幅3612mm比 ${((maxErr / W) * 100).toFixed(1)}%）／中央の付箋の距離 ${midErr.toFixed(0)}mmのずれ`);
    expect(Number.isFinite(maxErr)).toBe(true);
    if (yaw === 0) expect(maxErr).toBeLessThan(1);
  });
});

describe('角の指定ずれの影響（目安。基準は実測で決める）', () => {
  it('A4の角が1pxずれたとき、LEDの端の誤差が計算できる（失敗しない範囲を確認）', () => {
    const wall = markerWallCorners(210, 297);
    const img = wall.map((p) => applyHomography(TRUE_H, p));
    const bad = img.map(([x, y], i) => (i === 2 ? [x + 1, y] : [x, y]));
    const h = computeHomography(wall, bad);
    // 正しい変換で写したLED右上の角を、ずれた変換で壁に戻したときの差
    const ledCorner = [3612, 2037];
    const p = applyHomography(TRUE_H, ledCorner);
    const back = applyHomography(invert3x3(h), p);
    const err = distance(back, ledCorner);
    expect(Number.isFinite(err)).toBe(true);
    // 目印よりずっと大きいLEDでは、誤差は1pxずれ以上に拡大される（数値は報告用）
    console.log(`A4角1pxずれ → LED右上の誤差 約${err.toFixed(1)}mm（LED幅3612mm比 ${((err / 3612) * 100).toFixed(2)}%）`);
  });
});
