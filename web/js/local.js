/* 線上版／手機版的「本機核心」：取代電腦版的 Python 伺服器與 MariaDB（docs/ 與手機 App 才會載入，放在 api.js 後面）。
 * - 作品、版本、使用者、設定、生成與匯出紀錄都存在這台裝置瀏覽器的 IndexedDB（作品內容另外存，清單才不會太慢）
 * - 業務規則照 pmd/studio.py、pmd/core.py 移植，API 名稱與回傳格式和電腦版 pmd/server.py 相同
 * - 人工智慧：瀏覽器直接呼叫各家 API（金鑰在自己的帳號設定裡）
 * - 不能做的事：直接開啟 Bambu Studio／DesignSpark Mechanical（改成下載檔案）
 */
(function () {
  const W = window;
  const IOS = W.ZMSIOS || null, AND = W.ZMSAndroid || null;          // 在 iPhone／iPad、Android App 裡
  const VERSION = IOS ? IOS.version : AND && AND.getVersion ? AND.getVersion() : (W.BF_WEB_VERSION || '1.0.0');
  const iosCall = (cmd, args) => W.webkit.messageHandlers.zms.postMessage({ cmd, args: args || [] });
  const APP = '資料助秘參數化建模';
  const CREDIT = '開發：吳玉柱 先生 與 Claude AI Opus 5.5';
  const REPO = 'achir1015/zms-param3d';
  const PAGES = 'https://achir1015.github.io/zms-param3d/';

  // ================================================================ 預設資料（照 pmd/seed.py）
  const FUNCS = [
    ['MODEL', '建模工作台', '等級 1 可開啟模型、調整參數預覽；等級 2 可儲存作品、匯入模型與貼圖'],
    ['EXPORT', '匯出與送切片', '等級 1 可匯出 STL／3MF／OBJ／GLB；等級 2 可送到 Bambu Studio、DesignSpark Mechanical、遊戲資源包'],
    ['AI', '自然語言生成', '等級 1 可用本機規則生成；等級 2 可用自己的人工智慧金鑰（Claude、DeepSeek、Kimi、千問、OpenAI）'],
    ['LIB', '作品庫', '等級 1 可看所有人的作品；等級 2 可修改、刪除別人的作品與還原舊版本'],
    ['SYS', '系統管理', '使用者與權限、系統設定、備份還原、版本更新、操作紀錄、虛擬範例'],
  ];
  const FUNC_NAMES = Object.fromEntries(FUNCS.map((f) => [f[0], f[1]]));
  const LEVEL_NAMES = { 0: '無', 1: '查詢', 2: '維護' };
  const R_ = (kw) => Object.fromEntries(FUNCS.map((f) => [f[0], kw[f[0]] || 0]));
  const ROLES = {
    '系統管理員': Object.fromEntries(FUNCS.map((f) => [f[0], 2])),
    '設計師（全部建模工作）': R_({ MODEL: 2, EXPORT: 2, AI: 2, LIB: 2 }),
    '3D列印操作員': R_({ MODEL: 2, EXPORT: 2, AI: 1, LIB: 1 }),
    '遊戲／VR 美術': R_({ MODEL: 2, EXPORT: 2, AI: 2, LIB: 1 }),
    '學生（練習）': R_({ MODEL: 2, EXPORT: 1, AI: 1 }),
    '只能檢視': R_({ MODEL: 1, LIB: 1 }),
  };
  const DEFAULT_CFG = { printer: 'A1', material: 'PLA', out_dir: '', bambu_path: '', dsm_path: '', game_engine: 'godot', keep_versions: 20, ai_default: 'local' };
  const PURPOSES = { print: '3D列印', vr: 'VR 場景', game: '3D遊戲', proto: '產品原型' };
  const MAX_DATA = 40 * 1024 * 1024;
  const AI_PROVIDERS = {
    claude: { name: 'Claude（Anthropic）', base: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-5' },
    deepseek: { name: 'DeepSeek', base: 'https://api.deepseek.com', model: 'deepseek-chat' },
    kimi: { name: 'Kimi（月之暗面）', base: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
    qwen: { name: '千問（阿里雲百鍊）', base: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
    openai: { name: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  };

  // ================================================================ 小工具
  class BizError extends Error {}
  const bad = (m) => new BizError(m);
  const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
  const z2 = (n) => String(n).padStart(2, '0');
  const fmt = (d) => d.getFullYear() + '-' + z2(d.getMonth() + 1) + '-' + z2(d.getDate()) + ' ' + z2(d.getHours()) + ':' + z2(d.getMinutes()) + ':' + z2(d.getSeconds());
  const nowS = () => fmt(new Date());
  const f16 = (s) => (s ? String(s).slice(0, 16) : '');
  const clone = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
  const rnd = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return a; };
  const token = (n) => btoa(String.fromCharCode(...rnd(n || 9))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  // ================================================================ 資料（記憶體＋IndexedDB）；作品內容放 blob 庫（p<編號>、v<版本編號>）
  const TABLES = ['user', 'audit', 'project', 'version', 'prompt', 'export'];
  const KEYS = ['meta', 'ids', 'sessions', 'prefs'].concat(TABLES);
  let D = null;
  const dirty = new Set();
  const bigPut = new Map(), bigDel = new Set();
  let myRev = '';
  const touch = (t) => dirty.add(t);
  const byId = (t, id) => D[t].find((r) => r.id === int(id)) || null;
  function ins(t, row) {
    D.ids[t] = (D.ids[t] || 0) + 1;
    row.id = D.ids[t];
    D[t].push(row);
    touch(t); dirty.add('ids');
    return row.id;
  }

  let dbp = null;
  function idb() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('zms-param3d', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('big'); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  async function bigGet(k) {
    if (bigPut.has(k)) return bigPut.get(k);
    const d = await idb();
    return new Promise((res, rej) => { const q = d.transaction('big', 'readonly').objectStore('big').get(k); q.onsuccess = () => res(q.result === undefined ? null : q.result); q.onerror = () => rej(q.error); });
  }
  async function bigKeys() {
    const d = await idb();
    return new Promise((res) => { const q = d.transaction('big', 'readonly').objectStore('big').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); });
  }
  async function loadAll() {
    const d = await idb();
    const vals = await new Promise((res, rej) => {
      const t = d.transaction('kv', 'readonly'), s = t.objectStore('kv'), out = {};
      for (const k of KEYS) { const q = s.get(k); q.onsuccess = () => (out[k] = q.result); }
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
    });
    D = {};
    for (const k of KEYS) D[k] = vals[k] !== undefined ? vals[k] : (TABLES.includes(k) ? [] : {});
    D.meta.cfg = D.meta.cfg || {};
    D.meta.company = D.meta.company || { name: '' };
    myRev = localStorage.getItem('pmd_rev') || '';
  }
  async function flush() {
    if (!dirty.size && !bigPut.size && !bigDel.size) return;
    const d = await idb();
    const keys = [...dirty];
    dirty.clear();
    await new Promise((res, rej) => {
      const t = d.transaction(['kv', 'big'], 'readwrite'), s = t.objectStore('kv'), b = t.objectStore('big');
      for (const k of keys) s.put(D[k], k);
      for (const [k, v] of bigPut) b.put(v, k);
      for (const k of bigDel) b.delete(k);
      t.oncomplete = res;
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('儲存失敗（瀏覽器空間可能不足：請刪掉不用的作品或匯入的大模型）'));
    });
    bigPut.clear(); bigDel.clear();
    myRev = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try { localStorage.setItem('pmd_rev', myRev); } catch (e) { /* */ }
  }
  async function syncIn() {
    if (!D) return loadAll();
    const r = localStorage.getItem('pmd_rev') || '';
    if (r !== myRev) await loadAll();           // 別的分頁改過資料 → 重新讀
  }
  const withLock = (fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request('zms-param3d-db', fn) : fn());
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => 0);

  // ================================================================ 登入、權限、紀錄（照 pmd/core.py）
  let U = null;
  const uidOf = () => (U ? U.uid : '');
  const level = (f) => (!U ? 0 : U.is_admin ? 2 : int((U.perms || {})[f]));
  const can = (f, lvl) => level(f) >= (lvl === undefined ? 1 : lvl);
  const need = (f, lvl) => { lvl = lvl === undefined ? 2 : lvl; if (!can(f, lvl)) throw bad('您沒有「' + (FUNC_NAMES[f] || f) + '」的' + (LEVEL_NAMES[lvl] || '') + '權限'); };
  function log(action, target, detail) {
    D.audit.push({ id: (D.ids.audit = (D.ids.audit || 0) + 1), at: nowS(), uid: uidOf(), action, target: String(target ?? '').slice(0, 80), detail: String(detail ?? '').slice(0, 1000) });
    if (D.audit.length > 6000) D.audit.splice(0, D.audit.length - 5000);
    touch('audit'); dirty.add('ids');
  }
  const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  async function pwHash(pw, salt, iter) {
    salt = salt || token(12); iter = iter || 120000;
    if (crypto.subtle) {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: iter }, key, 256);
      return 'pbkdf2$' + iter + '$' + salt + '$' + hex(bits);
    }
    let h1 = 0x811c9dc5;
    for (const ch of salt + pw) { h1 ^= ch.charCodeAt(0); h1 = Math.imul(h1, 16777619) >>> 0; }
    return 'fnv$0$' + salt + '$' + h1.toString(16);
  }
  async function pwVerify(pw, stored) {
    const p = String(stored || '').split('$');
    if (p.length !== 4) return false;
    return (await pwHash(pw || '', p[2], int(p[1]) || 120000)) === stored;
  }
  const checkPw = (pw) => { if (String(pw || '').length < 6) throw bad('密碼至少 6 個字'); };
  function writePerms(u, perms) { u.perms = Object.fromEntries(FUNCS.map((f) => [f[0], int((perms || {})[f[0]])])); }
  async function insertUser(uid, name, pw, role, isAdmin, perms, dept) {
    uid = String(uid || '').trim();
    if (!uid) throw bad('請輸入帳號');
    const u = { uid, name: String(name || uid).trim(), pw_hash: await pwHash(pw), role: role || '', dept: dept || '', is_admin: isAdmin ? 1 : 0, active: 1, last_login: null, created_at: nowS() };
    writePerms(u, perms || ROLES[role] || {});
    D.user.push(u); touch('user');
  }
  const userBy = (uid) => D.user.find((u) => u.uid === uid) || null;
  const pubUser = (u) => ({ uid: u.uid, name: u.name, is_admin: !!u.is_admin, role: u.role, perms: Object.fromEntries(FUNCS.map((f) => [f[0], u.is_admin ? 2 : int(u.perms[f[0]])])) });

  // ================================================================ 設定
  function cfg() { return Object.assign({}, DEFAULT_CFG, D.meta.cfg); }
  function saveCfg(vals) {
    need('SYS');
    for (const [k, v] of Object.entries(vals || {})) if (k in DEFAULT_CFG) D.meta.cfg[k] = typeof DEFAULT_CFG[k] === 'number' ? int(v) : String(v ?? '');
    dirty.add('meta');
    log('cfg', '', JSON.stringify(vals));
    return cfg();
  }

  // ================================================================ 作品庫（照 pmd/studio.py）
  const canEdit = (p) => can('MODEL', 2) && (p.owner === uidOf() || !!p.demo || can('LIB', 2));
  function getP(pid) {
    const p = byId('project', pid);
    if (!p) throw bad('找不到這個作品（可能已被刪除）');
    if (p.owner !== uidOf() && !p.demo && !can('LIB', 1)) throw bad('這是別人的作品，您沒有「作品庫」的查詢權限');
    return p;
  }
  const uname = (uid) => (userBy(uid) || {}).name || uid || '';
  function listProjects(q, purpose, mine) {
    need('MODEL', 1);
    q = String(q || '').toLowerCase();
    return D.project.filter((p) => (can('LIB', 1) && !mine ? true : p.owner === uidOf() || p.demo))
      .filter((p) => !purpose || p.purpose === purpose)
      .filter((p) => !q || [p.name, p.tags, p.note].some((x) => String(x || '').toLowerCase().includes(q)))
      .sort((a, b) => (a.demo - b.demo) || (a.updated_at < b.updated_at ? 1 : a.updated_at > b.updated_at ? -1 : b.id - a.id))
      .map((p) => Object.assign({}, p, { owner_name: uname(p.owner), purpose_name: PURPOSES[p.purpose] || p.purpose, mine: p.owner === uidOf(), can_edit: canEdit(p) }));
  }
  async function saveProject(b) {
    need('MODEL', 2);
    const name = String(b.name || '').trim().slice(0, 120);
    if (!name) throw bad('請輸入作品名稱');
    const purpose = b.purpose || 'print';
    if (!PURPOSES[purpose]) throw bad('用途不正確');
    const data = JSON.stringify(b.data || {});
    if (data.length > MAX_DATA) throw bad('作品太大（' + (data.length / 1048576).toFixed(1) + ' MB，上限 40 MB）：請把匯入的模型簡化，或把貼圖縮小');
    let thumb = String(b.thumb || '');
    if (thumb && !thumb.startsWith('data:image/')) thumb = '';
    const vals = { name, purpose, recipe: String(b.recipe || '').slice(0, 40), thumb: thumb.slice(0, 2000000), tags: String(b.tags || '').slice(0, 200), note: String(b.note || '').slice(0, 1000), size_kb: Math.floor(data.length / 1024) };
    const pid = int(b.id);
    if (pid) {
      const p = getP(pid);
      if (!canEdit(p)) throw bad('這是別人的作品，您沒有修改的權限；可以按「另存新作品」');
      if (b.base_ver && int(b.base_ver) !== p.ver) throw bad('這個作品剛被別人（或另一個視窗）儲存過（第 ' + p.ver + ' 版），請重新開啟後再修改');
      const old = await bigGet('p' + pid);
      const vid = ins('version', { project_id: pid, ver: p.ver, note: String(b.ver_note || '').slice(0, 200), uid: p.updated_by || p.owner, at: nowS(), size_kb: Math.floor(String(old || '').length / 1024) });
      bigPut.set('v' + vid, old || '{}');
      Object.assign(p, vals, { ver: p.ver + 1, updated_at: nowS(), updated_by: uidOf() });
      touch('project');
      bigPut.set('p' + pid, data);
      const keep = Math.max(1, int(cfg().keep_versions) || 20);
      const vs = D.version.filter((v) => v.project_id === pid).sort((a, c) => c.ver - a.ver);
      for (const v of vs.slice(keep)) { bigDel.add('v' + v.id); D.version = D.version.filter((x) => x.id !== v.id); }
      touch('version');
      log('project_save', pid, name);
      return { id: pid, ver: p.ver };
    }
    const row = Object.assign(vals, { ver: 1, owner: uidOf(), updated_by: uidOf(), demo: b.demo ? 1 : 0, created_at: nowS(), updated_at: nowS() });
    const id = ins('project', row);
    bigPut.set('p' + id, data);
    log('project_new', id, name);
    return { id, ver: 1 };
  }
  async function deleteProject(pid) {
    const p = getP(pid);
    if (!canEdit(p)) throw bad('您沒有刪除這個作品的權限');
    for (const v of D.version.filter((x) => x.project_id === p.id)) bigDel.add('v' + v.id);
    D.version = D.version.filter((x) => x.project_id !== p.id); touch('version');
    D.project = D.project.filter((x) => x.id !== p.id); touch('project');
    bigDel.add('p' + p.id);
    log('project_delete', p.id, p.name);
  }
  async function versionData(vid) {
    const v = byId('version', vid);
    if (!v) throw bad('找不到這個版本');
    getP(v.project_id);
    let data = {};
    try { data = JSON.parse((await bigGet('v' + v.id)) || '{}'); } catch (e) { /* */ }
    return { id: v.id, project_id: v.project_id, ver: v.ver, data };
  }

  // ================================================================ 虛擬範例（內容由 tools/make_pages.py 從 pmd/demo.py 產生 js/demo-data.js）
  async function demoClear() {
    const ids = D.project.filter((p) => p.demo).map((p) => p.id);
    for (const id of ids) {
      for (const v of D.version.filter((x) => x.project_id === id)) bigDel.add('v' + v.id);
      bigDel.add('p' + id);
    }
    D.version = D.version.filter((x) => !ids.includes(x.project_id)); touch('version');
    D.project = D.project.filter((p) => !p.demo); touch('project');
    return ids.length;
  }

  // ================================================================ 人工智慧（瀏覽器直接呼叫；Claude 要加允許瀏覽器的標頭）
  async function aiCall(b) {
    need('AI', 2);
    const p = AI_PROVIDERS[b.provider];
    if (!p) throw bad('不認識的人工智慧供應商：' + b.provider);
    const key = String(b.key || '').trim();
    if (!key) throw bad('請先在「設定 → 我的人工智慧金鑰」填入 ' + p.name + ' 的金鑰（金鑰費用由您自己負擔）');
    const model = b.model || p.model;
    let url, payload, headers;
    if (b.provider === 'claude') {
      url = p.base + '/messages';
      payload = { model, max_tokens: 2000, system: b.system || '', messages: [{ role: 'user', content: b.prompt || '' }] };
      headers = { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json', 'anthropic-dangerous-direct-browser-access': 'true' };
    } else {
      url = String(b.base || p.base).replace(/\/+$/, '') + '/chat/completions';
      payload = { model, temperature: 0.4, messages: [{ role: 'system', content: b.system || '' }, { role: 'user', content: b.prompt || '' }] };
      headers = { Authorization: 'Bearer ' + key, 'content-type': 'application/json' };
    }
    let r;
    try { r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(payload) }); } catch (e) {
      throw bad('連不到 ' + p.name + '（請確認網路；有些公司不允許瀏覽器直接呼叫，請改用 Claude、OpenAI，或用電腦版）');
    }
    const txt = await r.text();
    if (r.status === 401 || r.status === 403) throw bad(p.name + ' 拒絕了金鑰（' + r.status + '）：請確認金鑰正確、帳戶有餘額');
    if (!r.ok) throw bad(p.name + ' 回應錯誤 ' + r.status + '：' + txt.slice(0, 300));
    const res = JSON.parse(txt);
    const text = b.provider === 'claude' ? (res.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('')
      : (((res.choices || [{}])[0] || {}).message || {}).content || '';
    return { text, model };
  }

  // ================================================================ 備份與還原（JSON 檔，含作品內容）
  function saveFile(name, text, mime) {
    if (IOS) { fetch('/__save?name=' + encodeURIComponent(name), { method: 'POST', body: text }).catch((e) => console.error(e)); return name + '（請在跳出的分享選單選「儲存到檔案」）'; }
    if (AND && AND.saveText) { const r = JSON.parse(AND.saveText(name, text)); if (r.status !== 'ok' && !r.ok) throw bad('存檔失敗：' + (r.message || r.error)); return r.path; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
    return name + '（已下載到這台裝置的「下載」資料夾）';
  }
  async function backupFile() {
    need('SYS');
    const big = {};
    let total = 0;
    for (const k of await bigKeys()) {
      const v = await bigGet(k);
      total += String(v || '').length;
      if (total > 300 * 1048576) throw bad('作品內容超過 300 MB，線上版沒辦法一次備份；請刪掉不用的作品或改用電腦版');
      big[k] = v;
    }
    const data = JSON.stringify({ app: 'zms-param3d', version: VERSION, at: nowS(), data: Object.fromEntries(KEYS.filter((k) => k !== 'sessions').map((k) => [k, D[k]])), big });
    const name = '參數化建模備份_' + nowS().replace(/[-: ]/g, '').replace(/^(\d{8})(\d{6})$/, '$1_$2') + '.json';
    log('backup', name);
    return { path: saveFile(name, data, 'application/json'), size: data.length };
  }
  async function restoreFile(text) {
    need('SYS');
    let j;
    try { j = JSON.parse(text); } catch (e) { throw bad('備份檔格式不正確'); }
    if (!j || j.app !== 'zms-param3d' || !j.data) throw bad('這不是參數化建模的備份檔（線上版只能還原線上版備份的 .json 檔）');
    for (const k of await bigKeys()) bigDel.add(k);
    for (const [k, v] of Object.entries(j.big || {})) { bigDel.delete(k); bigPut.set(k, v); }
    for (const k of KEYS) { if (k === 'sessions') continue; D[k] = j.data[k] !== undefined ? j.data[k] : (TABLES.includes(k) ? [] : {}); dirty.add(k); }
    D.sessions = {}; dirty.add('sessions');
    return true;
  }

  // ================================================================ API（名稱與回傳格式同電腦版 pmd/server.py）
  const API = {
    async state() {
      const sid = W.BF ? W.BF.sid : '';
      const u = D.sessions[sid] ? userBy(D.sessions[sid]) : null;
      return { ready: true, error: '', app: APP, version: VERSION, platform: IOS ? 'ios' : AND ? 'android' : 'web', credit: CREDIT, native: false, zone: 'desk', web: true, pages: PAGES,
        funcs: FUNCS.map((f) => ({ id: f[0], name: f[1], desc: f[2] })), roles: ROLES, has_users: D.user.length > 0, company: D.meta.company.name || '',
        providers: Object.fromEntries(Object.entries(AI_PROVIDERS).map(([k, v]) => [k, { name: v.name, model: v.model }])),
        user: u && u.active ? pubUser(u) : undefined };
    },
    async setup(b) {
      if (D.user.length) throw bad('系統已有使用者');
      checkPw(b.pw);
      await insertUser(b.uid, b.name, b.pw, '系統管理員', true);
      return API.login(b);
    },
    async login(b) {
      const u = userBy(String(b.uid || '').trim());
      if (!u || !(await pwVerify(b.pw, u.pw_hash))) { U = null; log('login_fail', '', ''); D.audit[D.audit.length - 1].uid = b.uid || ''; throw bad('帳號或密碼錯誤'); }
      if (!u.active) throw bad('此帳號已停用，請洽系統管理員');
      u.last_login = nowS(); touch('user');
      U = u; log('login', u.uid);
      const sid = token(18);
      D.sessions[sid] = u.uid; dirty.add('sessions');
      D.meta.last_user = u.uid; dirty.add('meta');
      return { session: sid, uid: u.uid, name: u.name };
    },
    async logout() { const sid = W.BF ? W.BF.sid : ''; if (D.sessions[sid]) { log('logout', uidOf()); delete D.sessions[sid]; dirty.add('sessions'); } return {}; },
    async last_user() { return { uid: D.meta.last_user || '' }; },
    async password(b) {
      if (!(await pwVerify(b.old, U.pw_hash))) throw bad('舊密碼不正確');
      checkPw(b.new);
      U.pw_hash = await pwHash(b.new); touch('user');
      log('password', U.uid);
      return {};
    },
    async users() {
      need('SYS', 1);
      return D.user.slice().sort((a, b) => (a.uid < b.uid ? -1 : 1)).map((u) => ({ uid: u.uid, name: u.name, role: u.role, dept: u.dept, is_admin: u.is_admin, active: u.active, last_login: f16(u.last_login), perms: Object.assign({}, u.perms) }));
    },
    async user_save(b) {
      need('SYS');
      const uid = String(b.uid || '').trim();
      if (!uid || !String(b.name || '').trim()) throw bad('帳號與姓名必填');
      const isAdmin = !!b.is_admin, active = b.active === undefined ? true : !!int(b.active);
      if (b.is_new) {
        if (userBy(uid)) throw bad('帳號 ' + uid + ' 已存在');
        checkPw(b.pw);
        await insertUser(uid, b.name, b.pw, b.role || '', isAdmin, b.perms || {}, b.dept || '');
      } else {
        const u = userBy(uid); if (!u) throw bad('找不到帳號');
        if (uid === U.uid && (!isAdmin || !active) && U.is_admin) throw bad('不能取消自己的管理員身分或停用自己');
        if ((!isAdmin || !active) && !D.user.some((x) => x.is_admin && x.active && x.uid !== uid)) throw bad('至少要保留一位啟用中的系統管理員');
        Object.assign(u, { name: String(b.name).trim(), role: b.role || '', dept: b.dept || '', is_admin: isAdmin ? 1 : 0, active: active ? 1 : 0 });
        writePerms(u, b.perms || {});
        if (b.pw) { checkPw(b.pw); u.pw_hash = await pwHash(b.pw); }
        touch('user');
      }
      log('user_save', uid, JSON.stringify({ role: b.role, admin: isAdmin, perms: b.perms }));
      return {};
    },
    async user_delete(b) {
      need('SYS');
      if (b.uid === U.uid) throw bad('不能刪除自己');
      if (D.audit.some((r) => r.uid === b.uid && !['login', 'logout', 'login_fail'].includes(r.action))) throw bad('此帳號已有操作紀錄，請改為「停用」以保留稽核軌跡');
      D.user = D.user.filter((u) => u.uid !== b.uid); touch('user');
      log('user_delete', b.uid);
      return {};
    },
    async audit() { need('SYS', 1); return D.audit.slice(-300).reverse(); },
    async pref(b, method) {
      const cur = Object.assign({}, D.prefs[U.uid] || {});
      if (method === 'POST' && b && Object.keys(b).length) { Object.assign(cur, b); D.prefs[U.uid] = cur; dirty.add('prefs'); }
      return cur;
    },
    async cfg(b, method) {
      const c = method === 'POST' && b && Object.keys(b).length ? saveCfg(b) : cfg();
      c.tools = { bambu: '', dsm: '', dsm_note: '線上版不能直接開啟軟體，會下載檔案' };
      c.company = D.meta.company.name || '';
      return c;
    },
    async company(b) { need('SYS'); D.meta.company.name = String(b.name || '').slice(0, 100); dirty.add('meta'); return {}; },
    // ---- 作品
    async projects(q) { return listProjects(q.q, q.purpose, q.mine === '1'); },
    async project(q) {
      need('MODEL', 1);
      const p = getP(q.id);
      let data = {};
      try { data = JSON.parse((await bigGet('p' + p.id)) || '{}'); } catch (e) { /* */ }
      return Object.assign({}, p, { data, can_edit: canEdit(p) });
    },
    async project_save(b) { return saveProject(b); },
    async project_copy(b) {
      need('MODEL', 2);
      const p = getP(b.id);
      let data = {};
      try { data = JSON.parse((await bigGet('p' + p.id)) || '{}'); } catch (e) { /* */ }
      return saveProject({ name: String(b.name || p.name + '（複製）').slice(0, 120), purpose: p.purpose, recipe: p.recipe, data, thumb: p.thumb, tags: p.tags, note: p.note });
    },
    async project_rename(b) {
      const p = getP(b.id);
      if (!canEdit(p)) throw bad('您沒有修改這個作品的權限');
      const name = String(b.name || '').trim().slice(0, 120);
      if (!name) throw bad('請輸入作品名稱');
      if (b.purpose && !PURPOSES[b.purpose]) throw bad('用途不正確');
      Object.assign(p, { name, tags: String(b.tags ?? p.tags).slice(0, 200), note: String(b.note ?? p.note).slice(0, 1000), purpose: b.purpose || p.purpose });
      touch('project'); log('project_rename', p.id, name);
      return {};
    },
    async project_delete(b) { await deleteProject(b.id); return {}; },
    async project_thumb(b) {
      const p = getP(b.id), t = String(b.thumb || '');
      if (t.startsWith('data:image/') && t.length < 2000000 && (!p.thumb || b.force)) { p.thumb = t; touch('project'); }
      return {};
    },
    async versions(q) {
      const p = getP(q.id);
      return D.version.filter((v) => v.project_id === p.id).sort((a, b) => b.ver - a.ver).map((v) => Object.assign({}, v, { uname: uname(v.uid) }));
    },
    async version(q) { return versionData(q.id); },
    async version_restore(b) {
      const v = await versionData(b.id);
      const p = getP(v.project_id);
      if (!(canEdit(p) && (p.owner === uidOf() || can('LIB', 2)))) throw bad('還原舊版本需要是作品擁有者，或有「作品庫」維護權限');
      const r = await saveProject({ id: p.id, name: p.name, purpose: p.purpose, recipe: p.recipe, data: v.data, thumb: p.thumb, tags: p.tags, note: p.note, ver_note: '還原前的內容（還原到第 ' + v.ver + ' 版）' });
      log('project_restore', p.id, 'v' + v.ver);
      return r;
    },
    async stats() {
      return { projects: D.project.filter((p) => !p.demo).length, demo: D.project.filter((p) => p.demo).length, mine: D.project.filter((p) => p.owner === uidOf() && !p.demo).length,
        prompts: D.prompt.filter((p) => p.uid === uidOf()).length, exports: D.export.length,
        by_purpose: D.project.reduce((o, p) => ((o[p.purpose] = (o[p.purpose] || 0) + 1), o), {}) };
    },
    async demo_load() {
      need('SYS');
      await demoClear();
      const list = W.PMD_DEMOS || [];
      for (const d of list) await saveProject({ name: d.name, purpose: d.purpose, recipe: d.objects[0].recipe, data: { v: 1, objects: d.objects, textures: {}, settings: {} }, tags: d.tags, note: d.note, demo: 1 });
      log('demo_load', '', String(list.length));
      return { projects: list.length };
    },
    async demo_clear() { need('SYS'); const n = await demoClear(); log('demo_clear', '', String(n)); return { removed: n }; },
    async prompts() { return D.prompt.filter((p) => p.uid === uidOf()).slice(-50).reverse(); },
    async prompt_log(b) {
      need('AI', 1);
      if ((b.provider || 'local') !== 'local') need('AI', 2);
      const id = ins('prompt', { uid: uidOf(), prompt: String(b.prompt || '').slice(0, 1000), provider: String(b.provider || 'local').slice(0, 20), recipe: String(b.recipe || '').slice(0, 40), result: b.result || {}, ok: b.ok === false ? 0 : 1, at: nowS() });
      if (D.prompt.length > 2000) D.prompt.splice(0, D.prompt.length - 1500);
      return { id };
    },
    async exports() {
      need('EXPORT', 1);
      return D.export.slice(-100).reverse().map((e) => Object.assign({}, e, { pname: (byId('project', e.project_id) || {}).name || '' }));
    },
    async export_log(b) {
      need('EXPORT', 1);
      ins('export', { project_id: int(b.pid), fmt: String(b.fmt || '').slice(0, 12), target: String(b.target || 'download').slice(0, 20), path: String(b.name || '').slice(0, 400), size_kb: Math.floor(int(b.size) / 1024), uid: uidOf(), created_at: nowS() });
      if (D.export.length > 1000) D.export.splice(0, D.export.length - 800);
      return {};
    },
    async ai(b) { return aiCall(b); },
    // ---- 系統
    async update_check() {
      if (!IOS && !AND) return { none: true, msg: '線上版每次開啟都會自動使用最新版本（目前 ' + VERSION + '）。電腦版請到 GitHub 發佈頁下載：https://github.com/' + REPO + '/releases' };
      let rel;
      try { const r = await fetch('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } }); if (!r.ok) throw new Error(r.status); rel = await r.json(); } catch (e) { throw bad('無法檢查更新（請確認網路）：' + e.message); }
      const asset = (rel.assets || []).find((x) => (IOS ? /-ios\.ipa$/ : /-android\.apk$/).test(x.name));
      const ver = String(rel.tag_name || '').replace(/^v/i, '');
      const num = (v) => String(v).split('.').map((x) => +x || 0).reduce((t, x) => t * 1000 + x, 0);
      if (!asset || num(ver) <= num(VERSION)) return { none: true, msg: '目前已是最新版本（' + VERSION + '）' };
      return { version: ver, notes: rel.body || '', page: IOS ? PAGES + 'ios/' : asset.browser_download_url };
    },
    async update_install() { throw bad('線上版不需要安裝更新'); },
    async backup() { return backupFile(); },
    async restore(b) { await restoreFile(b.json || ''); return {}; },
    async shortcut() { throw bad('線上版請用瀏覽器的「加入主畫面／安裝應用程式」建立捷徑'); },
    async open_folder() { throw bad('線上版的檔案會下載到瀏覽器的「下載」資料夾'); },
    async reveal() { throw bad('線上版的檔案會下載到瀏覽器的「下載」資料夾'); },
    async open_url(b) { const u = String(b.url || ''); if (!/^https?:\/\//.test(u)) throw bad('網址不正確'); if (IOS) iosCall('open_url', [u]); else if (AND && AND.openUrl) AND.openUrl(u); else W.open(u, '_blank'); return {}; },
  };
  const NO_SESSION = new Set(['state', 'setup', 'login', 'logout', 'last_user']);

  async function call(name, body, method) {
    return withLock(async () => {
      await syncIn();
      const f = API[name];
      if (!f) throw bad('線上版沒有這個功能（' + name + '）');
      U = null;
      if (!NO_SESSION.has(name)) {
        const sid = W.BF ? W.BF.sid : '';
        const u = D.sessions[sid] ? userBy(D.sessions[sid]) : null;
        if (!u || !u.active) { const e = new Error('請先登入'); e.status = 401; if (W.BF && W.BF.onLoggedOut) setTimeout(() => W.BF.onLoggedOut(), 0); throw e; }
        U = u;
      }
      try {
        const out = await f(body || {}, method);
        await flush();
        return clone(out);
      } catch (e) {
        bigPut.clear(); bigDel.clear();
        await flush().catch(() => 0);
        throw e;
      } finally { U = null; }
    });
  }

  if (W.BF) {
    const BF = W.BF;
    BF.WEB = true;
    BF.LOCAL = {
      call, version: VERSION, exports: true,
      logExport: (name, target, size, pid) => { call('export_log', { name, fmt: String(name).split('.').pop(), target, size, pid }, 'POST').catch(() => 0); },
    };
  }
})();
