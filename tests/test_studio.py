r"""業務規則測試：用暫存資料夾啟動一個獨立的 MariaDB（埠 3728），載入範例後檢查作品庫、版本、權限、生成紀錄。

執行：.venv\Scripts\python -m pytest -q tests
"""
import os
import shutil
import sys
import tempfile

import pytest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
TMP = tempfile.mkdtemp(prefix="pmd-test-")
os.environ["PMD_DATA_DIR"] = TMP
os.environ.setdefault("PMD_MARIADB_BIN", os.path.join(HERE, "packaging", "mariadb", "bin"))

from pmd import demo, server  # noqa: E402
from pmd.core import BizError  # noqa: E402
from pmd.settings import Settings  # noqa: E402
from pmd.studio import Studio  # noqa: E402


@pytest.fixture(scope="module")
def st():
    s = Settings.load()
    s.port = 3728
    s.save()
    server.start_database(s)
    assert server.STATE["ready"], server.STATE["error"]
    a = Studio(server.STATE["db"])
    a.create_first_admin("admin", "測試管理員", "admin123")
    a.login("admin", "admin123")
    demo.load(a)
    yield a
    server.stop_database()
    shutil.rmtree(TMP, ignore_errors=True)


def test_demo(st):
    rows = st.projects()
    assert len(rows) == len(demo.DEMOS) == 8
    assert {r["purpose"] for r in rows} == {"print", "vr", "game", "proto"}
    p = st.project(rows[0]["id"])
    assert p["data"]["objects"][0]["recipe"] and p["can_edit"]


def test_save_versions_restore(st):
    r = st.save_project(dict(name="測試盒", purpose="print", recipe="storage_box",
                             data=dict(v=1, objects=[dict(kind="recipe", recipe="storage_box", params=dict(w=100))])))
    assert r["ver"] == 1
    r2 = st.save_project(dict(id=r["id"], base_ver=1, name="測試盒", purpose="print", recipe="storage_box",
                              data=dict(v=1, objects=[dict(kind="recipe", recipe="storage_box", params=dict(w=150))])))
    assert r2["ver"] == 2
    with pytest.raises(BizError):           # 別人已經存過（版本不符）
        st.save_project(dict(id=r["id"], base_ver=1, name="測試盒", purpose="print", data={}))
    vs = st.versions(r["id"])
    assert len(vs) == 1 and vs[0]["ver"] == 1
    st.restore_version(vs[0]["id"])
    p = st.project(r["id"])
    assert p["ver"] == 3 and p["data"]["objects"][0]["params"]["w"] == 100
    c = st.copy_project(r["id"])
    assert st.project(c["id"])["name"].endswith("（複製）")
    st.delete_project(c["id"])


def test_permissions(st):
    st.save_user("stu", "學生", "學生（練習）", False, 1, {"MODEL": 2, "EXPORT": 1, "AI": 1}, pw="stu123", is_new=True)
    b = Studio(server.STATE["db"])
    b.login("stu", "stu123")
    mine = b.save_project(dict(name="學生作品", purpose="game", data={}))
    ids = [r["id"] for r in b.projects()]
    assert mine["id"] in ids                         # 自己的＋範例
    other = [r for r in st.projects() if not r["demo"] and r["owner"] == "admin"][0]
    assert other["id"] not in ids                    # 看不到別人的
    with pytest.raises(BizError):
        b.project(other["id"])
    with pytest.raises(BizError):
        b.log_prompt("紅色盒子", "claude", "storage_box", {})   # 沒有 AI 維護權限不能用金鑰
    b.log_prompt("紅色盒子", "local", "storage_box", {"w": 80})
    assert b.prompts()[0]["result"]["w"] == 80
    with pytest.raises(BizError):
        b.save_cfg(dict(printer="X1C"))


def test_cfg_and_clear(st):
    assert st.save_cfg(dict(printer="P1S"))["printer"] == "P1S"
    assert demo.clear(st)["removed"] == 8
    assert all(not r["demo"] for r in st.projects())
