import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(args=['--no-sandbox'])
        pg=await (await b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)).new_page()
        await pg.goto('http://127.0.0.1:8787/', wait_until='networkidle'); await pg.wait_for_timeout(4000)
        h=await pg.evaluate('document.documentElement.scrollHeight')
        for y in range(0,h,800):
            await pg.evaluate(f'scrollTo(0,{y})'); await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(1500)
        r=await pg.evaluate('''(()=>{const W=document.documentElement.clientWidth;const out=[];
        document.querySelectorAll('body *').forEach(e=>{const r=e.getBoundingClientRect();if(r.width&&(r.right>W+1||r.left<-1)){let p=e.parentElement,clip=false;while(p&&p!==document.body){const o=getComputedStyle(p).overflowX;if(o!=='visible'){clip=true;break}p=p.parentElement}if(!clip)out.push((e.className&&e.className.baseVal===undefined?e.className:e.tagName)+' L'+Math.round(r.left)+' R'+Math.round(r.right))}});
        return [document.documentElement.scrollWidth,W,document.body.scrollWidth,out.slice(0,30)]})()''')
        print(r)
        await b.close()
asyncio.run(main())
