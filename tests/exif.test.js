import { describe, it, expect } from 'vitest';
import { readExif, describeExif } from '../src/exif.js';

// 最小のJPEG+EXIFを組み立てる（リトルエンディアン）
function buildJpeg({ focal35 = 26, focalNum = 6765, focalDen = 1000, make = 'Apple', model = 'iPhone 16e', orientation = 1 } = {}) {
  const bytes = [];
  const push = (...b) => bytes.push(...b);
  const u16 = (n) => [n & 255, (n >> 8) & 255];
  const u32 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255];
  const str = (s) => [...new TextEncoder().encode(s), 0];
  // TIFFを先に組む（オフセットはTIFF先頭から）
  const tiff = [];
  const t = (...b) => tiff.push(...b);
  t(0x49, 0x49, 42, 0, ...u32(8)); // ヘッダ、IFD0は8
  const makeBytes = str(make);
  const modelBytes = str(model);
  // IFD0：4エントリ（Make, Model, Orientation, ExifIFD）
  const ifd0Len = 2 + 4 * 12 + 4;
  const makeOff = 8 + ifd0Len;
  const modelOff = makeOff + makeBytes.length;
  const exifIfdOff = modelOff + modelBytes.length;
  t(...u16(4));
  t(...u16(0x010f), ...u16(2), ...u32(makeBytes.length), ...u32(makeOff));
  t(...u16(0x0110), ...u16(2), ...u32(modelBytes.length), ...u32(modelOff));
  t(...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation), 0, 0);
  t(...u16(0x8769), ...u16(4), ...u32(1), ...u32(exifIfdOff));
  t(...u32(0));
  t(...makeBytes, ...modelBytes);
  // ExifIFD：2エントリ（FocalLength: 有理数, FocalLengthIn35mm: SHORT）
  const exifLen = 2 + 2 * 12 + 4;
  const ratOff = exifIfdOff + exifLen;
  t(...u16(2));
  t(...u16(0x920a), ...u16(5), ...u32(1), ...u32(ratOff));
  t(...u16(0xa405), ...u16(3), ...u32(1), ...u16(focal35), 0, 0);
  t(...u32(0));
  t(...u32(focalNum), ...u32(focalDen));
  const payload = [...str('Exif').slice(0, 4), 0, 0, ...tiff];
  push(0xff, 0xd8);
  push(0xff, 0xe1, ...[(payload.length + 2) >> 8, (payload.length + 2) & 255], ...payload);
  push(0xff, 0xda, 0, 2, 0xff, 0xd9);
  return new Uint8Array(bytes).buffer;
}

describe('readExif', () => {
  it('JPEGのEXIFから、焦点距離（35mm換算・実焦点距離）・機種・向きを読める', () => {
    const r = readExif(buildJpeg({ focal35: 26, focalNum: 6765, focalDen: 1000 }));
    expect(r.ok).toBe(true);
    expect(r.focal35Mm).toBe(26);
    expect(r.focalMm).toBeCloseTo(6.765, 3);
    expect(r.make).toBe('Apple');
    expect(r.model).toBe('iPhone 16e');
    expect(r.orientation).toBe(1);
    expect(describeExif(r)).toContain('26mm');
  });

  it('EXIFのないJPEGは「読めない」と理由を返す', () => {
    const buf = new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2, 0xff, 0xd9, 0, 0, 0, 0]).buffer;
    const r = readExif(buf);
    expect(r.ok).toBe(false);
    expect(r.reason).toContain('EXIF');
  });

  it('HEICは読めない旨を返す', () => {
    const b = new Uint8Array(16);
    b.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]); // ....ftypheic
    const r = readExif(b.buffer);
    expect(r.ok).toBe(false);
    expect(r.format).toContain('HEIC');
  });

  it('壊れたデータでも例外にならない', () => {
    expect(readExif(new Uint8Array(4).buffer).ok).toBe(false);
    const bad = buildJpeg();
    expect(() => readExif(bad.slice(0, 40))).not.toThrow();
  });
});
