/**
 * 사이트 요소 시험 (Vitest) — 담당: C (이석희)
 * 선택자가 실제 화면과 맞는지는 브라우저에서 확인 (docs/사이트_요소_확인.md)
 * 여기서는 주소 구분과 값 모양만 확인한다.
 */
import { describe, it, expect } from 'vitest';
import { ADAPTERS, adapterFor, isChatPage } from '../src/adapters/index.js';

describe('지금 사이트 찾기', () => {
  it('ChatGPT 두 주소', () => {
    expect(adapterFor('chatgpt.com').name).toBe('ChatGPT');
    expect(adapterFor('chat.openai.com').name).toBe('ChatGPT');
  });
  it('Claude', () => expect(adapterFor('claude.ai').name).toBe('Claude'));
  it('지원하지 않는 사이트는 null', () => expect(adapterFor('gemini.google.com')).toBeNull());
});

describe('대화 화면 구분 (보호 꺼짐 경고용)', () => {
  const gpt = adapterFor('chatgpt.com');
  const claude = adapterFor('claude.ai');
  it('ChatGPT 대화 화면', () => {
    expect(isChatPage(gpt, '/')).toBe(true);
    expect(isChatPage(gpt, '/c/abc123')).toBe(true);
  });
  it('ChatGPT 설정·로그인은 대화 화면 아님', () => {
    expect(isChatPage(gpt, '/settings')).toBe(false);
    expect(isChatPage(gpt, '/auth/login')).toBe(false);
  });
  it('Claude 대화 화면', () => {
    expect(isChatPage(claude, '/new')).toBe(true);
    expect(isChatPage(claude, '/chat/abc')).toBe(true);
    expect(isChatPage(claude, '/project/abc')).toBe(true);
  });
  it('Claude 목록·설정은 대화 화면 아님', () => {
    expect(isChatPage(claude, '/recents')).toBe(false);
    expect(isChatPage(claude, '/settings')).toBe(false);
  });
});

describe('사이트 파일 모양', () => {
  for (const a of ADAPTERS) {
    it(`${a.name}: 필요한 항목이 모두 있음`, () => {
      for (const key of ['name', 'hosts', 'editor', 'sendButton', 'answer', 'fileInput']) expect(a[key]).toBeTruthy();
    });
  }
});
