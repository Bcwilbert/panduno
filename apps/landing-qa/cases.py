import asyncio
from playwright.async_api import async_playwright
OUT='/root/AgenteAI/conteudo/panduno-landing-2026-11-27/qa'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'])
        pg=await (await b.new_context(viewport={'width':1440,'height':900})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:8787/', wait_until='networkidle'); await pg.wait_for_timeout(4000)
        top=await pg.evaluate("document.querySelector('.cases').getBoundingClientRect().top+scrollY")
        print('top',top)
        for i,off in enumerate([0,1200,2600,3600,4400]):
            await pg.evaluate(f'window.scrollTo(0,{int(top+off)})'); await pg.wait_for_timeout(1500)
            info=await pg.evaluate("[document.querySelector('[data-cases]').scrollLeft, document.querySelector('[data-cases-num]').textContent, Math.round(document.querySelector('.cases').getBoundingClientRect().top)]")
            print(off, info)
            await pg.screenshot(path=f'{OUT}/cs-{i}.jpg', quality=65)
        print(errs or 'sem erros')
        await b.close()
asyncio.run(main())
