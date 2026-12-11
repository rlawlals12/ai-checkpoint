"""데모 페이지에서 글·파일 검사를 시험한다. 인터넷 주소 찾기를 막은 상태(--host-resolver-rules)로 실행해 외부 연결 없이 동작하는지도 확인한다.
실행: python3 tests/e2e_demo.py all samples/샘플_이력서.docx samples/샘플_계약요약.pdf ...
결과 파일과 화면 캡처는 tests/e2e_out/ 에 저장된다."""
import asyncio, base64, json, os, sys, tempfile
from playwright.async_api import async_playwright
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); EXT = os.path.join(ROOT, '.output', 'chrome-mv3')  # 먼저 npm run build
OUT = os.path.join(ROOT, 'tests', 'e2e_out'); os.makedirs(OUT, exist_ok=True)

async def main(which):
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(tempfile.mkdtemp(), executable_path=os.environ.get('CHROME_PATH') or None, headless=True,
            args=['--headless=new', '--host-resolver-rules=MAP * ~NOTFOUND', f'--disable-extensions-except={EXT}', f'--load-extension={EXT}', '--no-sandbox'])
        sw = ctx.service_workers[0] if ctx.service_workers else await ctx.wait_for_event('serviceworker', timeout=15000)
        ext_id = sw.url.split('/')[2]
        page = await ctx.new_page()
        logs = []
        page.on('console', lambda m: logs.append(f'{m.type}: {m.text}'))
        page.on('pageerror', lambda e: logs.append(f'PAGEERROR: {e}'))
        await page.goto(f'chrome-extension://{ext_id}/demo.html')
        await page.set_viewport_size({'width': 1100, 'height': 1000})

        async def modal_info():
            return await page.evaluate('''() => { const h=[...document.querySelectorAll('.ai-gate-host')].pop(); if(!h||!h.shadowRoot) return null;
              const r=h.shadowRoot; return { title: r.querySelector('h2')?.textContent,
              items: [...r.querySelectorAll('.row, .mini')].map(li=>({checked: li.querySelector('.switch')?.getAttribute('aria-checked'), disabled: li.querySelector('.switch')?.disabled, text: li.innerText.replace(/\\n/g,' | ')})),
              notes: [...r.querySelectorAll('.note,.ok')].map(n=>n.textContent) } }''')
        async def click_modal(label):
            await page.evaluate('''(label) => { const h=[...document.querySelectorAll('.ai-gate-host')].pop(); [...h.shadowRoot.querySelectorAll('button')].find(b=>b.textContent===label || (label==='PRIMARY' && b.classList.contains('primary'))).click(); }''', label)
        async def wait_modal(min_items_text=None, timeout=120):
            for _ in range(timeout*2):
                info = await modal_info()
                if info and info['title'] and '검사하는 중' not in (info['title'] or '') and (info['items'] or info['notes'] or '확인' in info['title']):
                    return info
                await asyncio.sleep(0.5)
            raise RuntimeError('modal timeout')

        if which in ('text', 'all'):
            await page.click('#fill'); await page.click('#send')
            info = await wait_modal()
            print('TEXT MODAL:', json.dumps(info, ensure_ascii=False, indent=1))
            await page.screenshot(path=f'{OUT}/text_modal.png')
            await click_modal('PRIMARY'); await asyncio.sleep(0.5)
            print('SENT:', await page.inner_text('#sent')); print('ANSWER:', await page.inner_text('#answer'))

        files = sys.argv[2:] if len(sys.argv) > 2 else []
        for f in files:
            await page.set_input_files('#files', f)
            info = await wait_modal()
            name = os.path.basename(f)
            print(f'\nFILE MODAL [{name}]:', json.dumps(info, ensure_ascii=False, indent=1))
            await asyncio.sleep(1.5)
            await page.screenshot(path=f'{OUT}/modal_{name}.png', full_page=False)
            await click_modal('PRIMARY')
            for _ in range(240):
                n = await page.evaluate("document.querySelectorAll('#outList a').length")
                if n: break
                await asyncio.sleep(0.5)
            outs = await page.evaluate('''async () => Promise.all([...document.querySelectorAll('#outList a')].map(async a => { const b = await (await fetch(a.href)).blob();
                 const buf = new Uint8Array(await b.arrayBuffer()); let s=''; for (let i=0;i<buf.length;i++) s+=String.fromCharCode(buf[i]); return {name:a.download, b64: btoa(s)}; }))''')
            for o in outs:
                open(f"{OUT}/{o['name']}", 'wb').write(base64.b64decode(o['b64'])); print('SAVED', o['name'])
        print('\nLOGS:', '\n'.join(l for l in logs if 'error' in l.lower() or 'PAGEERROR' in l)[:3000])
        await ctx.close()

asyncio.run(main(sys.argv[1]))
