// 檢查：3D列印（成形空間、封閉實體、懸空、底面接觸、體積重量時間估算）與 遊戲／VR（面數、物件數、材質數、尺寸、原點）。
import * as THREE from 'three';
import { solids, volumeArea } from './exporters.js';

export const FILAMENTS = { PLA: 1.24, PETG: 1.27, ABS: 1.04, ASA: 1.07, TPU: 1.21, 'PLA-CF': 1.3 };

function stat(list) {
  const ok = list.filter((x) => x.level === 'ok').length, warn = list.filter((x) => x.level === 'warn').length, bad = list.filter((x) => x.level === 'bad').length;
  return { score: Math.max(0, 100 - warn * 10 - bad * 30), ok, warn, bad };
}

/** 3D列印檢查（會用 manifold 合併，約 0.1～2 秒） */
export async function printChecks(root, printer, filament) {
  const out = [];
  const add = (level, title, detail) => out.push({ level, title, detail });
  const box = new THREE.Box3().setFromObject(root);
  if (box.isEmpty()) return { items: [{ level: 'warn', title: '場景是空的', detail: '先從左邊選一個模型' }], ...stat([]), info: {} };
  const s = new THREE.Vector3(); box.getSize(s);
  const P = printer;
  const fit = s.x <= P.x && s.z <= P.y && s.y <= P.z, fitRot = s.z <= P.x && s.x <= P.y && s.y <= P.z;
  add(fit ? 'ok' : fitRot ? 'warn' : 'bad', '成形空間（' + P.name + '）', '模型 ' + s.x.toFixed(1) + ' × ' + s.z.toFixed(1) + ' × 高 ' + s.y.toFixed(1) + ' mm；印表機 ' + P.x + ' × ' + P.y + ' × ' + P.z + ' mm' + (fit ? '' : fitRot ? '（轉 90 度就放得下）' : '（放不下：請縮小或分件列印）'));
  add(box.min.y < -0.05 ? 'bad' : box.min.y > 0.5 ? 'warn' : 'ok', '貼平列印床', box.min.y < -0.05 ? '有部分在床面以下 ' + (-box.min.y).toFixed(2) + ' mm，請把物件往上移' : box.min.y > 0.5 ? '模型離床面 ' + box.min.y.toFixed(2) + ' mm（切片軟體會自動放下，但要確認懸空部分）' : '底部貼齊 Z=0');
  const sol = await solids(root, { merge: true });
  let vol = 0, area = 0, tris = 0, open = 0, notMerged = 0;
  const down = new THREE.Vector3(0, -1, 0), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  let over = 0, contact = 0, total = 0;
  for (const so of sol) {
    if (so.open) open++;
    if (!so.merged && !so.open) notMerged++;
    const va = volumeArea(so.geo);
    vol += va.volume; area += va.area;
    const g = so.geo.index ? so.geo.toNonIndexed() : so.geo, p = g.attributes.position.array;
    tris += p.length / 9;
    for (let i = 0; i < p.length; i += 9) {
      a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
      n.subVectors(b, a).cross(c.clone().sub(a));
      const ar = n.length() / 2;
      if (ar <= 0) continue;
      n.normalize();
      total += ar;
      const minY = Math.min(a.y, b.y, c.y);
      if (n.dot(down) > 0.999 && minY < box.min.y + 0.3) contact += ar;
      else if (n.dot(down) > Math.cos((45 * Math.PI) / 180) && minY > box.min.y + 0.5) over += ar;
    }
    so.geo.dispose();
  }
  add(open ? 'bad' : notMerged ? 'warn' : 'ok', '封閉實體（水密）', open ? open + ' 個物件不是封閉實體（例如地形），不能列印' : notMerged ? notMerged + ' 個物件無法自動合併成單一實體（切片軟體多半仍可處理）' : '全部 ' + sol.length + ' 個物件都已合併成封閉實體');
  const oPct = total ? (over / total) * 100 : 0;
  add(oPct > 8 ? 'warn' : 'ok', '懸空（超過 45 度）', '懸空面約 ' + oPct.toFixed(1) + '%' + (oPct > 8 ? '，建議切片時開「支撐」或把模型轉個方向' : '，大致免支撐'));
  add(contact < 80 ? 'warn' : 'ok', '底面接觸', '貼床面積約 ' + Math.round(contact) + ' mm²' + (contact < 80 ? '，太小容易倒，建議加「邊緣（Brim）」' : ''));
  add(tris > 1500000 ? 'warn' : 'ok', '面數', Math.round(tris).toLocaleString() + ' 個三角形' + (tris > 1500000 ? '（很多，切片會變慢）' : ''));
  const dens = FILAMENTS[filament] || 1.24;
  const shellV = Math.min(vol, area * 0.8);                      // 外牆＋頂底約 0.8 mm
  const est = (shellV + Math.max(0, vol - shellV) * 0.15) / 1000;  // cm³，15% 填充
  const grams = est * dens, hours = est / 12;                      // 約每小時 12 cm³（A1 標準設定的粗估）
  const info = { size: [s.x, s.z, s.y], volume: vol / 1000, grams, minutes: Math.round(hours * 60), tris: Math.round(tris), filament };
  add('ok', '用料與時間（粗估）', '實心體積 ' + (vol / 1000).toFixed(1) + ' cm³；15% 填充約 ' + grams.toFixed(1) + ' g ' + filament + '、' + fmtMin(info.minutes) + '（以切片軟體為準）');
  return { items: out, info, ...stat(out) };
}

export function fmtMin(m) { return m >= 60 ? Math.floor(m / 60) + ' 小時 ' + (m % 60) + ' 分' : m + ' 分'; }

/** 遊戲／VR 檢查：Meta Quest 建議一個場景 30 萬面以內、一個道具 1 萬面以內 */
export function gameChecks(root, target) {
  const out = [];
  const add = (level, title, detail) => out.push({ level, title, detail });
  let tris = 0, meshes = 0;
  const mats = new Set(), texs = new Set();
  root.traverse((m) => {
    if (!m.isMesh) return;
    meshes++;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    const mt = Array.isArray(m.material) ? m.material : [m.material];
    mt.forEach((x) => { mats.add(x.color ? x.color.getHexString() + (x.userData.kind || '') : x.uuid); if (x.map && x.map.image) texs.add(x.map); });
  });
  const box = new THREE.Box3().setFromObject(root), s = new THREE.Vector3();
  if (box.isEmpty()) return { items: [{ level: 'warn', title: '場景是空的', detail: '先從左邊選一個模型' }], ...stat([]), info: {} };
  box.getSize(s);
  const quest = target !== 'pc';
  const budget = quest ? 300000 : 2000000;
  add(tris > budget ? 'bad' : tris > budget * 0.5 ? 'warn' : 'ok', '面數（' + (quest ? 'Meta Quest' : '電腦') + '）', Math.round(tris).toLocaleString() + ' 個三角形；建議 ' + budget.toLocaleString() + ' 以內' + (tris > budget * 0.5 ? '，可在「遊戲資源包」產生簡化版（LOD）' : ''));
  add(meshes > 150 ? 'warn' : 'ok', '繪製次數', meshes + ' 個網格' + (meshes > 150 ? '（太多會卡，匯出時可勾「合併相同材質」）' : ''));
  add(mats.size > 24 ? 'warn' : 'ok', '材質數', mats.size + ' 種材質');
  let bigTex = 0;
  texs.forEach((t) => { const im = t.image; if (im && (im.width > 2048 || im.height > 2048)) bigTex++; });
  add(bigTex ? 'warn' : 'ok', '貼圖大小', texs.size + ' 張貼圖' + (bigTex ? '，' + bigTex + ' 張超過 2048 像素（匯出會自動縮小）' : ''));
  const m = (v) => (v / 1000).toFixed(2) + ' 公尺';
  add(Math.max(s.x, s.y, s.z) < 10 ? 'warn' : 'ok', '實際尺寸', '寬 ' + m(s.x) + '、深 ' + m(s.z) + '、高 ' + m(s.y) + (Math.max(s.x, s.y, s.z) < 10 ? '（很小，進 VR 會像螞蟻，可在 VR 預覽放大）' : ''));
  add(Math.abs(box.min.y) > 50 ? 'warn' : 'ok', '原點與地面', Math.abs(box.min.y) > 50 ? '底部不在地面（y=' + m(box.min.y) + '），放進遊戲會浮空或陷進地面' : '底部貼地，放進遊戲引擎直接站在地上');
  return { items: out, info: { tris: Math.round(tris), meshes, mats: mats.size, size: [s.x, s.z, s.y] }, ...stat(out) };
}
