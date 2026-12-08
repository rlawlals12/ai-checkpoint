/**
 * AI 검문소 - 가린 자리에 자리표시 그리기 (사진·PDF 공용)
 *
 * 개인정보 부분을 검은 박스로 완전히 덮고, 그 위에 흰 글씨로 [이름1] 같은 자리표시를 적는다.
 * 흐리게(blur) 처리하면 글자가 복원될 수 있어서 쓰지 않는다.
 * AI는 사진에서도 자리표시를 읽으므로, 답변에 나온 [이름1]을 내 화면에서 원래 값으로 되돌릴 수 있다.
 */
(function (root) {
  'use strict';

  const FONT = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif';

  /**
   * @param {CanvasRenderingContext2D} ctx
   * @param {{x0,y0,x1,y1}} box  캔버스 좌표
   * @param {string} label  예: [이름1]
   */
  function drawPlaceholder(ctx, box, label) {
    const pad = Math.max(2, Math.round((box.y1 - box.y0) * 0.15));
    const x = Math.floor(box.x0 - pad);
    const y = Math.floor(box.y0 - pad);
    const w = Math.ceil(box.x1 - box.x0 + pad * 2);
    const h = Math.ceil(box.y1 - box.y0 + pad * 2);

    ctx.save();
    ctx.fillStyle = '#111111'; // 검은 박스 (Figma 시안 ②)
    ctx.fillRect(x, y, w, h);

    // 상자 안에 들어가도록 글자 크기를 맞춘다 (너무 작으면 상자 높이에 맞춤)
    let size = Math.max(8, Math.floor(h * 0.7));
    ctx.font = `bold ${size}px ${FONT}`;
    const tw = ctx.measureText(label).width;
    if (tw > w * 0.94) {
      size = Math.max(8, Math.floor((size * w * 0.94) / tw));
      ctx.font = `bold ${size}px ${FONT}`;
    }
    ctx.fillStyle = '#ffffff'; // 흰 글씨 자리표시
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.fillText(label, x + w / 2, y + h / 2, w * 0.96);
    ctx.restore();
  }

  root.AIGateDraw = { drawPlaceholder };
})(globalThis);
