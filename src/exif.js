// 写真のEXIF（撮影情報）から、焦点距離などを読む。読み取り専用。外部ライブラリなし。
// 目的：遠近補正の縦の基準を「写真の焦点距離」で済ませられるかの調査（v4 Q19）。
// 対応：JPEG（Exif）。HEIC・PNGなどは「読めない」と返す。

function ascii(view, off, len) {
  let s = '';
  for (let i = 0; i < len && off + i < view.byteLength; i++) {
    const c = view.getUint8(off + i);
    if (c === 0) break;
    s += String.fromCharCode(c);
  }
  return s;
}

/** @param {ArrayBuffer} buf  @returns {{format:string, ok:boolean, reason?:string, focalMm?:number, focal35Mm?:number, make?:string, model?:string, orientation?:number}} */
export function readExif(buf) {
  try {
    return readExifUnsafe(buf);
  } catch (e) {
    return { format: 'unknown', ok: false, reason: `読み取り中にエラー（${e.message}）` };
  }
}

function readExifUnsafe(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 12) return { format: 'unknown', ok: false, reason: 'データが短すぎます' };
  // 形式の判定
  if (v.getUint8(0) === 0xff && v.getUint8(1) === 0xd8) {
    return readJpegExif(v);
  }
  if (ascii(v, 4, 4) === 'ftyp') {
    const brand = ascii(v, 8, 4);
    return { format: `HEIC系(${brand})`, ok: false, reason: 'HEICは読み取りに対応していません（Safariが写真をJPEGに変換して渡すと読めます）' };
  }
  if (v.getUint8(0) === 0x89 && ascii(v, 1, 3) === 'PNG') return { format: 'PNG', ok: false, reason: 'PNGには撮影情報がありません' };
  return { format: 'unknown', ok: false, reason: '形式を判別できません' };
}

function readJpegExif(v) {
  let off = 2;
  while (off + 4 < v.byteLength) {
    if (v.getUint8(off) !== 0xff) break;
    const marker = v.getUint8(off + 1);
    if (marker === 0xda || marker === 0xd9) break; // 画像データに入った
    const len = v.getUint16(off + 2);
    if (marker === 0xe1 && ascii(v, off + 4, 4) === 'Exif') {
      return parseTiff(v, off + 10, 'JPEG');
    }
    off += 2 + len;
  }
  return { format: 'JPEG', ok: false, reason: 'JPEGにEXIF（撮影情報）が入っていません（写真アプリから別の方法で渡すと消えることがあります）' };
}

function parseTiff(v, base, format) {
  const little = v.getUint16(base) === 0x4949;
  const u16 = (o) => v.getUint16(base + o, little);
  const u32 = (o) => v.getUint32(base + o, little);
  if (u16(2) !== 42) return { format, ok: false, reason: 'EXIFの形式が不正です' };
  const out = { format, ok: true };

  const readIfd = (ifdOff, handler) => {
    if (ifdOff <= 0 || base + ifdOff + 2 > v.byteLength) return;
    const n = u16(ifdOff);
    for (let i = 0; i < n; i++) {
      const e = ifdOff + 2 + i * 12;
      if (base + e + 12 > v.byteLength) return;
      handler(u16(e), u16(e + 2), u32(e + 4), e + 8);
    }
  };
  const rational = (valOff) => {
    const o = u32(valOff);
    const num = u32(o);
    const den = u32(o + 4);
    return den ? num / den : undefined;
  };

  let exifIfd = 0;
  readIfd(u32(4), (tag, type, count, valPos) => {
    if (tag === 0x8769) exifIfd = u32(valPos);
    else if (tag === 0x0112) out.orientation = u16(valPos);
    else if (tag === 0x010f || tag === 0x0110) {
      const str = count <= 4 ? ascii(v, base + valPos, count) : ascii(v, base + u32(valPos), count);
      if (tag === 0x010f) out.make = str; else out.model = str;
    }
  });
  readIfd(exifIfd, (tag, type, count, valPos) => {
    if (tag === 0x920a && type === 5) out.focalMm = rational(valPos);
    else if (tag === 0xa405 && type === 3) out.focal35Mm = u16(valPos);
  });
  return out;
}

/** 診断欄に出す1行の文章 */
export function describeExif(info) {
  if (!info.ok) return `写真情報：読めません（形式：${info.format}。${info.reason}）`;
  const parts = [`形式：${info.format}`];
  if (info.make || info.model) parts.push(`機種：${[info.make, info.model].filter(Boolean).join(' ')}`);
  parts.push(info.focal35Mm ? `焦点距離（35mm換算）：${info.focal35Mm}mm` : '焦点距離（35mm換算）：記載なし');
  if (info.focalMm) parts.push(`実焦点距離：${info.focalMm.toFixed(2)}mm`);
  return `写真情報：${parts.join(' ／ ')}`;
}
