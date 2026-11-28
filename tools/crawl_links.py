#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""사이트 전체 내부 링크 크롤 검사 (라이브)
   시작: https://whp3569.github.io/jiyu-keycap-studio/
   · 각 페이지를 브라우저로 렌더해 a[href]·img[src]·link[href]·script[src] 수집(JS로 그린 링크 포함)
   · 내부 링크를 BFS로 따라가며 상태 코드 수집
   · PDF·JSON·manifest·sitemap 등 정적 파일 포함
   사용: python3 tools/crawl_links.py [BASE] [OUT_JSON]
"""
import asyncio, json, os, sys
from urllib.parse import urljoin, urlsplit, urldefrag
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else 'https://whp3569.github.io/jiyu-keycap-studio/'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'crawl-result.json')

bad, seen, statuses = [], set(), {}


def is_internal(u):
    return u.startswith(BASE)


def http_status(u):
    try:
        req = urllib.request.Request(u, method='GET', headers={'User-Agent': 'Mozilla/5.0 (compatible; ParisLinkCheck)'})
        with urllib.request.urlopen(req, timeout=25) as r:
            r.read(1)
            return r.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        try:
            req = urllib.request.Request(u, method='HEAD', headers={'User-Agent': 'Mozilla/5.0'})
            with urllib.request.urlopen(req, timeout=20) as r:
                return r.status
        except urllib.error.HTTPError as e:
            return e.code
        except Exception as e2:
            return f'ERR {type(e2).__name__}'


async def main():
    from playwright.async_api import async_playwright
    async with async_playwright() as p:
        b = await p.chromium.launch(args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True)
        pg = await ctx.new_page()

        queue = [BASE]
        pages = 0
        while queue:
            url = queue.pop(0)
            if url in seen:
                continue
            seen.add(url)
            if not url.endswith(('.html', '/')) and '.' in urlsplit(url).path.split('/')[-1]:
                statuses[url] = http_status(url)
                if statuses[url] != 200:
                    bad.append((url, statuses[url], None))
                continue
            try:
                r = await pg.goto(url, wait_until='load', timeout=30000)
                await pg.wait_for_timeout(900)
                st = r.status if r else 0
            except Exception as e:
                statuses[url] = f'ERR {type(e).__name__}'
                bad.append((url, statuses[url], None))
                continue
            statuses[url] = st
            pages += 1
            if st != 200:
                bad.append((url, st, None))
                continue
            links = await pg.evaluate("""() => {
              const out = new Set();
              document.querySelectorAll('a[href],area[href]').forEach(a => out.add(a.href));
              document.querySelectorAll('img[src],script[src],link[href],source[src],iframe[src]').forEach(e => out.add(e.src || e.href));
              return [...out];
            }""")
            for l in links:
                l = urldefrag(l)[0]
                if not is_internal(l):
                    continue
                if l.endswith('/') or '.html' in l or '.' not in urlsplit(l).path.split('/')[-1]:
                    if l not in seen:
                        queue.append(l)
                else:
                    if l not in statuses:
                        statuses[l] = None  # 나중에 검사
        await b.close()

    # 정적 파일 검사
    for u in list(statuses.keys()):
        if statuses[u] is None:
            statuses[u] = http_status(u)
            if statuses[u] != 200:
                bad.append((u, statuses[u], None))

    res = {'base': BASE, 'pages': pages, 'urls': len(statuses), 'ok': sum(1 for v in statuses.values() if v == 200),
           'bad': [{'url': u, 'status': s} for (u, s, _) in bad], 'statuses': statuses}
    json.dump(res, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print(json.dumps({'pages': pages, 'urls': len(statuses), 'ok': res['ok'], 'bad': res['bad'][:20], 'out': OUT}, ensure_ascii=False, indent=1))


asyncio.run(main())
