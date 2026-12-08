/**
 * 모듈 ⑤ 확인 UI — 경고 창들
 * 담당: C (이석희)
 *
 * 디자인: Figma "AI 검문소 UI 시안" (PPT 4쪽 ①②④)
 * 사이트 스타일과 섞이지 않도록 Shadow DOM 안에 그린다.
 * 지금은 [임시 화면]: 목록 + 버튼만 있는 최소 모양. TODO(C): Figma 디자인 적용
 */
(function (root) {
  'use strict';

  /** Shadow DOM 틀 만들기 */
  function mount() {
    const host = document.createElement('div');
    host.className = 'ai-gate-host';
    const shadow = host.attachShadow({ mode: 'open' }); // TODO(C): 완성 후 'closed'
    document.documentElement.appendChild(host);
    return { shadow, close: () => host.remove() };
  }

  // [임시 스타일] TODO(C): Figma 색·배지·토글로 바꾸기
  const CSS = `
    .backdrop{position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:2147483647;display:flex;align-items:center;justify-content:center;font:14px sans-serif}
    .card{background:#fff;color:#111;width:min(520px,92vw);border-radius:12px;padding:18px}
    h2{margin:0 0 10px;font-size:16px} li{margin:6px 0} .btns{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}
    .todo{color:#b42318;font-size:12px}
  `;

  /**
   * ① 전송 직전 검문 패널
   * @param {{text:string, findings:import('./types').Finding[]}} args
   * @returns {Promise<import('./types').ReviewResult>}
   */
  function showTextReview({ text, findings }) {
    return new Promise((resolve) => {
      const { shadow, close } = mount();
      // 처음 켜 둘 항목: 항상 가림 + 권장 (경고는 꺼짐)
      const selected = new Set(findings.filter((f) => f.level !== root.AIGate.LEVEL.WARN).map((f) => f.id));
      shadow.innerHTML = `<style>${CSS}</style><div class="backdrop"><div class="card">
        <h2>전송 직전 검문 · ${findings.length}건 발견</h2>
        <ul>${findings.map((f) => `<li><label><input type="checkbox" data-id="${f.id}" ${selected.has(f.id) ? 'checked' : ''}> [단계 ${f.level}] ${f.value} — ${f.reason || ''}</label></li>`).join('')}</ul>
        <p class="todo">TODO(C): 배지·토글·자리표시 미리보기·항상 가림 "확인 한 번 더"·Enter/Esc</p>
        <div class="btns"><button data-a="cancel">취소</button><button data-a="mask">가린 채로 보내기</button></div>
      </div></div>`;
      shadow.querySelectorAll('input[type=checkbox]').forEach((cb) =>
        cb.addEventListener('change', () => (cb.checked ? selected.add(cb.dataset.id) : selected.delete(cb.dataset.id)))
      );
      shadow.querySelectorAll('button[data-a]').forEach((b) =>
        b.addEventListener('click', () => {
          close();
          resolve({ action: b.dataset.a, selectedIds: [...selected] });
        })
      );
    });
  }

  /**
   * ② 이미지·파일 검문 창
   * @param {Array<{file:File, findings:Array, previewUrl:string}>} entries
   * @returns {Promise<{action:'mask'|'cancel', selections:Array<string[]>}>}
   */
  async function showFileReview(entries) {
    // TODO(C): 가린 사진 미리보기 ⇄ 원본 보기, 항목 토글, GPS 안내, "N건 발견 · 완료 X초"
    return { action: 'cancel', selections: entries.map(() => []) };
  }

  /**
   * ④ 글자 읽기 실패 알림: "글자를 읽지 못했어요 — 그래도 보낼까요?"
   * @param {string[]} names
   * @returns {Promise<'retry'|'send'|'cancel'>}
   */
  async function showOcrFailure(names) {
    // TODO(C): [취소] [그래도 보내기] [다시 시도] 창
    return 'cancel';
  }

  /**
   * 보호 꺼짐 경고 띠 (W3)
   * @param {string} message
   */
  function showBanner(message) {
    // TODO(C, W3): 화면 위쪽 붉은 띠 + 자세히 + 닫기
    root.AIGate.log('보호 꺼짐:', message);
  }

  root.AIGate.ui = { showTextReview, showFileReview, showOcrFailure, showBanner };
})(globalThis);
