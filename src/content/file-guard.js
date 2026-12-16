/**
 * 2) 파일 가로채기 — 붙여넣기 · 끌어다 놓기 · 첨부 버튼
 * 원본 파일이 사이트로 가기 전에 막고, 검사해서 가린 파일로 바꿔 다시 넣는다.
 * 실제 검사·가리기는 src/files.js 가 맡는다.
 */
import { AIGateFiles as FILES } from '../files.js';
import { AIGateDetector as D } from '../detector.js';
import { AIGateUI as UI } from '../ui.js';

/** 이 길이를 넘는 글은 붙여넣을 때 바로 검사한다 (사이트가 첨부로 바꾸는 기준보다 작게) */
const LONG_PASTE = 1000;

export function installFileGuard(ctx) {
  const { log, state, recordStats, block, on } = ctx;

  // ---------------------------------------------------------------------------
  // 2) 파일 가로채기 (붙여넣기 / 끌어다 놓기 / 첨부 버튼) — 사진·문서·텍스트 파일
  // ---------------------------------------------------------------------------
  const filesOf = (fileList) => [...(fileList || [])];

  /** 검사 → 결과 화면 → 보낼 파일. 취소면 null */
  async function reviewFiles(files) {
    const r = await FILES.review(files, { customWords: state.customWords, map: state.map });
    if (!r) return null;
    state.map = r.map;
    recordStats(r.masked);
    return r.files;
  }

  function toDataTransfer(files) {
    const dt = new DataTransfer();
    files.forEach((f) => dt.items.add(f));
    return dt;
  }

  /** 우리가 다시 보내는 이벤트는 검사하지 않고 그대로 통과시킨다 */
  function redispatch(target, makeEvent) {
    state.bypass = true;
    try {
      target.dispatchEvent(makeEvent());
    } finally {
      state.bypass = false;
    }
  }

  /** 긴 글 붙여넣기: 사이트가 첨부로 바꾸면 보낼 때 검사할 수 없으므로 여기서 검사한다 */
  async function reviewLongText(e) {
    const text = e.clipboardData?.getData('text/plain') || '';
    if (text.length < LONG_PASTE) return;
    if (state.reviewing) return block(e);
    const findings = D.detect(text, { customWords: state.customWords, hidden: true });
    if (!findings.length) return;
    block(e);
    const target = e.target;
    state.reviewing = true;
    try {
      const { action, selectedIds } = await UI.showTextReview({ text, findings, existingMap: state.map });
      if (action !== 'mask') return;
      const { masked, map } = D.mask(text, findings, selectedIds, state.map);
      state.map = map;
      recordStats(findings.filter((f) => selectedIds.includes(f.id)));
      const dt = new DataTransfer();
      dt.setData('text/plain', masked);
      const paste = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
      target.focus?.();
      redispatch(target, () => paste);
      if (!paste.defaultPrevented) document.execCommand('insertText', false, masked);
    } finally {
      state.reviewing = false;
    }
  }

  // 붙여넣기
  on('paste', async (e) => {
    if (!state.enabled || state.bypass) return;
    const files = filesOf(e.clipboardData?.files);
    if (!files.length) return reviewLongText(e);
    block(e);
    log(`붙여넣은 파일 ${files.length}개 가로챔`);
    const target = e.target;
    const toSend = await reviewFiles(files);
    if (!toSend || !toSend.length) return;
    redispatch(target, () => new ClipboardEvent('paste', { clipboardData: toDataTransfer(toSend), bubbles: true, cancelable: true }));
  });

  /**
   * 사이트의 "여기에 놓으세요" 화면 닫기.
   * drop을 막으면 사이트는 끌기가 끝난 걸 몰라서 그 화면이 우리 창 위에 계속 남는다.
   * 파일이 없는 끌기 종료 신호(dragleave · 빈 drop · dragend)를 보내 사이트가 스스로 닫게 한다.
   * 빈 drop에는 파일이 없어서 아무것도 올라가지 않는다.
   */
  function endSiteDrag(target) {
    const opts = () => ({ bubbles: true, cancelable: true, dataTransfer: new DataTransfer() });
    for (const type of ['dragleave', 'drop', 'dragend']) {
      redispatch(type === 'dragend' ? document : target, () => new DragEvent(type, opts()));
    }
  }

  // 끌어다 놓기: drop을 막아야 원본이 올라가지 않는다
  on('drop', async (e) => {
    if (!state.enabled || state.bypass) return;
    const files = filesOf(e.dataTransfer?.files);
    if (!files.length) return;
    block(e);
    log(`끌어다 놓은 파일 ${files.length}개 가로챔`);
    const target = e.target;
    endSiteDrag(target);
    const toSend = await reviewFiles(files);
    if (!toSend || !toSend.length) return;
    redispatch(target, () => new DragEvent('drop', { dataTransfer: toDataTransfer(toSend), bubbles: true, cancelable: true }));
  });

  // 첨부 버튼: 페이지가 'input' 또는 'change' 어느 쪽으로 파일을 읽어도 막는다
  async function onFilePicked(e) {
    const input = e.target;
    if (!state.enabled || state.bypass) return;
    if (!(input instanceof HTMLInputElement) || input.type !== 'file') return;
    const files = filesOf(input.files);
    if (!files.length) return;

    block(e);
    if (state.pendingInputs.has(input)) return; // 같은 선택에서 온 두 번째 신호
    state.pendingInputs.add(input);
    log(`첨부 버튼 파일 ${files.length}개 가로챔 (${e.type})`);

    try {
      // 'input' 다음에 바로 오는 'change'도 막을 수 있도록 한 박자 기다린다
      await new Promise((r) => setTimeout(r, 0));
      const toSend = await reviewFiles(files);
      if (!toSend || !toSend.length) {
        input.value = '';
        return;
      }
      input.files = toDataTransfer(toSend).files;
      redispatch(input, () => new Event('input', { bubbles: true }));
      redispatch(input, () => new Event('change', { bubbles: true }));
    } finally {
      state.pendingInputs.delete(input);
    }
  }
  on('input', onFilePicked);
  on('change', onFilePicked);
}
