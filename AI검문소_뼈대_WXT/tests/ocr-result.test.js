import { describe, it, expect } from 'vitest';
import { flattenBlocks } from '../src/ocr-result.js';

const word = (text, x0, y0, x1, y1, confidence = 90) => ({ text, bbox: { x0, y0, x1, y1 }, confidence });

describe('flattenBlocks', () => {
  it('blocks → paragraphs → lines → words 를 줄 목록으로 편다', () => {
    const blocks = [
      {
        paragraphs: [
          {
            lines: [
              { words: [word('이름:', 0, 0, 40, 20), word('홍길동', 50, 0, 100, 20)] },
              { words: [word('010-1234-5678', 0, 30, 130, 50)] },
            ],
          },
        ],
      },
    ];
    const out = flattenBlocks(blocks);
    expect(out).toHaveLength(2);
    expect(out[0].text).toBe('이름: 홍길동');
    expect(out[0].words[1].bbox).toEqual({ x0: 50, y0: 0, x1: 100, y1: 20 });
    expect(out[1].words[0].text).toBe('010-1234-5678');
  });

  it('여러 블록·문단을 순서대로 이어 붙인다', () => {
    const blocks = [
      { paragraphs: [{ lines: [{ words: [word('A', 0, 0, 5, 5)] }] }] },
      { paragraphs: [{ lines: [{ words: [word('B', 0, 10, 5, 15)] }] }, { lines: [{ words: [word('C', 0, 20, 5, 25)] }] }] },
    ];
    expect(flattenBlocks(blocks).map((l) => l.text)).toEqual(['A', 'B', 'C']);
  });

  it('block 아래에 바로 lines가 있어도 읽는다', () => {
    const blocks = [{ lines: [{ words: [word('X', 0, 0, 5, 5)] }] }];
    expect(flattenBlocks(blocks).map((l) => l.text)).toEqual(['X']);
  });

  it('빈 글자·위치가 이상한 단어는 버린다', () => {
    const blocks = [
      {
        paragraphs: [
          {
            lines: [
              {
                words: [
                  word('  ', 0, 0, 5, 5),
                  word('ok', 0, 0, 5, 5),
                  word('zero', 10, 10, 10, 20),
                  word('nan', NaN, 0, 5, 5),
                  { text: 'nobox' },
                  null,
                ],
              },
            ],
          },
        ],
      },
    ];
    const out = flattenBlocks(blocks);
    expect(out).toHaveLength(1);
    expect(out[0].words.map((w) => w.text)).toEqual(['ok']);
  });

  it('단어가 하나도 없는 줄은 버린다', () => {
    expect(flattenBlocks([{ paragraphs: [{ lines: [{ words: [] }, {}] }] }])).toEqual([]);
  });

  it('confidence가 숫자가 아니면 null', () => {
    const out = flattenBlocks([{ paragraphs: [{ lines: [{ words: [{ text: 'a', bbox: { x0: 0, y0: 0, x1: 1, y1: 1 } }] }] }] }]);
    expect(out[0].words[0].confidence).toBe(null);
  });

  it('blocks가 없거나 배열이 아니면 빈 배열', () => {
    expect(flattenBlocks(null)).toEqual([]);
    expect(flattenBlocks(undefined)).toEqual([]);
    expect(flattenBlocks('x')).toEqual([]);
  });
});