"""Teste de fumaça da interface (opcional). Requer: pip install playwright && playwright install chromium
Uso: python3 tests/ui_smoke.py"""
import pathlib
from playwright.sync_api import sync_playwright
url=(pathlib.Path(__file__).resolve().parent.parent/'index.html').as_uri()
with sync_playwright() as pw:
    b=pw.chromium.launch();p=b.new_page(viewport={'width':390,'height':844})
    errs=[];p.on('pageerror',lambda e:errs.append(str(e)));p.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    p.goto(url)
    p.evaluate("document.querySelector('details').open=true")
    p.fill('#bulk','\n'.join(f'M{i} / N{i}' for i in range(1,13)));p.click('[data-act=bulk]')
    p.click('[data-tab=grupos]');p.click('[data-act=qmode][data-v=best]');p.click('[data-act=draw]')
    p.click('[data-tab=jogos]')
    n=p.locator('.match').count()
    for i in range(n):
        c=p.locator('.match').nth(i)
        c.locator('input.sc').nth(0).fill('18');c.locator('input.sc').nth(1).fill(str(3+i%12));c.locator('input.sc').nth(1).blur()
    p.click('[data-tab=mata]');p.click('[data-act=makeBracket]')
    assert p.locator('.round').count()>=3, 'chave não gerada'
    assert not errs, errs
    print('UI OK:',n,'jogos de grupo,',p.locator('.round').count(),'fases')
    b.close()
