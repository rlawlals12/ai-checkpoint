"""AI 답변 복원 시험 (PR 7) — 확장을 올린 크롬에서 가짜 ChatGPT 페이지로 확인한다.
실행: npm run build → python3 tests/e2e_restore.py   (크롬 위치를 지정하려면 CHROME_PATH=...)
실제 AI 사이트에 접속하지 않는다. 주소만 같은 가짜 페이지를 띄우고, 가짜 번호만 쓴다.

확인하는 것
 1) 보통 자리표시          [전화1]
 2) 마크다운 이스케이프     \\[전화1\\]
 3) 전각 괄호·띄어쓰기      ［전화 1］
 4) 글자 노드가 나뉨        [전 + <b>화</b> + 1]
 5) 스트리밍(조금씩 써짐)    "[전" → "[전화1]로 연락드릴게요"
 6) 가림 보기 ⇄ 원문 보기 전환이 나뉜 노드에서도 원래대로 돌아오는지
"""
import asyncio, os, sys, tempfile
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(ROOT, '.output', 'chrome-mv3')  # 먼저 npm run build
PHONE = '010-1234-5678'  # 가짜 번호

PAGE = '''<!doctype html><html><head><meta charset="utf-8"></head><body>
<div id="ed" class="ProseMirror" contenteditable="true" style="border:1px solid #999;min-height:40px"></div>
<button id="send" data-testid="send-button">보내기</button>
<div id="answers"></div>
<script>
window.__sent = [];
const ed = () => document.querySelector('#ed');
function send() { __sent.push(ed().innerText); ed().innerHTML = ''; }
document.querySelector('#send').addEventListener('click', send);
ed().addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
// AI 답변 흉내: html을 문단 하나로 붙인다
window.addAnswer = (id, html) => { const p = document.createElement('p'); p.id = id; p.innerHTML = html; document.getElementById('answers').appendChild(p); };
// 스트리밍 흉내: 글자 노드 하나의 글을 조금씩 늘린다 (실제 사이트처럼 nodeValue를 통째로 바꿈)
window.streamAnswer = async (id, full, step, ms) => {
  const p = document.createElement('p'); p.id = id; const t = document.createTextNode(''); p.appendChild(t);
  document.getElementById('answers').appendChild(p);
  for (let i = step; i < full.length + step; i += step) { t.nodeValue = full.slice(0, i); await new Promise(r => setTimeout(r, ms)); }
};
</script></body></html>'''


async def shadow_click(cdp, page, starts):
    """검문소 화면(Shadow DOM) 안에서 글자가 starts로 시작하는 버튼을 누른다"""
    doc = await cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
    found = []

    def walk(n, inside=False):
        inside = inside or 'ai-gate-host' in ' '.join(n.get('attributes', []))
        if inside and n.get('nodeName') == 'BUTTON' and any((c.get('nodeValue') or '').startswith(starts) for c in n.get('children', [])):
            found.append(n)
        for c in n.get('children', []) + n.get('shadowRoots', []):
            walk(c, inside)

    walk(doc['root'])
    if not found:
        raise RuntimeError('버튼을 못 찾음: ' + starts)
    box = await cdp.send('DOM.getBoxModel', {'backendNodeId': found[0]['backendNodeId']})
    q = box['model']['content']
    await page.mouse.click((q[0] + q[2]) / 2, (q[1] + q[5]) / 2)


async def main():
    fails = []

    def check(name, got, want):
        ok = got == want
        print(('통과' if ok else '실패'), name, '|', repr(got), '' if ok else f'(기대: {want!r})')
        if not ok:
            fails.append(name)

    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            tempfile.mkdtemp(), executable_path=os.environ.get('CHROME_PATH') or None, headless=True,
            args=['--headless=new', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-sandbox'])
        if not ctx.service_workers:
            await ctx.wait_for_event('serviceworker')

        async def handler(route):
            if route.request.url == 'https://chatgpt.com/':
                return await route.fulfill(status=200, content_type='text/html; charset=utf-8', body=PAGE)
            await route.abort()  # 그 밖의 주소는 막는다 (밖으로 나가는 요청 없음)

        await ctx.route('**/*', handler)
        page = await ctx.new_page()
        cdp = await ctx.new_cdp_session(page)
        await page.goto('https://chatgpt.com/')
        await asyncio.sleep(0.8)

        # 번호를 보내서 [전화1] 대응표를 만든다
        await page.locator('#ed').click()
        await page.keyboard.type(f'제 번호는 {PHONE} 입니다')
        await page.keyboard.press('Enter')
        await asyncio.sleep(0.8)
        await shadow_click(cdp, page, '가린 ')
        await asyncio.sleep(0.8)
        check('보낸 글은 가려져 있음', (await page.evaluate('window.__sent'))[-1], '제 번호는 [전화1] 입니다')

        cases = [
            ('a1', '[전화1]로 연락드릴게요', '보통 자리표시'),
            ('a2', '\\[전화1\\]로 연락드릴게요', '마크다운 이스케이프'),
            ('a3', '［전화 1］로 연락드릴게요', '전각 괄호 + 띄어쓰기'),
            ('a4', '[전<b>화</b>1]로 연락드릴게요', '글자 노드가 나뉨'),
        ]
        for id_, html, _ in cases:
            await page.evaluate('([i, h]) => addAnswer(i, h)', [id_, html])
        await page.evaluate("streamAnswer('a5', '[전화1]로 연락드릴게요', 2, 120)")
        await asyncio.sleep(2.5)  # 스트리밍이 끝나고 300ms 뒤 복원될 때까지

        want = f'{PHONE}로 연락드릴게요'
        for id_, _, name in cases + [('a5', '', '스트리밍')]:
            check(name, await page.inner_text(f'#{id_}'), want)

        # 가림 보기 → 원문 보기 전환
        await shadow_click(cdp, page, '가림 보기')
        await asyncio.sleep(0.4)
        check('가림 보기: 나뉜 노드도 원래 글로', await page.inner_text('#a4'), '[전화1]로 연락드릴게요')
        check('가림 보기: 이스케이프도 원래 글로', await page.inner_text('#a2'), '\\[전화1\\]로 연락드릴게요')
        await shadow_click(cdp, page, '원문 보기')
        await asyncio.sleep(0.4)
        check('원문 보기로 되돌림', await page.inner_text('#a4'), want)

        # 입력창 안의 자리표시는 절대 바꾸지 않는다
        await page.locator('#ed').click()
        await page.keyboard.type('[전화1] 이거 맞아?')
        await asyncio.sleep(0.8)
        check('입력창은 그대로', await page.inner_text('#ed'), '[전화1] 이거 맞아?')
        await ctx.close()

    print('\n결과:', '모두 통과' if not fails else f'{len(fails)}개 실패 → {fails}')
    sys.exit(1 if fails else 0)


asyncio.run(main())
