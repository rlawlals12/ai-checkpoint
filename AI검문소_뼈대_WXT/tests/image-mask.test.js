import { describe, it, expect } from 'vitest';
import { normalizeBoxes, fromBBox, MaskError } from '../src/image-mask.js';

// 브라우저(캔버스)가 필요 없는 순수 계산만 시험한다.
// 실제로 그려지는지는 확장을 올려서 눈으로 확인한다 (docs 참고).

describe('fromBBox', () => {
  it('tesseract bbox를 x,y,w,h로 바꾼다', () => {
    expect(fromBBox({ x0: 10, y0: 20, x1: 60, y1: 50 })).toEqual({ x: 10, y: 20, w: 50, h: 30 });
  });
});

describe('normalizeBoxes', () => {
  const W = 200;
  const H = 100;

  it('목록이 아니면 빈 배열', () => {
    expect(normalizeBoxes(null, W, H)).toEqual([]);
    expect(normalizeBoxes(undefined, W, H)).toEqual([]);
  });

  it('숫자가 아니거나 크기가 0 이하인 상자는 버린다', () => {
    const out = normalizeBoxes(
      [
        { x: NaN, y: 0, w: 10, h: 10 },
        { x: 0, y: 0, w: 0, h: 10 },
        { x: 0, y: 0, w: 10, h: -5 },
        null,
      ],
      W,
      H,
      0,
    );
    expect(out).toEqual([]);
  });

  it('여백을 더한다', () => {
    expect(normalizeBoxes([{ x: 50, y: 40, w: 20, h: 10 }], W, H, 4)).toEqual([
      { x: 46, y: 36, w: 28, h: 18 },
    ]);
  });

  it('사진 밖으로 나간 부분은 잘라낸다', () => {
    expect(normalizeBoxes([{ x: -10, y: -10, w: 30, h: 30 }], W, H, 0)).toEqual([
      { x: 0, y: 0, w: 20, h: 20 },
    ]);
    expect(normalizeBoxes([{ x: 190, y: 90, w: 50, h: 50 }], W, H, 0)).toEqual([
      { x: 190, y: 90, w: 10, h: 10 },
    ]);
  });

  it('사진 완전히 밖에 있는 상자는 버린다', () => {
    expect(normalizeBoxes([{ x: 300, y: 10, w: 20, h: 20 }], W, H, 0)).toEqual([]);
  });

  it('겹치는 상자는 하나로 합친다', () => {
    const out = normalizeBoxes(
      [
        { x: 10, y: 10, w: 30, h: 20 },
        { x: 30, y: 15, w: 30, h: 20 },
      ],
      W,
      H,
      0,
    );
    expect(out).toEqual([{ x: 10, y: 10, w: 50, h: 25 }]);
  });

  it('맞닿은 상자도 합친다', () => {
    const out = normalizeBoxes(
      [
        { x: 10, y: 10, w: 20, h: 20 },
        { x: 30, y: 10, w: 20, h: 20 },
      ],
      W,
      H,
      0,
    );
    expect(out).toEqual([{ x: 10, y: 10, w: 40, h: 20 }]);
  });

  it('떨어진 상자는 따로 둔다', () => {
    const out = normalizeBoxes(
      [
        { x: 10, y: 10, w: 10, h: 10 },
        { x: 100, y: 50, w: 10, h: 10 },
      ],
      W,
      H,
      0,
    );
    expect(out).toHaveLength(2);
  });

  it('A-B가 겹치고 B-C가 겹치면 셋 다 하나로 (순서와 상관없이)', () => {
    const boxes = [
      { x: 0, y: 0, w: 20, h: 10 },
      { x: 60, y: 0, w: 20, h: 10 },
      { x: 15, y: 0, w: 50, h: 10 },
    ];
    expect(normalizeBoxes(boxes, W, H, 0)).toEqual([{ x: 0, y: 0, w: 80, h: 10 }]);
  });

  it('소수 좌표는 바깥쪽으로 올려서 정수로 만든다 (글자가 삐져나오지 않게)', () => {
    const out = normalizeBoxes([{ x: 10.4, y: 10.4, w: 10.2, h: 10.2 }], W, H, 0);
    expect(out).toEqual([{ x: 10, y: 10, w: 11, h: 11 }]);
  });

  it('pad가 이상한 값이면 0으로 본다', () => {
    expect(normalizeBoxes([{ x: 10, y: 10, w: 10, h: 10 }], W, H, -3)).toEqual([
      { x: 10, y: 10, w: 10, h: 10 },
    ]);
    expect(normalizeBoxes([{ x: 10, y: 10, w: 10, h: 10 }], W, H, NaN)).toEqual([
      { x: 10, y: 10, w: 10, h: 10 },
    ]);
  });
});

describe('MaskError', () => {
  it('code를 가진다', () => {
    const e = new MaskError('DECODE_FAILED', 'x');
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe('DECODE_FAILED');
  });
});