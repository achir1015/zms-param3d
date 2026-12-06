// 建模工作台：用一句話（人工智慧或本機規則）或模型庫產生參數化模型 → 調參數、顏色材質貼圖 → 檢查 → 匯出／送 Bambu Studio、DesignSpark Mechanical、遊戲引擎、VR。
import * as THREE from 'three';
import { RECIPES, CATS, defaults, clampParams } from './engine/recipes.js';
import { MATERIALS } from './engine/mats.js';
import { Viewer, PRINTERS, newId, buildObject, buildRoot, applyTransform } from './engine/scene.js';
import { readFile, IMPORT_EXT } from './engine/importers.js';
import { solids, stl, threemf, obj as objExport, glb, zip } from './engine/exporters.js';
import { printChecks, gameChecks, FILAMENTS, fmtMin } from './engine/checks.js';
import { gamePack } from './engine/game.js';
import { localParse, systemPrompt, parseAiJson } from './engine/nlp.js';
import { zlibSync, unzlibSync, strToU8, strFromU8 } from 'three/addons/libs/fflate.module.js';

const BF = window.BF;
const h = (...a) => BF.h(...a);
const $ = (s, el) => BF.$(s, el);
const D2R = Math.PI / 180;
const PURPOSES = { print: '3D列印', vr: 'VR 場景', game: '3D遊戲', proto: '產品原型' };
const PROVIDERS = [['local', '本機規則（免費、免金鑰）'], ['claude', 'Claude'], ['deepseek', 'DeepSeek'], ['kimi', 'Kimi'], ['qwen', '千問'], ['openai', 'OpenAI']];
const EXAMPLES = ['做一個 3 格的收納盒，寬 150 深 90 高 50，要有盒蓋', '20 齒的齒輪，模數 2，厚 8', '紅色屋頂的小木屋', '5 棵松樹', '寶箱，金色的邊', '手機架，角度 65 度', '藍色的機器人', '一張木頭桌子跟 4 張椅子'];

const ST = {
  meta: { id: 0, ver: 0, name: '未命名作品', purpose: 'print', can_edit: true, tags: '', note: '' },
  data: blank(),
  sel: null, part: null, tab: 'props', left: 'make', cat: '', dirty: false,
  undo: [], redo: [], viewer: null, built: false, lastChecks: null,
};
function blank() { return { v: 1, objects: [], textures: {}, settings: { printer: 'A1', filament: 'PLA', target: 'quest' } }; }
const clone = (o) => JSON.parse(JSON.stringify(o));
const fmt = (v, d) => (Math.round(v * Math.pow(10, d || 1)) / Math.pow(10, d || 1)).toString();
const isPrint = () => ST.meta.purpose === 'print' || ST.meta.purpose === 'proto';
const DESK = () => !BF.LOCAL;                                  // 電腦版：有 Python 伺服器
const ANDROID = () => !!(window.ZMSAndroid && window.ZMSAndroid.saveB64);
const IOS = () => !!window.ZMSIOS;

// ================================================================ 檔案存檔（各平台）
function toBytes(data) { return typeof data === 'string' ? strToU8(data) : data; }
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
/** 存檔：電腦版存到匯出資料夾（open＝bambu／dsm 時直接用那個軟體打開）；線上版下載；手機版交給 App 分享 */
BF.saveFile = async function (name, data, opts) {
  const o = opts || {};
  const bytes = toBytes(data);
  if (DESK()) {
    const q = new URLSearchParams({ k: BF.key, name, open: o.open || '', sub: o.sub || '', pid: ST.meta.id || 0, target: o.target || 'file' });
    const r = await fetch('/save?' + q, { method: 'POST', headers: { 'X-Session': BF.sid }, body: bytes });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j || !j.ok) throw new Error((j && j.error) || '存檔失敗 ' + r.status);
    return j.data;
  }
  if (IOS()) {
    await fetch('/__save?name=' + encodeURIComponent(name), { method: 'POST', body: bytes });
    if (BF.LOCAL && BF.LOCAL.logExport) BF.LOCAL.logExport(name, o.target || 'share', bytes.length, ST.meta.id);
    return { path: name, note: '請在跳出的分享選單選「儲存到檔案」或傳到電腦' };
  }
  if (ANDROID()) {
    const r = JSON.parse(window.ZMSAndroid.saveB64(name, b64(bytes), o.mime || 'application/octet-stream'));
    if (!(r.ok || r.status === 'ok')) throw new Error(r.message || r.error || '存檔失敗');
    if (BF.LOCAL && BF.LOCAL.logExport) BF.LOCAL.logExport(name, o.target || 'share', bytes.length, ST.meta.id);
    return { path: r.path, note: '已存到「下載/參數化建模」，也可以從分享選單傳到電腦或 Bambu Handy' };
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: o.mime || 'application/octet-stream' }));
  const a = h('a', { href: url, download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  if (BF.LOCAL && BF.LOCAL.logExport) BF.LOCAL.logExport(name, o.target || 'download', bytes.length, ST.meta.id);
  return { path: name, note: '已下載到瀏覽器的「下載」資料夾' };
};

// ================================================================ 復原／重做、髒標記
function snap() { return JSON.stringify({ data: ST.data, meta: { name: ST.meta.name, purpose: ST.meta.purpose } }); }
function push() {
  ST.undo.push(snap());
  if (ST.undo.length > 60) ST.undo.shift();
  ST.redo = [];
}
function markDirty() { ST.dirty = true; BF.Studio.dirty = true; title(); }
function title() {
  const el = $('#tb-project');
  if (!el) return;
  el.innerHTML = '';
  el.append(h('span', {}, ST.meta.name), h('small', { class: 'badge' }, PURPOSES[ST.meta.purpose] || ''), ST.meta.id ? h('small', { style: { opacity: 0.7 } }, '第 ' + ST.meta.ver + ' 版') : null, ST.dirty ? h('span', { class: 'dirty', title: '尚未儲存' }, '● 未儲存') : null);
}
async function restore(s) {
  const o = JSON.parse(s);
  ST.data = o.data; Object.assign(ST.meta, o.meta);
  await rebuildAll(true);
  markDirty();
}
async function undo() { if (!ST.undo.length) return BF.toast('沒有可以復原的動作'); ST.redo.push(snap()); await restore(ST.undo.pop()); }
async function redo() { if (!ST.redo.length) return BF.toast('沒有可以重做的動作'); ST.undo.push(snap()); await restore(ST.redo.pop()); }

// ================================================================ 場景
const objOf = (id) => ST.data.objects.find((o) => o.id === id);
function normalize() {                                       // 舊資料、範例、人工智慧產生的物件：補上代號與預設值
  const seen = new Set();
  ST.data.objects.forEach((o) => {
    if (!o.id || seen.has(o.id)) o.id = newId();
    seen.add(o.id);
    o.kind = o.kind || 'recipe';
    o.params = o.params || {}; o.parts = o.parts || {};
    o.pos = Array.isArray(o.pos) && o.pos.length === 3 ? o.pos : [0, 0, 0];
    o.rot = Array.isArray(o.rot) && o.rot.length === 3 ? o.rot : [0, 0, 0];
    if (o.scale == null) o.scale = 1;
    o.name = o.name || (RECIPES[o.recipe] ? RECIPES[o.recipe].name : '物件');
  });
  ST.data.textures = ST.data.textures || {};
}
async function rebuildAll(keepView) {
  normalize();
  const v = ST.viewer;
  v.setMode(isPrint() ? 'print' : 'game', ST.data.settings.printer);
  const root = await buildRoot(ST.data);
  v.setRoot(root, keepView);
  if (ST.sel && !objOf(ST.sel)) ST.sel = null;
  if (ST.sel) v.select(ST.sel, ST.tool);
  renderScene(); renderRight(); status(); hint();
}
async function rebuildOne(id) {
  const o = objOf(id);
  if (!o) return;
  try {
    const g = await buildObject(o, ST.data.textures);
    ST.viewer.replaceObject(id, g);
    status();
  } catch (e) { BF.err(e); }
}
let rbT = 0;
function rebuildSoon(id) { clearTimeout(rbT); rbT = setTimeout(() => rebuildOne(id), 90); }

function status() {
  const el = $('#st-status');
  if (!el || !ST.viewer) return;
  const b = ST.viewer.bounds(), s = new THREE.Vector3();
  let tris = 0;
  ST.viewer.root.traverse((m) => { if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  if (b.isEmpty()) { el.textContent = '場景是空的'; return; }
  b.getSize(s);
  const u = isPrint() ? (v) => fmt(v) + ' mm' : (v) => (v >= 1000 ? fmt(v / 1000, 2) + ' m' : fmt(v) + ' mm');
  el.textContent = ST.data.objects.length + ' 個物件　寬 ' + u(s.x) + ' × 深 ' + u(s.z) + ' × 高 ' + u(s.y) + '　' + Math.round(tris).toLocaleString() + ' 面' + (isPrint() ? '　' + (PRINTERS[ST.data.settings.printer] || PRINTERS.A1).name : '');
}
function hint() {
  const el = $('#st-hint');
  if (el) el.style.display = ST.data.objects.length ? 'none' : '';
}

/** 新增物件（模型庫、人工智慧、匯入）：place＝自動排在旁邊 */
async function addObjects(list, opts) {
  const o = opts || {};
  push();
  if (o.replace) { ST.data.objects = []; ST.sel = null; }
  let x0 = 0;
  if (!o.replace && ST.data.objects.length && !o.keepPos) {
    const b = ST.viewer.bounds();
    if (!b.isEmpty()) x0 = b.max.x + 20;
  }
  for (const it of list) {
    const ob = Object.assign({ id: newId(), kind: 'recipe', params: {}, parts: {}, pos: [0, 0, 0], rot: [0, 0, 0], scale: 1 }, it);
    ob.id = newId();
    if (x0 && !o.keepPos) ob.pos = [ob.pos[0] + x0 + spanHalf(ob), ob.pos[1], ob.pos[2]];
    ST.data.objects.push(ob);
  }
  await rebuildAll(!o.replace && ST.data.objects.length > list.length);
  if (x0 || o.replace) ST.viewer.frameAll();
  const last = ST.data.objects[ST.data.objects.length - 1];
  if (last) pick(last.id);
  markDirty();
}
function spanHalf(ob) {
  if (ob.kind !== 'recipe') return 60;
  const p = clampParams(ob.recipe, ob.params);
  const v = ['w', 'size', 'dia', 'len', 'width', 'h'].map((k) => p[k]).find((x) => typeof x === 'number') || 100;
  return v / 2;
}
function addRecipe(id) {
  const R = RECIPES[id];
  if (!ST.data.objects.length) setPurpose(R.cat, true);
  return addObjects([{ recipe: id, name: R.name, params: defaults(id) }]);
}
function pick(id, part) {
  ST.sel = id || null;
  ST.part = part || null;
  ST.viewer.select(ST.sel, ST.tool || 'translate');
  renderScene();
  if (ST.tab !== 'props' && id) ST.tab = 'props';
  renderRight();
  if (id && window.innerWidth <= 900) $('.panel.right', root()).classList.add('open');
}
async function removeSel() {
  if (!ST.sel) return;
  push();
  const id = ST.sel;
  ST.data.objects = ST.data.objects.filter((o) => o.id !== id);
  ST.sel = null;
  ST.viewer.removeObject(id);
  renderScene(); renderRight(); status(); hint(); markDirty();
}
async function duplicateSel() {
  const o = objOf(ST.sel);
  if (!o) return;
  const c = clone(o);
  c.name = o.name + ' 複製';
  const b = new THREE.Box3().setFromObject(ST.viewer.get(o.id)), s = new THREE.Vector3(); b.getSize(s);
  c.pos = [o.pos[0] + s.x + 10, o.pos[1], o.pos[2]];
  await addObjects([c], { keepPos: true });
}
function dropToFloor(id) {
  const g = ST.viewer.get(id), o = objOf(id);
  if (!g || !o) return;
  const b = new THREE.Box3().setFromObject(g);
  o.pos[1] = +(o.pos[1] - b.min.y).toFixed(3);
  applyTransform(g, o);
}
function setPurpose(p, silent) {
  ST.meta.purpose = p;
  if (!silent) { ST.viewer.setMode(isPrint() ? 'print' : 'game', ST.data.settings.printer); markDirty(); }
  const s = $('#st-purpose', root()); if (s) s.value = p;
  const pr = $('#st-printer', root()); if (pr) pr.style.display = isPrint() ? '' : 'none';
  if (ST.viewer) { ST.viewer.setMode(isPrint() ? 'print' : 'game', ST.data.settings.printer); status(); }
  title();
}

// ================================================================ 文字描述 → 模型
async function runPrompt(text, provider, add) {
  text = (text || '').trim();
  if (!text) return BF.toast('請先輸入想要的模型，例如：' + EXAMPLES[0]);
  const note = $('#st-pnote', root());
  let res = null, used = provider, err = null;
  if (provider !== 'local') {
    if (!BF.can('AI', 2)) return BF.toast('您沒有使用人工智慧的權限（請管理員到「系統設定 → 使用者」開啟）', 'err');
    const key = ((BF.S.pref.ai_keys || {})[provider] || '').trim();
    if (!key) {
      const go = await BF.confirm('還沒有填 ' + provider + ' 的金鑰（費用由您自己的帳戶負擔）。要先到「系統設定 → 我的人工智慧金鑰」填寫嗎？\n\n或按取消，改用免費的「本機規則」。', '去填金鑰');
      if (go) return BF.go('settings');
      provider = used = 'local';
    } else {
      const b = BF.busy('請 ' + provider + ' 設計模型中…（約 5～30 秒）');
      try {
        const scene = ST.data.objects.length && add ? '\n\n目前場景已有：' + ST.data.objects.map((o) => o.name + '(' + o.recipe + ')').join('、') + '，請只回傳要「新增」的物件。' : '';
        const r = await BF.api('ai', { provider, key, model: (BF.S.pref.ai_models || {})[provider] || '', base: (BF.S.pref.ai_bases || {})[provider] || '', system: systemPrompt(), prompt: text + scene });
        res = parseAiJson(r.text);
        res.note = (res.note || '') + '（' + (r.model || provider) + '）';
      } catch (e) { err = e; } finally { b.close(); }
      if (err) { BF.toast('人工智慧失敗，改用本機規則：' + err.message, 'err'); used = 'local'; }
    }
  }
  if (!res) {
    const sel = objOf(ST.sel);
    const lp = localParse(text, sel && sel.recipe);
    if (!lp) {
      if (note) note.textContent = '看不懂這句話。試試看提到模型名稱（例如：收納盒、齒輪、樹、房子、機器人），或改用人工智慧。';
      BF.api('prompt_log', { prompt: text, provider: 'local', ok: false, result: {} }).catch(() => 0);
      return;
    }
    res = { name: '', purpose: RECIPES[lp.recipe].cat, objects: lp.objects, note: lp.note };
  }
  if (note) note.textContent = res.note || '';
  BF.api('prompt_log', { prompt: text, provider: used, recipe: (res.objects[0] || {}).recipe || '', ok: true, result: { objects: res.objects.length, note: res.note } }).catch(() => 0);
  const empty = !ST.data.objects.length;
  if (empty || !add) {
    if (res.name && (ST.meta.name === '未命名作品' || !ST.meta.id)) ST.meta.name = res.name;
    setPurpose(res.purpose, true);
  }
  await addObjects(res.objects, { replace: !add, keepPos: !add || empty });
}

// ================================================================ 匯入
async function importFiles(files) {
  const list = [];
  for (const f of files) {
    if (/\.(json|p3d)$/i.test(f.name)) { await openProjectFile(f); return; }
    const b = BF.busy('讀取 ' + f.name + '…');
    try {
      const file = await readFile(f);
      if (file.units === 'mm' && /\.obj$/i.test(f.name)) {
        const u = await BF.dialog({ title: 'OBJ 的單位', body: h('p', {}, f.name + ' 裡的數字是什麼單位？（DesignSpark Mechanical 匯出的通常是 mm）'),
          buttons: [{ label: 'mm 公釐', primary: true, value: 'mm' }, { label: 'cm 公分', value: 'cm' }, { label: 'm 公尺', value: 'm' }, { label: 'inch 英吋', value: 'in' }] });
        file.units = u || 'mm';
      }
      list.push({ kind: 'import', name: f.name.replace(/\.[^.]+$/, ''), file, parts: {} });
    } catch (e) { BF.err(e); } finally { b.close(); }
  }
  if (list.length) await addObjects(list);
}
function pickFiles(accept, multi) {
  return new Promise((res) => {
    const i = h('input', { type: 'file', accept, multiple: multi ? true : null, style: { display: 'none' } });
    i.onchange = () => { res(Array.from(i.files || [])); i.remove(); };
    document.body.append(i); i.click();
  });
}
async function uploadTexture(objId, part) {
  const [f] = await pickFiles('image/*');
  if (!f) return;
  if (f.size > 8 * 1024 * 1024) return BF.toast('圖片太大（最多 8 MB）', 'err');
  const url = await new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.onerror = j; fr.readAsDataURL(f); });
  const small = await shrink(url, 1024);
  push();
  const id = 't' + Date.now().toString(36);
  ST.data.textures[id] = { name: f.name, data: small, repeat: 1 };
  const o = objOf(objId);
  o.parts[part] = Object.assign(o.parts[part] || {}, { tex: id });
  await rebuildOne(objId);
  renderRight(); markDirty();
}
function shrink(url, max) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => res(url);
    im.src = url;
  });
}
function cleanTextures() {
  const used = new Set();
  ST.data.objects.forEach((o) => Object.values(o.parts || {}).forEach((p) => p && p.tex && used.add(p.tex)));
  Object.keys(ST.data.textures).forEach((k) => { if (!used.has(k)) delete ST.data.textures[k]; });
}

// ================================================================ 作品：開新、開啟、儲存
async function confirmLeave() {
  if (!ST.dirty || !ST.data.objects.length) return true;
  const r = await BF.dialog({ title: '作品還沒儲存', body: h('p', {}, '「' + ST.meta.name + '」有修改還沒儲存，要先儲存嗎？'),
    buttons: [{ label: '取消', value: 'cancel' }, { label: '不儲存', value: 'drop', danger: true }, { label: '儲存', primary: true, value: 'save' }] });
  if (r === 'save') return save();
  return r === 'drop';
}
async function newProject() {
  if (!(await confirmLeave())) return;
  ST.meta = { id: 0, ver: 0, name: '未命名作品', purpose: 'print', can_edit: true, tags: '', note: '' };
  ST.data = blank();
  ST.data.settings.printer = BF.S.cfg.printer || 'A1';
  ST.data.settings.filament = BF.S.cfg.material || 'PLA';
  ST.undo = []; ST.redo = []; ST.sel = null; ST.dirty = false; BF.Studio.dirty = false;
  syncSelects();
  await rebuildAll();
  title();
}
async function openProject(id) {
  const b = BF.busy('開啟作品…');
  try {
    const p = await BF.get('project', { id });
    ST.meta = { id: p.id, ver: p.ver, name: p.name, purpose: p.purpose, can_edit: p.can_edit, tags: p.tags || '', note: p.note || '', owner: p.owner };
    ST.data = Object.assign(blank(), p.data || {});
    ST.data.settings = Object.assign(blank().settings, ST.data.settings || {});
    ST.undo = []; ST.redo = []; ST.sel = null; ST.dirty = false; BF.Studio.dirty = false;
    syncSelects();
    await rebuildAll();
    title();
  } finally { b.close(); }
}
async function save(asNew) {
  if (!BF.can('MODEL', 2)) { BF.toast('您的權限只能檢視，不能儲存作品', 'err'); return false; }
  if (!ST.data.objects.length) { BF.toast('場景是空的，先加一個模型再儲存'); return false; }
  let name = ST.meta.name;
  if (asNew || !ST.meta.id) {
    if (asNew && ST.meta.id) name += ' 複製';
    name = await BF.prompt(asNew ? '另存新作品' : '儲存作品', name === '未命名作品' ? '' : name, '作品名稱');
    if (!name) return false;
  } else if (!ST.meta.can_edit) {
    BF.toast('這是別人的作品，請用「另存新作品」', 'err');
    return save(true);
  }
  cleanTextures();
  const b = BF.busy('儲存中…');
  try {
    ST.viewer.select(null);
    const thumb = ST.viewer.snapshot(360, 270, 0.8);
    if (ST.sel) ST.viewer.select(ST.sel, ST.tool);
    const r = await BF.api('project_save', { id: asNew ? 0 : ST.meta.id, base_ver: asNew ? 0 : ST.meta.ver, name, purpose: ST.meta.purpose, data: ST.data, thumb,
      recipe: (ST.data.objects.find((o) => o.recipe) || {}).recipe || 'import', tags: ST.meta.tags, note: ST.meta.note });
    Object.assign(ST.meta, { id: r.id, ver: r.ver, name, can_edit: true });
    ST.dirty = false; BF.Studio.dirty = false;
    title();
    BF.toast('已儲存「' + name + '」（第 ' + r.ver + ' 版）', 'ok');
    return true;
  } catch (e) { BF.err(e); return false; } finally { b.close(); }
}
async function openProjectFile(f) {
  try {
    const j = JSON.parse(await f.text());
    if (!j || !Array.isArray((j.data || j).objects)) throw new Error('這不是參數化建模的作品檔');
    if (!(await confirmLeave())) return;
    ST.meta = { id: 0, ver: 0, name: j.name || f.name.replace(/\.[^.]+$/, ''), purpose: j.purpose || 'print', can_edit: true, tags: '', note: '' };
    ST.data = Object.assign(blank(), j.data || j);
    ST.undo = []; ST.sel = null;
    syncSelects();
    await rebuildAll();
    markDirty();
  } catch (e) { BF.err(e); }
}

// ---------------------------------------------------------------- 分享連結：作品內容壓縮進網址（匯入的模型檔太大不放）
function shareLink() {
  const d = clone(ST.data);
  const skipped = d.objects.filter((o) => o.kind === 'import').length;
  d.objects = d.objects.filter((o) => o.kind !== 'import');
  d.textures = {};
  d.objects.forEach((o) => Object.values(o.parts || {}).forEach((p) => p && delete p.tex));
  const s = JSON.stringify({ n: ST.meta.name, p: ST.meta.purpose, d });
  const z = b64(zlibSync(strToU8(s), { level: 9 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = (BF.S.state && BF.S.state.pages) || 'https://achir1015.github.io/zms-param3d/';
  return { url: base + 'app/#m=' + z, skipped, len: z.length };
}
async function openShared(hash) {
  try {
    const s = hash.replace(/^#m=/, '').replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(s + '==='.slice((s.length + 3) % 4)), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const j = JSON.parse(strFromU8(unzlibSync(u)));
    ST.meta = { id: 0, ver: 0, name: j.n || '分享的作品', purpose: j.p || 'print', can_edit: true, tags: '', note: '' };
    ST.data = Object.assign(blank(), j.d);
    syncSelects();
    await rebuildAll();
    markDirty();
    BF.toast('已開啟分享的作品，按「儲存」可以存進作品庫');
  } catch (e) { BF.toast('分享連結壞掉了：' + e.message, 'err'); }
  history.replaceState(null, '', location.pathname + location.search);
}

// ================================================================ 匯出
function baseName() { return (ST.meta.name || 'model').replace(/[\\/:*?"<>|]+/g, '_').trim().slice(0, 60) || 'model'; }
function needExport(lvl) {
  if (BF.can('EXPORT', lvl || 1)) return true;
  BF.toast('您沒有匯出的權限', 'err');
  return false;
}
function exportRoot(onlySel) {
  const r = ST.viewer.root;
  if (!onlySel || !ST.sel) return r;
  const g = new THREE.Group();
  g.add(ST.viewer.get(ST.sel).clone(true));
  return g;
}
function done(res, what) {
  const p = (res && res.path) || '';
  const body = h('div', {}, h('p', {}, what + ' 完成。'), p ? h('p', { class: 'hint', style: { wordBreak: 'break-all' } }, p) : null, res && res.note ? h('p', { class: 'hint' }, res.note) : null);
  const btns = [{ label: '好', primary: true }];
  if (DESK() && p) btns.unshift({ label: '打開資料夾', onClick: () => BF.api('reveal', { path: p }).then(() => true) });
  BF.dialog({ title: '匯出', body, buttons: btns });
  loadExports();
}
const X = {
  async bambu() {
    if (!needExport(2)) return;
    if (!isPrint() && !(await BF.confirm('這個作品的用途是「' + PURPOSES[ST.meta.purpose] + '」，確定要送去 3D 列印嗎？（地形等開放面無法列印）', '送去列印'))) return;
    const b = BF.busy('合併成封閉實體、轉成 3MF…');
    try {
      const so = await solids(exportRoot(), { merge: true });
      const data = threemf(so, PRINTERS[ST.data.settings.printer] || PRINTERS.A1, ST.meta.name);
      b.set(DESK() ? '開啟 Bambu Studio…' : '存檔中…');
      const r = await BF.saveFile(baseName() + '.3mf', data, DESK() ? { open: 'bambu', target: 'bambu' } : { mime: 'model/3mf', target: 'bambu' });
      if (DESK() && !r.exe) BF.toast('找不到 Bambu Studio，已存檔：請到「系統設定」指定 Bambu Studio 的位置', 'err');
      done(r, DESK() && r.exe ? '已送到 Bambu Studio（' + so.length + ' 個物件，各自一個顏色）' : '3MF 檔（用 Bambu Studio 開啟：檔案 → 匯入 3MF）');
    } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async dsm() {
    if (!needExport(2)) return;
    const b = BF.busy('轉成 STL…');
    try {
      const so = await solids(exportRoot(), { merge: true });
      const r = await BF.saveFile(baseName() + '.stl', stl(so), DESK() ? { open: 'dsm', target: 'dsm' } : { mime: 'model/stl', target: 'dsm' });
      if (DESK() && !r.exe) BF.toast('找不到 DesignSpark Mechanical，已存檔：請到「系統設定」指定位置', 'err');
      done(r, DESK() && r.exe ? '已送到 DesignSpark Mechanical（在 DSM 裡可用「網格 → 轉換為實體」再修改）' : 'STL 檔（DesignSpark Mechanical：檔案 → 開啟）');
    } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async stl(onlySel) {
    if (!needExport()) return;
    const b = BF.busy('合併成封閉實體…');
    try { const so = await solids(exportRoot(onlySel), { merge: true }); done(await BF.saveFile(baseName() + (onlySel ? '-' + objOf(ST.sel).name : '') + '.stl', stl(so), { mime: 'model/stl' }), 'STL'); } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async m3f(multi) {
    if (!needExport()) return;
    const b = BF.busy('產生 3MF…');
    try {
      const so = await solids(exportRoot(), { merge: !multi, union: true });
      done(await BF.saveFile(baseName() + (multi ? '-多色' : '') + '.3mf', threemf(so, PRINTERS[ST.data.settings.printer] || PRINTERS.A1, ST.meta.name), { mime: 'model/3mf' }), multi ? '多色 3MF（每個零件一個物件，可在 Bambu Studio 指定 AMS 顏色）' : '3MF');
    } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async obj() {
    if (!needExport()) return;
    const b = BF.busy('產生 OBJ＋MTL…');
    try {
      const base = baseName(), r = objExport(exportRoot(), base, isPrint());
      done(await BF.saveFile(base + '-obj.zip', zip({ [base + '.obj']: r.obj, [base + '.mtl']: r.mtl }), { mime: 'application/zip' }), 'OBJ＋MTL（壓縮檔，解壓後兩個檔放一起）');
    } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async glb() {
    if (!needExport()) return;
    const b = BF.busy('產生 GLB（公尺）…');
    try { done(await BF.saveFile(baseName() + '.glb', await glb(exportRoot(), { name: baseName() }), { mime: 'model/gltf-binary', target: 'game' }), 'GLB（1 單位＝1 公尺，可放進 Godot、Unity、Meta Quest）'); } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async pack() {
    if (!needExport()) return;
    const b = BF.busy('產生遊戲資源包（含簡化版 LOD）…');
    try {
      ST.viewer.select(null);
      const thumb = ST.viewer.snapshot(512, 384, 0.85);
      if (ST.sel) ST.viewer.select(ST.sel, ST.tool);
      const r = await gamePack(exportRoot(), { name: baseName(), objects: ST.data.objects, thumb });
      done(await BF.saveFile(r.base + '-game.zip', r.zip, { mime: 'application/zip', target: 'game', sub: '' }), '遊戲資源包（GLB＋' + (r.lods.length ? 'LOD' + r.lods.join('／') + '＋' : '') + r.colliders + ' 個碰撞盒＋Godot 場景，' + r.tris.toLocaleString() + ' 面）');
    } catch (e) { BF.err(e); } finally { b.close(); }
  },
  async shot() {
    ST.viewer.select(null);
    const url = ST.viewer.snapshot(1920, 1440, 0.92);
    if (ST.sel) ST.viewer.select(ST.sel, ST.tool);
    const bin = atob(url.split(',')[1]), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    try { done(await BF.saveFile(baseName() + '.jpg', u, { mime: 'image/jpeg', target: 'image' }), '截圖'); } catch (e) { BF.err(e); }
  },
  async project() {
    try { done(await BF.saveFile(baseName() + '.p3d.json', JSON.stringify({ app: 'zms-param3d', name: ST.meta.name, purpose: ST.meta.purpose, data: ST.data }), { mime: 'application/json', target: 'project' }), '作品檔（可在其他電腦、手機、線上版用「匯入」打開）'); } catch (e) { BF.err(e); }
  },
  async share() {
    const s = shareLink();
    if (s.len > 6000) return BF.toast('作品太複雜，網址會太長：請改用「作品檔」分享', 'err');
    await BF.copyText(s.url);
    BF.dialog({ title: '分享連結', body: h('div', {}, h('p', {}, '連結已複製到剪貼簿，對方用瀏覽器（電腦、手機、Meta Quest）打開就能看到並修改：'),
      h('textarea', { class: 'inp', rows: 4, readonly: true, style: { width: '100%', fontSize: '12px' } }, s.url),
      s.skipped ? h('p', { class: 'hint' }, '注意：' + s.skipped + ' 個匯入的模型與自訂貼圖檔案太大，不會放進連結。') : null) });
  },
};

// ================================================================ 畫面
let R0 = null;
const root = () => R0;
function build() {
  R0 = $('#v-studio');
  R0.innerHTML = '';
  const left = h('div', { class: 'panel left' },
    h('div', { class: 'ptabs' }, h('button', { 'data-t': 'make', class: 'on' }, '✨ 建立'), h('button', { 'data-t': 'scene' }, '🧩 場景物件')),
    h('div', { class: 'pbody', id: 'st-left' }));
  const right = h('div', { class: 'panel right' },
    h('div', { class: 'ptabs', id: 'st-rtabs' }, h('button', { 'data-t': 'props', class: 'on' }, '🎛 屬性'), h('button', { 'data-t': 'checks' }, '✅ 檢查'), h('button', { 'data-t': 'export' }, '📤 匯出')),
    h('div', { class: 'pbody insp', id: 'st-right' }));
  const tool = (t, icon, tip) => h('button', { class: 'ibtn tl', 'data-tool': t, title: tip, onclick: () => setTool(t) }, icon);
  const vt = h('div', { class: 'vtool' },
    h('button', { class: 'ibtn mtoggle', title: '建立／場景', onclick: () => left.classList.toggle('open') }, '☰'),
    h('button', { class: 'ibtn', title: '開新作品', onclick: () => newProject().catch(BF.err) }, '📄 新'),
    h('button', { class: 'ibtn', title: '儲存（Ctrl+S）', onclick: () => save() }, '💾 儲存'),
    h('button', { class: 'ibtn', title: '另存新作品', onclick: () => save(true) }, '另存'),
    h('span', { class: 'sep' }),
    h('button', { class: 'ibtn', title: '復原（Ctrl+Z）', onclick: () => undo().catch(BF.err) }, '↶'),
    h('button', { class: 'ibtn', title: '重做（Ctrl+Y）', onclick: () => redo().catch(BF.err) }, '↷'),
    h('span', { class: 'sep' }),
    tool('none', '👆', '只選取'), tool('translate', '✥', '移動（W）'), tool('rotate', '⟳', '旋轉（E）'), tool('scale', '⤢', '縮放（R）'),
    h('span', { class: 'sep' }),
    BF.sel([['iso', '🎥 立體'], ['front', '前視'], ['top', '上視'], ['left', '左視'], ['right', '右視'], ['back', '後視']], 'iso', { title: '視角', id: 'st-view', onchange: (e) => { ST.viewer.view(e.target.value); } }),
    h('button', { class: 'ibtn', title: '全部對準（F）', onclick: () => ST.viewer.frameAll() }, '⌖'),
    h('button', { class: 'ibtn', id: 'st-spin', title: '自動旋轉展示', onclick: (e) => { ST.viewer.spin = !ST.viewer.spin; if (!ST.viewer.spin) ST.viewer.root.rotation.y = 0; e.currentTarget.classList.toggle('on', ST.viewer.spin); } }, '🔄'),
    h('span', { class: 'sep' }),
    BF.sel(Object.entries(PURPOSES), ST.meta.purpose, { id: 'st-purpose', title: '用途', onchange: (e) => { push(); setPurpose(e.target.value); renderRight(); } }),
    BF.sel(Object.entries(PRINTERS).map(([k, v]) => [k, v.name]), ST.data.settings.printer, { id: 'st-printer', title: '印表機', onchange: (e) => { ST.data.settings.printer = e.target.value; ST.viewer.setMode('print', e.target.value); status(); markDirty(); } }),
    h('span', { style: { flex: 1 } }),
    h('button', { class: 'ibtn', title: '截圖', onclick: () => X.shot() }, '📷'),
    h('button', { class: 'ibtn mtoggle', title: '屬性／檢查／匯出', onclick: () => right.classList.toggle('open') }, '🎛'));
  const vp = h('div', { class: 'viewport', id: 'st-vp' },
    h('div', { class: 'vhint', id: 'st-hint', html: '<b>從左邊開始</b><br>輸入一句話（例如「3 格收納盒，要有盒蓋」）<br>或點模型庫的任一個模型<br>也可以把 STL／OBJ／GLB／3MF 拖進來' }),
    h('div', { class: 'vstatus', id: 'st-status' }));
  R0.append(h('div', { class: 'studio' }, left, h('div', { class: 'center' }, vt, vp), right));

  ST.viewer = new Viewer(vp);
  ST.tool = 'translate';
  ST.viewer.onPick = (id, part) => { if (id !== ST.sel || part !== ST.part) pick(id, part); };
  let tStart = null;
  ST.viewer.tc.addEventListener('mouseDown', () => { tStart = snap(); });
  ST.viewer.onTransform = (g) => { const o = objOf(g.userData.objId); if (!o) return; readTransform(g, o); fillTransform(o); };
  ST.viewer.onTransformEnd = (g) => {
    const o = objOf(g.userData.objId);
    if (!o) return;
    if (tStart) { ST.undo.push(tStart); ST.redo = []; tStart = null; }
    if (isPrint() && ST.tool !== 'translate') dropToFloor(o.id);
    readTransform(g, o); fillTransform(o); status(); markDirty();
  };
  if (navigator.xr) {
    navigator.xr.isSessionSupported('immersive-vr').then((ok) => {
      if (!ok) return;
      const btn = ST.viewer.vrButton((s) => { const m = Math.max(s.x, s.y, s.z); return isPrint() ? Math.min(0.01, 1.2 / Math.max(m, 1)) : (m < 300 ? 0.004 : 0.001); });
      btn.classList.add('vr-btn');
      vp.append(btn);
    }).catch(() => 0);
  }
  // 拖放檔案
  vp.addEventListener('dragover', (e) => { e.preventDefault(); vp.classList.add('drop'); });
  vp.addEventListener('dragleave', () => vp.classList.remove('drop'));
  vp.addEventListener('drop', (e) => { e.preventDefault(); vp.classList.remove('drop'); importFiles(Array.from(e.dataTransfer.files || [])).catch(BF.err); });

  left.querySelector('.ptabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; ST.left = b.dataset.t; renderLeft(); });
  right.querySelector('.ptabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; ST.tab = b.dataset.t; renderRight(); });
  setTool('translate');
  ST.built = true;
}
function setTool(t) {
  ST.tool = t;
  ST.viewer.setTool(t);
  BF.$$('.tl', R0).forEach((b) => b.classList.toggle('on', b.dataset.tool === t));
}
function syncSelects() {
  const p = $('#st-purpose', R0); if (p) p.value = ST.meta.purpose;
  const pr = $('#st-printer', R0); if (pr) { pr.value = ST.data.settings.printer || 'A1'; pr.style.display = isPrint() ? '' : 'none'; }
}

// ---------------------------------------------------------------- 左：建立（描述、模型庫、匯入）／場景物件
function renderLeft() {
  BF.$$('.panel.left .ptabs button', R0).forEach((b) => b.classList.toggle('on', b.dataset.t === ST.left));
  const box = $('#st-left', R0);
  box.innerHTML = '';
  if (ST.left === 'scene') return renderScene();
  const pref = BF.S.pref || {};
  const ta = h('textarea', { id: 'st-prompt', placeholder: '用一句話描述想要的模型，例如：\n' + EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)] });
  ta.value = ST.lastPrompt || '';
  const prov = BF.sel(PROVIDERS, pref.ai_default || BF.S.cfg.ai_default || 'local', { title: '用哪一個產生' });
  prov.onchange = () => BF.savePref({ ai_default: prov.value });
  const [addLbl, addChk] = BF.chk('加到目前場景', !!ST.data.objects.length);
  const go = () => { ST.lastPrompt = ta.value; runPrompt(ta.value, prov.value, addChk.checked).catch(BF.err); };
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) go(); });
  box.append(h('div', { class: 'prompt-box' },
    h('b', {}, '✨ 一句話產生模型'), ta,
    h('div', { class: 'row' }, prov, h('button', { class: 'btn primary', onclick: go }, '產生')),
    h('div', { class: 'row', style: { justifyContent: 'space-between' } }, addLbl, h('a', { href: '#', class: 'hint', onclick: (e) => { e.preventDefault(); ta.value = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)]; } }, '換個例句')),
    h('div', { class: 'prompt-note', id: 'st-pnote' }, prov.value === 'local' ? '本機規則看得懂模型名稱、尺寸（寬 120、高 5 公分）、數量、顏色、材質；複雜的描述請選人工智慧（要自己的金鑰）。' : '')));
  box.append(h('div', { class: 'row', style: { margin: '0 0 10px', gap: '6px' } },
    h('button', { class: 'btn', style: { flex: 1 }, onclick: async () => importFiles(await pickFiles(IMPORT_EXT.map((e) => '.' + e).join(',') + ',.json', true)).catch(BF.err) }, '📥 匯入模型'),
    h('button', { class: 'btn', style: { flex: 1 }, onclick: () => BF.go('library') }, '📚 開啟作品')));
  box.append(h('div', { class: 'hint', style: { marginBottom: '4px' } }, '匯入：STL、OBJ、GLB、3MF（DesignSpark Mechanical 匯出的 STL／OBJ 也可以），或 .p3d.json 作品檔'));
  const cats = h('div', { class: 'cats' }, [['', '全部']].concat(Object.entries(CATS)).map(([k, v]) => h('button', { class: 'chipbtn' + (ST.cat === k ? ' on' : ''), onclick: () => { ST.cat = k; renderLeft(); } }, v)));
  box.append(h('b', {}, '🏭 模型庫（' + Object.keys(RECIPES).length + ' 種，全部可調參數）'), cats);
  const grid = h('div', { class: 'rgrid' });
  Object.values(RECIPES).filter((r) => !ST.cat || r.cat === ST.cat).forEach((r) => grid.append(h('button', { class: 'rcard', title: r.desc, 'data-recipe': r.id, onclick: () => addRecipe(r.id).catch(BF.err) }, h('i', {}, r.icon), r.name)));
  box.append(grid);
}
function renderScene() {
  const t = BF.$('.panel.left .ptabs button[data-t=scene]', R0);
  if (t) t.textContent = '🧩 場景物件（' + ST.data.objects.length + '）';
  if (ST.left !== 'scene') return;
  const box = $('#st-left', R0);
  box.innerHTML = '';
  if (!ST.data.objects.length) { box.append(h('div', { class: 'empty' }, '場景是空的')); return; }
  const list = h('div', { class: 'slist' });
  ST.data.objects.forEach((o) => {
    const R = RECIPES[o.recipe];
    list.append(h('div', { class: 'sitem' + (o.id === ST.sel ? ' on' : ''), onclick: () => pick(o.id) },
      h('span', {}, o.kind === 'import' ? '📥' : R ? R.icon : '❔'), h('span', { class: 'nm' }, o.name),
      h('button', { title: '複製', onclick: (e) => { e.stopPropagation(); ST.sel = o.id; duplicateSel().catch(BF.err); } }, '⧉'),
      h('button', { title: '刪除', onclick: (e) => { e.stopPropagation(); ST.sel = o.id; removeSel().catch(BF.err); } }, '🗑')));
  });
  box.append(list, h('p', { class: 'hint' }, '在 3D 畫面點物件也能選取；Delete 刪除、Ctrl+D 複製、W/E/R 切換移動旋轉縮放。'));
}

// ---------------------------------------------------------------- 右：屬性
function readTransform(g, o) {
  o.pos = [g.position.x, g.position.y, g.position.z].map((v) => +v.toFixed(2));
  o.rot = [g.rotation.x, g.rotation.y, g.rotation.z].map((v) => +v.toFixed(4));
  const s = g.scale;
  o.scale = Math.abs(s.x - s.y) < 1e-4 && Math.abs(s.x - s.z) < 1e-4 ? +s.x.toFixed(4) : [s.x, s.y, s.z].map((v) => +v.toFixed(4));
}
function fillTransform(o) {
  const set = (id, v) => { const el = $('#' + id, R0); if (el && document.activeElement !== el) el.value = v; };
  ['x', 'y', 'z'].forEach((a, i) => { set('tp-' + a, fmt(o.pos[i], 1)); set('tr-' + a, fmt((o.rot[i] || 0) / D2R, 1)); });
  const sc = Array.isArray(o.scale) ? o.scale : [o.scale, o.scale, o.scale];
  ['x', 'y', 'z'].forEach((a, i) => set('ts-' + a, fmt(sc[i] * 100, 1)));
}
function renderRight() {
  BF.$$('#st-rtabs button', R0).forEach((b) => b.classList.toggle('on', b.dataset.t === ST.tab));
  const box = $('#st-right', R0);
  box.innerHTML = '';
  if (ST.tab === 'checks') return renderChecks(box);
  if (ST.tab === 'export') return renderExport(box);
  const o = objOf(ST.sel);
  if (!o) return renderSceneProps(box);
  const R = RECIPES[o.recipe];
  const nm = BF.inp(o.name);
  nm.onchange = () => { push(); o.name = nm.value.trim() || o.name; renderScene(); markDirty(); };
  box.append(h('h4', {}, (o.kind === 'import' ? '📥 匯入模型' : R.icon + ' ' + R.name)), h('div', { class: 'prow two' }, h('span', {}, '名稱'), nm));
  if (R && R.desc) box.append(h('p', { class: 'hint', style: { margin: '2px 0 6px' } }, R.desc));
  // 位置／旋轉／縮放
  box.append(h('h4', {}, '📐 位置、旋轉、大小'));
  const xyz = (pre, unit, onSet) => h('div', { class: 'prow two' }, h('span', {}, unit), h('div', { class: 'xyz' }, ['x', 'y', 'z'].map((a, i) => {
    const el = BF.inp('', { id: pre + a, type: 'number', step: 'any', title: a.toUpperCase() });
    el.onchange = () => { push(); onSet(i, parseFloat(el.value) || 0); const g = ST.viewer.get(o.id); applyTransform(g, o); status(); markDirty(); };
    return el;
  })));
  box.append(xyz('tp-', '位置 mm', (i, v) => { o.pos[i] = v; }), xyz('tr-', '旋轉 °', (i, v) => { o.rot = o.rot || [0, 0, 0]; o.rot[i] = v * D2R; }),
    xyz('ts-', '大小 %', (i, v) => { const s = Array.isArray(o.scale) ? o.scale.slice() : [o.scale, o.scale, o.scale]; s[i] = Math.max(0.01, v / 100); o.scale = s; }));
  box.append(h('div', { class: 'row', style: { gap: '4px', flexWrap: 'wrap' } },
    h('button', { class: 'ibtn', onclick: () => { push(); dropToFloor(o.id); fillTransform(o); status(); markDirty(); } }, '⬇ 放到地面'),
    h('button', { class: 'ibtn', onclick: () => { push(); o.pos[0] = 0; o.pos[2] = 0; applyTransform(ST.viewer.get(o.id), o); fillTransform(o); status(); markDirty(); } }, '⊕ 置中'),
    h('button', { class: 'ibtn', onclick: () => { push(); o.rot = [0, 0, 0]; o.scale = 1; applyTransform(ST.viewer.get(o.id), o); dropToFloor(o.id); fillTransform(o); status(); markDirty(); } }, '↺ 重設'),
    h('button', { class: 'ibtn', onclick: () => duplicateSel().catch(BF.err) }, '⧉ 複製'),
    h('button', { class: 'ibtn', onclick: () => removeSel().catch(BF.err) }, '🗑 刪除')));
  fillTransform(o);
  // 參數
  if (R) {
    box.append(h('h4', {}, '🎛 參數（拉動立刻更新）'));
    const p = clampParams(o.recipe, o.params);
    let pushed = false;
    const change = (k, v) => { if (!pushed) { push(); pushed = true; } o.params[k] = v; rebuildSoon(o.id); markDirty(); };
    for (const q of R.params) {
      const [k, label, def] = q;
      if (q[3] === 'bool') {
        const [lb, c] = BF.chk(label, p[k]);
        c.onchange = () => { pushed = false; change(k, c.checked); };
        box.append(h('div', { class: 'prow two' }, h('span', {}), lb));
      } else if (q[3] === 'select') {
        const s = BF.sel(q[4], p[k]);
        s.onchange = () => { pushed = false; change(k, isNaN(+s.value) ? s.value : +s.value); };
        box.append(h('div', { class: 'prow two' }, h('span', {}, label), s));
      } else {
        const [, , , min, max, step, unit] = q;
        const rg = h('input', { type: 'range', min, max, step, value: p[k] });
        const nb = BF.inp(p[k], { type: 'number', min, max, step });
        rg.oninput = () => { nb.value = rg.value; change(k, +rg.value); };
        rg.onchange = () => { pushed = false; };
        nb.onchange = () => { const v = Math.min(max, Math.max(min, +nb.value || def)); nb.value = v; rg.value = v; pushed = false; change(k, v); };
        box.append(h('div', { class: 'prow', title: label + '（' + min + '～' + max + ' ' + (unit || '') + '）' }, h('span', {}, label, unit ? h('span', { class: 'u' }, ' ' + unit) : ''), rg, nb));
      }
    }
    box.append(h('div', { class: 'row', style: { gap: '4px' } },
      h('button', { class: 'ibtn', onclick: async () => { push(); o.params = defaults(o.recipe); await rebuildOne(o.id); renderRight(); markDirty(); } }, '恢復預設值'),
      'seed' in p ? h('button', { class: 'ibtn', onclick: async () => { push(); o.params.seed = Math.floor(Math.random() * 999) + 1; await rebuildOne(o.id); renderRight(); markDirty(); } }, '🎲 換一個樣子') : null));
  }
  // 零件外觀
  box.append(h('h4', {}, '🎨 顏色、材質、貼圖'));
  const parts = R ? Object.entries(R.parts) : [['model', ['整個模型', '#9ca3af', 'plastic']]];
  const matOpts = Object.entries(MATERIALS).map(([k, v]) => [k, v.name]);
  parts.forEach(([pk, d]) => {
    const ov = o.parts[pk] || {};
    const col = h('input', { type: 'color', value: ov.color || d[1], title: '顏色' });
    col.oninput = () => { o.parts[pk] = Object.assign(o.parts[pk] || {}, { color: col.value }); rebuildSoon(o.id); markDirty(); };
    col.onchange = () => push();
    const mat = BF.sel(matOpts, ov.material || d[2]);
    mat.onchange = () => { push(); o.parts[pk] = Object.assign(o.parts[pk] || {}, { material: mat.value }); rebuildSoon(o.id); markDirty(); };
    const tex = ov.tex && ST.data.textures[ov.tex];
    const tb = h('button', { class: 'tex', title: tex ? '貼圖：' + tex.name + '（點一下移除）' : '上傳貼圖照片', style: tex ? { backgroundImage: 'url(' + tex.data + ')' } : null,
      onclick: () => { if (tex) { push(); delete o.parts[pk].tex; rebuildOne(o.id).then(renderRight); markDirty(); } else uploadTexture(o.id, pk).catch(BF.err); } }, tex ? '' : '🖼');
    box.append(h('div', { class: 'partrow' + (ST.part === pk ? ' on' : '') }, h('span', {}, d[0]), col, mat, tb));
  });
  if (R) {
    const [lb, c] = BF.chk('低多邊形風格（遊戲用平面著色）', !!o.lowpoly);
    c.onchange = () => { push(); o.lowpoly = c.checked; rebuildOne(o.id); markDirty(); };
    box.append(h('div', { style: { marginTop: '6px' } }, lb));
  }
  box.append(h('h4', {}, '📤 只匯出這個物件'), h('div', { class: 'row', style: { gap: '4px' } }, h('button', { class: 'ibtn', onclick: () => X.stl(true) }, 'STL')));
}
function renderSceneProps(box) {
  const s = ST.data.settings;
  box.append(h('h4', {}, '🗂 作品設定'));
  const nm = BF.inp(ST.meta.name);
  nm.onchange = () => { ST.meta.name = nm.value.trim() || '未命名作品'; markDirty(); };
  box.append(h('div', { class: 'prow two' }, h('span', {}, '作品名稱'), nm));
  const pu = BF.sel(Object.entries(PURPOSES), ST.meta.purpose);
  pu.onchange = () => { push(); setPurpose(pu.value); renderRight(); };
  box.append(h('div', { class: 'prow two' }, h('span', {}, '用途'), pu));
  if (isPrint()) {
    const pr = BF.sel(Object.entries(PRINTERS).map(([k, v]) => [k, v.name]), s.printer);
    pr.onchange = () => { s.printer = pr.value; syncSelects(); ST.viewer.setMode('print', pr.value); status(); markDirty(); };
    const fi = BF.sel(Object.keys(FILAMENTS).map((k) => [k, k]), s.filament);
    fi.onchange = () => { s.filament = fi.value; markDirty(); };
    box.append(h('div', { class: 'prow two' }, h('span', {}, '印表機'), pr), h('div', { class: 'prow two' }, h('span', {}, '線材'), fi));
  } else {
    const tg = BF.sel([['quest', 'Meta Quest（獨立 VR）'], ['pc', '電腦／PC VR']], s.target);
    tg.onchange = () => { s.target = tg.value; markDirty(); };
    box.append(h('div', { class: 'prow two' }, h('span', {}, '執行平台'), tg));
  }
  const tags = BF.inp(ST.meta.tags, { placeholder: '例如：收納、客戶A' });
  tags.onchange = () => { ST.meta.tags = tags.value; markDirty(); };
  const note = h('textarea', { class: 'inp', rows: 3 }, ST.meta.note || '');
  note.onchange = () => { ST.meta.note = note.value; markDirty(); };
  box.append(h('div', { class: 'prow two' }, h('span', {}, '標籤'), tags), h('div', { class: 'prow two' }, h('span', {}, '備註'), note));
  box.append(h('h4', {}, '💡 小技巧'), h('ul', { class: 'hint', style: { paddingLeft: '18px', lineHeight: 1.7, margin: 0 } },
    h('li', {}, '點 3D 畫面裡的物件，就能調整它的參數、顏色、材質'),
    h('li', {}, '滑鼠左鍵旋轉視角、右鍵平移、滾輪縮放；手機用兩指'),
    h('li', {}, '3D 列印：做好後按「匯出 → 送到 Bambu Studio」'),
    h('li', {}, '遊戲／VR：按「匯出 → 遊戲資源包」，Godot 直接開；Meta Quest 瀏覽器開線上版可直接「進入 VR」')));
}

// ---------------------------------------------------------------- 右：檢查
async function renderChecks(box) {
  const mode = ST.checkMode || (isPrint() ? 'print' : 'game');
  box.append(h('div', { class: 'seg', style: { marginBottom: '10px' } },
    h('button', { class: mode === 'print' ? 'on' : '', onclick: () => { ST.checkMode = 'print'; renderRight(); } }, '🖨 3D 列印'),
    h('button', { class: mode === 'game' ? 'on' : '', onclick: () => { ST.checkMode = 'game'; renderRight(); } }, '🎮 遊戲／VR')));
  const out = h('div', { class: 'checks' }, h('div', { class: 'hint' }, '檢查中…'));
  box.append(out, h('button', { class: 'btn', style: { marginTop: '10px' }, onclick: () => renderRight() }, '🔁 重新檢查'));
  try {
    const r = mode === 'print' ? await printChecks(ST.viewer.root, PRINTERS[ST.data.settings.printer] || PRINTERS.A1, ST.data.settings.filament || 'PLA') : gameChecks(ST.viewer.root, ST.data.settings.target);
    if (ST.tab !== 'checks') return;
    out.innerHTML = '';
    const col = r.score >= 90 ? '#34d399' : r.score >= 60 ? '#fbbf24' : '#f87171';
    out.append(h('div', { class: 'score' }, h('span', { class: 'num', style: { color: col } }, r.score), h('div', {}, h('b', {}, r.score >= 90 ? '可以' + (mode === 'print' ? '列印' : '放進遊戲') + '了' : r.score >= 60 ? '大致可以，看一下黃色項目' : '有問題要先處理'), h('div', { class: 'hint' }, '✅ ' + r.ok + '　⚠️ ' + r.warn + '　❌ ' + r.bad))));
    r.items.forEach((it) => out.append(h('div', { class: 'ck' }, h('i', {}, it.level === 'ok' ? '✅' : it.level === 'warn' ? '⚠️' : '❌'), h('div', {}, h('b', {}, it.title), it.detail))));
    if (mode === 'print' && r.info && r.info.grams) out.append(h('p', { class: 'hint' }, '約 ' + r.info.grams.toFixed(0) + ' g、' + fmtMin(r.info.minutes) + '（粗估，實際以 Bambu Studio 切片為準）'));
  } catch (e) { out.innerHTML = ''; out.append(h('div', { class: 'ck' }, '❌ ' + e.message)); }
}

// ---------------------------------------------------------------- 右：匯出
function renderExport(box) {
  const tools = (BF.S.cfg && BF.S.cfg.tools) || {};
  const xb = (key, icon, title, sub, cls, fn) => h('button', { class: 'xbtn ' + (cls || ''), onclick: fn || (() => X[key]()) }, h('b', {}, icon + ' ' + title), h('small', {}, sub));
  box.append(h('h4', {}, isPrint() ? '🖨 3D 列印' : '🎮 遊戲／VR'));
  const g1 = h('div', { class: 'xgrid' });
  const printBtns = [
    xb('bambu', '🟩', DESK() ? '送到 Bambu Studio' : '3MF（Bambu Studio）', DESK() ? (tools.bambu ? '存 3MF 並直接開啟' : '尚未找到，會只存檔') : '下載後用 Bambu Studio 開', 'wide hl'),
    xb('dsm', '🟦', DESK() ? '送到 DesignSpark' : 'STL（DesignSpark）', DESK() ? (tools.dsm ? '存 STL 並用 DSM 6 開啟' : (tools.dsm_note || '尚未找到，會只存檔')) : 'DesignSpark Mechanical 開啟', 'wide'),
    xb('stl', '🔺', 'STL', '通用列印格式'), xb('m3f', '🎨', '多色 3MF', '每個零件一色（AMS）', '', () => X.m3f(true)),
  ];
  const gameBtns = [
    xb('pack', '📦', '遊戲資源包 ZIP', 'GLB＋LOD＋碰撞盒＋Godot 場景', 'wide hl'),
    xb('glb', '🧊', 'GLB', '公尺，Unity／Godot／Quest'), xb('obj', '🧱', 'OBJ＋MTL', 'Blender、DesignSpark'),
  ];
  (isPrint() ? printBtns : gameBtns).forEach((b) => g1.append(b));
  box.append(g1, h('h4', {}, isPrint() ? '🎮 遊戲／VR' : '🖨 3D 列印'));
  const g2 = h('div', { class: 'xgrid' });
  (isPrint() ? gameBtns : printBtns).forEach((b) => { b.classList.remove('hl'); g2.append(b); });
  box.append(g2, h('h4', {}, '🗂 其他'));
  const g3 = h('div', { class: 'xgrid' },
    xb('shot', '📷', '高解析截圖', '1920×1440 JPG'),
    xb('project', '💾', '作品檔', '.p3d.json，其他裝置匯入'), xb('share', '🔗', '分享連結', '對方用瀏覽器開', 'wide'));
  box.append(g3);
  if (!BF.LOCAL || BF.LOCAL.exports) box.append(h('h4', {}, '🕘 最近匯出'), h('div', { class: 'xlist', id: 'st-xlist' }, '讀取中…'));
  if (DESK()) box.append(h('button', { class: 'btn', style: { marginTop: '8px' }, onclick: () => BF.api('open_folder').catch(BF.err) }, '📂 打開匯出資料夾'));
  loadExports();
}
async function loadExports() {
  const el = $('#st-xlist', R0);
  if (!el) return;
  try {
    const rows = (await BF.get('exports')).slice(0, 8);
    el.innerHTML = '';
    if (!rows.length) { el.textContent = '還沒有匯出過'; return; }
    const T = { bambu: 'Bambu Studio', dsm: 'DesignSpark', game: '遊戲', file: '檔案', download: '下載', image: '截圖', project: '作品檔' };
    rows.forEach((r) => el.append(h('div', { style: { padding: '3px 0', borderBottom: '1px solid var(--line)' } }, (r.created_at || '').slice(5, 16) + '　' + String(r.fmt || '').toUpperCase() + ' → ' + (T[r.target] || r.target) + '　' + (r.pname || ''))));
  } catch (e) { el.textContent = ''; }
}

// ================================================================ 鍵盤
function onKey(e) {
  if (BF.S.view !== 'studio' || !ST.built) return;
  const t = e.target;
  if ((t && t.closest && t.closest('input,textarea,select,[contenteditable]')) || document.querySelector('.dlg-wrap')) return;
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 's') { e.preventDefault(); save(e.shiftKey); }
  else if (mod && k === 'z') { e.preventDefault(); (e.shiftKey ? redo() : undo()).catch(BF.err); }
  else if (mod && k === 'y') { e.preventDefault(); redo().catch(BF.err); }
  else if (mod && k === 'd') { e.preventDefault(); duplicateSel().catch(BF.err); }
  else if (k === 'delete' || k === 'backspace') { if (ST.sel) { e.preventDefault(); removeSel().catch(BF.err); } }
  else if (k === 'w') setTool('translate');
  else if (k === 'e') setTool('rotate');
  else if (k === 'r') setTool('scale');
  else if (k === 'q') setTool('none');
  else if (k === 'f') ST.viewer.frameAll();
  else if (k === 'escape') pick(null);
}
document.addEventListener('keydown', onKey);
window.addEventListener('beforeunload', (e) => { if (ST.dirty && ST.data.objects.length) { e.preventDefault(); e.returnValue = ''; } });

// ================================================================ 對外
BF.Studio = {
  dirty: false,
  open: async (id) => { if (!(await confirmLeave())) return false; BF.go('studio'); await ready(); await openProject(id); return true; },
  openData: async (data, meta) => { BF.go('studio'); await ready(); ST.meta = Object.assign({ id: 0, ver: 0, name: '未命名作品', purpose: 'print', can_edit: true, tags: '', note: '' }, meta || {}); ST.data = Object.assign(blank(), data); syncSelects(); await rebuildAll(); markDirty(); },
  addRecipe: async (id) => { BF.go('studio'); await ready(); return addRecipe(id); },
  prompt: async (text, add) => { BF.go('studio'); await ready(); return runPrompt(text, 'local', add); },
  newProject: () => newProject(),
  save: (asNew) => save(asNew),
  confirmLeave,
  state: () => ST,
  X,
};
let readyRes = null;
const readyP = new Promise((r) => (readyRes = r));
const ready = () => readyP;

BF.views.studio = {
  async show() {
    if (!ST.built) {
      build();
      ST.data.settings.printer = BF.S.cfg.printer || 'A1';
      ST.data.settings.filament = BF.S.cfg.material || 'PLA';
      syncSelects();
      renderLeft();
      await rebuildAll();
      title();
      readyRes();
      if (/^#m=/.test(location.hash)) await openShared(location.hash);
    } else {
      ST.viewer.resize();
      title();
      if (ST.tab === 'export') renderRight();
    }
  },
  hide() { const el = $('#tb-project'); if (el) el.innerHTML = ''; BF.$$('.panel.open', R0).forEach((p) => p.classList.remove('open')); },
};
