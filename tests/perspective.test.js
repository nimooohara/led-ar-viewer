import { describe, it, expect } from 'vitest';
import { perspectiveHomography, lineThrough, vanishingPoint, wallDistance } from '../src/perspective.js';
import { applyHomography, invert3x3, distance, similarityFromTwoPoints } from '../src/homography.js';

// ---- 合成のピンホールカメラ（壁は z=0 の平面。単位mm。壁の x は右、y は上） ----
function makeCamera({ C, yawDeg, pitchDeg, F = 2900, cx = 2016, cy = 1512 }) {
  const y = (yawDeg * Math.PI) / 180;
  const p = (pitchDeg * Math.PI) / 180;
  const f = [-Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)];
  const r = [Math.cos(y), 0, Math.sin(y)];
  const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
  const d3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return ([x, yy]) => {
    const P = [x - C[0], yy - C[1], 0 - C[2]];
    const z = d3(P, f);
    return [cx + (F * d3(P, r)) / z, cy - (F * d3(P, u)) / z];
  };
}

const CASES = {
  '下から約20°見上げ': { C: [1500, 500, -3800], yawDeg: 0, pitchDeg: 20 },
  '下から約30°見上げ': { C: [1500, 500, -3500], yawDeg: 0, pitchDeg: 30 },
  '斜め約15°': { C: [1500 + 4500 * Math.sin(Math.PI / 12), 1500, -4500 * Math.cos(Math.PI / 12)], yawDeg: 15, pitchDeg: 0 },
  '斜め約20°': { C: [1500 + 4500 * Math.sin(Math.PI / 9), 1500, -4500 * Math.cos(Math.PI / 9)], yawDeg: 20, pitchDeg: 0 },
  '下から20°＋斜め15°': { C: [1500 + 4000 * Math.sin(Math.PI / 12), 600, -4000 * Math.cos(Math.PI / 12)], yawDeg: 15, pitchDeg: 20 },
};

// 壁の上の入力（mm）
const WALL = {
  s1: [0, 1000], s2: [3000, 1000], s3: [0, 1500], dist: 3000, vert: 500,
  hGuide: [[-600, 2800], [3600, 2800]], // 天井と壁の境目
  vGuideA: [[3500, 700], [3500, 2700]], // 柱の角
  vGuideB: [[-500, 700], [-500, 2700]], // ドア枠
};
const LED = { x0: 1500 - 3612 / 2, y0: 800, w: 3612, h: 2037 };
const ledCorners = [[LED.x0, LED.y0], [LED.x0 + LED.w, LED.y0], [LED.x0 + LED.w, LED.y0 + LED.h], [LED.x0, LED.y0 + LED.h]];

function inputsFor(toImg, jitter = () => [0, 0], withB = true) {
  const j = (p) => { const d = jitter(); return [p[0] + d[0], p[1] + d[1]]; };
  const seg = ([a, b]) => [j(toImg(a)), j(toImg(b))];
  return {
    s1: j(toImg(WALL.s1)), s2: j(toImg(WALL.s2)), s3: j(toImg(WALL.s3)),
    distMm: WALL.dist, vertMm: WALL.vert,
    hGuides: [seg(WALL.hGuide)],
    vGuides: withB ? [seg(WALL.vGuideA), seg(WALL.vGuideB)] : [seg(WALL.vGuideA)],
  };
}

// 写真の上のLEDの角を、求めた変換で壁に戻したときの、本当の位置とのずれ（mm）
function ledErrorMm(h, toImg) {
  const inv = invert3x3(h);
  let worst = 0;
  for (const c of ledCorners) {
    const back = applyHomography(inv, toImg(c));
    // 変換の原点は左の付箋 s1
    worst = Math.max(worst, distance([back[0] + WALL.s1[0], back[1] + WALL.s1[1]], c));
  }
  return worst;
}

describe('消失点・直線', () => {
  it('平行でない2直線の交点が消失点になる', () => {
    const l1 = lineThrough([0, 0], [10, 10]);
    const l2 = lineThrough([0, 10], [10, 0]);
    const v = vanishingPoint([l1, l2]);
    expect(Math.abs(v[0] / v[2] - 5) < 1e-6 && Math.abs(v[1] / v[2] - 5) < 1e-6).toBe(true);
  });
  it('平行な2直線の消失点は無限遠（w≒0）で、向きが保たれる', () => {
    const v = vanishingPoint([lineThrough([0, 0], [10, 0]), lineThrough([0, 5], [10, 5])]);
    expect(Math.abs(v[2]) < 1e-9).toBe(true);
    expect(Math.abs(v[1]) < 1e-9).toBe(true);
  });
  it('直線が1本以下なら null', () => {
    expect(vanishingPoint([lineThrough([0, 0], [1, 1])])).toBeNull();
  });
});

describe('perspectiveHomography：入力が正確なとき、元の寸法に戻る', () => {
  for (const [name, cam] of Object.entries(CASES)) {
    it(name, () => {
      const toImg = makeCamera(cam);
      const r = perspectiveHomography(inputsFor(toImg));
      expect(r.error).toBeUndefined();
      expect(ledErrorMm(r.h, toImg)).toBeLessThan(0.1); // 0.1mm未満（数値計算の丸め程度）
      // 検算用の別の付箋（壁の(1500, 1000)と(1500, 1800)の間 = 800mm）
      const d = wallDistance(r.h, toImg([1500, 1000]), toImg([1500, 1800]));
      expect(Math.abs(d - 800)).toBeLessThan(0.1);
      expect(r.warnings.filter((w) => w.code.startsWith('inconsist'))).toEqual([]);
    });
  }
});

describe('警告（F-92）', () => {
  const toImg = makeCamera(CASES['下から約20°見上げ']);

  it('3枚目の付箋が真上から横にずれていると、縦のガイド線が2本あれば警告が出る', () => {
    const inp = inputsFor(toImg);
    inp.s3 = toImg([150, 1500]); // 150mm 横にずれた位置に貼った
    const r = perspectiveHomography(inp);
    expect(r.warnings.some((w) => w.code === 'inconsistV')).toBe(true);
  });

  it('縦のガイド線が1本だけだと、ずれは検出できない旨の注意が出る', () => {
    const inp = inputsFor(toImg, undefined, false);
    inp.s3 = toImg([150, 1500]);
    const r = perspectiveHomography(inp);
    expect(r.warnings.some((w) => w.code === 'singleV')).toBe(true);
    expect(r.warnings.some((w) => w.code === 'inconsistV')).toBe(false);
  });

  it('入力が足りないときは error', () => {
    expect(perspectiveHomography({ s1: [0, 0], s2: [10, 0], s3: null, distMm: 3000, vertMm: 500 }).error).toBeTruthy();
    const inp = inputsFor(toImg);
    inp.hGuides = [];
    expect(perspectiveHomography(inp).error).toContain('横のガイド線');
    const inp2 = inputsFor(toImg);
    inp2.vGuides = [];
    expect(perspectiveHomography(inp2).error).toContain('縦のガイド線');
  });

  it('左右の付箋を逆にタップしても（s1とs2を入れ替えても）向きの警告で気づける', () => {
    const inp = inputsFor(toImg);
    [inp.s1, inp.s2] = [inp.s2, inp.s1];
    const r = perspectiveHomography(inp);
    expect(r.warnings.some((w) => w.code === 'flipX' || w.code === 'inconsistV' || w.code === 'flipY')).toBe(true);
  });

  it('正面に近い写真では、遠近補正より簡易モードをすすめる', () => {
    const front = makeCamera({ C: [1500, 1500, -4500], yawDeg: 0, pitchDeg: 0 });
    const r = perspectiveHomography(inputsFor(front));
    expect(r.warnings.some((w) => w.code === 'frontalH')).toBe(true);
    expect(ledErrorMm(r.h, front)).toBeLessThan(0.1); // それでも計算は壊れない
  });
});

// 疑似乱数（再現できるように固定）
function lcg(seed) {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

describe('±2pxのずれを入れたときの誤差の目安（合成データ。報告用）', () => {
  const rows = [];
  for (const [name, cam] of Object.entries(CASES)) {
    it(name, () => {
      const toImg = makeCamera(cam);
      const rnd = lcg(12345);
      const jitter = () => [(rnd() * 2 - 1) * 2, (rnd() * 2 - 1) * 2];
      const errs = [];
      const midErrs = [];
      const simErrs = [];
      const oneErrs = [];
      for (let t = 0; t < 300; t++) {
        const one = perspectiveHomography(inputsFor(toImg, jitter, false)); // 縦のガイド線が1本だけの場合
        if (!one.error) oneErrs.push(ledErrorMm(one.h, toImg));
        const inp = inputsFor(toImg, jitter);
        const r = perspectiveHomography(inp);
        if (r.error) continue;
        errs.push(ledErrorMm(r.h, toImg));
        const d = wallDistance(r.h, toImg([1500, 1000]), toImg([1500, 1800]));
        midErrs.push(Math.abs(d - 800));
        // 比較：簡易モード（相似変換）を同じ付箋の位置で
        const sim = similarityFromTwoPoints(inp.s1, inp.s2, WALL.dist);
        simErrs.push(ledErrorMm(sim.h, toImg));
      }
      const q = (a, p) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)];
      const W = LED.w;
      rows.push({ name, max: Math.max(...errs), p95: q(errs, 0.95), mid: q(midErrs, 0.95), simMax: Math.max(...simErrs), one95: q(oneErrs, 0.95) });
      expect(errs.length).toBeGreaterThan(250);
      expect(Math.max(...errs)).toBeLessThan(W); // 暴れない（桁違いにならない）
    });
  }
  it('一覧（Phase0検証結果.md に載せる）', () => {
    const W = LED.w;
    const f = (v) => `${v.toFixed(0)}mm (${((v / W) * 100).toFixed(1)}%)`;
    console.log('カメラの向き | 遠近補正(縦線2本)：95%点 / 最大 | 縦線1本の95%点 | 検算(800mm)の95%点 | 簡易モードの最大\n' +
      rows.map((r) => `${r.name} | ${f(r.p95)} / ${f(r.max)} | ${f(r.one95)} | ${r.mid.toFixed(0)}mm | ${f(r.simMax)}`).join('\n'));
    expect(rows.length).toBe(Object.keys(CASES).length);
  });
});
