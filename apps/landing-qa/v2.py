import sys, asyncio
from playwright.async_api import async_playwright
W, H = int(sys.argv[1]), int(sys.argv[2]); tag = sys.argv[3]
URL = sys.argv[4] if len(sys.argv) > 4 else 'http://127.0.0.1:8787/'
OUT = '/root/AgenteAI/conteudo/panduno-landing-2026-11-27/qa'
SEL = ['.hero', '.dores', '.dores__bridge', '#mapa', '.cases', '.who', '#duvidas', '#aviso']

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': W, 'height': H}, has_touch=(W < 700), is_mobile=(W < 700),
                                  reduced_motion=('reduce' if tag.startswith('r') else 'no-preference'))
        pg = await ctx.new_page()
        errs = []
        pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error', 'warning') else None)
        pg.on('pageerror', lambda e: errs.append(f'PAGEERROR {e}'))
        await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(4000)
        for i, s in enumerate(SEL):
            y = await pg.evaluate(f"(()=>{{const e=document.querySelector('{s}');return e.getBoundingClientRect().top+scrollY-({ '0' if s!='.dores__bridge' else 'innerHeight/2'})}})()")
            await pg.evaluate(f'window.scrollTo(0,{int(y)})')
            await pg.wait_for_timeout(1800)
            await pg.screenshot(path=f'{OUT}/{tag}-{i:02d}.jpg', quality=70)
        # interesse por módulo + validação
        await pg.evaluate("document.querySelector('[data-pane=\"2\"] [data-interest]').click()")
        await pg.wait_for_timeout(1800)
        y = await pg.evaluate("document.querySelector('[data-form]').getBoundingClientRect().top+scrollY-40")
        await pg.evaluate(f'window.scrollTo(0,{int(y)})')
        await pg.wait_for_timeout(1200)
        await pg.fill('#f-nome', 'Teste')
        await pg.fill('#f-whats', '119')
        await pg.click('[data-submit]')
        await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/{tag}-form-err.jpg', quality=70)
        await pg.fill('#f-whats', '11987654321')
        await pg.fill('#f-rest', 'Casa Teste')
        await pg.click('[data-submit]')
        await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/{tag}-form-ok.jpg', quality=70)
        print('interesse:', await pg.input_value('[data-interest-input]'))
        print('\n'.join(errs) or 'sem erros no console')
        await b.close()
asyncio.run(main())
