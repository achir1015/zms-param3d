// 作品庫：卡片（縮圖）、搜尋、用途篩選、只看我的；開啟、另存、改名、版本紀錄、刪除；範例沒有縮圖時現場算一張存回去。
import { renderThumb } from './engine/scene.js';
import { RECIPES } from './engine/recipes.js';

const BF = window.BF;
const h = (...a) => BF.h(...a);
const PURPOSES = { print: '🖨 3D列印', vr: '🥽 VR 場景', game: '🎮 3D遊戲', proto: '💡 產品原型' };
const L = { q: '', purpose: '', mine: false, rows: [] };
let root = null;

async function load() {
  const params = { q: L.q, purpose: L.purpose, mine: L.mine ? '1' : '' };
  L.rows = await BF.get('projects', params);
  draw();
}

function draw() {
  root.innerHTML = '';
  const q = BF.inp(L.q, { placeholder: '🔍 搜尋名稱、標籤、備註', style: { maxWidth: '260px' } });
  let t = 0;
  q.oninput = () => { clearTimeout(t); t = setTimeout(() => { L.q = q.value.trim(); load().catch(BF.err); }, 300); };
  const seg = h('div', { class: 'seg' }, [['', '全部']].concat(Object.entries(PURPOSES)).map(([k, v]) => h('button', { class: L.purpose === k ? 'on' : '', onclick: () => { L.purpose = k; load().catch(BF.err); } }, v)));
  const [mineL, mineC] = BF.chk('只看我的', L.mine);
  mineC.onchange = () => { L.mine = mineC.checked; load().catch(BF.err); };
  root.append(h('div', { class: 'toolbar', id: 'lb-bar' },
    BF.can('MODEL', 2) ? h('button', { class: 'btn primary', id: 'lb-new', onclick: async () => { BF.go('studio'); setTimeout(() => BF.Studio.newProject().catch(BF.err), 50); } }, '＋ 新作品') : null,
    q, seg, mineL, h('span', { style: { flex: 1 } }),
    BF.can('MODEL', 2) ? h('button', { class: 'btn', onclick: () => BF.Settings.loadDemo() }, '🎓 載入範例') : null));
  const sc = h('div', { class: 'scroll' });
  root.append(sc);
  if (!L.rows.length) {
    sc.append(h('div', { class: 'empty' }, L.q || L.purpose || L.mine ? '沒有符合的作品' : '作品庫是空的。', h('br'), h('br'),
      BF.can('MODEL', 2) && !L.q ? h('button', { class: 'btn primary', onclick: () => BF.Settings.loadDemo() }, '🎓 載入 8 個虛擬測試範例') : null));
    return;
  }
  const cnt = { print: 0, vr: 0, game: 0, proto: 0 };
  L.rows.forEach((r) => { cnt[r.purpose] = (cnt[r.purpose] || 0) + 1; });
  sc.append(h('div', { class: 'kpis' }, h('div', { class: 'card kpi' }, h('div', { class: 'kt' }, '作品'), h('div', { class: 'kv' }, L.rows.length)),
    Object.entries(PURPOSES).map(([k, v]) => h('div', { class: 'card kpi' }, h('div', { class: 'kt' }, v), h('div', { class: 'kv' }, cnt[k] || 0)))));
  const grid = h('div', { class: 'lgrid', id: 'lb-grid' });
  const need = [];
  L.rows.forEach((r) => {
    const R = RECIPES[r.recipe];
    const th = h('div', { class: 'th', style: r.thumb ? { backgroundImage: 'url(' + r.thumb + ')' } : null },
      h('span', { class: 'badge pp' }, PURPOSES[r.purpose] || r.purpose), !r.thumb ? h('div', { class: 'empty', style: { padding: '30% 0 0', fontSize: '40px' } }, R ? R.icon : '🧊') : null);
    if (!r.thumb) need.push([r, th]);
    const act = (label, fn, title) => h('button', { class: 'ibtn', title: title || label, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
    grid.append(h('div', { class: 'lcard', onclick: () => open(r) }, th,
      h('div', { class: 'lb' }, h('b', { title: r.name }, (r.demo ? '🎓 ' : '') + r.name),
        h('small', {}, '第 ' + r.ver + ' 版　' + (r.updated_at || '').slice(0, 16) + '　' + (r.owner_name || r.owner || '')),
        r.tags ? h('small', {}, '🏷 ' + r.tags) : null),
      h('div', { class: 'la' }, act('開啟', () => open(r)),
        BF.can('MODEL', 2) ? act('另存', () => copy(r), '複製成新作品') : null,
        r.can_edit ? act('改名', () => rename(r)) : null,
        act('🕘 版本', () => versions(r), '版本紀錄（可以還原舊版）'),
        r.can_edit ? act('🗑', () => del(r), '刪除') : null)));
  });
  sc.append(grid);
  thumbs(need).catch(() => 0);
}

// 範例（或舊作品）沒有縮圖：一張一張算，算好存回資料庫
async function thumbs(list) {
  for (const [r, el] of list) {
    if (!root.isConnected || BF.S.view !== 'library') return;
    try {
      const p = await BF.get('project', { id: r.id });
      const url = await renderThumb(p.data, p.purpose === 'print' || p.purpose === 'proto' ? 'print' : 'game');
      el.style.backgroundImage = 'url(' + url + ')';
      el.querySelector('.empty') && el.querySelector('.empty').remove();
      r.thumb = url;
      BF.api('project_thumb', { id: r.id, thumb: url }).catch(() => 0);
    } catch (e) { console.warn('縮圖失敗', r.name, e); }
  }
}

async function open(r) { await BF.Studio.open(r.id).catch(BF.err); }
async function copy(r) {
  const name = await BF.prompt('另存成新作品', r.name + ' 複製', '新作品名稱');
  if (!name) return;
  try { await BF.api('project_copy', { id: r.id, name }); BF.toast('已另存「' + name + '」', 'ok'); load(); } catch (e) { BF.err(e); }
}
async function rename(r) {
  const name = BF.inp(r.name), tags = BF.inp(r.tags || ''), note = h('textarea', { class: 'inp', rows: 3 }, r.note || '');
  const pu = BF.sel(Object.entries(PURPOSES), r.purpose);
  const ok = await BF.dialog({ title: '作品資料', body: h('div', {}, BF.field('名稱', name), BF.field('用途', pu), BF.field('標籤', tags), BF.field('備註', note)),
    buttons: [{ label: '取消', value: null }, { label: '儲存', primary: true, onClick: async () => { await BF.api('project_rename', { id: r.id, name: name.value, tags: tags.value, note: note.value, purpose: pu.value }); return true; } }] });
  if (ok) load().catch(BF.err);
}
async function versions(r) {
  let rows;
  try { rows = await BF.get('versions', { id: r.id }); } catch (e) { return BF.err(e); }
  const body = h('div', {}, h('p', { class: 'hint' }, '每次儲存都會把上一版留下來（保留幾版可在系統設定調整）。還原時，目前的內容也會先存成一個版本，不會遺失。'),
    rows.length ? h('table', { class: 'tbl' }, h('tr', {}, ['版本', '時間', '儲存者', '大小', ''].map((x) => h('th', {}, x))),
      rows.map((v) => h('tr', {}, h('td', {}, '第 ' + v.ver + ' 版'), h('td', { class: 'hint' }, (v.at || '').slice(0, 16)), h('td', {}, v.uname || v.uid || ''), h('td', { class: 'hint' }, (v.size_kb || 0) + ' KB'),
        h('td', {}, h('button', { class: 'ibtn', onclick: () => preview(r, v) }, '預覽'), ' ', r.can_edit ? h('button', { class: 'ibtn', onclick: () => restoreVer(r, v) }, '還原') : null)))) : h('p', {}, '還沒有舊版本（儲存第二次以後才會有）。'));
  BF.dialog({ title: '🕘 ' + r.name + ' 的版本紀錄（目前第 ' + r.ver + ' 版）', width: '640px', body, buttons: [{ label: '關閉', value: null }] });
}
async function preview(r, v) {
  try {
    const d = await BF.get('version', { id: v.id });
    BF.$$('.dlg-wrap').forEach((w) => w.remove());
    await BF.Studio.openData(d.data, { name: r.name + '（第 ' + v.ver + ' 版預覽）', purpose: r.purpose });
    BF.toast('這是舊版本的預覽；按「另存」可以存成新作品');
  } catch (e) { BF.err(e); }
}
async function restoreVer(r, v) {
  if (!(await BF.confirm('把「' + r.name + '」還原成第 ' + v.ver + ' 版？（目前的內容會先存成一個版本）', '還原'))) return;
  try { await BF.api('version_restore', { id: v.id }); BF.$$('.dlg-wrap').forEach((w) => w.remove()); BF.toast('已還原', 'ok'); load(); } catch (e) { BF.err(e); }
}
async function del(r) {
  if (!(await BF.confirm('刪除作品「' + r.name + '」和它所有的版本？刪除後無法復原。', '刪除', true))) return;
  try { await BF.api('project_delete', { id: r.id }); BF.toast('已刪除', 'ok'); load(); } catch (e) { BF.err(e); }
}

BF.views.library = {
  async show() {
    root = BF.$('#v-library');
    await load();
  },
};
