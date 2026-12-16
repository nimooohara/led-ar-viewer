// 寸法などの数値はここに集める（指示書 3章）。
// 「仮」と書いた値は根拠のない仮置き。大原さんが決めたら差し替える（要件定義 Q3）。

export const CONFIG = {
  defaultModelId: 'lite162',

  // 設置高さ：床から外形の下端まで（mm）。仮の値。
  defaultInstallHeightMm: 800,

  // 目印（A4/A3）の実寸は、A4方式を画面から外したので使っていない（v3 F-28）。将来戻すとき用に残す。
  markers: {
    A4: { label: 'A4', widthMm: 210, heightMm: 297 },
    A3: { label: 'A3', widthMm: 297, heightMm: 420 },
  },

  // 方式A：検証用の板
  panelA: {
    bodyColor: 0x1a1a1f,
    legColor: 0x8a8a92,
    legThicknessMm: 40, // 細い脚
    legInsetMm: 150, // 板の左右の端から脚までの距離
    footLengthMm: 400, // 脚の足の長さ（前後）
    footThicknessMm: 20,
    displayInsetMm: 0.5, // 表示面を板の前に出す量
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
    fileNamePrefix: 'LED設置イメージ',
  },

  // 表題欄（方式A・B共通）
  titleblock: {
    heading: 'LED設置イメージ（目安）',
    notice: '目安表示です。実際の設置寸法は現地調査で確認してください',
  },

  // 方式B：遠近補正（v4 D5）
  perspective: {
    defaultVertMm: 500, // 3枚目の付箋：左の付箋の真上の距離（推奨）
    maxHGuides: 2,
    maxVGuides: 3,
    minGuidePx: 40, // これより短い線は消す（元の写真のpx）
  },

  // 余白チェック（v4 D6）。これより小さい余白は警告（仮。Q18）
  clearance: { warnMm: 100 },

  // 方式B：付箋2枚の基準
  sticky: {
    defaultDistanceMm: 3000, // 付箋の間の距離（仮。Q15）
    defaultHeightMm: 1000, // 付箋（×印）の床からの高さ（仮。Q15）
    nudgeStepMm: 50,
  },
};
