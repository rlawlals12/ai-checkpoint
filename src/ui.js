/**
 * AI 검문소 - 경고 화면(모달)과 상단 경고 띠
 *
 * 디자인 기준: Figma "AI 검문소 UI 시안" (핵심 화면 ①②④)
 *  ① 전송 직전 검문 패널  → showTextReview
 *  ② 이미지·파일 검문 창  → showFileReview
 *  ④ 보호 꺼짐 경고 띠    → showBanner
 *
 * AI 사이트의 스타일과 섞이지 않도록 Shadow DOM 안에 그린다.
 * 각 함수는 사용자의 선택을 Promise로 돌려준다.
 *
 * 항목 등급 (배지 색 + 글자로 표시)
 *  - 항상 가림(1): 토글이 켜진 채로 잠김 (주민번호, 비밀키, GPS 등)
 *  - 권장(2): 처음에 켜짐, 1클릭으로 끌 수 있음
 *  - 경고(3): 처음에 꺼짐, 1클릭으로 켜서 가릴 수 있음 (이름만 있을 때, 건강 정보 등)
 *
 * 키보드: Enter = 가린 채로 보내기, Esc = 취소
 */
import { AIGateDetector } from './detector.js';

  // Figma 시안의 색·글꼴·간격 (디자인 토큰)
  const CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    .backdrop { position: fixed; inset: 0; background: rgba(15,23,42,.45); z-index: 2147483647;
      display: flex; align-items: center; justify-content: center;
      font-family: "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; color: #111827; }
    .card { background: #fff; width: min(580px, 94vw); max-height: 88vh; overflow: auto; border: 1px solid #E3E8EF;
      border-radius: 14px; box-shadow: 0 16px 48px rgba(15,23,42,.28); outline: none; }
    .head { display: flex; align-items: center; gap: 8px; padding: 12px 18px; background: #F7F9FC; position: sticky; top: 0; z-index: 1; }
    .head h2 { flex: 1; margin: 0; font-size: 15px; font-weight: 700; color: #0F172A; }
    .head .count { font-size: 13px; font-weight: 700; color: #1D4ED8; }
    .body { padding: 14px 18px 0; display: flex; flex-direction: column; gap: 10px; }

    .row { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1px solid #D6DEE6; border-radius: 10px; background: #fff; }
    .row.off { background: #FAFBFC; }
    .row .col { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .row .main { font-size: 14px; font-weight: 700; color: #0F172A; display: flex; gap: 6px; align-items: baseline; min-width: 0; }
    .row .main .val { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
    .row .main .to { color: #1D4ED8; white-space: nowrap; }
    .row.off .main .to { color: #6B7280; font-weight: 400; }
    .row .why { font-size: 11px; color: #6B7280; line-height: 1.4; }
    .row .meta { font-size: 11px; color: #6B7280; }
    .confirm { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 6px; padding: 8px 10px; border-radius: 8px;
      background: #FFF4F4; border: 1px solid #F5C2C2; font-size: 12px; color: #8A1C1C; }
    .confirm span { flex: 1; min-width: 180px; }
    .lock { font-size: 11px; color: #B42318; white-space: nowrap; }
    .where { font-size: 11px; color: #374151; background: #F3F4F6; border-radius: 6px; padding: 1px 6px; white-space: nowrap; font-weight: 400; }

    .badge { flex: none; width: 72px; text-align: center; font-size: 12px; font-weight: 700; padding: 4px 0; border-radius: 6px; white-space: nowrap; }
    .badge.short { width: 44px; }
    .l1 { background: #FDE2E2; color: #B42318; } .l2 { background: #FEF3C7; color: #92400E; }
    .l3 { background: #EEF1F5; color: #374151; } .hid { background: #F3E8FF; color: #7E22CE; }

    .switch { flex: none; width: 40px; height: 22px; border-radius: 11px; border: 0; padding: 3px; background: #D1D5DB; cursor: pointer;
      display: flex; align-items: center; justify-content: flex-start; transition: background .15s; }
    .switch::after { content: ''; width: 16px; height: 16px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
    .switch[aria-checked="true"] { background: #2563EB; justify-content: flex-end; }
    .switch:disabled { cursor: not-allowed; opacity: .55; }
    .switch[aria-checked="true"].locked { opacity: .8; }
    .switch:focus-visible, button:focus-visible { outline: 2px solid #93B4F5; outline-offset: 2px; }

    .foot { position: sticky; bottom: 0; background: #fff; padding: 12px 18px 12px; display: flex; flex-direction: column; gap: 10px; }
    .actions { display: flex; align-items: center; gap: 8px; }
    .actions .safe { flex: 1; font-size: 13px; color: #374151; }
    .caption { border-top: 1px solid #E5E7EB; padding-top: 8px; text-align: center; font-size: 12px; color: #6B7280; }
    .btn { font: inherit; font-size: 13px; font-weight: 700; padding: 8px 16px; border-radius: 8px; cursor: pointer; white-space: nowrap; }
    .btn.primary { background: #0F2341; color: #fff; border: 1px solid #0F2341; }
    .btn.secondary { background: #fff; color: #111827; border: 1px solid #D6DEE6; }
    .btn.accent { background: #E8F0FE; color: #1D4ED8; border: 1px solid #93B4F5; cursor: default; }
    .btn.danger { background: #fff; color: #B42318; border: 1px solid #DC2626; }
    .btn.small { padding: 4px 10px; font-size: 12px; }

    .file { border: 1px solid #E3E8EF; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 10px; }
    .file h3 { margin: 0; font-size: 14px; font-weight: 700; color: #0F172A; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .kind { font-size: 11px; font-weight: 700; color: #1D4ED8; background: #E8F0FE; border-radius: 6px; padding: 1px 6px; }
    .kind.bad { color: #B42318; background: #FDE2E2; }
    .img { display: flex; gap: 16px; align-items: flex-start; }
    .img .preview { flex: none; width: 250px; display: flex; flex-direction: column; gap: 6px; }
    .img .preview img { width: 250px; max-height: 260px; object-fit: contain; border-radius: 10px; border: 1px solid #E5E7EB; background: #F3F4F6; display: block; }
    .img .preview .which { font-size: 11px; color: #6B7280; }
    .img .list { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
    .img .list h4 { margin: 0; font-size: 15px; font-weight: 700; color: #0F172A; }
    .mini { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    .mini .label { flex: 1; min-width: 0; display: flex; flex-direction: column; }
    .mini .label b { font-weight: 400; color: #111827; }
    .mini .label span { font-size: 11px; color: #6B7280; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chips { display: flex; gap: 8px; justify-content: flex-end; flex-wrap: wrap; }
    .note { font-size: 12px; color: #6B7280; margin: 0; line-height: 1.5; }
    .fail { display: flex; flex-direction: column; gap: 4px; background: #FEE2E2; border: 1px solid #DC2626; border-radius: 10px; padding: 12px 14px; color: #B42318; font-size: 13px; }
    .fail span { font-size: 12px; color: #7F1D1D; }
    .note.warn { color: #9A6700; }
    .caution { background: #FFF7E6; border: 1px solid #F5B94A; border-radius: 10px; padding: 10px 12px; color: #8A4B00; font-size: 12px; line-height: 1.5; }
    .ok { font-size: 13px; color: #15803D; margin: 0; }
    label.inc { display: flex; gap: 10px; align-items: center; font-size: 13px; }
    .spinner { padding: 22px 24px; font-size: 14px; color: #374151; display: flex; gap: 10px; align-items: center; }
    .spinner::before { content: ''; width: 16px; height: 16px; border-radius: 50%; border: 2px solid #D6DEE6; border-top-color: #2563EB; animation: spin .8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .banner { position: fixed; top: 8px; left: 50%; transform: translateX(-50%); width: min(720px, 96vw); z-index: 2147483646;
      background: #FEE2E2; border: 1px solid #DC2626; border-radius: 10px; padding: 10px 14px; color: #B42318;
      font: 13px "Noto Sans KR", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; box-shadow: 0 6px 20px rgba(15,23,42,.15); }
    .banner .line { display: flex; align-items: center; gap: 10px; }
    .banner .msg { flex: 1; font-weight: 700; }
    .banner .more { margin: 8px 0 0; color: #7F1D1D; line-height: 1.5; font-size: 12px; }
    .banner .close { background: none; border: 0; color: #B42318; cursor: pointer; font-size: 16px; padding: 0 4px; }
  `;

  function mount() {
    const host = document.createElement('div');
    host.className = 'ai-gate-host';
    // AI 사이트에서는 closed로 숨기고, 데모 페이지에서는 시연·테스트를 위해 open으로 열 수 있다.
    const shadow = host.attachShadow({ mode: globalThis.AIGateUI_SHADOW_MODE || 'closed' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    document.documentElement.appendChild(host);
    return { host, shadow, close: () => host.remove() };
  }

  function el(tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'class') e.className = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of [].concat(children)) if (c) e.appendChild(c);
    return e;
  }

  const BADGE = { 1: ['항상 가림', '항상'], 2: ['권장', '권장'], 3: ['경고', '경고'] };
  function badge(f, short) {
    if (f.badge) return el('span', { class: `badge hid ${short ? 'short' : ''}`, text: short ? '숨김' : '숨은 명령' });
    const [long, s] = BADGE[f.level];
    return el('span', { class: `badge l${f.level} ${short ? 'short' : ''}`, text: short ? s : long });
  }

  /** 경고 창에 보여줄 값. 주민번호·카드·비밀키는 화면에서도 일부만 보여준다. */
  function displayValue(f) {
    if (f.display) return f.display; // 숨은 글자: 눈에 안 보이므로 탐지기가 만든 설명("보이지 않는 글자 3개")을 보여준다
    const v = String(f.value || '');
    if (f.type === 'RRN') return `${v.slice(0, 8)}******`;
    if (f.type === 'CARD') return `**** ${v.replace(/\D/g, '').slice(-4)}`;
    if (f.type === 'SECRET') return v.length > 10 ? `${v.slice(0, 6)}…` : '******';
    return v.length > 40 ? `${v.slice(0, 40)}…` : v;
  }

  /** 토글 스위치 (켜짐 = 가림) */
  function toggle(on, disabled, onChange) {
    const b = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(on), disabled, title: disabled ? '반드시 가리는 항목이에요' : '눌러서 가림 켜기/끄기' });
    b.addEventListener('click', () => {
      const next = b.getAttribute('aria-checked') !== 'true';
      b.setAttribute('aria-checked', String(next));
      onChange(next);
    });
    return b;
  }

  /**
   * 항목 토글. 2주차 결정(PPT 3쪽):
   *  - 항상 가림: 미리 가리고 잠금. 풀려면 "확인 한 번 더" (아래에 확인 줄이 뜸)
   *  - 가리기 권장·경고: 1클릭으로 켜고 끔
   *  - fixed 항목(예: PDF 작성자 정보)은 풀 수 없음
   * @param {HTMLElement} confirmHost  확인 줄을 붙일 곳
   */
  function guardedToggle(f, selected, confirmHost, onChange) {
    const sw = el('button', { class: 'switch', role: 'switch', 'aria-checked': String(selected.has(f.id)), disabled: !!f.fixed });
    sw.title = f.fixed ? '이 항목은 항상 지워져요' : f.level === 1 ? '항상 가리는 항목이에요. 풀려면 확인이 한 번 더 필요해요' : '눌러서 가림 켜기/끄기';
    const set = (on) => {
      sw.setAttribute('aria-checked', String(on));
      on ? selected.add(f.id) : selected.delete(f.id);
      onChange && onChange(on);
    };
    sw.addEventListener('click', () => {
      const turningOff = selected.has(f.id);
      if (turningOff && f.level === 1) {
        if (confirmHost.querySelector('.confirm')) return;
        const box = el('div', { class: 'confirm', role: 'alert' }, [
          el('span', { text: '유출되면 피해가 큰 정보예요. 정말 가리지 않고 보낼까요?' }),
          el('button', { class: 'btn danger small', text: '풀기', onclick: () => (box.remove(), set(false)) }),
          el('button', { class: 'btn secondary small', text: '그대로 가리기', onclick: () => box.remove() }),
        ]);
        confirmHost.appendChild(box);
        box.querySelector('.secondary').focus();
        return;
      }
      set(!turningOff);
    });
    return sw;
  }

  const initialSelection = (findings) => new Set(findings.filter((f) => f.level !== 3).map((f) => f.id));

  /**
   * 항목 한 줄: [배지] 값 → [자리표시] / 이유 · [토글]
   * placeholderOf(f): 켜졌을 때 바뀔 자리표시 문자열
   */
  function itemRow(f, selected, placeholderOf, onChange) {
    const row = el('div', { class: 'row' });
    const to = el('span', { class: 'to' });
    const refresh = () => {
      const on = selected.has(f.id);
      row.classList.toggle('off', !on);
      to.textContent = on ? `→ ${placeholderOf(f)}` : '· 그대로 보냄';
    };
    const main = el('div', { class: 'main' }, [el('span', { class: 'val', text: displayValue(f), title: f.label }), to]);
    const col = el('div', { class: 'col' }, [
      main,
      el('div', { class: 'why', text: `이유: ${f.reason || f.label}` }),
      f.where ? el('div', { class: 'meta' }, [el('span', { class: 'where', text: `${f.label} · ${f.where}` })]) : null,
    ]);
    const sw = guardedToggle(f, selected, col, () => {
      refresh();
      onChange && onChange();
    });
    row.append(badge(f), col, sw);
    refresh();
    return { row, refresh };
  }

  /** 모달 공통: 머리글 · 내용 · 하단(안내 + 버튼 + 키보드 안내). Enter/Esc 처리 */
  function modal({ title, count, bodyChildren, primaryLabel, onDone }) {
    const { shadow, close } = mount();
    let finished = false;
    const done = (action) => {
      if (finished) return;
      finished = true;
      close();
      onDone(action);
    };
    const primary = el('button', { class: 'btn primary', text: primaryLabel, onclick: () => done('mask') });
    const card = el('div', { class: 'card', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, tabindex: '-1' }, [
      el('div', { class: 'head' }, [el('h2', { text: title }), count ? el('span', { class: 'count', text: count }) : null]),
      el('div', { class: 'body' }, bodyChildren),
      el('div', { class: 'foot' }, [
        el('div', { class: 'actions' }, [
          el('span', { class: 'safe', text: '🔒 내 브라우저 안에서만 검사했어요' }),
          el('button', { class: 'btn secondary', text: '취소', onclick: () => done('cancel') }),
          primary,
        ]),
        el('div', { class: 'caption', text: 'Enter = 보내기 · Esc = 취소' }),
      ]),
    ]);
    const backdrop = el('div', { class: 'backdrop' }, [card]);
    backdrop.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        done('cancel');
      } else if (e.key === 'Enter' && !e.isComposing && !(e.target instanceof HTMLButtonElement && e.target !== primary)) {
        // 토글·취소 버튼에 초점이 있을 때 Enter는 그 버튼을 누르는 것으로 둔다
        e.preventDefault();
        e.stopPropagation();
        done('mask');
      }
    });
    shadow.appendChild(backdrop);
    primary.focus();
    return { close: () => done('cancel') };
  }

  /**
   * ① 글 검사 결과 화면 (전송 직전 검문 패널)
   * @returns {Promise<{action:'mask'|'cancel', selectedIds:string[]}>}
   */
  function showTextReview({ text, findings, existingMap }) {
    const D = AIGateDetector;
    return new Promise((resolve) => {
      const selected = initialSelection(findings);
      // 자리표시 번호는 실제로 가릴 때와 같은 규칙(D.mask)으로 미리 계산한다
      let phOf = {};
      const recompute = () => {
        const { map } = D.mask(text, findings, selected, existingMap);
        phOf = {};
        for (const [ph, v] of Object.entries(map)) phOf[v] = ph;
      };
      recompute();
      const rows = [];
      // 숨은 글자·명령형 문구(자리표시 이름이 없는 종류)는 자리표시 대신 지워지므로 '삭제'로 보여준다
      const placeholderOf = (f) => phOf[f.value] || ((D.TYPES[f.type] || {}).tag ? `[${D.TYPES[f.type].tag}]` : f.type === 'HIDDEN' || f.type === 'INJECTION' ? '삭제' : '[보호]');
      for (const f of findings) {
        rows.push(
          itemRow(f, selected, placeholderOf, () => {
            recompute();
            rows.forEach((r) => r.refresh());
          })
        );
      }
      modal({
        title: '전송 직전 검문',
        count: `${findings.length}건 발견`,
        bodyChildren: rows.map((r) => r.row),
        primaryLabel: '가린 채로 보내기',
        onDone: (action) => resolve({ action, selectedIds: [...selected] }),
      });
    });
  }

  /** "검사 중" 표시. {close, update(text)}를 돌려준다. */
  function showLoading(message) {
    const { shadow, close } = mount();
    const p = el('div', { class: 'spinner', text: message });
    shadow.appendChild(el('div', { class: 'backdrop' }, [el('div', { class: 'card' }, [p])]));
    const api = () => close();
    api.update = (t) => (p.textContent = t);
    return api;
  }

  const KIND_TEXT = { image: '사진', pdf: 'PDF', docx: 'Word', pptx: 'PowerPoint', xlsx: 'Excel', hwpx: '한글', text: '텍스트', hwp: '한글(예전 형식)', other: '검사 못 함', error: '검사 실패' };
  const tagOf = (f) => {
    const t = (AIGateDetector.TYPES[f.type] || {}).tag;
    return t ? `[${t}]` : f.type === 'HIDDEN' ? '삭제' : f.type === 'META' ? '삭제' : '가림';
  };

  /**
   * ② 파일(사진·문서) 검사 결과 화면
   * @param {Array} entries  AIGateFiles.analyze() 결과
   * @param {(index:number, selected:Set<string>) => Promise<string|null>} renderPreview  가린 사진 미리보기 URL
   * @returns {Promise<{action:'mask'|'cancel', selections:Array<Set<string>>, include:Set<number>}>}
   */
  function showFileReview(entries, renderPreview, opts = {}) {
    return new Promise((resolve) => {
      const selections = entries.map((e) => initialSelection(e.findings || []));
      const include = new Set();
      const total = entries.reduce((s, e) => s + (e.findings || []).length, 0);
      const allImages = entries.every((e) => e.kind === 'image');

      const blocks = entries.map((e, i) => {
        const sel = selections[i];
        const head = el('h3', {}, [el('span', { text: e.file.name || `파일 ${i + 1}` }), el('span', { class: `kind ${e.supported ? '' : 'bad'}`, text: KIND_TEXT[e.kind] || e.kind })]);
        const children = [head];
        const visible = (e.findings || []).filter((f) => f.type !== 'GPS' && f.type !== 'EXIF');
        const hadGps = (e.findings || []).some((f) => f.type === 'GPS' || f.type === 'EXIF');

        if (e.kind === 'image') {
          // 원본 ⇄ 가린 사진 미리보기 + 오른쪽 목록 (Figma ②)
          const img = el('img', { alt: 'AI에 보낼 사진 미리보기' });
          const which = el('span', { class: 'which', text: 'AI에 보낼 사진 (검은 박스 + 자리표시)' });
          let maskedUrl = null;
          let showingOriginal = false;
          let seq = 0;
          let paintGps = () => {};
          const rerender = async () => {
            paintGps(); // 가릴 부분이 바뀌면 GPS 안내 문구도 다시 맞춘다
            const my = ++seq;
            const url = await renderPreview(i, sel);
            if (my !== seq || !url) return;
            maskedUrl = url;
            if (!showingOriginal) img.src = url;
          };
          const viewBtn = el('button', { class: 'btn secondary small', text: '원본 보기' });
          viewBtn.addEventListener('click', () => {
            showingOriginal = !showingOriginal;
            img.src = showingOriginal ? e.previewUrl : maskedUrl || e.previewUrl;
            viewBtn.textContent = showingOriginal ? '가린 사진 보기' : '원본 보기';
            which.textContent = showingOriginal ? '원본 (보내지 않아요)' : 'AI에 보낼 사진 (검은 박스 + 자리표시)';
          });
          const list = el('div', { class: 'list' }, [el('h4', { text: visible.length ? `찾은 항목 ${visible.length}건` : '사진 속 개인정보 없음' })]);
          for (const f of visible) {
            const label = el('div', { class: 'label' }, [el('b', { text: f.label.split(' · ')[0] }), el('span', { text: `${displayValue(f)} → ${tagOf(f)}` })]);
            const wrap = el('div', {});
            const sw = guardedToggle(f, sel, wrap, () => rerender());
            wrap.appendChild(el('div', { class: 'mini', title: f.reason || '' }, [badge(f, true), label, sw]));
            list.appendChild(wrap);
          }
          children.push(el('div', { class: 'img' }, [el('div', { class: 'preview' }, [img, which]), list]));
          // 위치 정보(GPS): 가리기 권장 — 토글을 끄면 지우지 않고 보낼 수 있다
          const gpsF = (e.findings || []).find((f) => f.type === 'GPS' || f.type === 'EXIF');
          let gpsChip = null;
          if (gpsF) {
            // 글자(gpsLabel)와 토글을 감싼 상자(gpsChip)를 다른 변수로 둔다.
            // 같은 변수를 쓰면 토글을 끌 때 상자 전체 글자가 바뀌면서 토글이 지워져 다시 켤 수 없었다.
            const gpsLabel = el('span', { class: 'btn accent small' });
            const what = gpsF.type === 'GPS' ? 'GPS' : '사진 정보';
            const paint = () => {
              const on = sel.has(gpsF.id);
              // 가릴 부분이 하나라도 켜져 있으면 사진을 새로 그리므로 GPS도 함께 지워진다 (files.js clean)
              const redraw = (e.findings || []).some((f) => f.boxes && f.boxes.length && sel.has(f.id));
              gpsLabel.textContent = on ? `${what}를 지웠어요` : redraw ? `가린 부분이 있어 ${what}도 함께 지워져요` : `${what}를 지우지 않아요`;
              gpsLabel.title = !on && redraw ? '검은 박스를 그리려고 사진을 새로 만들면 위치·촬영 정보는 남지 않아요. 원본 그대로 보내려면 가릴 항목을 모두 끄세요.' : '';
              gpsLabel.className = on || redraw ? 'btn accent small' : 'btn secondary small';
            };
            paintGps = paint;
            const gsw = guardedToggle(gpsF, sel, list, () => paint());
            gsw.title = gpsF.reason;
            paint();
            gpsChip = el('span', { class: 'mini' }, [gsw, gpsLabel]);
          }
          children.push(el('div', { class: 'chips' }, [viewBtn, gpsChip]));
          rerender();
        } else if (visible.length) {
          for (const f of visible) children.push(itemRow(f, sel, tagOf, null).row);
        } else if (e.supported) {
          children.push(el('p', { class: 'ok', text: '찾은 개인정보가 없어요.' }));
        }
        // 글자를 제대로 못 읽었을 수 있다는 경고 (OCR 품질 점검) — 조용히 넘어가지 않도록 눈에 띄게
        for (const w of e.warnings || []) children.push(el('div', { class: 'caution', role: 'alert', text: `⚠️ ${w}` }));
        for (const n of e.notes || []) children.push(el('p', { class: `note ${e.supported ? '' : 'warn'}`, text: `※ ${n}` }));
        if (!e.supported) {
          const sw = toggle(false, false, (on) => (on ? include.add(i) : include.delete(i)));
          children.push(el('label', { class: 'inc' }, [sw, el('span', { text: '이 파일도 검사 없이 그대로 보내기' })]));
        }
        return el('div', { class: 'file' }, children);
      });

      modal({
        title: allImages ? '이미지 검문 (OCR)' : '파일 검문',
        count: (total ? `${total}건 발견` : '확인 완료') + (opts.elapsedMs ? ` · 완료 ${(opts.elapsedMs / 1000).toFixed(1)}초` : ''),
        bodyChildren: blocks,
        primaryLabel: allImages ? '가린 사진으로 올리기' : '가린 파일로 올리기',
        onDone: (action) => resolve({ action, selections, include }),
      });
    });
  }

  /**
   * 글자 읽기 실패 알림 (PPT 4쪽 ④) — 사진 OCR이 실패했을 때 조용히 넘어가지 않는다.
   * @param {string[]} names  실패한 사진 이름
   * @returns {Promise<'retry'|'send'|'cancel'>}
   */
  function showOcrFailure(names) {
    return new Promise((resolve) => {
      const { shadow, close } = mount();
      let finished = false;
      const done = (v) => {
        if (finished) return;
        finished = true;
        close();
        resolve(v);
      };
      const retry = el('button', { class: 'btn primary', text: '다시 시도', onclick: () => done('retry') });
      const card = el('div', { class: 'card', role: 'alertdialog', 'aria-label': '글자 읽기 실패' }, [
        el('div', { class: 'head' }, [el('h2', { text: '글자 읽기 실패' }), el('span', { class: 'count', text: `사진 ${names.length}장` })]),
        el('div', { class: 'body' }, [
          el('div', { class: 'fail' }, [
            el('strong', { text: '글자를 읽지 못했어요 — 사진을 검사하지 못했어요. 그래도 보낼까요?' }),
            el('span', { text: names.join(', ') }),
          ]),
          el('p', { class: 'note', text: '다시 시도해도 안 되면, 사진 속에 개인정보가 없는지 직접 확인한 뒤 보내세요. 그대로 보내도 위치 정보(GPS)는 지워요.' }),
        ]),
        el('div', { class: 'foot' }, [
          el('div', { class: 'actions' }, [
            el('span', { class: 'safe', text: '' }),
            el('button', { class: 'btn secondary', text: '취소', onclick: () => done('cancel') }),
            el('button', { class: 'btn danger', text: '그래도 보내기', onclick: () => done('send') }),
            retry,
          ]),
          el('div', { class: 'caption', text: 'Enter = 다시 시도 · Esc = 취소' }),
        ]),
      ]);
      const backdrop = el('div', { class: 'backdrop' }, [card]);
      backdrop.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') (e.preventDefault(), e.stopPropagation(), done('cancel'));
      });
      shadow.appendChild(backdrop);
      retry.focus();
    });
  }

  /**
   * ④ 페이지 위쪽 경고 띠 (예: 보호 꺼짐). 같은 key로 다시 부르면 내용만 바꾼다.
   * detail을 주면 "자세히" 버튼으로 펼쳐 볼 수 있다.
   */
  const banners = new Map();
  const dismissed = new Set(); // 사용자가 닫은 띠는 다시 문제가 생기기 전까지 띄우지 않는다
  function showBanner(key, message, detail) {
    if (dismissed.has(key)) return;
    if (banners.has(key)) {
      banners.get(key).msg.textContent = message;
      return;
    }
    const { shadow, close } = mount();
    const msg = el('span', { class: 'msg', text: message });
    const more = el('p', { class: 'more', text: detail || '' });
    more.hidden = true;
    const moreBtn = detail
      ? el('button', {
          class: 'btn danger small',
          text: '자세히',
          onclick: () => {
            more.hidden = !more.hidden;
            moreBtn.textContent = more.hidden ? '자세히' : '접기';
          },
        })
      : null;
    shadow.appendChild(
      el('div', { class: 'banner', role: 'alert' }, [
        el('div', { class: 'line' }, [msg, moreBtn, el('button', { class: 'close', text: '✕', title: '닫기', 'aria-label': '닫기', onclick: () => hideBanner(key, true) })]),
        more,
      ])
    );
    banners.set(key, { close, msg });
  }
  function hideBanner(key, byUser) {
    if (byUser) dismissed.add(key);
    else dismissed.delete(key);
    const b = banners.get(key);
    if (b) {
      b.close();
      banners.delete(key);
    }
  }

  export const AIGateUI = { showTextReview, showFileReview, showOcrFailure, showLoading, showBanner, hideBanner };
