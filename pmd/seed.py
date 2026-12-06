"""第一次使用的預設資料：權限功能、角色、系統參數預設值。"""

# 權限功能：(代號, 名稱, 說明)；等級 0 無、1 查詢、2 維護
FUNCS = [
    ("MODEL", "建模工作台", "等級 1 可開啟模型、調整參數預覽；等級 2 可儲存作品、匯入模型與貼圖"),
    ("EXPORT", "匯出與送切片", "等級 1 可匯出 STL／3MF／OBJ／GLB；等級 2 可直接送到 Bambu Studio、DesignSpark Mechanical、遊戲資源包"),
    ("AI", "自然語言生成", "等級 1 可用本機規則生成；等級 2 可用自己的人工智慧金鑰（Claude、DeepSeek、Kimi、千問、OpenAI）"),
    ("LIB", "作品庫", "等級 1 可看所有人的作品；等級 2 可修改、刪除別人的作品與還原舊版本"),
    ("SYS", "系統管理", "使用者與權限、系統設定、備份還原、版本更新、操作紀錄、虛擬範例"),
]
FUNC_NAMES = {f[0]: f[1] for f in FUNCS}
LEVEL_NAMES = {0: "無", 1: "查詢", 2: "維護"}


def _r(**kw):
    return {f[0]: kw.get(f[0], 0) for f in FUNCS}


ROLES = {
    "系統管理員": {f[0]: 2 for f in FUNCS},
    "設計師（全部建模工作）": _r(MODEL=2, EXPORT=2, AI=2, LIB=2),
    "3D列印操作員": _r(MODEL=2, EXPORT=2, AI=1, LIB=1),
    "遊戲／VR 美術": _r(MODEL=2, EXPORT=2, AI=2, LIB=1),
    "學生（練習）": _r(MODEL=2, EXPORT=1, AI=1),
    "只能檢視": _r(MODEL=1, LIB=1),
}

# 系統參數（sys_meta 的 cfg:<名稱>），畫面「系統設定」可改
DEFAULT_CFG = {
    "printer": "A1",                 # 預設印表機（列印檢查用的成形空間）
    "material": "PLA",               # 預設線材（估重量）
    "out_dir": "",                   # 匯出資料夾（空白＝文件\參數化建模）
    "bambu_path": "",                # Bambu Studio 執行檔（空白＝自動尋找）
    "dsm_path": "",                  # DesignSpark Mechanical（SpaceClaim.exe）執行檔（空白＝自動尋找）
    "game_engine": "godot",          # 遊戲資源包預設：godot／unity／quest
    "keep_versions": 20,             # 每個作品保留幾個舊版本
    "ai_default": "local",           # 預設生成方式：local 本機規則、claude、deepseek、kimi、qwen、openai
}


def seed_all(db, first=False):
    """每次開啟都會補上缺的參考資料（INSERT IGNORE，不覆蓋使用者修改過的內容）。"""
    import json
    db.exec("INSERT IGNORE INTO sys_company (id, name) VALUES (1, '')")
    db.exec_many("INSERT IGNORE INTO sys_meta (k, v) VALUES (%s, %s)",
                 [("cfg:" + k, json.dumps(v, ensure_ascii=False)) for k, v in DEFAULT_CFG.items()])
