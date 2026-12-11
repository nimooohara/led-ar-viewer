# LED設置ARビューア Phase 0（技術検証）

方式A（model-viewer ＋ AR Quick Look）と方式B（マーカー写真）を同じページで比べるための検証用ページ。
仕様は Vault の `20261211_LED設置ARビューア_要件定義_v2.md`、進め方は `…Claude Code指示書_v2.md`。

## コマンド

```
npm install        # 依存を入れる（版は package.json で固定）
npm run dev        # 手元で動かす（http://localhost:5173/ 。PCのChrome/Edgeで確認）
npm test           # 射影変換の自動テスト
npm run build      # dist/ に静的ファイルを作る（公開用。未公開）
```

## 構成

| ファイル | 役割 |
|---|---|
| `data/models.json` | 機種データ（外形寸法・出典・更新日） |
| `src/config.js` | 寸法・初期値などの数値（仮の値はここ） |
| `src/panel3d.js` | 方式A：寸法から板と脚を作り、glTFにする |
| `src/modeA.js` | 方式A：画面（model-viewer） |
| `src/homography.js` | 方式B：射影変換（自作・外部ライブラリなし） |
| `src/composite.js` | 方式B：LEDを写真に重ねる |
| `src/modeB.js` | 方式B：画面（角の指定、拡大鏡、LED移動、距離の確認） |
| `src/record.js` | 方式B：記録写真（記録欄つきJPEG）と共有 |
| `src/camera.js` | 方式B：PCのUSBカメラ |
| `tests/homography.test.js` | 射影変換の自動テスト |

## ライブラリ（版を固定）

| 名前 | 版 | ライセンス | 用途 |
|---|---|---|---|
| @google/model-viewer | 4.4.0 | Apache-2.0 | 方式A（AR Quick Look） |
| three | 0.183.2 | MIT | 方式A（3Dモデルの生成・glTF書き出し） |
| vite | 8.4.2 | MIT | ビルド（開発用） |
| vitest | 5.1.2 | MIT | テスト（開発用） |

## 送信しないこと

写真・カメラ映像・現場名・撮影者は端末の中だけで処理する。外部への送信と解析ツールはない。
