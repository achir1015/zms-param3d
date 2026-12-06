/* 系統設定：虛擬測試範例、我的人工智慧金鑰、列印與匯出（印表機、線材、匯出資料夾、Bambu Studio／DesignSpark 位置）、使用者權限、備份、更新、關於。 */
(function () {
  const BF = window.BF;
  const { $, h, S } = BF;
  const St = (BF.Settings = {});
  const PROV = [['claude', 'Claude（Anthropic）', 'https://console.anthropic.com/settings/keys'], ['deepseek', 'DeepSeek', 'https://platform.deepseek.com/api_keys'],
    ['kimi', 'Kimi（月之暗面）', 'https://platform.moonshot.cn/console/api-keys'], ['qwen', '千問（阿里雲百鍊）', 'https://bailian.console.aliyun.com/?apiKey=1'], ['openai', 'OpenAI', 'https://platform.openai.com/api-keys']];
  const PRN = [['A1', 'Bambu Lab A1'], ['A1M', 'Bambu Lab A1 mini'], ['P1S', 'Bambu Lab P1S／P1P'], ['X1C', 'Bambu Lab X1 Carbon'], ['H2D', 'Bambu Lab H2D'], ['MK4', 'Prusa MK4'], ['K1', 'Creality K1']];

  BF.views.settings = {
    async show() {
      const root = $('#v-settings');
      root.innerHTML = '';
      await BF.loadCfg();
      const sys2 = BF.can('SYS', 2), sys1 = BF.can('SYS', 1);
      const card = (icon, title, desc, btns, id) => h('div', { class: 'card scard', id: id || null }, h('div', { class: 'si' }, icon), h('div', { class: 'sb' }, h('h3', {}, title), h('p', { class: 'hint' }, desc), h('div', { class: 'row' }, btns)));
      const B = (label, fn, cls) => h('button', { class: 'btn ' + (cls || ''), onclick: fn }, label);
      const grid = h('div', { class: 'sgrid' });
      const t = S.cfg.tools || {};
      grid.append(card('🎓', '虛擬測試範例（學習與測試）', '載入 8 個示範作品：收納盒、齒輪組、手機架、電子盒（3D列印）、VR 森林小屋、寶箱木桶（遊戲）、復古收音機、機器人（產品原型）。可以直接調參數、匯出、送 Bambu Studio 練習，練完一鍵清除。',
        [BF.can('SYS', 2) ? B('載入範例', St.loadDemo, 'primary') : h('span', { class: 'hint' }, '（請系統管理員載入）'), BF.can('SYS', 2) ? B('清除範例', clearDemo) : null], 'set-demo'));
      grid.append(card('🤖', '我的人工智慧金鑰', '用一句話產生模型時，可選 Claude、DeepSeek、Kimi、千問、OpenAI。金鑰存在您自己的帳號設定裡，費用由您自己的帳戶負擔；沒有金鑰也能用免費的「本機規則」。目前已填：' + (PROV.filter((p) => (S.pref.ai_keys || {})[p[0]]).map((p) => p[1]).join('、') || '無'),
        [BF.can('AI', 2) ? B('設定金鑰', aiKeys, 'primary') : h('span', { class: 'hint' }, '（沒有人工智慧權限）')], 'set-ai'));
      if (!BF.LOCAL) grid.append(card('🖨', '列印與匯出', '預設印表機 ' + (PRN.find((p) => p[0] === S.cfg.printer) || PRN[0])[1] + '、線材 ' + (S.cfg.material || 'PLA') + '。匯出資料夾：' + (S.cfg.out_dir_eff || '') + '。Bambu Studio：' + (t.bambu ? '✅ 已找到' : '❌ 未找到') + '；DesignSpark Mechanical：' + (t.dsm ? '✅ 已找到' : '❌ ' + (t.dsm_note || '未找到')) + '。',
        [sys2 ? B('設定', printDialog, 'primary') : null, B('📂 打開匯出資料夾', () => BF.api('open_folder').catch(BF.err))], 'set-print'));
      else grid.append(card('🖨', '列印與匯出', '預設印表機 ' + (PRN.find((p) => p[0] === S.cfg.printer) || PRN[0])[1] + '、線材 ' + (S.cfg.material || 'PLA') + '。線上版與手機版匯出的檔案會下載（或開分享選單），再用電腦的 Bambu Studio、DesignSpark Mechanical 開啟；電腦版可以一鍵直接送過去。',
        [sys2 ? B('設定', printDialog, 'primary') : null], 'set-print'));
      if (sys1) grid.append(card('👥', '使用者與權限', '設計師、3D列印操作員、遊戲／VR 美術、學生各自的帳號；權限分「建模、匯出與送軟體、人工智慧、作品庫管理、系統」，每項可設無／查詢／維護。', [B('使用者', users, 'primary'), B('操作紀錄', audit)]));
      if (sys2) grid.append(card('💾', '備份與還原', BF.WEB ? '線上版的資料只存在這台裝置的瀏覽器裡（清除瀏覽器資料會不見）：請常備份，備份檔會下載成 .json 檔。' : '定期備份整個資料庫（作品、版本、使用者），也可以存到隨身碟。資料在：%LOCALAPPDATA%\\ZMSParamModel', [B('立即備份', backup, 'primary'), BF.native || BF.WEB ? B('還原…', restore) : null]));
      grid.append(card('⬆', '版本更新', '從 GitHub 檢查有沒有新版本，一鍵下載安裝（作品不會被刪除）。', [B('檢查更新', St.update, 'primary'), BF.native ? B('🖥 建立桌面捷徑', shortcut) : null]));
      grid.append(card('ℹ', '關於與語音教學', '使用說明、真人語音動態教學、版本資訊。', [B('🔊 語音教學', () => BF.Guide.menu(), 'info'), B('關於', St.about)]));
      root.append(h('div', { class: 'scroll' }, grid));
    },
  };

  // ---------------------------------------------------------------- 人工智慧金鑰（每個人自己的）
  async function aiKeys() {
    const keys = Object.assign({}, S.pref.ai_keys || {}), models = Object.assign({}, S.pref.ai_models || {});
    const prov = (S.state && S.state.providers) || {};
    const rows = PROV.map(([k, name, url]) => {
      const key = BF.inp(keys[k] || '', { type: 'password', placeholder: '貼上 ' + name + ' 的金鑰', autocomplete: 'off' });
      const model = BF.inp(models[k] || '', { placeholder: '模型（空白＝' + ((prov[k] || {}).model || '預設') + '）' });
      return { k, key, model, el: h('div', { class: 'keyrow' }, h('span', {}, h('b', {}, name), h('br'), h('a', { href: '#', class: 'hint', onclick: (e) => { e.preventDefault(); BF.openUrl(url); } }, '申請金鑰')), h('div', { class: 'grid2' }, key, model)) };
    });
    const def = BF.sel([['local', '本機規則（免費）']].concat(PROV.map((p) => [p[0], p[1]])), S.pref.ai_default || 'local');
    await BF.dialog({ title: '🤖 我的人工智慧金鑰', width: '760px', body: h('div', {},
      h('p', { class: 'hint' }, '金鑰只用在「一句話產生模型」。電腦版由這台電腦轉送；線上版、手機版直接從瀏覽器送到該公司。請不要把金鑰給別人。'),
      rows.map((r) => r.el), BF.field('預設使用', def)),
    buttons: [{ label: '取消', value: null }, { label: '儲存', primary: true, onClick: async () => {
      const k2 = {}, m2 = {};
      rows.forEach((r) => { if (r.key.value.trim()) k2[r.k] = r.key.value.trim(); if (r.model.value.trim()) m2[r.k] = r.model.value.trim(); });
      BF.savePref({ ai_keys: k2, ai_models: m2, ai_default: def.value });
      BF.toast('已儲存', 'ok');
      setTimeout(() => BF.views.settings.show(), 200);
    } }] });
  }

  // ---------------------------------------------------------------- 列印與匯出
  async function printDialog() {
    const c = S.cfg;
    const pr = BF.sel(PRN, c.printer || 'A1');
    const fi = BF.sel(['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'PLA-CF'].map((x) => [x, x]), c.material || 'PLA');
    const kv = BF.inp(c.keep_versions || 20, { type: 'number', min: 1, max: 200 });
    const parts = [h('div', { class: 'grid2' }, BF.field('預設印表機', pr), BF.field('預設線材', fi)), BF.field('每個作品保留幾個舊版本', kv)];
    let od, bp, dp;
    if (!BF.LOCAL) {
      const t = c.tools || {};
      od = BF.inp(c.out_dir || '', { placeholder: c.out_dir_eff });
      bp = BF.inp(c.bambu_path || '', { placeholder: t.bambu || '自動尋找 bambu-studio.exe' });
      dp = BF.inp(c.dsm_path || '', { placeholder: t.dsm || '自動尋找 SpaceClaim.exe（DesignSpark Mechanical）' });
      const pickBtn = (inp, kind) => BF.native ? h('button', { class: 'btn sm', onclick: async () => { const p = kind === 'folder' ? await BF.native.pick_folder() : await BF.native.pick_file('exe'); if (p) inp.value = p; } }, '選擇…') : null;
      parts.push(BF.field('匯出資料夾（空白＝文件\\參數化建模）', h('div', { class: 'row' }, od, pickBtn(od, 'folder'))),
        BF.field('Bambu Studio 程式位置（空白＝自動）', h('div', { class: 'row' }, bp, pickBtn(bp, 'exe'))),
        BF.field('DesignSpark Mechanical 程式位置（空白＝自動）', h('div', { class: 'row' }, dp, pickBtn(dp, 'exe')), 'DesignSpark Mechanical 6 的主程式叫 SpaceClaim.exe，在 C:\\Program Files\\DesignSpark\\DesignSpark Mechanical 6.0.x'));
    }
    await BF.dialog({ title: '🖨 列印與匯出', width: '680px', body: h('div', {}, parts),
      buttons: [{ label: '取消', value: null }, { label: '儲存', primary: true, onClick: async () => {
        const v = { printer: pr.value, material: fi.value, keep_versions: kv.value };
        if (od) Object.assign(v, { out_dir: od.value.trim(), bambu_path: bp.value.trim(), dsm_path: dp.value.trim() });
        S.cfg = await BF.api('cfg', v);
        BF.toast('已儲存', 'ok');
        BF.views.settings.show();
      } }] });
  }

  // ---------------------------------------------------------------- 範例
  St.loadDemo = async function () {
    if (!(await BF.confirm('載入 8 個示範作品到作品庫？（已經有的範例會先清掉再重新載入）', '載入'))) return;
    const b = BF.busy('載入範例…');
    try { const r = await BF.api('demo_load', {}); b.close(); BF.toast('已載入 ' + r.projects + ' 個示範作品', 'ok'); BF.go('library'); } catch (e) { b.close(); BF.err(e); }
  };
  async function clearDemo() {
    if (!(await BF.confirm('清除所有示範作品？（您自己的作品不會動）', '清除', true))) return;
    try { const r = await BF.api('demo_clear'); BF.toast('已清除 ' + r.removed + ' 個示範作品', 'ok'); } catch (e) { BF.err(e); }
  }


  // ---------------------------------------------------------------- 使用者
  async function users() {
    let rows;
    try { rows = await BF.get('users'); } catch (e) { return BF.err(e); }
    const tbl = h('table', { class: 'tbl' }, h('tr', {}, ['帳號', '姓名', '角色', '部門', '狀態', '最近登入'].map((x) => h('th', {}, x))),
      rows.map((u) => h('tr', { class: 'click', onclick: () => editUser(u) }, h('td', {}, u.uid), h('td', {}, u.name, u.is_admin ? h('span', { class: 'badge warn' }, '管理員') : null), h('td', {}, u.role), h('td', {}, u.dept), h('td', {}, u.active ? '啟用' : h('span', { class: 'bad' }, '停用')), h('td', { class: 'hint' }, u.last_login))));
    BF.dialog({ title: '👥 使用者與權限', width: '760px', body: tbl, buttons: [{ label: '關閉', value: null }, BF.can('SYS', 2) ? { label: '＋ 新增使用者', primary: true, onClick: async () => { await editUser({ is_new: true, active: 1, perms: {} }); return true; } } : null].filter(Boolean) });
  }
  async function editUser(u) {
    if (!BF.can('SYS', 2)) return;
    const uid = BF.inp(u.uid || '', u.is_new ? {} : { disabled: true }), name = BF.inp(u.name || ''), pw = BF.inp('', { type: 'password', placeholder: u.is_new ? '至少 6 個字' : '不改請留空白' });
    const roles = S.state.roles;
    const role = BF.sel(Object.keys(roles).map((r) => [r, r]), u.role || '設計師（全部建模工作）');
    const dept = BF.inp(u.dept || '', { placeholder: '例：行銷部' });
    const [ad, adC] = BF.chk('系統管理員（全部權限）', u.is_admin);
    const [ac, acC] = BF.chk('啟用', u.active);
    const perms = Object.assign({}, u.is_new ? roles[role.value] : u.perms);
    const pbox = h('table', { class: 'tbl' });
    const drawP = () => { pbox.innerHTML = ''; for (const f of S.state.funcs) { const s = BF.sel([[0, '無'], [1, '查詢'], [2, '維護']], perms[f.id] || 0, { style: { width: '90px' }, onchange: (e) => (perms[f.id] = +e.target.value) }); pbox.append(h('tr', {}, h('td', {}, h('b', {}, f.name), h('div', { class: 'hint' }, f.desc)), h('td', {}, s))); } };
    role.onchange = () => { Object.assign(perms, roles[role.value]); drawP(); };
    drawP();
    const btns = [{ label: '取消', value: null }, { label: '儲存', primary: true, onClick: async () => { await BF.api('user_save', { uid: uid.value, name: name.value, pw: pw.value, role: role.value, dept: dept.value, is_admin: adC.checked, active: acC.checked ? 1 : 0, perms, is_new: u.is_new }); BF.toast('已儲存', 'ok'); } }];
    if (!u.is_new) btns.unshift({ label: '刪除', danger: true, onClick: async () => { if (!(await BF.confirm('刪除帳號 ' + u.uid + '？', '刪除', true))) return false; await BF.api('user_delete', { uid: u.uid }); } });
    await BF.dialog({ title: u.is_new ? '新增使用者' : '修改使用者 ' + u.uid, width: '700px', body: h('div', {}, h('div', { class: 'grid3' }, BF.field('帳號', uid), BF.field('姓名', name), BF.field('密碼', pw)),
      h('div', { class: 'grid2' }, BF.field('角色範本（選了會套用權限）', role), BF.field('部門', dept)), ad, ac, pbox), buttons: btns });
  }
  async function audit() {
    let rows;
    try { rows = await BF.get('audit'); } catch (e) { return BF.err(e); }
    BF.dialog({ title: '📜 操作紀錄（最近 300 筆）', width: '820px', body: h('table', { class: 'tbl' }, rows.map((r) => h('tr', {}, h('td', { class: 'hint' }, r.at), h('td', {}, r.uid), h('td', {}, r.action), h('td', {}, r.target), h('td', { class: 'hint' }, (r.detail || '').slice(0, 80))))), buttons: [{ label: '關閉', value: null }] });
  }

  // ---------------------------------------------------------------- 備份、更新、捷徑、關於
  async function backup() {
    const b = BF.busy('備份中…');
    try { const r = await BF.api('backup', {}); b.close(); const ok = await BF.dialog({ title: '備份完成', body: h('div', {}, h('p', {}, '已備份到：'), h('code', {}, r.path), h('p', { class: 'hint' }, '大小 ' + Math.round(r.size / 1024) + ' KB。建議再複製一份到隨身碟或雲端硬碟。')), buttons: [BF.native ? { label: '📂 打開資料夾', value: 'open' } : null, { label: '確定', primary: true, value: true }].filter(Boolean) }); if (ok === 'open') BF.native.reveal(r.path); } catch (e) { b.close(); BF.err(e); }
  }
  async function restore() {
    if (BF.WEB) return restoreWeb();
    const p = await BF.native.pick_file('backup');
    if (!p) return;
    if (!(await BF.confirm('用「' + p + '」還原？目前所有資料會被備份檔的內容取代！', '還原', true))) return;
    const b = BF.busy('還原中…');
    try { await BF.api('restore', { path: p }); BF.toast('還原完成，請重新登入', 'ok'); setTimeout(() => location.reload(), 1200); } catch (e) { BF.err(e); }
    b.close();
  }
  function restoreWeb() {
    const inp = h('input', { type: 'file', accept: '.json,application/json' });
    inp.onchange = async () => {
      const f = inp.files[0];
      if (!f) return;
      if (!(await BF.confirm('用「' + f.name + '」還原？這台裝置目前所有資料會被備份檔的內容取代！', '還原', true))) return;
      const b = BF.busy('還原中…');
      try { await BF.api('restore', { json: await f.text() }); BF.toast('還原完成，請重新登入', 'ok'); setTimeout(() => location.reload(), 1200); } catch (e) { BF.err(e); }
      b.close();
    };
    inp.click();
  }
  St.update = async function () {
    const b = BF.busy('檢查更新…');
    let r;
    try { r = await BF.get('update_check'); } catch (e) { b.close(); return BF.err(e); }
    b.close();
    if (r.none) return BF.dialog({ title: '版本更新', body: h('p', {}, r.msg || '目前已是最新版本（' + S.state.version + '）'), buttons: [{ label: '確定', primary: true }] });
    const go = await BF.dialog({ title: '有新版本 ' + r.version, width: '560px', body: h('div', {}, h('p', {}, '目前版本 ' + S.state.version + '，最新版本 ' + r.version), h('pre', { class: 'notes' }, r.notes || '')),
      buttons: [{ label: '稍後', value: null }, r.page ? { label: BF.LOCAL && S.state.platform === 'ios' ? '前往安裝頁更新' : BF.LOCAL && S.state.platform === 'android' ? '下載新版 APK' : '前往發佈頁', primary: !BF.native, value: 'page' } : null, BF.native && r.name ? { label: '下載並安裝', primary: true, value: 'install' } : null].filter(Boolean) });
    if (go === 'page') BF.native ? BF.native.open_url(r.page) : BF.LOCAL ? BF.api('open_url', { url: r.page }).catch(BF.err) : window.open(r.page);
    if (go === 'install') {
      const bb = BF.busy('下載新版中，完成後程式會自動關閉並安裝…');
      try { await BF.api('update_install', { url: r.url }); } catch (e) { bb.close(); BF.err(e); }
    }
  };
  async function shortcut() { try { await BF.api('shortcut'); BF.toast('已在桌面建立捷徑', 'ok'); } catch (e) { BF.err(e); } }
  St.about = function () {
    BF.dialog({ title: '關於', width: '520px', body: h('div', { class: 'about' }, h('img', { src: 'assets/icon-256.png' }), h('h2', {}, '資料助秘參數化建模'), h('p', {}, '版本 ' + S.state.version),
      h('p', {}, '用一句話或模型庫產生參數化 3D 模型：3D 列印（Bambu Studio、DesignSpark Mechanical）、Meta Quest VR 場景、3D 遊戲道具與產品原型。'), h('p', { class: 'hint' }, S.state.credit),
      h('p', { class: 'hint' }, '概念參考 ApexForge（程式全部重寫）。3D：three.js（MIT）；實體合併：manifold-3d（Apache-2.0）；資料庫：MariaDB（GPL）；教學語音：IndexTTS 真人聲音複製（台灣口音）。')), buttons: [{ label: '確定', primary: true }] });
  };
})();
