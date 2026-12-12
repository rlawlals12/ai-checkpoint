"""AI 사이트 흉내 페이지로 콘텐츠 스크립트(보낼 때 가로채기)를 시험한다.
실행: pip install playwright && playwright install chromium && python3 tests/e2e_sites.py
실제 AI 사이트에 접속하지 않고, 주소만 같은 가짜 페이지를 띄워 시험한다. 실제 개인정보는 쓰지 않는다."""
import asyncio, json, os, sys, tempfile
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); EXT = os.path.join(ROOT, '.output', 'chrome-mv3')  # 먼저 npm run build
OUT = os.path.join(ROOT, 'tests', 'e2e_out'); os.makedirs(OUT, exist_ok=True)

def mock(editor_html, send_html, enter_sends=True):
    return f'''<!doctype html><html><head><meta charset="utf-8"></head><body style="font-family:sans-serif">
<h3>가짜 AI 사이트</h3>{editor_html}{send_html}<input type="file" id="up" multiple>
<div id="answer" data-message-author-role="assistant"></div>
<div id="dropzone" style="display:none;position:fixed;inset:0;background:rgba(255,255,255,.85);z-index:50">무엇이든 추가하세요</div>
<script>
// ChatGPT 끌어다 놓기 화면 흉내 (react-dropzone 방식: 들어온 요소 목록이 비거나 drop이 오면 닫힘)
window.__dropped=null; let dragTargets=[];
const dz=()=>document.getElementById('dropzone');
document.addEventListener('dragenter',e=>{{ dragTargets.push(e.target); dz().style.display='block'; }});
document.addEventListener('dragleave',e=>{{ dragTargets=dragTargets.filter(t=>t!==e.target); if(!dragTargets.length) dz().style.display='none'; }});
document.addEventListener('dragover',e=>e.preventDefault());
document.addEventListener('drop',e=>{{ e.preventDefault(); dragTargets=[]; dz().style.display='none'; const f=[...(e.dataTransfer?.files||[])]; if(f.length) window.__dropped=f.map(x=>x.name+':'+x.size); }});
window.__sent=[]; window.__files=null;
const ed=()=>document.querySelector('#ed');
const text=()=>ed().tagName==='TEXTAREA'?ed().value:ed().innerText;
function send(){{ const t=text(); __sent.push(t); const m=t.match(/\\[전화\\d+\\]/); document.getElementById('answer').textContent='AI 답변: '+(m?m[0]:'?')+'로 연락드릴게요'; if(ed().tagName==='TEXTAREA') ed().value=''; else ed().innerHTML=''; }}
document.querySelector('#send').addEventListener('click',send);
{"ed().addEventListener('keydown',e=>{ if(e.key==='Enter'&&!e.shiftKey){ e.preventDefault(); send(); } });" if enter_sends else ""}
document.getElementById('up').addEventListener('change',e=>{{ window.__files=[...e.target.files].map(f=>f.name+':'+f.size); }});
</script></body></html>'''

SITES = {
 'https://chatgpt.com/': mock('<div id="ed" class="ProseMirror" contenteditable="true" style="border:1px solid #999;min-height:40px"></div>', '<button id="send" data-testid="send-button">보내기</button>'),
 'https://claude.ai/new': mock('<div id="ed" class="ProseMirror" contenteditable="true" style="border:1px solid #999;min-height:40px"></div>', '<button id="send" aria-label="Send message">↑</button>'),
}
NOT_SUPPORTED = 'https://gemini.google.com/app'   # 지원 안 함: 검문소가 동작하지 않아야 함
NOEDITOR = 'https://claude.ai/chat/no-editor-test'   # 대화 화면인데 입력창이 없음 → 보호 꺼짐

async def shadow_texts(cdp):
    doc = await cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
    out = []
    def walk(n, in_host=False):
        if n.get('nodeType') == 3 and in_host and n.get('nodeValue','').strip(): out.append(n['nodeValue'].strip())
        h = in_host or ('ai-gate-host' in ' '.join(n.get('attributes', [])))
        for c in n.get('children', []) + n.get('shadowRoots', []): walk(c, h)
    walk(doc['root']); return out

async def click_shadow_button(cdp, page, label):
    doc = await cdp.send('DOM.getDocument', {'depth': -1, 'pierce': True})
    target = None
    def walk(n, in_host=False):
        nonlocal target
        h = in_host or ('ai-gate-host' in ' '.join(n.get('attributes', [])))
        if h and n.get('nodeName') == 'BUTTON' and any((c.get('nodeValue') or '') == label or (label == 'PRIMARY' and (c.get('nodeValue') or '').startswith('가린 ')) for c in n.get('children', [])): target = n
        for c in n.get('children', []) + n.get('shadowRoots', []): walk(c, h)
    walk(doc['root'])
    if not target: raise RuntimeError('button not found: ' + label)
    await cdp.send('DOM.scrollIntoViewIfNeeded', {'backendNodeId': target['backendNodeId']})
    box = await cdp.send('DOM.getBoxModel', {'backendNodeId': target['backendNodeId']})
    q = box['model']['content']; x = (q[0] + q[2]) / 2; y = (q[1] + q[5]) / 2
    await page.mouse.click(x, y)

async def wait_for(cdp, pred, t=90):
    for _ in range(t * 2):
        texts = await shadow_texts(cdp)
        if pred(texts): return texts
        await asyncio.sleep(0.5)
    raise RuntimeError('timeout; texts=' + str((await shadow_texts(cdp))[:10]))

async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path=os.environ.get('CHROME_PATH') or None, headless=True,
            args=['--headless=new', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-sandbox'])
        if not ctx.service_workers: await ctx.wait_for_event('serviceworker')
        async def handler(route):
            u = route.request.url
            if u == NOT_SUPPORTED: body = SITES['https://chatgpt.com/']
            else: body = SITES.get(u) or (mock('', '<button id="send">x</button>').replace("document.querySelector('#send').addEventListener('click',send);", '') if u == NOEDITOR else None)
            if body is None: return await route.abort()
            await route.fulfill(status=200, content_type='text/html; charset=utf-8', body=body)
        await ctx.route('**/*', handler)
        TEXT = '이름: 홍길동, 연락처 010-1234-5678, 키 AKIAIOSFODNN7EXAMPLE'
        results = {}
        for url in ([] if os.environ.get('SKIPTEXT') else SITES):
            page = await ctx.new_page(); cdp = await ctx.new_cdp_session(page)
            await page.goto(url); await asyncio.sleep(0.8)
            ed = page.locator('#ed'); await ed.click(); await page.keyboard.type(TEXT)
            via = 'enter' if 'claude' not in url else 'button'
            if via == 'enter': await page.keyboard.press('Enter')
            else: await page.click('#send')
            texts = await wait_for(cdp, lambda t: any(x.startswith('가린 ') for x in t), 10)
            if 'chatgpt' in url: await page.screenshot(path=f'{OUT}/site_text_modal.png')
            await click_shadow_button(cdp, page, 'PRIMARY')
            await asyncio.sleep(1.2)
            sent = await page.evaluate('window.__sent'); ans = await page.inner_text('#answer')
            hl = await page.evaluate("CSS.highlights && CSS.highlights.get('ai-gate-restored') ? CSS.highlights.get('ai-gate-restored').size : null")
            results[url] = {'via': via, 'sent': sent, 'answer_on_screen': ans, 'highlighted_ranges': hl}
            if 'chatgpt' in url:
                await click_shadow_button(cdp, page, '가림 보기'); await asyncio.sleep(0.4)
                results[url]['after_toggle'] = await page.inner_text('#answer')
                await page.screenshot(path=f'{OUT}/site_restore.png')
                await click_shadow_button(cdp, page, '원문 보기'); await asyncio.sleep(0.4)
                results[url]['after_toggle_back'] = await page.inner_text('#answer')
            await page.close()
        print(json.dumps(results, ensure_ascii=False, indent=1))

        # 지원하지 않는 사이트에서는 검문소가 끼어들지 않아야 함
        page = await ctx.new_page(); await page.goto(NOT_SUPPORTED); await asyncio.sleep(0.8)
        await page.locator('#ed').click(); await page.keyboard.type(TEXT); await page.keyboard.press('Enter'); await asyncio.sleep(0.8)
        print('NOT SUPPORTED SITE SENT:', await page.evaluate('window.__sent'))
        await page.close()

        # 파일 첨부 가로채기 (ChatGPT 흉내)
        page = await ctx.new_page(); cdp = await ctx.new_cdp_session(page)
        page.on('console', lambda m: print('  console', m.type, m.text[:300]))
        page.on('pageerror', lambda e: print('  pageerror', e))
        await page.goto('https://chatgpt.com/'); await asyncio.sleep(0.8)
        await page.set_input_files('#up', [os.path.join(ROOT, 'samples', '샘플_이력서.docx'), os.path.join(ROOT, 'samples', '샘플_창밖풍경_위치정보.jpg')])
        await wait_for(cdp, lambda t: any(x.startswith('가린 ') for x in t), 120)
        await page.screenshot(path=f'{OUT}/site_file_modal.png')
        await click_shadow_button(cdp, page, 'PRIMARY')
        for _ in range(120):
            f = await page.evaluate('window.__files')
            if f: break
            await asyncio.sleep(0.5)
        print('PAGE RECEIVED FILES:', f)
        # 그대로 보내기 없이 취소 시험
        await page.evaluate('window.__files=null')
        await page.set_input_files('#up', [os.path.join(ROOT, 'samples', '샘플_서버설정.txt')])
        await wait_for(cdp, lambda t: any('취소' == x for x in t), 60)
        await click_shadow_button(cdp, page, '취소'); await asyncio.sleep(1)
        # 끌어다 놓기: 사이트의 '무엇이든 추가하세요' 화면이 우리 창 위에 남으면 안 됨
        await page.evaluate('''() => {
          const dt = new DataTransfer();
          dt.items.add(new File(['password=hunter2-example\\nphone 010-1234-5678'], 'drop_test.txt', { type: 'text/plain' }));
          const ed = document.getElementById('ed');
          ed.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true, cancelable: true }));
          ed.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
        }''')
        await wait_for(cdp, lambda t: any(x.startswith('가린 ') for x in t), 60)
        await page.screenshot(path=f'{OUT}/site_drop_modal.png')
        print('DROP OVERLAY WHILE REVIEW:', await page.evaluate("getComputedStyle(document.getElementById('dropzone')).display"), '| dropped before confirm:', await page.evaluate('window.__dropped'))
        await click_shadow_button(cdp, page, 'PRIMARY'); await asyncio.sleep(1.5)
        print('DROP RECEIVED AFTER CONFIRM:', await page.evaluate('window.__dropped'))
        print('AFTER CANCEL, PAGE FILES:', await page.evaluate('window.__files'), 'input value:', await page.evaluate("document.getElementById('up').files.length"))
        await page.close()

        # 보호 꺼짐 경고
        page = await ctx.new_page(); cdp = await ctx.new_cdp_session(page)
        await page.goto(NOEDITOR)
        texts = await wait_for(cdp, lambda t: any('보호 꺼짐' in x for x in t), 20)
        print('BANNER:', [x for x in texts if '보호' in x])
        await page.screenshot(path=f'{OUT}/site_banner.png')
        await ctx.close()
asyncio.run(main())
