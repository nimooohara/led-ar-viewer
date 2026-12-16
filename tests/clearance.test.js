import { describe, it, expect } from 'vitest';
import { computeClearance, clearanceText } from '../src/clearance.js';

const lite162 = { widthMm: 3612, heightMm: 2037 };

describe('computeClearance（余白＝天井高−設置高さ−外形の高さ）', () => {
  it('天井高2900、設置高さ800、162型 Lite → 上の余白63mm（100mm未満なので警告）', () => {
    const c = computeClearance({ ceilingMm: 2900, installHeightMm: 800, model: lite162 });
    expect(c.top).toBe(63);
    expect(c.warnings.map((w) => w.code)).toEqual(['topTight']);
    expect(clearanceText(c)).toBe('天井まで残り63mm（実測値から計算）');
  });
  it('余白が十分なら警告なし', () => {
    const c = computeClearance({ ceilingMm: 3500, installHeightMm: 800, model: lite162 });
    expect(c.top).toBe(663);
    expect(c.warnings).toEqual([]);
  });
  it('天井を超えるときはエラー（置けない）', () => {
    const c = computeClearance({ ceilingMm: 2700, installHeightMm: 800, model: lite162 });
    expect(c.top).toBe(-137);
    expect(c.warnings[0].code).toBe('topOver');
    expect(c.warnings[0].level).toBe('error');
  });
  it('ちょうど100mmは警告しない（未満のみ）', () => {
    const c = computeClearance({ ceilingMm: 2937, installHeightMm: 800, model: lite162 });
    expect(c.top).toBe(100);
    expect(c.warnings).toEqual([]);
  });
  it('警告の値は変えられる', () => {
    const c = computeClearance({ ceilingMm: 3000, installHeightMm: 800, model: lite162, warnMm: 200 });
    expect(c.top).toBe(163);
    expect(c.warnings[0].code).toBe('topTight');
  });
  it('壁の幅から、左右の余白（真ん中に置く場合）を出す', () => {
    const c = computeClearance({ wallWidthMm: 3900, installHeightMm: 800, model: lite162 });
    expect(c.side).toBe(144);
    expect(c.warnings).toEqual([]);
    const tight = computeClearance({ wallWidthMm: 3700, installHeightMm: 800, model: lite162 });
    expect(tight.side).toBe(44);
    expect(tight.warnings[0].code).toBe('sideTight');
    const over = computeClearance({ wallWidthMm: 3500, installHeightMm: 800, model: lite162 });
    expect(over.warnings[0].code).toBe('sideOver');
  });
  it('壁掛け（設置高さが数値でない）では上の余白を出さず、理由を示す', () => {
    const c = computeClearance({ ceilingMm: 2900, installHeightMm: null, model: lite162 });
    expect(c.top).toBeNull();
    expect(c.warnings[0].code).toBe('noHeight');
  });
  it('未入力・不正な値は無視する', () => {
    const c = computeClearance({ ceilingMm: '', wallWidthMm: 'abc', installHeightMm: 800, model: lite162 });
    expect(c.top).toBeNull();
    expect(c.side).toBeNull();
    expect(clearanceText(c)).toBeNull();
  });
});
