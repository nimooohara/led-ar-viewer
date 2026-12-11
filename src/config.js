// 寸法などの数値はここに集める（指示書 3章）。
// 「仮」と書いた値は根拠のない仮置き。大原さんが決めたら差し替える（要件定義 Q3）。

export const CONFIG = {
  defaultModelId: 'lite162',

  // 設置高さ：床から外形の下端まで（mm）。仮の値。
  defaultInstallHeightMm: 800,

  // 目印（実寸 mm。幅×高さ。縦置きのときの値）
  markers: {
    A4: { label: 'A4', widthMm: 210, heightMm: 297 },
    A3: { label: 'A3', widthMm: 297, heightMm: 420 },
  },
  defaultMarker: 'A4',
  defaultMarkerOrientation: 'portrait', // 'portrait' | 'landscape'

  // 方式B：目印の下端の床からの高さ（mm）。仮の値。
  defaultMarkerBottomHeightMm: 1000,

  // 方式A：検証用の板
  panelA: {
    bodyColor: 0x1a1a1f,
    legColor: 0x8a8a92,
    legThicknessMm: 40, // 細い脚
    legInsetMm: 150, // 板の左右の端から脚までの距離
    footLengthMm: 400, // 脚の足の長さ（前後）
    footThicknessMm: 20,
    displayInsetMm: 0.5, // 表示面を板の前に出す量
    blackboard: { widthMm: 600, heightMm: 400, gapMm: 150, heightFromFloorMm: 800 },
  },

  // 見本画像（コードで描く）
  sampleImage: { width: 1920, height: 1080 },

  // 方式B：画面表示
  view: {
    previewMaxPx: 1600, // 画面に出す写真の長辺（描画用）
    handleRadiusPx: 14,
    grabRadiusPx: 34,
    magnifier: { sizePx: 120, zoom: 4, offsetPx: 90 },
    ledFillAlpha: 0.92,
  },

  // 記録写真
  record: {
    jpegQuality: 0.92,
    maxCanvasPixels: 16_000_000, // iOS Safari のcanvas上限（約16.7M）に収める
    bandRatio: 0.16, // 写真の幅に対する記録欄の高さの比
    notice: '目安表示（実際の設置位置・寸法は現地確認のこと）',
    fileNamePrefix: 'LED設置イメージ',
  },
};
