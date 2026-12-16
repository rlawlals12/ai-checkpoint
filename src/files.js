/**
 * AI 검문소 - 보낼 파일 검사 (사진 · 문서 · 텍스트 파일)
 *
 * AI 사이트에 파일을 올리는 순간 가로채서:
 *  1) 종류를 나눈다: 사진 / 문서(PDF·Word·PPT·Excel·한글 hwpx) / 텍스트 파일 / 검사할 수 없는 파일
 *  2) 각각 검사한다: 사진은 OCR·GPS, 문서는 오프스크린 문서 엔진, 텍스트 파일은 글 검사기
 *  3) 결과 화면에서 사용자가 항목을 고르면, 고른 항목만 가린 새 파일을 만들어 돌려준다
 *
 * 자리표시 번호(map)는 글·사진·문서가 함께 쓴다. 그래야 답변 속 [이름1]을 어디서 왔든 복원할 수 있다.
 */
import { AIGateDetector } from './detector.js';
import { AIGateImage } from './image.js';
import { AIGateUI } from './ui.js';

  const DOC_EXT = new Set(['pdf', 'docx', 'pptx', 'xlsx', 'hwpx']);
  const TEXT_EXT = new Set(['txt', 'md', 'csv', 'tsv', 'json', 'log', 'xml', 'html', 'htm', 'yml', 'yaml', 'ini', 'env', 'sql', 'js', 'ts', 'py', 'java', 'c', 'cpp', 'h', 'cs', 'go', 'rb', 'php', 'sh', 'kt', 'swift', 'rs']);
  const OLD_OFFICE = { doc: 'docx', ppt: 'pptx', xls: 'xlsx' };

  const extOf = (name) => ((name || '').match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();

  function classify(file) {
    const ext = extOf(file.name);
    if (DOC_EXT.has(ext)) return ext;
    if (/^image\/(jpeg|png|webp|gif|bmp)$/.test(file.type)) return 'image';
    if (TEXT_EXT.has(ext) || (file.type.startsWith('text/') && ext !== 'svg')) return 'text';
    if (ext === 'hwp') return 'hwp';
    return 'other';
  }

  /** data URL → 바이트 (페이지 보안 정책에 막히지 않도록 fetch 대신 직접 푼다) */
  function dataUrlToBytes(dataUrl) {
    const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  /** 글 파일 읽기: UTF-8이 아니면 한글 Windows 기본 형식(CP949)으로 읽는다 */
  async function readText(file) {
    const buf = await file.arrayBuffer();
    const [a, b] = new Uint8Array(buf);
    if (a === 0xff && b === 0xfe) return new TextDecoder('utf-16le').decode(buf);
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buf);
    } catch (_) {
      return new TextDecoder('euc-kr').decode(buf);
    }
  }

  const send = (msg) => chrome.runtime.sendMessage({ target: 'background', ...msg });

  /**
   * 파일들을 검사한다.
   * @returns {Promise<Array<{file, kind, supported, findings, notes, previewUrl?, sessionId?, text?}>>}
   */
  async function analyze(files, { customWords = [], onProgress } = {}) {
    const D = AIGateDetector;
    const IMG = AIGateImage;
    const out = [];
    for (const [i, file] of files.entries()) {
      onProgress && onProgress(`${i + 1}/${files.length} · ${file.name} 검사 중…`);
      const kind = classify(file);
      try {
        if (kind === 'image') {
          const r = await IMG.analyzeImage(file, { customWords });
          const notes = r.ocrAvailable ? [] : ['사진 속 글자를 읽지 못해 위치 정보만 확인했어요.'];
          // 글자는 읽었지만 흐려서 제대로 못 읽었을 수 있을 때: 결과 화면에 눈에 띄는 경고를 띄운다
          const warnings = [];
          const q = r.ocrQuality;
          if (q && q.lowQuality) {
            warnings.push(`사진이 흐리거나 기울어서 글자를 제대로 읽지 못한 부분이 많아요 (평균 확신도 ${Math.round(q.avgConfidence)}%). 개인정보를 놓쳤을 수 있으니, 가린 사진 미리보기를 꼭 확인하세요.`);
          }
          if (q && q.unsure.length) {
            warnings.push(`${q.unsure.map((u) => `'${u.label}'`).join(', ')} 옆 글자를 제대로 읽지 못해 가려 두었어요. 개인정보가 아니면 풀어도 돼요.`);
          }
          out.push({ file, kind, supported: true, findings: r.findings, notes, warnings, previewUrl: r.previewUrl, ocrFailed: !r.ocrAvailable });
        } else if (DOC_EXT.has(kind)) {
          const dataUrl = await IMG.fileToDataUrl(file);
          const res = await send({ type: 'DOC_ANALYZE', name: file.name, dataUrl, customWords });
          if (!res || !res.ok) throw new Error(res?.error || '문서 엔진이 응답하지 않아요');
          out.push({ file, kind, supported: true, findings: res.findings, notes: res.notes || [], warnings: res.warnings || [], sessionId: res.sessionId });
        } else if (kind === 'text') {
          const text = await readText(file);
          const findings = D.detect(text, { customWords });
          out.push({ file, kind, supported: true, findings, notes: [], text });
        } else if (kind === 'hwp') {
          out.push({ file, kind, supported: false, findings: [], notes: ['예전 한글 형식(.hwp)은 검사할 수 없어요. 한글에서 [다른 이름으로 저장] → hwpx 또는 PDF로 저장해 올려주세요.'] });
        } else {
          const ext = extOf(file.name);
          const tip = OLD_OFFICE[ext] ? ` ${ext} 대신 ${OLD_OFFICE[ext]}로 저장해 올리면 검사할 수 있어요.` : '';
          out.push({ file, kind: 'other', supported: false, findings: [], notes: [`이 형식(${ext || '알 수 없음'})은 검사할 수 없어요.${tip} 개인정보가 없는지 직접 확인한 뒤 보내세요.`] });
        }
      } catch (e) {
        out.push({ file, kind: 'error', supported: false, findings: [], notes: [`검사하지 못했어요: ${e.message || e}`] });
      }
    }
    return out;
  }

  /**
   * 결과 화면을 띄워야 하는지 (false면 화면 없이 바로 보낸다)
   * 찾은 항목이 없어도 경고(흐린 사진, 검사하지 못한 페이지 등)가 있으면 반드시 보여준다.
   */
  function needsReview(entries) {
    return entries.some((e) => !e.supported || (e.findings && e.findings.length) || (e.warnings && e.warnings.length));
  }

  /** 사진 미리보기 (원래 map은 건드리지 않는다) */
  async function previewImage(entry, selected, map) {
    const file = await AIGateImage.renderImage(entry.file, entry.findings, selected, { ...map });
    return URL.createObjectURL(file);
  }

  /**
   * 사용자가 고른 대로 가린 파일을 만든다.
   * @returns {Promise<{files: File[], map: Object, masked: Array}>}
   */
  async function clean(entries, selections, include, map) {
    const D = AIGateDetector;
    const newMap = { ...map };
    const files = [];
    const masked = [];
    for (const [i, e] of entries.entries()) {
      const sel = selections[i] || new Set();
      const chosen = (e.findings || []).filter((f) => f.fixed || sel.has(f.id));
      masked.push(...chosen);
      if (e.kind === 'image') {
        // 위치 정보(GPS)도 끄고 가릴 글자도 없으면 원본을 그대로 보낸다 (다시 저장하면 GPS가 지워지므로)
        const keepMeta = (e.findings || []).some((f) => (f.type === 'GPS' || f.type === 'EXIF') && !sel.has(f.id));
        const anyBox = (e.findings || []).some((f) => f.boxes && f.boxes.length && sel.has(f.id));
        files.push(keepMeta && !anyBox ? e.file : await AIGateImage.renderImage(e.file, e.findings, sel, newMap));
      } else if (e.sessionId) {
        const res = await send({ type: 'DOC_CLEAN', sessionId: e.sessionId, selectedIds: [...sel], map: newMap });
        if (!res || !res.ok) throw new Error(res?.error || '문서를 가리지 못했어요');
        Object.assign(newMap, res.map);
        files.push(new File([dataUrlToBytes(res.dataUrl)], res.name, { type: res.mime }));
      } else if (e.kind === 'text') {
        if (!chosen.length) files.push(e.file);
        else {
          const r = D.mask(e.text, e.findings, sel, newMap);
          Object.assign(newMap, r.map);
          files.push(new File([r.masked], e.file.name.replace(/(\.[^.]+)?$/, '_검문소$1'), { type: e.file.type || 'text/plain' }));
        }
      } else if (include.has(i)) {
        files.push(e.file);
      }
    }
    return { files, map: newMap, masked };
  }

  /** "검사 중" 표시를 띄운 채로 일을 하고, 끝나면 닫는다 */
  async function withLoading(message, work) {
    const loading = AIGateUI.showLoading(message);
    try {
      return await work((t) => loading.update(t));
    } finally {
      loading();
    }
  }

  /** 취소했을 때 문서 엔진의 검사 기록을 지운다 */
  function release(entries) {
    for (const e of entries) if (e.sessionId) send({ type: 'DOC_RELEASE', sessionId: e.sessionId }).catch(() => {});
  }

  /**
   * 한 번에: 검사 → 결과 화면 → 가린 파일.
   * @returns {Promise<{files: File[], map: Object, masked: Array} | null>}  null이면 보내지 않음(취소)
   */
  async function review(files, { customWords = [], map = {} } = {}) {
    const UI = AIGateUI;
    const started = performance.now();
    let entries = await withLoading('보내려는 파일을 검사하는 중이에요…', (update) => analyze(files, { customWords, onProgress: update }));

    // 글자 읽기 실패 알림 (2주차 PPT 4쪽 ④): 조용히 통과시키지 않고 다시 시도하거나, 알고도 보내게 한다
    for (;;) {
      const failed = entries.filter((e) => e.ocrFailed);
      if (!failed.length) break;
      const choice = await UI.showOcrFailure(failed.map((e) => e.file.name));
      if (choice === 'cancel') {
        release(entries);
        return null;
      }
      if (choice === 'send') break;
      // 다시 시도: 실패한 사진만 다시 검사
      const again = await withLoading('사진 속 글자를 다시 읽는 중이에요…', (update) => analyze(failed.map((e) => e.file), { customWords, onProgress: update }));
      entries = entries.map((e) => (e.ocrFailed ? again[failed.indexOf(e)] : e));
    }
    const elapsedMs = performance.now() - started;

    if (!needsReview(entries)) {
      // 찾은 게 없어도 사진은 숨은 정보(EXIF)를 지운 새 파일로 보낸다
      const r = await clean(entries, entries.map(() => new Set()), new Set(), map);
      return r;
    }
    const { action, selections, include } = await UI.showFileReview(entries, (i, sel) => previewImage(entries[i], sel, map), { elapsedMs });
    if (action === 'cancel') {
      release(entries);
      return null;
    }
    if (action === 'raw') {
      release(entries);
      return { files, map, masked: [] };
    }
    const working = UI.showLoading('고른 항목을 가리는 중이에요…');
    try {
      return await clean(entries, selections, include, map);
    } finally {
      working();
    }
  }

  export const AIGateFiles = { classify, analyze, needsReview, clean, release, review };
