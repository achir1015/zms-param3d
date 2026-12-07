# 資料助秘參數化建模
<img width="995" height="801" alt="資料助秘參數化建模（線上版）-screenshot" src="https://github.com/user-attachments/assets/35b42508-bd58-49c0-be33-7aaf7243faee" />

用一句話或模型庫產生**參數化 3D 模型**，拉滑桿即時改尺寸、換顏色材質貼圖，檢查後一鍵：

- **3D 列印**：送到 **Bambu Studio**（3MF，每個物件自動合併成封閉實體）、**DesignSpark Mechanical 6**（STL），或匯出 STL／多色 3MF。
- **Meta Quest VR**：在 Quest 瀏覽器開線上版按「進入 VR」，站在自己做的場景裡。
- **3D 遊戲開發**：遊戲資源包（GLB 公尺單位＋LOD 簡化版＋碰撞盒＋Godot 場景 .tscn），或 GLB／OBJ。

概念參考 [ApexForge](https://github.com/MrXujiang/ApexForge)（自然語言驅動的 Three.js 參數化 CAD），**程式全部重寫**。

## 功能

| 功能 | 說明 |
|---|---|
| 一句話產生 | 本機規則（免費、免網路，看得懂模型名稱、尺寸、數量、顏色、材質）或人工智慧（Claude、DeepSeek、Kimi、千問、OpenAI，金鑰各人自備） |
| 模型庫 36 種 | 3D 列印零件（收納盒、齒輪、手機架、旋鈕、支架、掛勾、筆筒、花瓶、理線夾、電子外殼、螺栓、杯墊）、遊戲道具、VR 場景、產品原型 |
| 參數與外觀 | 每個參數有滑桿；零件顏色、14 種材質、上傳照片當貼圖、低多邊形風格 |
| 匯入 | STL、OBJ、GLB、3MF（DesignSpark Mechanical 匯出的檔也可以），拖進畫面即可 |
| 檢查 | 列印：成形空間、貼平、水密、懸空、底面接觸、用料時間估算；遊戲／VR：面數、繪製次數、材質、貼圖、尺寸、原點 |
| 作品庫 | 縮圖、搜尋、用途篩選、版本紀錄與還原、另存、分享連結 |
| 系統 | MariaDB 多使用者權限（建模、匯出、人工智慧、作品庫、系統）、操作紀錄、備份還原、程式內更新、桌面捷徑、真人語音動態教學、8 個虛擬測試範例 |

## 平台

| 平台 | 狀態 |
|---|---|
| Windows 11 | `ZMSParamModel-Setup-<版本>.exe`（[Release](https://github.com/achir1015/zms-param3d/releases/latest)） |
| macOS | `ZMSParamModel-<版本>-mac.dmg`（已簽章公證；DesignSpark Mechanical 只有 Windows 版） |
| 線上版 | https://achir1015.github.io/zms-param3d/app/ （資料存在瀏覽器） |
| iPhone／iPad | 線上安裝：https://achir1015.github.io/zms-param3d/ios/ （限登記過的裝置） |
| Android | `ZMSParamModel-<版本>-android.apk`（[Release](https://github.com/achir1015/zms-param3d/releases/latest)） |

## 開發

```
python -m venv .venv && .venv\Scripts\pip install -r requirements.txt pytest pyinstaller
.venv\Scripts\python main.py --web 8800        # 瀏覽器開 http://127.0.0.1:8800/?k=dev
.venv\Scripts\python -m pytest -q tests        # 測試（暫存 MariaDB 3728）
.venv\Scripts\python tools\build_windows.py    # Windows 安裝檔
python tools\make_pages.py                      # 線上版 docs/
```

- 內建 MariaDB（埠 3718、資料庫 zms_param3d），資料在 `%LOCALAPPDATA%\ZMSParamModel`。
- 3D：three.js 0.180（MIT）；實體合併：manifold-3d 3.5.5（Apache-2.0）；教學語音：IndexTTS 真人聲音複製（`tools/make_voice.py`）。
- 單位 mm、Y 軸朝上；列印匯出轉成 Z 朝上，GLB 換算成公尺。

開發：吳玉柱 先生 與 Claude AI Opus 5.5
