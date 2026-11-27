import sys, asyncio
from playwright.async_api import async_playwright
W,H = int(sys.argv[1]), int(sys.argv[2]); tag=sys.argv[3]
stops=[float(x) for x in sys.argv[4].split(',')]
URL=sys.argv[5] if len(sys.argv)>5 else 'http://127.0.0.1:8787/'
OUT='/root/AgenteAI/conteudo/panduno-landing-2026-11-27/qa'
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':W,'height':H}, device_scale_factor=1, has_touch=(W<700), is_mobile=(W<700), reduced_motion=('reduce' if tag.startswith('r') else 'no-preference'))
        pg=await ctx.new_page()
        errs=[]
        pg.on('console', lambda m: errs.append(f'{m.type}: {m.text}') if m.type in ('error','warning') else None)
        pg.on('pageerror', lambda e: errs.append(f'PAGEERROR {e}'))
        await pg.goto(URL, wait_until='networkidle')
        await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/{tag}-loader.jpg', quality=70)
        await pg.wait_for_timeout(3200)
        total=await pg.evaluate('document.documentElement.scrollHeight')
        print('altura', total)
        for i,s in enumerate(stops):
            y=int(s) if s>1 else int(s*(total-H))
            await pg.evaluate(f'window.__l=1; window.scrollTo(0,{y})')
            await pg.wait_for_timeout(1800)
            await pg.screenshot(path=f'{OUT}/{tag}-{i:02d}.jpg', quality=70)
        print('\n'.join(errs) or 'sem erros no console')
        await b.close()
asyncio.run(main())
