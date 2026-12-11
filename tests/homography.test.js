import { describe, it, expect } from 'vitest';
import {
  computeHomography,
  applyHomography,
  invert3x3,
  distance,
  isConvexQuad,
  markerWallCorners,
  wallToImageFromMarker,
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

  it('角を逆順にタップした場合は変換を作らない／正しい順なら作る', () => {
    const wall = markerWallCorners(210, 297);
    const img = wall.map((p) => applyHomography(TRUE_H, p));
    expect(wallToImageFromMarker(img, 210, 297)).not.toBeNull();
    const crossed = [img[0], img[2], img[1], img[3]];
    expect(wallToImageFromMarker(crossed, 210, 297)).toBeNull();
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
