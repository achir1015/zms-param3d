// 自然語言生成：
// 1. 本機規則（免費、離線）：從描述找模型、數字＋單位、顏色、材質、有沒有某個配件、數量（「三棵樹」）。
// 2. 人工智慧（自己的金鑰）：Claude／DeepSeek／Kimi／千問／OpenAI 回傳 JSON 參數，前端再用模型工廠穩定產生幾何。
import { RECIPES, CATS, defaults, clampParams } from './recipes.js';
import { MATERIALS } from './mats.js';

export const COLORS = {
  紅: '#DC2626', 大紅: '#DC2626', 酒紅: '#9F1239', 粉紅: '#F472B6', 粉: '#F9A8D4', 橘: '#F97316', 橙: '#F97316', 黃: '#FACC15', 金: '#D4AF37',
  綠: '#16A34A', 草綠: '#65A30D', 墨綠: '#14532D', 青: '#06B6D4', 天藍: '#38BDF8', 藍: '#2563EB', 深藍: '#1E3A8A', 紫: '#7C3AED',
  黑: '#111827', 白: '#F9FAFB', 灰: '#6B7280', 銀: '#C0C0C0', 棕: '#8B5A2B', 咖啡: '#6F4E37', 米: '#F5F0E1', 木頭: '#B7834A',
};
const MAT_WORDS = { 金屬: 'metal', 不鏽鋼: 'brushed', 鋁: 'brushed', 木頭: 'wood', 木: 'wood', 玻璃: 'glass', 透明: 'glass', 橡膠: 'rubber', 矽膠: 'rubber', TPU: 'rubber', 陶瓷: 'ceramic', 布: 'fabric', 石頭: 'stone', 亮面: 'glossy', PETG: 'glossy', 霧面: 'plastic', PLA: 'plastic', 發光: 'emissive' };
const CN = { 零: 0, 〇: 0, 一: 1, 二: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10, 百: 100 };
const SYN = { w: ['寬', '寬度', '橫'], d: ['深', '深度', '縱深'], h: ['高', '高度'], height: ['高', '高度', '身高'], len: ['長', '長度', '車長', '機身長'], dia: ['直徑', '口徑', '錶徑'],
  thick: ['厚', '厚度'], wall: ['壁厚', '牆厚', '杯壁'], width: ['寬', '寬度'], size: ['大小', '邊長', '尺寸'], radius: ['圓角', '半徑'], teeth: ['齒', '齒數'], module: ['模數'], angle: ['角度', '傾斜'] };

/** 中文數字（二十、三百五十、兩）→ 數字；一般數字原樣 */
export function cnNum(s) {
  if (/^\d+(\.\d+)?$/.test(s)) return parseFloat(s);
  let total = 0, cur = 0;
  for (const ch of s) {
    const v = CN[ch];
    if (v === undefined) return NaN;
    if (v === 10 || v === 100) { total += (cur || 1) * v; cur = 0; } else cur = v;
  }
  return total + cur;
}
const NUM = '(\\d+(?:\\.\\d+)?|[零〇一二兩三四五六七八九十百]+)';
const UNIT = { mm: 1, 毫米: 1, 公釐: 1, cm: 10, 公分: 10, 釐米: 10, m: 1000, 公尺: 1000, 米: 1000 };

/** 找最符合的模型：關鍵字分數＋名稱 */
export function guessRecipe(text) {
  const t = text.toLowerCase();
  let best = null, bs = 0;
  for (const r of Object.values(RECIPES)) {
    let s = 0;
    for (const k of r.kw) if (t.includes(k.toLowerCase())) s += k.length >= 2 ? 3 + k.length : 1;
    if (t.includes(r.name)) s += 6;
    if (s > bs) { bs = s; best = r; }
  }
  return best;
}

function findNumber(text, labels, isLen) {
  for (const lb of labels) {
    const re = new RegExp(lb + '[度數]?\\s*(?:是|為|約|大約|=|:|：)?\\s*' + NUM + '\\s*(mm|毫米|公釐|cm|公分|釐米|公尺|米|m(?![a-z]))?', 'i');
    const m = text.match(re);
    if (m) {
      let v = cnNum(m[1]);
      if (!Number.isFinite(v)) continue;
      if (isLen && m[2]) v *= UNIT[m[2].toLowerCase()] || 1;
      return v;
    }
  }
  return null;
}

/** 本機規則解析：回傳 {objects:[…], note} 或 null（看不懂） */
export function localParse(text, hint) {
  const t = (text || '').trim();
  if (!t) return null;
  const R = guessRecipe(t) || (hint && RECIPES[hint]);
  if (!R) return null;
  const p = defaults(R.id), used = [], unitUsed = new Set();
  for (const q of R.params) {
    const [k, label] = q;
    if (q[3] === 'bool') {
      const w = label.replace(/^附|^顯示/, '');
      const re = new RegExp('(不要|沒有|無|不加|去掉|拿掉)\\s*' + w);
      if (re.test(t)) { p[k] = false; used.push(label + '：否'); } else if (t.includes(w)) { p[k] = true; used.push(label + '：是'); }
      continue;
    }
    if (q[3] === 'select') {
      for (const [v, txt] of q[4]) if (txt.split(/[（(]/).some((x) => x && t.includes(x.replace(/[）)]/g, '')))) { p[k] = v; used.push(label + '：' + txt); }
      continue;
    }
    const unit = q[6];
    const isLen = unit === 'mm';
    const labels = [label].concat(SYN[k] || []).filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => b.length - a.length);
    let v = findNumber(t, labels, isLen);
    if (v === null && unit && unit !== 'mm' && unit.length === 1 && !unitUsed.has(unit)) {   // 「20 齒」「3 格」「5 根」
      const m = t.match(new RegExp(NUM + '\\s*' + unit));
      if (m) { v = cnNum(m[1]); unitUsed.add(unit); }
    }
    if (v !== null && Number.isFinite(v)) { p[k] = v; used.push(label + ' ' + v + (unit || '')); }
  }
  if (unitUsed.has('格') && 'div_y' in p && !used.some((u) => u.startsWith('縱向'))) p.div_y = 1;   // 「3 格」＝一排 3 格
  // 「長寬高 120x80x45」「120×80×45」
  const dim = t.match(/(\d+(?:\.\d+)?)\s*[x×*]\s*(\d+(?:\.\d+)?)(?:\s*[x×*]\s*(\d+(?:\.\d+)?))?\s*(mm|cm|公分|m|公尺)?/i);
  if (dim) {
    const k = UNIT[(dim[4] || 'mm').toLowerCase()] || 1;
    const keys = ['w', 'width', 'len'].find((x) => x in p), keys2 = ['d', 'depth'].find((x) => x in p), keys3 = ['h', 'height'].find((x) => x in p);
    if (keys) p[keys] = +dim[1] * k;
    if (keys2) p[keys2] = +dim[2] * k; else if (keys3 && !dim[3]) p[keys3] = +dim[2] * k;
    if (dim[3] && keys3) p[keys3] = +dim[3] * k;
    used.push('尺寸 ' + dim[0]);
  }
  if (/超大|很大|巨大/.test(t) || /大一點|放大/.test(t)) scaleLen(R, p, 1.5);
  else if (/迷你|很小|小一點|縮小/.test(t)) scaleLen(R, p, 0.65);
  const parts = {};
  const partKeys = Object.keys(R.parts);
  // 顏色：「紅色的屋頂」「屋頂紅色」→ 指定零件；只有顏色 → 主要零件
  const colorNames = Object.keys(COLORS).sort((a, b) => b.length - a.length);
  for (const cn of colorNames) {
    const re = new RegExp(cn + '色?');
    if (!re.test(t)) continue;
    let target = null;
    for (const pk of partKeys) {
      const lb = R.parts[pk][0];
      if (new RegExp(cn + '色?的?' + lb).test(t) || new RegExp(lb + '(?:是|用|為)?' + cn).test(t)) target = pk;
    }
    target = target || partKeys.find((pk) => !parts[pk] || !parts[pk].color) || partKeys[0];
    parts[target] = Object.assign(parts[target] || {}, { color: COLORS[cn] });
    used.push(R.parts[target][0] + '：' + cn + '色');
    if (Object.keys(parts).length >= partKeys.length) break;
  }
  for (const [w, mk] of Object.entries(MAT_WORDS)) {
    if (!t.includes(w)) continue;
    const pk = partKeys.find((x) => t.includes(R.parts[x][0])) || partKeys[0];
    parts[pk] = Object.assign(parts[pk] || {}, { material: mk });
    used.push(R.parts[pk][0] + '：' + MATERIALS[mk].name);
    break;
  }
  const cm = t.match(new RegExp(NUM + '\\s*(?:個|棵|間|座|台|隻|把|張|根|組)'));
  let count = cm && !used.some((u) => u.includes(cm[1])) ? Math.min(12, cnNum(cm[1]) || 1) : 1;
  if (!Number.isFinite(count) || count < 1) count = 1;
  const fixed = clampParams(R.id, p);
  const objects = [];
  const span = spanOf(R, fixed);
  for (let i = 0; i < count; i++) {
    const pp = Object.assign({}, fixed);
    if ('seed' in pp && count > 1) pp.seed = (fixed.seed || 1) + i * 7;
    const col = i % 4, row = Math.floor(i / 4);
    objects.push({ kind: 'recipe', recipe: R.id, name: R.name + (count > 1 ? ' ' + (i + 1) : ''), params: pp, parts: JSON.parse(JSON.stringify(parts)),
      pos: [count > 1 ? (col - (Math.min(count, 4) - 1) / 2) * span : 0, 0, row * span], rot: [0, 0, 0], scale: 1 });
  }
  return { objects, recipe: R.id, note: '本機規則：選了「' + R.name + '」' + (used.length ? '，套用 ' + used.join('、') : '（沒找到數字，先用預設尺寸）') + (count > 1 ? '，共 ' + count + ' 個' : '') };
}

function scaleLen(R, p, k) {
  for (const q of R.params) if (q[6] === 'mm' && typeof p[q[0]] === 'number' && !/wall|thick|bore|shaft|hole|pitch|flat|cable/.test(q[0])) p[q[0]] = p[q[0]] * k;
}
function spanOf(R, p) {
  const v = ['w', 'size', 'dia', 'len', 'height', 'h'].map((k) => p[k]).find((x) => typeof x === 'number') || 100;
  return v * 1.4;
}

/** 給人工智慧的系統提示：列出所有模型與參數範圍，要求只回 JSON */
export function systemPrompt() {
  const lines = Object.values(RECIPES).map((r) => {
    const ps = r.params.map((q) => q[3] === 'bool' ? q[0] + '(' + q[1] + ',true/false)' : q[3] === 'select' ? q[0] + '(' + q[1] + ':' + q[4].map((o) => o[0]).join('|') + ')' : q[0] + '(' + q[1] + ',' + q[3] + '~' + q[4] + (q[6] || '') + ')').join(', ');
    return '- ' + r.id + '「' + r.name + '」[' + CATS[r.cat] + '] 零件:' + Object.entries(r.parts).map(([k, v]) => k + '(' + v[0] + ')').join('/') + ' 參數: ' + ps;
  });
  return [
    '你是 3D 參數化建模助手。使用者用中文描述想要的 3D 模型（用途可能是 3D 列印、Meta Quest VR 場景、3D 遊戲道具或產品原型）。',
    '請從下面的「模型工廠」挑選最接近的模型（可以多個組成場景），填入參數。長度單位一律 mm，Y 軸朝上，pos 是物件在地面上的位置 [x, y, z]（mm，y 通常 0），rot 是 [x, y, z] 弧度。',
    '材質可用：' + Object.entries(MATERIALS).map(([k, v]) => k + '(' + v.name + ')').join('、') + '；顏色用 #RRGGBB。',
    '只回傳一個 JSON，不要其他文字，格式：{"name":"作品名稱","purpose":"print|vr|game|proto","objects":[{"recipe":"模型代號","name":"物件名稱","params":{…},"parts":{"零件代號":{"color":"#RRGGBB","material":"材質代號"}},"pos":[0,0,0],"rot":[0,0,0]}],"note":"一句話說明你怎麼設計"}',
    '模型工廠：',
  ].concat(lines).join('\n');
}

/** 解析人工智慧回覆（容忍前後多餘文字、```json 包起來） */
export function parseAiJson(text) {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) s = fence[1];
  const i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j <= i) throw new Error('人工智慧沒有回傳 JSON：' + s.slice(0, 120));
  const o = JSON.parse(s.slice(i, j + 1));
  const objs = (o.objects || (o.recipe ? [o] : [])).filter((x) => RECIPES[x.recipe]);
  if (!objs.length) throw new Error('人工智慧選的模型不在模型工廠裡');
  return {
    name: o.name || '', purpose: ['print', 'vr', 'game', 'proto'].includes(o.purpose) ? o.purpose : RECIPES[objs[0].recipe].cat, note: o.note || '',
    objects: objs.slice(0, 40).map((x) => ({ kind: 'recipe', recipe: x.recipe, name: x.name || RECIPES[x.recipe].name, params: clampParams(x.recipe, x.params || {}),
      parts: cleanParts(x.recipe, x.parts), pos: vec(x.pos), rot: vec(x.rot), scale: 1 })),
  };
}
function vec(v) { return Array.isArray(v) && v.length === 3 ? v.map((n) => (Number.isFinite(+n) ? +n : 0)) : [0, 0, 0]; }
function cleanParts(id, parts) {
  const out = {};
  for (const [k, v] of Object.entries(parts || {})) {
    if (!RECIPES[id].parts[k] || !v) continue;
    const o = {};
    if (/^#[0-9a-f]{6}$/i.test(v.color || '')) o.color = v.color;
    if (MATERIALS[v.material]) o.material = v.material;
    out[k] = o;
  }
  return out;
}
