"""本機網頁伺服器：程式畫面（web/）、JSON API、存檔（STL／3MF／OBJ／GLB）、送 Bambu Studio／DesignSpark Mechanical。

只開在 127.0.0.1，網址要帶每次開程式產生的金鑰 KEY（別的程式拿不到）；登入後依權限使用。
畫面（web/）在線上版、手機版也是同一份，只是改由 web/js/local.js 取代這支伺服器。
"""
import datetime as _dt
import json
import mimetypes
import os
import secrets
import subprocess
import sys
import tempfile
import threading
import traceback
import urllib.error
import urllib.parse
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from . import APP_NAME, APP_VERSION, CREDIT, PAGES_BASE, demo, maintenance
from .core import BizError
from .seed import FUNCS, ROLES
from .settings import data_dir, resource_dir
from .studio import Studio

KEY = os.environ.get("PMD_KEY") or secrets.token_urlsafe(18)
WEB = os.path.join(resource_dir(), "web")
STATE = {"db": None, "st": None, "ready": False, "error": "", "native": None, "main_port": 0}
SESSIONS = {}
for _ext, _typ in ((".js", "application/javascript"), (".mjs", "application/javascript"), (".css", "text/css"),
                   (".svg", "image/svg+xml"), (".webp", "image/webp"), (".wasm", "application/wasm"),
                   (".glb", "model/gltf-binary"), (".mp3", "audio/mpeg"), (".webmanifest", "application/manifest+json")):
    mimetypes.add_type(_typ, _ext)
MAX_SAVE = 400 * 1024 * 1024
SAVE_EXT = {"stl", "3mf", "obj", "glb", "gltf", "zip", "png", "jpg", "json", "mtl", "tscn"}

# 人工智慧供應商（OpenAI 相容的 /chat/completions；Claude 用 Messages API）
AI_PROVIDERS = {
    "claude": dict(name="Claude（Anthropic）", base="https://api.anthropic.com/v1", model="claude-sonnet-5-5"),
    "deepseek": dict(name="DeepSeek", base="https://api.deepseek.com", model="deepseek-chat"),
    "kimi": dict(name="Kimi（月之暗面）", base="https://api.moonshot.cn/v1", model="moonshot-v1-8k"),
    "qwen": dict(name="千問（阿里雲百鍊）", base="https://dashscope.aliyuncs.com/compatible-mode/v1", model="qwen-plus"),
    "openai": dict(name="OpenAI", base="https://api.openai.com/v1", model="gpt-4o-mini"),
}


class ApiError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.code = code


def _sess(h, q):
    sid = h.headers.get("X-Session") or q.get("s", "")
    a = SESSIONS.get(sid)
    if not a or not a.user:
        raise ApiError("請先登入", 401)
    return a


def _need_ready():
    if not STATE["ready"]:
        raise ApiError(STATE["error"] or "資料庫啟動中，請稍候…", 503)


# ==================================================================== 登入、使用者
def api_state(h, q, body):
    a = SESSIONS.get(h.headers.get("X-Session") or "")
    out = dict(ready=STATE["ready"], error=STATE["error"], app=APP_NAME, version=APP_VERSION, credit=CREDIT, pages=PAGES_BASE,
               native=bool(STATE["native"]), zone="desk", platform=("mac" if sys.platform == "darwin" else "windows"),
               funcs=[dict(id=f[0], name=f[1], desc=f[2]) for f in FUNCS], roles=ROLES,
               providers={k: dict(name=v["name"], model=v["model"]) for k, v in AI_PROVIDERS.items()})
    if STATE["ready"]:
        b = Studio(STATE["db"])
        out["has_users"] = b.has_users()
        out["company"] = b.company().get("name", "")
    if a and a.user:
        out["user"] = dict(uid=a.uid, name=a.user["name"], is_admin=bool(a.user["is_admin"]), role=a.user["role"],
                           perms={f[0]: a.level(f[0]) for f in FUNCS})
    return out


def api_setup(h, q, body):
    _need_ready()
    Studio(STATE["db"]).create_first_admin(body.get("uid"), body.get("name"), body.get("pw"))
    return api_login(h, q, body)


def api_login(h, q, body):
    _need_ready()
    a = Studio(STATE["db"])
    a.login(body.get("uid"), body.get("pw"))
    sid = secrets.token_urlsafe(18)
    SESSIONS[sid] = a
    st = STATE["st"]
    if st:
        st.last_user = a.uid
        st.save()
    return dict(session=sid, uid=a.uid, name=a.user["name"])


def api_logout(h, q, body):
    a = SESSIONS.pop(h.headers.get("X-Session") or "", None)
    if a:
        a.logout()
    return {}


def api_last_user(h, q, body):
    return dict(uid=(STATE["st"].last_user if STATE["st"] else ""))


def api_password(h, q, body):
    _sess(h, q).change_password(body.get("old"), body.get("new"))
    return {}


def api_users(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.users()
    for r in rows:
        r["last_login"] = r["last_login"].strftime("%Y-%m-%d %H:%M") if r["last_login"] else ""
    return rows


def api_user_save(h, q, body):
    _sess(h, q).save_user(body.get("uid"), body.get("name"), body.get("role", ""), body.get("is_admin"),
                          body.get("active", 1), body.get("perms") or {}, pw=body.get("pw") or None,
                          is_new=body.get("is_new"), dept=body.get("dept", ""))
    return {}


def api_user_delete(h, q, body):
    _sess(h, q).delete_user(body.get("uid"))
    return {}


def api_audit(h, q, body):
    a = _sess(h, q)
    a.need("SYS", 1)
    rows = a.audit(300)
    for r in rows:
        r["at"] = r["at"].strftime("%Y-%m-%d %H:%M:%S")
    return rows


def api_pref(h, q, body):
    return _sess(h, q).pref(body or None)


def api_cfg(h, q, body):
    a = _sess(h, q)
    cfg = a.save_cfg(body) if body else a.cfg()
    cfg["out_dir_eff"] = out_dir(cfg)
    cfg["tools"] = detect_tools(cfg)
    cfg["company"] = a.company().get("name", "")
    return cfg


def api_company(h, q, body):
    _sess(h, q).save_company(name=body.get("name"))
    return {}


# ==================================================================== 作品庫
def api_projects(h, q, body):
    return _sess(h, q).projects(q.get("q", ""), q.get("purpose", ""), q.get("mine") == "1")


def api_project(h, q, body):
    return _sess(h, q).project(int(q.get("id") or body.get("id")))


def api_project_save(h, q, body):
    return _sess(h, q).save_project(body)


def api_project_copy(h, q, body):
    return _sess(h, q).copy_project(int(body["id"]), body.get("name"))


def api_project_rename(h, q, body):
    _sess(h, q).rename_project(int(body["id"]), body.get("name"), body.get("tags"), body.get("note"), body.get("purpose"))
    return {}


def api_project_delete(h, q, body):
    _sess(h, q).delete_project(int(body["id"]))
    return {}


def api_project_thumb(h, q, body):
    """作品庫第一次顯示範例時，畫面算好縮圖存回來（不算一個新版本）。"""
    a = _sess(h, q)
    p = a._get(int(body["id"]))
    t = body.get("thumb") or ""
    if t.startswith("data:image/") and len(t) < 2000000 and (not p["thumb"] or body.get("force")):
        a.db.exec("UPDATE pm_project SET thumb=%s WHERE id=%s", (t, p["id"]))
    return {}


def api_versions(h, q, body):
    return _sess(h, q).versions(int(q.get("id") or body.get("id")))


def api_version(h, q, body):
    return _sess(h, q).version_data(int(q.get("id") or body.get("id")))


def api_version_restore(h, q, body):
    return _sess(h, q).restore_version(int(body["id"]))


def api_stats(h, q, body):
    return _sess(h, q).stats()


def api_demo_load(h, q, body):
    return demo.load(_sess(h, q))


def api_demo_clear(h, q, body):
    return demo.clear(_sess(h, q))


def api_prompts(h, q, body):
    return _sess(h, q).prompts()


def api_prompt_log(h, q, body):
    a = _sess(h, q)
    return dict(id=a.log_prompt(body.get("prompt"), body.get("provider", "local"), body.get("recipe", ""),
                                body.get("result"), body.get("ok", True)))


def api_exports(h, q, body):
    a = _sess(h, q)
    a.need("EXPORT", 1)
    return a.exports()


# ==================================================================== 人工智慧（電腦版由這裡轉送，避開瀏覽器跨網域限制）
def api_ai(h, q, body):
    a = _sess(h, q)
    a.need("AI", 2)
    prov = body.get("provider")
    p = AI_PROVIDERS.get(prov)
    if not p:
        raise BizError("不認識的人工智慧供應商：%s" % prov)
    key = (body.get("key") or "").strip()
    if not key:
        raise BizError("請先在「設定 → 我的人工智慧金鑰」填入 %s 的金鑰（金鑰費用由您自己負擔）" % p["name"])
    model = body.get("model") or p["model"]
    system, user = body.get("system") or "", body.get("prompt") or ""
    if prov == "claude":
        url = p["base"] + "/messages"
        payload = dict(model=model, max_tokens=2000, system=system, messages=[dict(role="user", content=user)])
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json"}
    else:
        base = (body.get("base") or p["base"]).rstrip("/")
        url = base + "/chat/completions"
        payload = dict(model=model, temperature=0.4,
                       messages=[dict(role="system", content=system), dict(role="user", content=user)])
        headers = {"Authorization": "Bearer " + key, "content-type": "application/json"}
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), headers=headers, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            res = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        detail = e.read().decode("utf-8", "replace")[:400]
        if e.code in (401, 403):
            raise BizError("%s 拒絕了金鑰（%d）：請確認金鑰正確、帳戶有餘額" % (p["name"], e.code))
        raise BizError("%s 回應錯誤 %d：%s" % (p["name"], e.code, detail))
    except Exception as e:
        raise BizError("連不到 %s（請確認網路）：%s" % (p["name"], e))
    if prov == "claude":
        text = "".join(c.get("text", "") for c in res.get("content", []) if c.get("type") == "text")
    else:
        text = ((res.get("choices") or [{}])[0].get("message") or {}).get("content", "")
    return dict(text=text, model=model)


# ==================================================================== 存檔、送切片軟體
def out_dir(cfg=None):
    d = (cfg or {}).get("out_dir") or ""
    if not d:
        home = os.path.expanduser("~")
        docs = os.path.join(home, "Documents")
        for cand in (os.path.join(home, "OneDrive", "Documents"), os.path.join(home, "OneDrive", "文件"), docs):
            if os.path.isdir(cand):
                docs = cand
                break
        d = os.path.join(docs, "參數化建模")
    return d


def _find(paths):
    for p in paths:
        if p and os.path.isfile(p):
            return p
    return ""


def detect_tools(cfg=None):
    cfg = cfg or {}
    pf = [os.environ.get("ProgramFiles", r"C:\Program Files"), os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")]
    bambu = [cfg.get("bambu_path", "")]
    dsm = [cfg.get("dsm_path", "")]
    if sys.platform == "darwin":
        bambu.append("/Applications/BambuStudio.app/Contents/MacOS/BambuStudio")
    else:
        bambu += [os.path.join(p, "Bambu Studio", "bambu-studio.exe") for p in pf]
        for p in pf:
            base = os.path.join(p, "DesignSpark")
            if os.path.isdir(base):
                for n in sorted(os.listdir(base), reverse=True):
                    if n.startswith("DesignSpark Mechanical"):
                        dsm.append(os.path.join(base, n, "SpaceClaim.exe"))
    return dict(bambu=_find(bambu), dsm=_find(dsm),
                dsm_note="DesignSpark Mechanical 只有 Windows 版" if sys.platform == "darwin" else "")


def safe_name(name):
    name = os.path.basename(name or "").strip() or "model.stl"
    for c in '<>:"/\\|?*':
        name = name.replace(c, "_")
    return name[:120]


def save_bytes(a, name, data, sub=""):
    ext = name.rsplit(".", 1)[-1].lower() if "." in name else ""
    if ext not in SAVE_EXT:
        raise BizError("不能存這種檔案：.%s" % ext)
    d = out_dir(a.cfg())
    if sub:
        d = os.path.join(d, safe_name(sub))
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, safe_name(name))
    if os.path.exists(path) and not sub:
        stem, e = os.path.splitext(path)
        path = "%s_%s%s" % (stem, _dt.datetime.now().strftime("%H%M%S"), e)
    with open(path, "wb") as f:
        f.write(data)
    return path


def open_in(app, path):
    tools = detect_tools(Studio(STATE["db"]).cfg())
    exe = tools.get(app)
    if not exe:
        return ""                                         # 找不到軟體：檔案已存好，畫面會提醒到設定指定位置
    if sys.platform == "darwin" and app == "bambu":
        subprocess.Popen(["open", "-a", "BambuStudio", path])
    else:
        subprocess.Popen([exe, path], cwd=os.path.dirname(exe), close_fds=True)
    return exe


def api_reveal(h, q, body):
    _sess(h, q)
    p = body.get("path") or ""
    if not os.path.exists(p):
        raise BizError("找不到檔案：%s" % p)
    if sys.platform == "darwin":
        subprocess.Popen(["open", "-R", p] if os.path.isfile(p) else ["open", p])
    elif os.path.isfile(p):
        subprocess.Popen(["explorer", "/select,", os.path.normpath(p)])
    else:
        os.startfile(p)
    return {}


def api_open_folder(h, q, body):
    a = _sess(h, q)
    d = out_dir(a.cfg())
    os.makedirs(d, exist_ok=True)
    return api_reveal(h, q, dict(path=d))


# ==================================================================== 更新、備份
def api_update_check(h, q, body):
    _sess(h, q)
    try:
        info = maintenance.check_update(platform=q.get("platform") or None)
    except Exception as e:
        if "404" in str(e):
            return dict(none=True, msg="目前還沒有發佈新版本")
        raise BizError("無法檢查更新（請確認網路）：%s" % e)
    return info or dict(none=True)


def api_update_install(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    url = body.get("url") or ""
    if not url.startswith("https://github.com/"):
        raise BizError("更新網址不正確")
    path = maintenance.download(url)
    maintenance.launch_installer(path)
    quit_fn = STATE.get("quit")
    if quit_fn:
        threading.Timer(1.0, quit_fn).start()
    return {}


def api_backup(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    d = os.path.join(data_dir(), "backup")
    os.makedirs(d, exist_ok=True)
    path = os.path.join(d, "參數化建模備份_%s.sql.gz" % _dt.datetime.now().strftime("%Y%m%d_%H%M%S"))
    size = maintenance.backup(STATE["st"], path)
    a.log("backup", os.path.basename(path))
    return dict(path=path, size=size)


def api_restore(h, q, body):
    a = _sess(h, q)
    a.need("SYS")
    p = body.get("path") or ""
    if not os.path.isfile(p):
        raise BizError("找不到備份檔")
    maintenance.restore(STATE["st"], p)
    a.log("restore", os.path.basename(p))
    return {}


def api_shortcut(h, q, body):
    _sess(h, q)
    maintenance.create_desktop_shortcut()
    return {}


ROUTES = {k[4:]: v for k, v in list(globals().items()) if k.startswith("api_") and callable(v)}
GET_OK = {"state", "users", "audit", "last_user", "pref", "cfg", "projects", "project", "versions", "version", "stats",
          "prompts", "exports", "update_check"}


class Handler(BaseHTTPRequestHandler):
    server_version = "ZMSParamModel"

    def log_message(self, *a):
        pass

    def _q(self):
        u = urllib.parse.urlparse(self.path)
        return u.path, dict(urllib.parse.parse_qsl(u.query))

    def _ok_key(self, q):
        return self.client_address[0] in ("127.0.0.1", "::1") and (q.get("k") == KEY or self.headers.get("X-Key") == KEY)

    def _send(self, code, data, ctype="application/json; charset=utf-8", extra=None):
        body = data if isinstance(data, (bytes, bytearray)) else json.dumps(data, ensure_ascii=False, default=str).encode("utf-8")
        try:
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path, q = self._q()
        if path.startswith("/api/"):
            if not self._ok_key(q):
                return self._send(403, {"ok": False, "error": "請從程式開啟"})
            return self._api(path[5:], q, None)
        return self._static(path)

    def do_POST(self):
        path, q = self._q()
        if not self._ok_key(q):
            return self._send(403, {"ok": False, "error": "請從程式開啟"})
        n = int(self.headers.get("Content-Length") or 0)
        if path == "/save":
            return self._save(q, n)
        if n > 64 * 1024 * 1024:
            return self._send(413, {"ok": False, "error": "資料太大"})
        raw = self.rfile.read(n) if n else b""
        if path.startswith("/api/"):
            return self._api(path[5:], q, raw, post=True)
        self._send(404, {"error": "not found"})

    def _save(self, q, n):
        """匯出：畫面直接送檔案內容（不轉 base64），存到匯出資料夾；open=bambu／dsm 時存好再用那個軟體開啟。"""
        if n > MAX_SAVE:
            return self._send(413, {"ok": False, "error": "檔案太大（最多 400 MB）"})
        data = self.rfile.read(n) if n else b""
        try:
            a = _sess(self, q)
            app = q.get("open") or ""
            name = q.get("name") or "model.stl"
            if app in ("bambu", "dsm"):
                a.need("EXPORT", 2)
                keep = save_bytes(a, name, data)                # 匯出資料夾留一份，再用軟體開啟
                exe = open_in(app, keep)
                a.log_export(name.rsplit(".", 1)[-1], app, keep, len(data), q.get("pid") or 0)
                return self._send(200, {"ok": True, "data": dict(path=keep, exe=exe)})
            a.need("EXPORT", 1)
            path = save_bytes(a, name, data, q.get("sub") or "")
            a.log_export(name.rsplit(".", 1)[-1], q.get("target") or "file", path, len(data), q.get("pid") or 0)
            return self._send(200, {"ok": True, "data": dict(path=path, size=len(data))})
        except (ApiError, BizError) as e:
            return self._send(getattr(e, "code", 400), {"ok": False, "error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"ok": False, "error": "程式錯誤：%s" % e})
        finally:
            if STATE["db"]:
                STATE["db"].close()

    def _api(self, name, q, raw, post=False):
        f = ROUTES.get(name)
        if not f or (not post and name not in GET_OK):
            return self._send(404, {"ok": False, "error": "沒有這個功能：" + name})
        try:
            body = json.loads(raw.decode("utf-8")) if raw else {}
            res = f(self, q, body)
            return self._send(200, {"ok": True, "data": res})
        except ApiError as e:
            return self._send(e.code, {"ok": False, "error": str(e)})
        except (BizError, RuntimeError) as e:
            return self._send(400, {"ok": False, "error": str(e)})
        except Exception as e:
            traceback.print_exc()
            return self._send(500, {"ok": False, "error": "程式錯誤：%s" % e})
        finally:
            if STATE["db"]:
                STATE["db"].close()                # 每個請求結束就歸還連線（執行緒會被重複使用）

    def _static(self, path):
        if path in ("", "/"):
            path = "/index.html"
        if path.endswith("/"):
            path += "index.html"
        fp = os.path.normpath(os.path.join(WEB, urllib.parse.unquote(path).lstrip("/")))
        if not fp.startswith(os.path.normpath(WEB)) or not os.path.isfile(fp):
            return self._send(404, b"not found", "text/plain")
        ctype = mimetypes.guess_type(fp)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "image/svg+xml"):
            ctype += "; charset=utf-8"
        with open(fp, "rb") as fh:
            data = fh.read()
        self._send(200, data, ctype, {"Cache-Control": "no-cache"})


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False


def serve(port=0, host="127.0.0.1"):
    srv = Server((host, port), Handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    STATE["main_port"] = srv.server_address[1]
    return srv


def start_database(st=None):
    """啟動內建資料庫並建表（在背景執行緒呼叫）。"""
    from .database import DB
    from .dbserver import LocalDatabaseServer
    from .settings import Settings
    try:
        st = st or Settings.load()
        STATE["st"] = st
        srv = None
        if st.mode == "embedded":
            srv = LocalDatabaseServer(st)
            srv.start()
            st.save()
        db = DB(st)
        db.prepare()
        db.close()
        STATE["db"], STATE["dbserver"], STATE["ready"] = db, srv, True
    except Exception as e:
        traceback.print_exc()
        STATE["error"] = "資料庫啟動失敗：%s" % e


def stop_database():
    srv = STATE.get("dbserver")
    if srv:
        srv.stop()
