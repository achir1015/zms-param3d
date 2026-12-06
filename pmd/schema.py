"""資料表定義（唯一來源）：建表 SQL 與欄位中文說明。

表名前綴：sys_＝系統（使用者、權限、設定、紀錄）、pm_＝參數化建模（作品、版本、生成紀錄）。
"""

# (表名, 中文名稱, [(欄位, SQL 型別與屬性, 中文說明)], 其他限制)
TABLES = [
    ("sys_meta", "系統參數與設定", [
        ("k", "VARCHAR(60) NOT NULL PRIMARY KEY", "參數代號（cfg:開頭＝系統設定）"),
        ("v", "TEXT", "參數值（JSON）")], []),
    ("sys_company", "單位（單一公司）", [
        ("id", "INT NOT NULL PRIMARY KEY", "固定 1"),
        ("name", "VARCHAR(120) NOT NULL DEFAULT ''", "公司名稱"),
        ("out_dir", "VARCHAR(400) NOT NULL DEFAULT ''", "匯出資料夾")], []),
    ("sys_user", "使用者", [
        ("uid", "VARCHAR(30) NOT NULL PRIMARY KEY", "帳號"),
        ("name", "VARCHAR(60) NOT NULL", "姓名"),
        ("pw_hash", "VARCHAR(200) NOT NULL", "密碼雜湊（PBKDF2）"),
        ("role", "VARCHAR(30) NOT NULL DEFAULT ''", "角色範本"),
        ("dept", "VARCHAR(30) NOT NULL DEFAULT ''", "部門"),
        ("is_admin", "TINYINT NOT NULL DEFAULT 0", "系統管理員"),
        ("active", "TINYINT NOT NULL DEFAULT 1", "啟用"),
        ("last_login", "DATETIME NULL", "最近登入"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "建立時間")], []),
    ("sys_user_perm", "使用者權限", [
        ("uid", "VARCHAR(30) NOT NULL", "帳號"),
        ("func", "VARCHAR(10) NOT NULL", "功能代號"),
        ("lvl", "TINYINT NOT NULL DEFAULT 0", "等級 0 無、1 查詢、2 維護")], ["PRIMARY KEY (uid, func)"]),
    ("sys_audit_log", "操作紀錄", [
        ("id", "BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "時間"),
        ("uid", "VARCHAR(30) NOT NULL DEFAULT ''", "使用者"),
        ("action", "VARCHAR(30) NOT NULL", "動作"),
        ("target", "VARCHAR(80) NOT NULL DEFAULT ''", "對象"),
        ("detail", "TEXT", "內容")], ["KEY ix_at (at)"]),
    ("sys_pref", "使用者個人偏好（上次畫面、教學看過沒、自己的人工智慧金鑰）", [
        ("uid", "VARCHAR(30) NOT NULL PRIMARY KEY", "帳號"),
        ("data", "TEXT", "內容（JSON）")], []),

    ("pm_project", "作品（參數化模型＋匯入模型＋貼圖）", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("name", "VARCHAR(120) NOT NULL", "作品名稱"),
        ("purpose", "VARCHAR(10) NOT NULL DEFAULT 'print'", "用途：print 3D列印、vr VR遊戲、game 3D遊戲、proto 產品原型"),
        ("recipe", "VARCHAR(40) NOT NULL DEFAULT ''", "主要參數化模型代號（空白＝只有匯入模型）"),
        ("data", "LONGTEXT", "作品內容（JSON：參數、零件顏色材質貼圖、匯入模型、場景物件）"),
        ("thumb", "MEDIUMTEXT", "縮圖（data:image/jpeg）"),
        ("tags", "VARCHAR(200) NOT NULL DEFAULT ''", "標籤（逗號分隔）"),
        ("note", "VARCHAR(1000) NOT NULL DEFAULT ''", "說明"),
        ("ver", "INT NOT NULL DEFAULT 1", "目前版本號"),
        ("size_kb", "INT NOT NULL DEFAULT 0", "內容大小（KB）"),
        ("owner", "VARCHAR(30) NOT NULL DEFAULT ''", "建立者"),
        ("demo", "TINYINT NOT NULL DEFAULT 0", "虛擬範例資料"),
        ("created_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "建立時間"),
        ("updated_at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "最後修改"),
        ("updated_by", "VARCHAR(30) NOT NULL DEFAULT ''", "最後修改者")], ["KEY ix_upd (updated_at)"]),
    ("pm_version", "作品舊版本（每次儲存留一份，可還原）", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("project_id", "INT NOT NULL", "作品"),
        ("ver", "INT NOT NULL", "版本號"),
        ("data", "LONGTEXT", "當時的作品內容（JSON）"),
        ("note", "VARCHAR(200) NOT NULL DEFAULT ''", "修改說明"),
        ("uid", "VARCHAR(30) NOT NULL DEFAULT ''", "儲存者"),
        ("at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "時間")], ["KEY ix_proj (project_id, ver)"]),
    ("pm_prompt", "自然語言生成紀錄", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("uid", "VARCHAR(30) NOT NULL DEFAULT ''", "使用者"),
        ("prompt", "VARCHAR(1000) NOT NULL", "輸入的描述"),
        ("provider", "VARCHAR(20) NOT NULL DEFAULT 'local'", "生成方式"),
        ("recipe", "VARCHAR(40) NOT NULL DEFAULT ''", "選到的模型"),
        ("result", "TEXT", "生成的參數（JSON）"),
        ("ok", "TINYINT NOT NULL DEFAULT 1", "成功"),
        ("at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "時間")], ["KEY ix_uid (uid, id)"]),
    ("pm_export", "匯出與送切片紀錄", [
        ("id", "INT NOT NULL AUTO_INCREMENT PRIMARY KEY", "流水號"),
        ("project_id", "INT NOT NULL DEFAULT 0", "作品（0＝未儲存）"),
        ("fmt", "VARCHAR(12) NOT NULL", "格式：stl、3mf、obj、glb、zip"),
        ("target", "VARCHAR(20) NOT NULL DEFAULT 'file'", "去處：file 存檔、bambu、dsm、game"),
        ("path", "VARCHAR(400) NOT NULL DEFAULT ''", "檔案位置"),
        ("size_kb", "INT NOT NULL DEFAULT 0", "大小（KB）"),
        ("uid", "VARCHAR(30) NOT NULL DEFAULT ''", "使用者"),
        ("at", "DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP", "時間")], ["KEY ix_at (at)"]),
]


# 舊版資料庫要補的欄位（ALTER … ADD COLUMN IF NOT EXISTS，重複執行沒關係）
UPGRADE_COLS = {}


def ddl():
    out = []
    for name, title, cols, extra in TABLES:
        body = ["  `%s` %s COMMENT '%s'" % (c, t, d.replace("'", "''")) for c, t, d in cols]
        body += ["  " + x for x in extra]
        out.append("CREATE TABLE IF NOT EXISTS `%s` (\n%s\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 "
                   "COLLATE=utf8mb4_unicode_ci COMMENT='%s'" % (name, ",\n".join(body), title))
        for c, t, d in cols:
            if c in UPGRADE_COLS.get(name, ()):
                out.append("ALTER TABLE `%s` ADD COLUMN IF NOT EXISTS `%s` %s COMMENT '%s'"
                           % (name, c, t, d.replace("'", "''")))
    return out
