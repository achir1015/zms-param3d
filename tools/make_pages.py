"""產生線上版（GitHub Pages）與手機 App 用的網頁：web/ → docs/

- 主畫面載入 js/local.js（瀏覽器內的核心：照 pmd/studio.py 移植的業務規則，資料存在 IndexedDB）
- js/demo-data.js：虛擬範例（由 pmd/demo.py 的 DEMOS 產生，兩邊一定一致）
- app/：分享連結（app/#m=…）的入口，轉到主畫面並保留 # 後面的模型資料；iPhone／Android App 也用同一份 docs/
- PWA：manifest.webmanifest、sw.js（離線可用；改版時快取名稱跟著版本與內容雜湊改變）

用法：python tools/make_pages.py
"""
import hashlib
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
from pmd import APP_NAME, APP_VERSION  # noqa: E402
from pmd.demo import DEMOS  # noqa: E402

WEB = os.path.join(HERE, "web")
OUT = os.path.join(HERE, "docs")
SKIP = shutil.ignore_patterns("manifest.json", "__pycache__", "test-*.html")


def main():
    keep = {"ios"}                                   # docs/ios 安裝頁另外維護，不要刪
    if os.path.isdir(OUT):
        for n in os.listdir(OUT):
            if n in keep:
                continue
            p = os.path.join(OUT, n)
            shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
    os.makedirs(OUT, exist_ok=True)
    for n in os.listdir(WEB):
        if n.startswith("test-"):
            continue
        s, d = os.path.join(WEB, n), os.path.join(OUT, n)
        if os.path.isdir(s):
            shutil.copytree(s, d, ignore=SKIP)
        else:
            shutil.copy2(s, d)
    ver = json.dumps(APP_VERSION)

    # 管理畫面
    p = os.path.join(OUT, "index.html")
    html = open(p, encoding="utf-8").read()
    html = html.replace('<script src="js/api.js"></script>',
                        '<script>window.BF_WEB_VERSION = %s;</script>\n<script src="js/api.js"></script>\n'
                        '<script src="js/local.js"></script>\n<script src="js/demo-data.js"></script>' % ver, 1)
    head = ('<link rel="manifest" href="manifest.webmanifest">\n'
            '<meta name="theme-color" content="#0f766e">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n'
            '<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="description" content="用一句話或模型庫產生參數化 3D 模型，送 3D 列印、Meta Quest VR、3D 遊戲；'
            '免安裝、資料存在這台裝置。">\n')
    title = "<title>%s</title>" % APP_NAME
    assert title in html, "index.html 的 <title> 改了，請更新 make_pages.py"
    html = html.replace(title, "<title>%s（線上版）</title>" % APP_NAME, 1)
    html = html.replace("</head>", head + "</head>", 1)
    html = html.replace("BF.boot();\n</script>",
                        "BF.boot();\nif ('serviceWorker' in navigator && location.protocol === 'https:' && !window.ZMSIOS && !window.ZMSAndroid)"
                        " navigator.serviceWorker.register('sw.js');</script>", 1)
    assert "js/local.js" in html and "sw.js" in html, "index.html 結構改了，請更新 make_pages.py"
    open(p, "w", encoding="utf-8", newline="\n").write(html)

    # 虛擬範例資料
    open(os.path.join(OUT, "js", "demo-data.js"), "w", encoding="utf-8", newline="\n").write(
        "window.PMD_DEMOS = " + json.dumps(DEMOS, ensure_ascii=False) + ";\n")

    # 分享連結入口 app/
    os.makedirs(os.path.join(OUT, "app"), exist_ok=True)
    open(os.path.join(OUT, "app", "index.html"), "w", encoding="utf-8", newline="\n").write(
        '<!doctype html><meta charset="utf-8"><title>%s</title>'
        '<script>location.replace("../" + location.search + location.hash);</script>'
        '<a href="../">開啟%s</a>' % (APP_NAME, APP_NAME))

    json.dump({"name": APP_NAME, "short_name": "參數化建模", "start_url": "./", "scope": "./", "display": "standalone",
               "background_color": "#f0f2f5", "theme_color": "#0f766e", "lang": "zh-TW",
               "icons": [{"src": "assets/icon-192.png", "sizes": "192x192", "type": "image/png"},
                         {"src": "assets/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any"}]},
              open(os.path.join(OUT, "manifest.webmanifest"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # Service worker：程式檔 network-first（有網路就拿最新）、其他（圖示、語音、模型庫函式庫）cache-first
    h = hashlib.sha1()
    for root, _, files in os.walk(OUT):
        if os.sep + "ios" in root:
            continue
        for f in sorted(files):
            if f.endswith((".js", ".css", ".html", ".gs")):
                h.update(open(os.path.join(root, f), "rb").read())
    cache = "zms-param3d-%s-%s" % (APP_VERSION, h.hexdigest()[:8])
    sw = """const CACHE = %s;
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', 'index.html']))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/ios/')) return;
  const code = /\\.(html|js|css|webmanifest|gs)$|\\/$/.test(u.pathname);
  e.respondWith(code
    ? fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true }))
    : caches.match(e.request).then((m) => m || fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); } return r; })));
});
""" % json.dumps(cache)
    open(os.path.join(OUT, "sw.js"), "w", encoding="utf-8", newline="\n").write(sw)
    open(os.path.join(OUT, ".nojekyll"), "w").close()
    print("docs/ 完成", cache)


if __name__ == "__main__":
    main()
