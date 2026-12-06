"""虛擬測試範例：8 個示範作品（3D列印、VR場景、遊戲道具、產品原型），給學習與測試用，可一鍵清除。

作品內容只存「用哪個參數化模型＋參數＋位置」，幾何由畫面的 web/js/engine/recipes.js 產生；
縮圖第一次在作品庫顯示時由畫面算好再存回來。線上版 web/js/local.js 用同一份 DEMOS（改這裡要一起改）。
"""
import json


def O(recipe, name, params=None, pos=(0, 0, 0), rot=0, parts=None):
    return dict(kind="recipe", recipe=recipe, name=name, params=params or {}, parts=parts or {},
                pos=list(pos), rot=[0, rot, 0], scale=1)


DEMOS = [
    dict(name="收納盒（Bambu A1 練習）", purpose="print", tags="3D列印,A1,入門",
         note="四格收納盒，寬 120 × 深 80 × 高 45 mm，壁厚 2 mm。練習：改尺寸、加隔間、看列印檢查、匯出 3MF 送 Bambu Studio。",
         objects=[O("storage_box", "收納盒", dict(w=120, d=80, h=45, wall=2, div_x=2, div_y=2, radius=6))]),
    dict(name="正齒輪組 20 齒＋10 齒", purpose="print", tags="3D列印,齒輪,機構",
         note="模數 2 的兩個正齒輪，中心距剛好嚙合（(20+10)×2÷2＝30 mm）。練習：改齒數、孔徑，匯出 STL 給 DesignSpark Mechanical。",
         objects=[O("gear", "大齒輪", dict(teeth=20, module=2, thick=8, bore=5), pos=(-15, 0, 0)),
                  O("gear", "小齒輪", dict(teeth=10, module=2, thick=8, bore=5), pos=(15, 0, 0), rot=18,
                    parts={"gear": {"color": "#F59E0B"}})]),
    dict(name="手機支架", purpose="print", tags="3D列印,生活用品",
         note="傾斜 65 度的手機支架，寬 70 mm。練習：調整角度與厚度，看懸空檢查。",
         objects=[O("phone_stand", "手機支架", dict(width=70, angle=65, thick=5))]),
    dict(name="ESP32-S3 電子外殼", purpose="print", tags="3D列印,ESP32-S3,外殼",
         note="給開發板用的外殼，含 4 根螺絲柱與 USB 開孔，上蓋另外擺放。練習：改內部尺寸、列印前檢查壁厚。",
         objects=[O("enclosure", "外殼", dict(w=70, d=40, h=22, wall=2, usb=True))]),
    dict(name="VR 森林小場景", purpose="vr", tags="VR,Meta Quest,場景",
         note="地形＋小屋＋樹＋岩石＋柵欄，單位公分級，匯出 GLB 給 Meta Quest／Godot。練習：搬動物件、VR 預覽、遊戲資源包。",
         objects=[O("terrain", "地形", dict(size=12000, height=500, seed=7)),
                  O("house", "小屋", dict(w=3000, d=2600, wall_h=2400), pos=(0, 0, -1500)),
                  O("tree", "樹 1", dict(height=3500, seed=1), pos=(-3500, 0, 1200)),
                  O("tree", "樹 2", dict(height=4200, seed=2, crown="sphere"), pos=(3600, 0, -800)),
                  O("tree", "樹 3", dict(height=3000, seed=3), pos=(-2500, 0, -3800)),
                  O("rock", "岩石", dict(size=900, seed=4), pos=(2200, 0, 2400)),
                  O("fence", "柵欄", dict(posts=7, spacing=800, height=900), pos=(-2400, 0, 3600))]),
    dict(name="遊戲寶箱與木桶", purpose="game", tags="遊戲,道具,低多邊形",
         note="寶箱（蓋子打開 35 度）、兩個木桶、一個木箱。練習：換材質顏色、上傳貼圖、匯出 Godot 資源包。",
         objects=[O("chest", "寶箱", dict(w=900, lid=35)),
                  O("barrel", "木桶 1", dict(h=900), pos=(-1000, 0, 200)),
                  O("barrel", "木桶 2", dict(h=750), pos=(-900, 0, -700)),
                  O("crate", "木箱", dict(size=700), pos=(1000, 0, -200), rot=20)]),
    dict(name="復古收音機原型", purpose="proto", tags="產品原型,收音機",
         note="仿 ApexForge 的產品原型：圓角機身、喇叭格柵、顯示窗、雙旋鈕、提把。練習：用自然語言「紅色復古收音機寬 300」重新生成。",
         objects=[O("radio", "收音機", dict(w=280, h=170, d=90))]),
    dict(name="小柯機器人角色", purpose="game", tags="遊戲,角色,VR",
         note="積木風格機器人，可調頭身比例與顏色，匯出 GLB 放進遊戲引擎。",
         objects=[O("robot", "小柯機器人", dict(height=1600), parts={"body": {"color": "#2563EB"}})]),
]


def load(a):
    """載入範例（已經有就先清掉再載入）。回傳筆數。"""
    a.need("SYS")
    clear(a, log=False)
    n = 0
    for d in DEMOS:
        data = dict(v=1, objects=d["objects"], textures={}, settings={})
        a.save_project(dict(name=d["name"], purpose=d["purpose"], recipe=d["objects"][0]["recipe"], data=data,
                            tags=d["tags"], note=d["note"], demo=1))
        n += 1
    a.log("demo_load", "", str(n))
    return dict(projects=n)


def clear(a, log=True):
    a.need("SYS")
    ids = [r["id"] for r in a.db.rows("SELECT id FROM pm_project WHERE demo=1")]
    if ids:
        a.db.exec("DELETE FROM pm_version WHERE project_id IN (%s)" % ",".join(map(str, ids)))
        a.db.exec("DELETE FROM pm_project WHERE demo=1")
    if log:
        a.log("demo_clear", "", str(len(ids)))
    return dict(removed=len(ids))


def demos_json():
    return json.dumps(DEMOS, ensure_ascii=False)
