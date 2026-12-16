/**
 * 2) 파일 가로채기 — 붙여넣기 · 끌어다 놓기 · 첨부 버튼
 * 원본 파일이 사이트로 가기 전에 막고, 검사해서 가린 파일로 바꿔 다시 넣는다.
 * 실제 검사·가리기는 src/files.js 가 맡는다.
 */
import { AIGateFiles as FILES } from '../files.js';
import { AIGateDetector as D } from '../detector.js';
import { AIGateUI as UI } from '../ui.js';
import * as SITE from '../adapters/index.js';
import { isConnected } from './state.js';
import { showDisconnected } from './protection.js';

/** 이 길이를 넘는 글은 붙여넣을 때 바로 검사한다 (사이트가 첨부로 바꾸는 기준보다 작게) */
const LONG_PASTE = 1000;

export function installFileGuard(ctx) {
  const { site, log, state, recordStats, block, on } = ctx;

  // ---------------------------------------------------------------------------
  // 2) 파일 가로채기 (붙여넣기 / 끌어다 놓기 / 첨부 버튼) — 사진·문서·텍스트 파일
  // ---------------------------------------------------------------------------
  const filesOf = (fileList) => [...(fileList || [])];

  /** 검사 → 결과 화면 → 보낼 파일. 취소면 null */
  async function reviewFiles(files) {
    if (!isConnected()) {
      UI.hideBanner('disconnected'); // 전에 닫았어도 다시 보이게
      showDisconnected();
      return null; // 검사할 수 없으므로 첨부하지 않는다
    }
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

  /** 첨부 칸에 파일을 넣고 사이트에 알린다 */
  function putInInput(input, files) {
    input.files = toDataTransfer(files).files;
    redispatch(input, () => new Event('input', { bubbles: true }));
    redispatch(input, () => new Event('change', { bubbles: true }));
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
    const at = { x: e.clientX, y: e.clientY };
    endSiteDrag(target);
    const toSend = await reviewFiles(files);
    if (!toSend || !toSend.length) return;
    // 사이트가 다시 보낸 drop을 받지 않으면 첨부 칸으로 넣는다 (첨부 버튼과 같은 길)
    const input = site.dropViaInput ? SITE.findFileInput(site, toSend) : null;
    log(`가린 파일 ${toSend.length}개 보냄 → ${input ? '첨부 칸' : '끌어다 놓기'} (첨부 칸 ${document.querySelectorAll('input[type="file"]').length}개, 놓은 곳 ${target.isConnected ? '있음' : '사라짐'})`);
    if (input) putInInput(input, toSend);
    else await resendDrop(target, at, toSend);
  });

  /**
   * 가린 파일을 다시 끌어다 놓기.
   * 처음 놓은 곳(target)이 사이트의 "여기에 놓으세요" 상자였으면, 검사하는 동안 그 상자는 이미 사라졌다.
   * 사라진 요소에 보낸 이벤트는 React 같은 화면 프레임워크(페이지 뿌리에서 이벤트를 받음)에 닿지 않아 파일이 없어진다.
   * 그래서 사라졌으면 실제 끌기처럼 dragenter → dragover → drop 순서로 다시 보내고, 놓는 곳은 그 자리에 지금 있는 요소로 한다.
   */
  async function resendDrop(target, at, toSend) {
    const dt = toDataTransfer(toSend);
    const drag = (type, el) => redispatch(el, () => new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }));
    if (target.isConnected) return drag('drop', target);
    const start = SITE.findEditor(site) || document.body;
    drag('dragenter', start); // 사이트가 "놓을 곳" 상자를 다시 만들게 한다
    await new Promise((r) => setTimeout(r, 50));
    const spot = document.elementFromPoint(at.x, at.y) || start;
    drag('dragenter', spot);
    drag('dragover', spot);
    drag('drop', spot);
    log('처음 놓은 곳이 사라져 다시 끌어다 놓기로 보냄');
  }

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
      putInInput(input, toSend);
    } finally {
      state.pendingInputs.delete(input);
    }
  }
  on('input', onFilePicked);
  on('change', onFilePicked);
}
