"""建模工作台的業務規則：作品庫（含舊版本）、生成紀錄、匯出紀錄、系統設定、個人偏好。

模型的幾何全部在畫面（web/js/engine）用 three.js 產生；這裡只負責保存作品內容（JSON）與權限。
線上版／手機版的 web/js/local.js 照這份規則移植（改這裡要一起改）。
"""
import json

from .core import Base, BizError
from .seed import DEFAULT_CFG

PURPOSES = {"print": "3D列印", "vr": "VR遊戲", "game": "3D遊戲", "proto": "產品原型"}
MAX_DATA = 40 * 1024 * 1024          # 一個作品最多 40 MB（含匯入模型與貼圖）


def _j(s, default=None):
    try:
        return json.loads(s) if s else default
    except Exception:
        return default


def _t(v):
    return v.strftime("%Y-%m-%d %H:%M") if hasattr(v, "strftime") else (v or "")


class Studio(Base):
    # ================================================================ 系統設定、個人偏好
    def cfg(self):
        out = dict(DEFAULT_CFG)
        for r in self.db.rows("SELECT k, v FROM sys_meta WHERE k LIKE 'cfg:%%'"):
            out[r["k"][4:]] = _j(r["v"], r["v"])
        return out

    def save_cfg(self, vals):
        vals = {k: v for k, v in (vals or {}).items() if k in DEFAULT_CFG}
        if not vals:
            return self.cfg()
        self.need("SYS")
        for k, v in vals.items():
            if isinstance(DEFAULT_CFG[k], int) and not isinstance(v, bool):
                try:
                    v = int(v)
                except (TypeError, ValueError):
                    raise BizError("「%s」要填數字" % k)
            self.db.exec("REPLACE INTO sys_meta (k, v) VALUES (%s, %s)", ("cfg:" + k, json.dumps(v, ensure_ascii=False)))
        self.log("cfg", "", json.dumps(vals, ensure_ascii=False))
        return self.cfg()

    def pref(self, data=None):
        if not self.user:
            return {}
        cur = _j(self.db.value("SELECT data FROM sys_pref WHERE uid=%s", (self.uid,)), {})
        if data:
            cur.update(data)
            self.db.exec("REPLACE INTO sys_pref (uid, data) VALUES (%s, %s)", (self.uid, json.dumps(cur, ensure_ascii=False)))
        return cur

    # ================================================================ 作品庫
    def projects(self, q="", purpose="", mine=False):
        self.need("MODEL", 1)
        where, args = ["1=1"], []
        if not self.can("LIB", 1) or mine:
            where.append("(owner=%s OR demo=1)")
            args.append(self.uid)
        if purpose:
            where.append("purpose=%s")
            args.append(purpose)
        if q:
            where.append("(name LIKE %s OR tags LIKE %s OR note LIKE %s)")
            args += ["%" + q + "%"] * 3
        rows = self.db.rows("SELECT p.id, p.name, p.purpose, p.recipe, p.thumb, p.tags, p.note, p.ver, p.size_kb, p.owner, "
                            "p.demo, p.created_at, p.updated_at, p.updated_by, u.name AS owner_name FROM pm_project p "
                            "LEFT JOIN sys_user u ON u.uid=p.owner WHERE %s ORDER BY p.demo, p.updated_at DESC, p.id DESC"
                            % " AND ".join(where), tuple(args))
        for r in rows:
            r["created_at"], r["updated_at"] = _t(r["created_at"]), _t(r["updated_at"])
            r["purpose_name"] = PURPOSES.get(r["purpose"], r["purpose"])
            r["mine"] = r["owner"] == self.uid
            r["can_edit"] = self._can_edit(r)
        return rows

    def _get(self, pid):
        p = self.db.row("SELECT * FROM pm_project WHERE id=%s", (int(pid),))
        if not p:
            raise BizError("找不到這個作品（可能已被刪除）")
        if p["owner"] != self.uid and not p["demo"] and not self.can("LIB", 1):
            raise BizError("這是別人的作品，您沒有「作品庫」的查詢權限")
        return p

    def project(self, pid):
        self.need("MODEL", 1)
        p = self._get(pid)
        p["data"] = _j(p["data"], {})
        p["created_at"], p["updated_at"] = _t(p["created_at"]), _t(p["updated_at"])
        p["can_edit"] = self._can_edit(p)
        return p

    def _can_edit(self, p):
        if not self.can("MODEL", 2):
            return False
        return p["owner"] == self.uid or p["demo"] or self.can("LIB", 2)

    def save_project(self, body):
        """新增或儲存作品；每次儲存把舊內容留成一個版本。回傳 {id, ver}。"""
        self.need("MODEL", 2)
        name = (body.get("name") or "").strip()[:120]
        if not name:
            raise BizError("請輸入作品名稱")
        purpose = body.get("purpose") or "print"
        if purpose not in PURPOSES:
            raise BizError("用途不正確")
        data = json.dumps(body.get("data") or {}, ensure_ascii=False)
        if len(data) > MAX_DATA:
            raise BizError("作品太大（%.1f MB，上限 40 MB）：請把匯入的模型簡化，或把貼圖縮小" % (len(data) / 1048576))
        thumb = body.get("thumb") or ""
        if thumb and not thumb.startswith("data:image/"):
            thumb = ""
        vals = dict(name=name, purpose=purpose, recipe=(body.get("recipe") or "")[:40], data=data,
                    thumb=thumb[:2000000], tags=(body.get("tags") or "")[:200], note=(body.get("note") or "")[:1000],
                    size_kb=len(data) // 1024)
        pid = int(body.get("id") or 0)
        if pid:
            p = self._get(pid)
            if not self._can_edit(p):
                raise BizError("這是別人的作品，您沒有修改的權限；可以按「另存新作品」")
            if body.get("base_ver") and int(body["base_ver"]) != p["ver"]:
                raise BizError("這個作品剛被別人（或另一個視窗）儲存過（第 %d 版），請重新開啟後再修改" % p["ver"])
            ver = p["ver"] + 1
            with self.db.transaction():
                self.db.exec("INSERT INTO pm_version (project_id, ver, data, note, uid) VALUES (%s, %s, %s, %s, %s)",
                             (pid, p["ver"], p["data"], (body.get("ver_note") or "")[:200], p["updated_by"] or p["owner"]))
                self.db.exec("UPDATE pm_project SET %s, ver=%%s, updated_at=NOW(), updated_by=%%s WHERE id=%%s"
                             % ", ".join("%s=%%s" % k for k in vals), tuple(vals.values()) + (ver, self.uid, pid))
            keep = int(self.cfg().get("keep_versions") or 20)
            old = self.db.rows("SELECT id FROM pm_version WHERE project_id=%s ORDER BY ver DESC LIMIT 1000 OFFSET %s",
                               (pid, max(1, keep)))
            if old:
                self.db.exec("DELETE FROM pm_version WHERE id IN (%s)" % ",".join(str(r["id"]) for r in old))
            self.log("project_save", pid, name)
            return dict(id=pid, ver=ver)
        vals.update(owner=self.uid, updated_by=self.uid, demo=1 if body.get("demo") else 0)
        pid = self.db.exec("INSERT INTO pm_project (%s) VALUES (%s)" % (", ".join(vals), ", ".join(["%s"] * len(vals))),
                           tuple(vals.values()))
        self.log("project_new", pid, name)
        return dict(id=pid, ver=1)

    def copy_project(self, pid, name=None):
        self.need("MODEL", 2)
        p = self._get(pid)
        return self.save_project(dict(name=(name or (p["name"] + "（複製）"))[:120], purpose=p["purpose"], recipe=p["recipe"],
                                      data=_j(p["data"], {}), thumb=p["thumb"], tags=p["tags"], note=p["note"]))

    def rename_project(self, pid, name, tags=None, note=None, purpose=None):
        p = self._get(pid)
        if not self._can_edit(p):
            raise BizError("您沒有修改這個作品的權限")
        name = (name or "").strip()[:120]
        if not name:
            raise BizError("請輸入作品名稱")
        if purpose and purpose not in PURPOSES:
            raise BizError("用途不正確")
        self.db.exec("UPDATE pm_project SET name=%s, tags=%s, note=%s, purpose=%s WHERE id=%s",
                     (name, (tags if tags is not None else p["tags"])[:200], (note if note is not None else p["note"])[:1000],
                      purpose or p["purpose"], int(pid)))
        self.log("project_rename", pid, name)

    def delete_project(self, pid):
        p = self._get(pid)
        if not self._can_edit(p):
            raise BizError("您沒有刪除這個作品的權限")
        self.db.exec("DELETE FROM pm_version WHERE project_id=%s", (int(pid),))
        self.db.exec("DELETE FROM pm_project WHERE id=%s", (int(pid),))
        self.log("project_delete", pid, p["name"])

    def versions(self, pid):
        self._get(pid)
        rows = self.db.rows("SELECT v.id, v.ver, v.note, v.uid, v.at, LENGTH(v.data) AS size, u.name AS uname FROM pm_version v "
                            "LEFT JOIN sys_user u ON u.uid=v.uid WHERE v.project_id=%s ORDER BY v.ver DESC", (int(pid),))
        for r in rows:
            r["at"] = _t(r["at"])
            r["size_kb"] = int(r.pop("size") or 0) // 1024
        return rows

    def version_data(self, vid):
        v = self.db.row("SELECT * FROM pm_version WHERE id=%s", (int(vid),))
        if not v:
            raise BizError("找不到這個版本")
        self._get(v["project_id"])
        return dict(id=v["id"], project_id=v["project_id"], ver=v["ver"], data=_j(v["data"], {}))

    def restore_version(self, vid):
        v = self.version_data(vid)
        p = self._get(v["project_id"])
        if not (self._can_edit(p) and (p["owner"] == self.uid or self.can("LIB", 2))):
            raise BizError("還原舊版本需要是作品擁有者，或有「作品庫」維護權限")
        r = self.save_project(dict(id=p["id"], name=p["name"], purpose=p["purpose"], recipe=v["data"].get("recipe", p["recipe"]),
                                   data=v["data"], thumb=p["thumb"], tags=p["tags"], note=p["note"],
                                   ver_note="還原前的內容（還原到第 %d 版）" % v["ver"]))
        self.log("project_restore", p["id"], "v%d" % v["ver"])
        return r

    # ================================================================ 生成與匯出紀錄
    def log_prompt(self, prompt, provider, recipe, result, ok=True):
        self.need("AI", 1)
        if provider != "local":
            self.need("AI", 2)
        return self.db.exec("INSERT INTO pm_prompt (uid, prompt, provider, recipe, result, ok) VALUES (%s,%s,%s,%s,%s,%s)",
                            (self.uid, (prompt or "")[:1000], (provider or "local")[:20], (recipe or "")[:40],
                             json.dumps(result or {}, ensure_ascii=False)[:60000], 1 if ok else 0))

    def prompts(self, limit=50):
        rows = self.db.rows("SELECT id, prompt, provider, recipe, result, ok, at FROM pm_prompt WHERE uid=%s ORDER BY id DESC LIMIT %s",
                            (self.uid, int(limit)))
        for r in rows:
            r["at"] = _t(r["at"])
            r["result"] = _j(r["result"], {})
        return rows

    def log_export(self, fmt, target, path, size, pid=0):
        self.need("EXPORT", 2 if target in ("bambu", "dsm") else 1)
        self.db.exec("INSERT INTO pm_export (project_id, fmt, target, path, size_kb, uid) VALUES (%s,%s,%s,%s,%s,%s)",
                     (int(pid or 0), fmt[:12], target[:20], (path or "")[:400], int(size or 0) // 1024, self.uid))
        self.log("export", pid or "", "%s → %s" % (fmt, target))

    def exports(self, limit=100):
        rows = self.db.rows("SELECT e.*, p.name AS pname FROM pm_export e LEFT JOIN pm_project p ON p.id=e.project_id "
                            "ORDER BY e.id DESC LIMIT %s", (int(limit),))
        for r in rows:
            r["at"] = _t(r["at"])
        return rows

    def stats(self):
        q = lambda sql, *a: int(self.db.value(sql, a) or 0)   # noqa: E731
        return dict(projects=q("SELECT COUNT(*) FROM pm_project WHERE demo=0"),
                    demo=q("SELECT COUNT(*) FROM pm_project WHERE demo=1"),
                    mine=q("SELECT COUNT(*) FROM pm_project WHERE owner=%s AND demo=0", self.uid),
                    prompts=q("SELECT COUNT(*) FROM pm_prompt WHERE uid=%s", self.uid),
                    exports=q("SELECT COUNT(*) FROM pm_export"),
                    by_purpose={r["purpose"]: r["n"] for r in self.db.rows(
                        "SELECT purpose, COUNT(*) AS n FROM pm_project GROUP BY purpose")})
