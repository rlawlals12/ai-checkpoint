/**
 * 사진 가리기 (⑥ 사진 쪽) — 담당: 김지민
 *
 * 사진과 "가릴 사각형 목록"을 받아, 그 자리를 검은 박스로 덮은 새 File을 돌려준다.
 * 사용 기술: Canvas API만 (외부 라이브러리 없음).
 *
 * 약속
 * - 좌표는 "사용자 눈에 보이는 방향"으로 돌린 사진 기준 픽셀이다.
 *   (EXIF 회전을 적용한 모습. OCR도 loadOrientedBitmap()으로 읽은 같은 그림에 돌려야 좌표가 맞는다.)
 * - 사각형 모양: { x, y, w, h }.  tesseract.js의 { x0, y0, x1, y1 }은 fromBBox()로 바꾼다.
 * - 실패하면 원본을 돌려주지 않고 MaskError를 던진다 (fail-closed).
 *   → 호출하는 쪽(pipeline)은 에러가 나면 전송을 막고 알림을 띄워야 한다.
 * - 캔버스로 다시 그려 저장하므로 EXIF(촬영 위치·기기 정보 등)는 새 파일에 남지 않는다.
 */

/** 가림에 실패했을 때 던지는 에러. code로 원인을 구분한다. */
export class MaskError extends Error {
  /** @param {'UNSUPPORTED_TYPE'|'DECODE_FAILED'|'TOO_LARGE'|'NO_CANVAS'|'ENCODE_FAILED'} code */
  constructor(code, message) {
    super(message);
    this.name = 'MaskError';
    this.code = code;
  }
}

/** 지원하는 사진 종류와, 저장할 때 쓸 형식 */
const OUTPUT_TYPE = {
  'image/png': 'image/png',
  'image/jpeg': 'image/jpeg',
  'image/webp': 'image/png', // 가린 뒤에는 손실 없는 png로 저장
};

/** 한 변 최대 픽셀. 브라우저 캔버스 한계(약 16,000)보다 낮게 잡는다. */
export const MAX_SIDE = 12000;
/** JPEG 저장 품질 */
const JPEG_QUALITY = 0.92;

/** tesseract.js의 bbox({x0,y0,x1,y1})를 { x, y, w, h }로 바꾼다. */
export function fromBBox(b) {
  return { x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 };
}

/**
 * 상자 목록을 다듬는다 (순수 계산 — 브라우저 없이 시험 가능).
 *  1) 숫자가 아니거나 크기가 0 이하인 상자를 버린다
 *  2) 여백(pad)을 더한다
 *  3) 사진 밖으로 나간 부분을 잘라낸다
 *  4) 겹치거나 맞닿은 상자를 하나로 합친다
 * @param {{x:number,y:number,w:number,h:number}[]} boxes
 * @param {number} width  사진 너비(px)
 * @param {number} height 사진 높이(px)
 * @param {number} [pad=4] 상자마다 사방에 더할 여백(px)
 * @returns {{x:number,y:number,w:number,h:number}[]} 정수 좌표
 */
export function normalizeBoxes(boxes, width, height, pad = 4) {
  if (!Array.isArray(boxes)) return [];
  const p = Number.isFinite(pad) && pad > 0 ? pad : 0;

  // 왼쪽·위·오른쪽·아래 끝 좌표로 바꿔서 다룬다
  let rects = [];
  for (const b of boxes) {
    if (!b) continue;
    const { x, y, w, h } = b;
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue;
    const left = Math.max(0, Math.floor(x - p));
    const top = Math.max(0, Math.floor(y - p));
    const right = Math.min(width, Math.ceil(x + w + p));
    const bottom = Math.min(height, Math.ceil(y + h + p));
    if (right > left && bottom > top) rects.push({ left, top, right, bottom });
  }

  // 더 이상 합칠 것이 없을 때까지 반복
  let merged = true;
  while (merged) {
    merged = false;
    const next = [];
    for (const r of rects) {
      const hit = next.find(
        (n) => r.left <= n.right && r.right >= n.left && r.top <= n.bottom && r.bottom >= n.top,
      );
      if (hit) {
        hit.left = Math.min(hit.left, r.left);
        hit.top = Math.min(hit.top, r.top);
        hit.right = Math.max(hit.right, r.right);
        hit.bottom = Math.max(hit.bottom, r.bottom);
        merged = true;
      } else {
        next.push({ ...r });
      }
    }
    rects = next;
  }

  return rects.map((r) => ({ x: r.left, y: r.top, w: r.right - r.left, h: r.bottom - r.top }));
}

/**
 * 사진을 "보이는 방향"(EXIF 회전 적용)으로 읽는다.
 * OCR과 가림이 같은 방향의 그림을 쓰도록, 둘 다 이 함수로 읽는다.
 * @param {Blob} file
 * @returns {Promise<ImageBitmap>}
 */
export async function loadOrientedBitmap(file) {
  if (!file || !OUTPUT_TYPE[file.type]) {
    throw new MaskError('UNSUPPORTED_TYPE', `지원하지 않는 파일 종류: ${file && file.type}`);
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (e) {
    throw new MaskError('DECODE_FAILED', `사진을 읽지 못했어요: ${e && e.message}`);
  }
  if (bitmap.width > MAX_SIDE || bitmap.height > MAX_SIDE) {
    bitmap.close();
    throw new MaskError('TOO_LARGE', `사진이 너무 커요 (한 변 ${MAX_SIDE}px 초과)`);
  }
  return bitmap;
}

/** 캔버스를 만든다. 오프스크린 페이지에서는 OffscreenCanvas, 일반 페이지에서는 <canvas>. */
function makeCanvas(width, height) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  }
  throw new MaskError('NO_CANVAS', '캔버스를 만들 수 없는 환경이에요');
}

/** 캔버스 → Blob (OffscreenCanvas와 <canvas> 둘 다 처리) */
function canvasToBlob(canvas, type) {
  const quality = type === 'image/jpeg' ? JPEG_QUALITY : undefined;
  if (typeof canvas.convertToBlob === 'function') return canvas.convertToBlob({ type, quality });
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * 사진의 지정한 자리를 검은 박스로 덮은 새 File을 만든다.
 * @param {File} file 원본 사진 (바꾸지 않는다)
 * @param {{x:number,y:number,w:number,h:number}[]} boxes 가릴 자리 (보이는 방향 기준 px)
 * @param {{pad?: number}} [options] pad: 박스 여백(px), 기본 4
 * @returns {Promise<File>} 새 파일 (이름·종류 유지, 박스를 그린 그림)
 * @throws {MaskError} 읽기·그리기·저장에 실패하면 (원본을 대신 돌려주지 않는다)
 */
export async function maskImageFile(file, boxes, options = {}) {
  const bitmap = await loadOrientedBitmap(file);
  try {
    const { width, height } = bitmap;
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new MaskError('NO_CANVAS', '캔버스를 쓸 수 없어요');

    ctx.drawImage(bitmap, 0, 0);
    ctx.fillStyle = '#000000';
    for (const b of normalizeBoxes(boxes, width, height, options.pad)) {
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }

    const type = OUTPUT_TYPE[file.type];
    const blob = await canvasToBlob(canvas, type);
    if (!blob) throw new MaskError('ENCODE_FAILED', '가린 사진을 저장하지 못했어요');

    // webp는 png로 저장하므로 확장자도 맞춘다
    let name = file.name || 'image';
    if (type !== file.type) name = name.replace(/\.[^./\\]+$/, '') + '.png';
    return new File([blob], name, { type, lastModified: Date.now() });
  } finally {
    bitmap.close();
  }
}