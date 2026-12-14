// 射影変換（ホモグラフィ）。外部ライブラリなし。
//
// 壁の座標（mm。x:右、y:上）と写真の座標（px。x:右、y:下）を結ぶ3x3行列を扱う。
// 行列は長さ9の配列（行優先）。h[8] = 1 に正規化して求める。

/** 4組の対応点から、src → dst の射影変換を求める。
 *  src, dst: [[x,y] x4]。点が一直線上にあるなど解けないときは null。 */
export function computeHomography(src, dst) {
  if (!Array.isArray(src) || !Array.isArray(dst) || src.length !== 4 || dst.length !== 4) {
    throw new Error('対応点は4組必要です');
  }
  // 未知数 h0..h7。各対応点から2本の式。
  const A = [];
  const b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i];
    const [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }
  const h = solveLinear(A, b);
  if (!h) return null;
  return [...h, 1];
}

/** 連立一次方程式 A x = b（部分ピボット付きガウス消去）。解けなければ null。 */
export function solveLinear(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
    }
    if (Math.abs(M[pivot][col]) < 1e-12) return null;
    [M[col], M[pivot]] = [M[pivot], M[col]];
    for (let r = col + 1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let c = r + 1; c < n; c++) s -= M[r][c] * x[c];
    x[r] = s / M[r][r];
  }
  return x;
}

/** 点に射影変換を適用。無限遠（w≒0）なら null。 */
export function applyHomography(h, [x, y]) {
  const w = h[6] * x + h[7] * y + h[8];
  if (Math.abs(w) < 1e-12) return null;
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
}

/** 3x3行列の逆行列。特異なら null。 */
export function invert3x3(m) {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-18) return null;
  const k = 1 / det;
  return [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ];
}

export function distance(p, q) {
  return Math.hypot(p[0] - q[0], p[1] - q[1]);
}

/** 四角形が凸で、頂点が同じ回り方に並んでいるか（角の指定ミスの検出用）。 */
export function isConvexQuad(pts) {
  let sign = 0;
  for (let i = 0; i < 4; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % 4];
    const r = pts[(i + 2) % 4];
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    if (cross === 0) return false;
    const s = Math.sign(cross);
    if (sign === 0) sign = s;
    else if (s !== sign) return false;
  }
  return true;
}

/**
 * 4点を、タップした順番に関係なく [左下, 右下, 右上, 左上] に並べ直す（写真上の見た目で判断）。
 * 写真が大きく回転していない（約45°以内）前提。
 */
export function orderCorners(pts) {
  if (!Array.isArray(pts) || pts.length !== 4) throw new Error('角は4点必要です');
  const cx = pts.reduce((s, p) => s + p[0], 0) / 4;
  const cy = pts.reduce((s, p) => s + p[1], 0) / 4;
  // 画面上で時計回りになる並び（y が下向きなので、角度が増える向き）
  const cw = [...pts].sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
  // 左下 = 画面上で一番「下で左」の点
  let bl = 0;
  cw.forEach((p, i) => { if (p[1] - p[0] > cw[bl][1] - cw[bl][0]) bl = i; });
  // 時計回りは 左下→左上→右上→右下。逆回りにたどると 左下→右下→右上→左上
  return [0, 1, 2, 3].map((k) => cw[(bl - k + 4) % 4]);
}

/**
 * 写真上の2点（基準点）と、その実測距離(mm)から、壁→写真 の相似変換（3x3）を作る。
 *  - 2点のうち画面で左にある方を壁の原点とし、2点を結ぶ線を壁の水平線とする。
 *  - 壁の座標：原点から右向きが x、それに直角で上向きが y（mm）。
 *  - 2点が同じ位置、または距離が0以下なら null。
 *  戻り値: { h, left, right, pxPerMm }
 */
export function similarityFromTwoPoints(p, q, distanceMm) {
  if (!(distanceMm > 0)) return null;
  const [a, b] = p[0] <= q[0] ? [p, q] : [q, p];
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return null;
  const s = len / distanceMm; // px/mm
  const ux = dx / len;
  const uy = dy / len;
  // 壁の上向き（写真では、2点を結ぶ線を右に倒したときの上）= (uy, -ux)
  const h = [s * ux, s * uy, a[0], s * uy, -s * ux, a[1], 0, 0, 1];
  return { h, left: a, right: b, pxPerMm: s };
}

/** 目印の実寸から、壁座標の4角（左下→右下→右上→左上）を作る。単位 mm。 */
export function markerWallCorners(widthMm, heightMm) {
  return [
    [0, 0],
    [widthMm, 0],
    [widthMm, heightMm],
    [0, heightMm],
  ];
}

/** 写真上の4角（左下→右下→右上→左上、px）から、壁→写真の変換を作る。 */
export function wallToImageFromMarker(imageCorners, widthMm, heightMm) {
  // タップの順番に関係なく並べ直す（F-28）。それでも凸でなければ null。
  const ordered = orderCorners(imageCorners);
  if (!isConvexQuad(ordered)) return null;
  return computeHomography(markerWallCorners(widthMm, heightMm), ordered);
}
