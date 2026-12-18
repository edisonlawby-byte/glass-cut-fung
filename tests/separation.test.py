"""Checks the admin/user separation end to end in a headless browser.
Run:  pip install playwright && python -m playwright install chromium && node build.js && python tests/separation.test.py
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = 'file://' + os.path.join(ROOT, 'dist', 'index.html')
MOCK = open(os.path.join(ROOT, 'tests', 'mock-claude.js')).read()
CHROME = os.environ.get('CHROME')  # optional path to a Chrome binary
results = []

def check(name, ok):
    results.append((name, ok)); print(('PASS ' if ok else 'FAIL ') + name)

async def open_as(b, cfg):
    ctx = await b.new_context(viewport={'width': 390, 'height': 844})
    pg = await ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.add_init_script(MOCK + '\n__mk(' + json.dumps(cfg) + ');')
    await pg.goto(PAGE); await pg.wait_for_timeout(900)
    return pg, errs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(**({'executable_path': CHROME} if CHROME else {}), args=['--no-sandbox'])
        names = {'owner': 'Edison', 'friend': 'Budi', 'friend2': 'Sari'}
        store = {
            'ws/friend':  {'state': {'glass': [{'id': 'a', 'type': '6mm Bronze', 'l': 2440, 'w': 1830}], 'sales': [{'id': 's', 'client': 'Ibu Sari', 'revenue': 500000, 'material': 1, 'other': 0, 'date': '2026-12-01'}]}, 'at': 10},
            'ws/friend2': {'state': {'glass': [{'id': 'b', 'type': '8mm Tempered', 'l': 2440, 'w': 1220}]}, 'at': 11},
            'fb/friend':  {'items': [{'id': 'f1', 'at': 1, 'type': 'idea', 'text': 'photo for leftovers', 'status': 'new'}]},
        }
        # --- friend (Editor) ---
        pg, e = await open_as(b, {'id': 'friend', 'store': store, 'names': names})
        tabs = await pg.inner_text('.bnav')
        check('user: no Admin tab', 'Admin' not in tabs)
        await pg.click('.bnav [data-v="stock"]')
        check('user: sees own data', await pg.input_value('[data-k="glass.0.type"]') == '6mm Bronze')
        leak = await pg.evaluate("""(async()=>{const db=await window.claude.use('db');
            const a=await db.doc('ws/friend2').get(); const c=await db.collection('ws').get(); const f=await db.collection('fb').get();
            let w='ok'; try{await db.doc('ws/friend2').set({state:{}})}catch(x){w=x.code}
            let m='ok'; try{await db.doc('meta/app').set({version:99})}catch(x){m=x.code}
            return {other:a.exists, list:c.docs.map(d=>d.id), fb:f.docs.map(d=>d.id), write:w, meta:m}})()""")
        check("user: can't read another user's data", leak['other'] is False)
        check('user: listing shows only own workspace', leak['list'] == ['friend'])
        check("user: can't write another user's data", leak['write'] == 'invalid_argument')
        check("user: can't change app version notice", leak['meta'] == 'invalid_argument')
        check('user: only own feedback', leak['fb'] == ['friend'])
        # --- owner (admin) ---
        st2 = await pg.evaluate('JSON.parse(JSON.stringify(window.__store))')
        po, e2 = await open_as(b, {'id': 'owner', 'owner': True, 'store': st2, 'names': names})
        check('owner: has Admin tab', 'Admin' in await po.inner_text('.bnav'))
        await po.click('.bnav [data-v="admin"]'); await po.wait_for_timeout(600)
        admin = await po.inner_text('#main')
        check('owner: sees every user in Admin', all(n in admin for n in ['You', 'Budi', 'Sari']))
        check("owner: sees users' feedback", 'photo for leftovers' in admin)
        await po.click('[data-act="adminopen"][data-v="friend"]'); await po.wait_for_timeout(500)
        check("owner: can open a user's data (banner shown)", 'Budi' in await po.inner_text('#banner'))
        await po.click('.bnav [data-v="stock"]'); await po.fill('[data-k="glass.0.onHand"]', '7'); await po.wait_for_timeout(1600)
        check("owner: edits save into that user's data", await po.evaluate("window.__store['ws/friend'].state.glass[0].onHand") == 7)
        check("owner: own data untouched while managing others", (await po.evaluate("(window.__store['ws/owner']||{state:{glass:[{}]}}).state.glass[0].onHand")) != 7)
        # --- view-only and signed out ---
        pv, e3 = await open_as(b, {'id': 'viewer', 'write': False, 'store': {}, 'names': names})
        await pv.wait_for_timeout(1500)
        check('view-only: falls back to device-only, no cloud save', 'Device only' in await pv.inner_text('#savebox'))
        ps, e4 = await open_as(b, {'signedOut': True})
        check('signed out: device-only banner', 'Not signed in' in await ps.inner_text('#banner'))
        check('no page errors', not (e + e2 + e3 + e4))
        await b.close()
    failed = [n for n, ok in results if not ok]
    print(f'\n{len(results) - len(failed)}/{len(results)} passed'); sys.exit(1 if failed else 0)

asyncio.run(main())
