// 參數化模型庫：每個模型＝參數表＋零件（顏色、材質）＋產生幾何的函式。
// 分類：print 3D列印零件、game 遊戲道具、vr VR場景、proto 產品原型（仿 ApexForge 的品類）。單位 mm，Y 朝上，底部在 y=0。
// 參數格式：[代號, 名稱, 預設, 最小, 最大, 間隔, 單位]；布林：[代號, 名稱, 預設, 'bool']；選單：[代號, 名稱, 預設, 'select', [[值, 文字]…]]
import * as G from './geom.js';

const { THREE } = G;
const PI = Math.PI, D2R = PI / 180;
export const RECIPES = {};
export const CATS = { print: '3D列印零件', game: '遊戲道具', vr: 'VR 場景', proto: '產品原型' };
function R(id, def) { def.id = id; RECIPES[id] = def; }

// ================================================================ 3D 列印零件
R('storage_box', {
  name: '收納盒', cat: 'print', icon: '📦', kw: ['收納盒', '盒子', '置物盒', '收納', '小盒', '分格', 'box'],
  desc: '圓角收納盒，可分格、可加盒蓋（盒蓋放在旁邊一起列印）。',
  parts: { box: ['盒身', '#3B82F6', 'plastic'], lid: ['盒蓋', '#93C5FD', 'plastic'] },
  params: [['w', '寬', 120, 20, 250, 1, 'mm'], ['d', '深', 80, 20, 250, 1, 'mm'], ['h', '高', 45, 8, 200, 1, 'mm'],
    ['wall', '壁厚', 2, 0.8, 6, 0.2, 'mm'], ['radius', '圓角', 6, 0, 30, 0.5, 'mm'],
    ['div_x', '橫向格數', 2, 1, 8, 1, '格'], ['div_y', '縱向格數', 2, 1, 8, 1, '格'], ['lid', '附盒蓋', false, 'bool']],
  build(p, add) {
    const r = Math.min(p.radius, p.w / 2 - 1, p.d / 2 - 1), w = p.wall;
    add('box', G.extrudeY(G.rrect(p.w, p.d, Math.max(r, 0.01)), w));
    add('box', G.extrudeY(G.rrect(p.w, p.d, Math.max(r, 0.01), [G.rrectHole(p.w - 2 * w, p.d - 2 * w, Math.max(r - w, 0.01))]), p.h - w), [0, w, 0]);
    const iw = p.w - 2 * w, id = p.d - 2 * w, dh = p.h - w - 0.6;
    for (let i = 1; i < p.div_x; i++) add('box', G.boxB(w, dh, id + 0.2), [-iw / 2 + (i * iw) / p.div_x, w - 0.1, 0]);
    for (let i = 1; i < p.div_y; i++) add('box', G.boxB(iw + 0.2, dh, w), [0, w - 0.1, -id / 2 + (i * id) / p.div_y]);
    if (p.lid) {
      const g = 0.3, side = p.w >= p.d;                 // 盒蓋擺在較短的那一邊，比較放得進列印床
      const at = side ? [0, 0, p.d + 12] : [p.w + 12, 0, 0];
      add('lid', G.extrudeY(G.rrect(p.w, p.d, Math.max(r, 0.01)), w), at);
      add('lid', G.extrudeY(G.rrect(iw - 2 * g, id - 2 * g, Math.max(r - w, 0.5), [G.rrectHole(iw - 2 * g - 2 * w, id - 2 * g - 2 * w, Math.max(r - 2 * w, 0.3))]), 4), [at[0], w - 0.1, at[2]]);
    }
  },
});

R('gear', {
  name: '正齒輪', cat: 'print', icon: '⚙️', kw: ['齒輪', '正齒輪', 'gear', '傳動'],
  desc: '漸開線正齒輪（壓力角 20°）。兩個齒輪模數相同就能嚙合，中心距＝(齒數A＋齒數B)×模數÷2。',
  parts: { gear: ['齒輪', '#10B981', 'plastic'], hub: ['輪轂', '#059669', 'plastic'] },
  params: [['teeth', '齒數', 20, 6, 120, 1, '齒'], ['module', '模數', 2, 0.5, 6, 0.1, 'mm'], ['thick', '厚度', 8, 1, 50, 0.5, 'mm'],
    ['bore', '軸孔直徑', 5, 0, 40, 0.1, 'mm'], ['hub', '輪轂高度', 0, 0, 30, 0.5, 'mm'], ['spokes', '減重孔', 0, 0, 8, 1, '個']],
  build(p, add) {
    const br = p.bore / 2, rp = (p.module * p.teeth) / 2, rr = rp - 1.25 * p.module;
    const holes = [];
    if (p.spokes >= 3 && rr - br > 10) {
      const rh = (rr - br) * 0.28, rc = br + (rr - br) * 0.5;
      for (let i = 0; i < p.spokes; i++) { const a = (i / p.spokes) * PI * 2; holes.push(G.circleHole(rh, rc * Math.cos(a), rc * Math.sin(a), 24)); }
    }
    add('gear', G.extrudeY(G.gearShape(p.teeth, p.module, br, holes), p.thick, 4));
    if (p.hub > 0) add('hub', G.ring(Math.max(br + 3, br * 1.8), Math.max(br, 0.01), p.hub), [0, p.thick - 0.1, 0]);
  },
});

R('phone_stand', {
  name: '手機支架', cat: 'print', icon: '📱', kw: ['手機架', '手機支架', '支架', '平板架', 'stand', '手機座'],
  desc: '可調傾斜角的手機／平板支架，正面有擋邊、背後有斜撐。',
  parts: { stand: ['支架', '#8B5CF6', 'plastic'] },
  params: [['width', '寬度', 70, 30, 220, 1, 'mm'], ['angle', '傾斜角', 65, 40, 85, 1, '度'], ['thick', '厚度', 5, 2, 12, 0.5, 'mm'],
    ['depth', '底座深度', 90, 50, 200, 1, 'mm'], ['back', '靠背長度', 110, 50, 260, 1, 'mm'], ['lip', '擋邊高度', 12, 4, 40, 1, 'mm']],
  build(p, add) {
    const t = p.thick, A = p.angle * D2R;
    add('stand', G.boxB(p.width, t, p.depth));
    const z0 = 12, L = p.back;
    const cz = z0 - (Math.cos(A) * L) / 2, cy = (Math.sin(A) * L) / 2;
    add('stand', G.box(p.width, L, t), [0, cy + t * 0.3, cz], [A - PI / 2, 0, 0]);
    add('stand', G.boxB(p.width, p.lip + t, t), [0, 0, z0 + 22]);
    add('stand', G.boxB(p.width, t, 24), [0, 0, z0 + 11]);
    const sz = -p.depth / 2 + t, ex = z0 - Math.cos(A) * L * 0.55, ey = Math.sin(A) * L * 0.55;
    const sl = Math.hypot(ex - sz, ey), sa = Math.atan2(ey, ex - sz);
    add('stand', G.box(p.width * 0.5, t, sl), [0, ey / 2, (sz + ex) / 2], [-sa, 0, 0]);
  },
});

R('knob', {
  name: '旋鈕', cat: 'print', icon: '🎛️', kw: ['旋鈕', '把手', '按鈕', 'knob', '轉鈕'],
  desc: '有止滑紋的旋鈕，D 型軸孔（可配電位器、步進馬達）。',
  parts: { knob: ['旋鈕', '#111827', 'rubber'], mark: ['指示線', '#F59E0B', 'plastic'] },
  params: [['dia', '直徑', 30, 10, 100, 0.5, 'mm'], ['height', '高度', 18, 6, 60, 0.5, 'mm'], ['grips', '止滑紋', 18, 0, 48, 1, '條'],
    ['shaft', '軸徑', 6, 2, 12, 0.1, 'mm'], ['flat', 'D 型切邊', 1.5, 0, 3, 0.1, 'mm']],
  build(p, add) {
    const R0 = p.dia / 2, M = Math.max(64, p.grips * 8);
    const pts = [];
    for (let j = 0; j < M; j++) { const a = (j / M) * PI * 2, r = R0 - (p.grips ? Math.max(0, Math.cos(a * p.grips)) ** 6 * Math.min(1.5, R0 * 0.08) : 0); pts.push([r * Math.cos(a), r * Math.sin(a)]); }
    const r = p.shaft / 2, f = Math.min(p.flat, r * 0.8), a0 = Math.acos((r - f) / r);
    const hole = new THREE.Path();
    hole.absarc(0, 0, r, -PI / 2 + a0, PI * 1.5 - a0, false);
    hole.closePath();
    const bodyH = p.height * 0.82;
    add('knob', G.extrudeY(G.polyShape(pts, [hole]), bodyH));
    add('knob', G.lathe([[0, 0], [R0 - 0.2, 0], [R0 - 0.2, (p.height - bodyH) * 0.5], [R0 * 0.85, p.height - bodyH], [0, p.height - bodyH]], M), [0, bodyH - 0.05, 0]);
    add('mark', G.boxB(1.6, 1.0, R0 * 0.6), [0, p.height - 0.3, -R0 * 0.42]);
  },
});

R('bracket', {
  name: 'L 型支架', cat: 'print', icon: '📐', kw: ['L型', '角碼', '支架', '固定片', 'bracket', '直角'],
  desc: '直角固定支架，兩片各有螺絲孔，可加三角補強。',
  parts: { bracket: ['支架', '#F97316', 'plastic'] },
  params: [['len', '長度', 40, 15, 150, 1, 'mm'], ['width', '寬度', 20, 8, 100, 1, 'mm'], ['thick', '厚度', 4, 1.5, 12, 0.5, 'mm'],
    ['holes', '每片孔數', 2, 0, 6, 1, '個'], ['hole_d', '孔徑', 4.2, 2, 10, 0.1, 'mm'], ['gusset', '三角補強', true, 'bool']],
  build(p, add) {
    const t = p.thick;
    const plate = () => {
      const hs = [];
      for (let i = 0; i < p.holes; i++) hs.push(G.circleHole(p.hole_d / 2, 0, -p.len / 2 + t + ((i + 0.5) * (p.len - t)) / p.holes, 24));
      return G.polyShape([[-p.width / 2, -p.len / 2], [p.width / 2, -p.len / 2], [p.width / 2, p.len / 2], [-p.width / 2, p.len / 2]], hs);
    };
    add('bracket', G.extrudeY(plate(), t), [0, 0, -p.len / 2 + t]);
    const v = G.extrudeY(plate(), t);
    v.rotateX(PI / 2);
    add('bracket', v, [0, p.len / 2 + 0.0, t], [0, 0, 0]);
    if (p.gusset) {
      const gs = Math.min(p.len - t, p.len * 0.6);
      const g = G.extrudeX(G.polyShape([[0, 0], [gs, 0], [0, gs]]), Math.min(t, p.width * 0.3));
      g.rotateY(PI);
      add('bracket', g, [0, t - 0.1, -0.1]);
    }
  },
});

R('hook', {
  name: '壁掛勾', cat: 'print', icon: '🪝', kw: ['掛勾', '勾子', '掛鉤', 'hook', '吊勾'],
  desc: '貼牆或鎖螺絲的掛勾，背板有兩個沉頭螺絲孔。',
  parts: { hook: ['掛勾', '#EC4899', 'plastic'] },
  params: [['width', '寬度', 20, 8, 80, 1, 'mm'], ['height', '背板高', 60, 25, 160, 1, 'mm'], ['reach', '伸出長度', 35, 10, 120, 1, 'mm'],
    ['tip', '勾尖高度', 15, 4, 60, 1, 'mm'], ['thick', '厚度', 5, 2, 12, 0.5, 'mm']],
  build(p, add) {
    const t = p.thick;
    const sh = G.rrect(p.width, p.height, 3, [G.circleHole(2.2, 0, p.height * 0.28, 20), G.circleHole(2.2, 0, -p.height * 0.05, 20)]);
    add('hook', G.extrudeZ(sh, t), [0, p.height / 2, 0]);
    add('hook', G.boxB(p.width, t, p.reach), [0, 0, p.reach / 2]);
    add('hook', G.boxB(p.width, p.tip + t, t), [0, 0, p.reach - t / 2]);
  },
});

R('pen_holder', {
  name: '多邊形筆筒', cat: 'print', icon: '✏️', kw: ['筆筒', '筆架', '收納筒', '杯', 'pen'],
  desc: '可扭轉的多邊形筆筒（扭轉角越大越像螺旋），列印時免支撐。',
  parts: { body: ['筆筒', '#14B8A6', 'plastic'] },
  params: [['dia', '直徑', 75, 30, 200, 1, 'mm'], ['height', '高度', 100, 20, 250, 1, 'mm'], ['sides', '邊數', 6, 3, 16, 1, '邊'],
    ['twist', '扭轉角', 60, 0, 360, 5, '度'], ['wall', '壁厚', 2, 1, 6, 0.2, 'mm'], ['floor', '底厚', 2.4, 1, 8, 0.2, 'mm']],
  build(p, add) {
    const tw = p.twist * D2R;
    add('body', G.shell((t, y) => G.polyR(p.dia / 2, p.sides, t, -tw * y), p.height, { wall: p.wall, floor: p.floor, seg: p.sides * 12, layers: 40 }));
  },
});

R('vase', {
  name: '波浪花瓶', cat: 'print', icon: '🏺', kw: ['花瓶', '花器', '瓶子', 'vase', '瓶'],
  desc: '曲線＋波浪紋的花瓶，適合單壁（花瓶模式）列印。',
  parts: { body: ['花瓶', '#E11D48', 'glossy'] },
  params: [['height', '高度', 160, 40, 300, 1, 'mm'], ['dia', '最大直徑', 90, 30, 220, 1, 'mm'], ['neck', '瓶口比例', 0.55, 0.2, 1, 0.01, ''],
    ['lobes', '波浪數', 8, 0, 24, 1, '個'], ['wave', '波浪深度', 4, 0, 15, 0.5, 'mm'], ['twist', '扭轉角', 90, 0, 360, 5, '度'], ['wall', '壁厚', 1.6, 0.8, 5, 0.2, 'mm']],
  build(p, add) {
    const R0 = p.dia / 2, tw = p.twist * D2R;
    const prof = (y) => R0 * (0.55 + 0.45 * Math.sin(PI * Math.min(1, y * 1.15))) * (y > 0.8 ? 1 - (1 - p.neck) * ((y - 0.8) / 0.2) : 1);
    add('body', G.shell((t, y) => Math.max(5, prof(y) + p.wave * Math.sin(t * PI * 2 * p.lobes + tw * y)), p.height, { wall: p.wall, floor: 2, seg: Math.max(64, p.lobes * 10), layers: 60 }));
  },
});

R('cable_clip', {
  name: '理線夾', cat: 'print', icon: '🔌', kw: ['理線', '線夾', '集線', '電線', 'cable', '整線'],
  desc: '桌邊理線夾，一次夾好幾條線，底部可貼雙面膠。',
  parts: { clip: ['理線夾', '#64748B', 'plastic'] },
  params: [['count', '線數', 3, 1, 8, 1, '條'], ['cable', '線徑', 6, 2, 16, 0.5, 'mm'], ['width', '寬度', 12, 6, 40, 1, 'mm'], ['thick', '壁厚', 2, 1.2, 4, 0.2, 'mm']],
  build(p, add) {
    const r = p.cable / 2, t = p.thick, pitch = p.cable + t + 2, L = pitch * p.count + t;
    add('clip', G.boxB(L, t, p.width));
    for (let i = 0; i < p.count; i++) {
      const s = new THREE.Shape();
      const open = 0.62;
      s.absarc(0, 0, r + t, -PI / 2 + open, PI * 1.5 - open, false);
      s.absarc(0, 0, r, PI * 1.5 - open, -PI / 2 + open, true);
      const g = G.extrudeZ(s, p.width);
      g.rotateZ(PI);
      add('clip', g, [-L / 2 + t / 2 + pitch * (i + 0.5), t + r - 0.3, 0]);
    }
  },
});

R('enclosure', {
  name: '電子外殼', cat: 'print', icon: '🧰', kw: ['外殼', '殼', '盒', 'ESP32', '開發板', '機殼', 'enclosure', '電子'],
  desc: '開發板外殼：內部尺寸可調、四根螺絲柱、正面 USB 開孔，上蓋放旁邊一起印。',
  parts: { case: ['外殼', '#334155', 'plastic'], lid: ['上蓋', '#94A3B8', 'plastic'], post: ['螺絲柱', '#475569', 'plastic'] },
  params: [['w', '內寬', 70, 20, 200, 1, 'mm'], ['d', '內深', 40, 20, 200, 1, 'mm'], ['h', '內高', 22, 8, 120, 1, 'mm'],
    ['wall', '壁厚', 2, 1.2, 5, 0.2, 'mm'], ['usb', 'USB 開孔', true, 'bool'], ['usb_w', 'USB 孔寬', 12, 6, 30, 0.5, 'mm'], ['usb_h', 'USB 孔高', 7, 3, 20, 0.5, 'mm'], ['posts', '螺絲柱', true, 'bool']],
  build(p, add) {
    const w = p.wall, W = p.w + 2 * w, Dd = p.d + 2 * w, H = p.h + w;
    add('case', G.boxB(W, w, Dd));
    add('case', G.boxB(W, H - w, w), [0, w - 0.05, -Dd / 2 + w / 2]);
    add('case', G.boxB(w, H - w, Dd), [-W / 2 + w / 2, w - 0.05, 0]);
    add('case', G.boxB(w, H - w, Dd), [W / 2 - w / 2, w - 0.05, 0]);
    const fz = Dd / 2 - w / 2;
    if (p.usb) {
      const uw = Math.min(p.usb_w, p.w - 4), uh = Math.min(p.usb_h, p.h - 2), ub = w + 3;
      const side = (W - uw) / 2;
      add('case', G.boxB(side, H - w, w), [-W / 2 + side / 2, w - 0.05, fz]);
      add('case', G.boxB(side, H - w, w), [W / 2 - side / 2, w - 0.05, fz]);
      add('case', G.boxB(uw + 0.2, ub - w, w), [0, w - 0.05, fz]);
      add('case', G.boxB(uw + 0.2, H - ub - uh, w), [0, ub + uh, fz]);
    } else add('case', G.boxB(W, H - w, w), [0, w - 0.05, fz]);
    const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => [sx * (p.w / 2 - 4), sz * (p.d / 2 - 4)]);
    if (p.posts) for (const [x, z] of pts) add('post', G.ring(3, 1.25, p.h - 2), [x, w - 0.05, z]);
    const lx = W + 12;
    add('lid', G.extrudeY(G.polyShape([[-W / 2, -Dd / 2], [W / 2, -Dd / 2], [W / 2, Dd / 2], [-W / 2, Dd / 2]], p.posts ? pts.map(([x, z]) => G.circleHole(1.6, x, -z, 20)) : null), w), [lx, 0, 0]);
    add('lid', G.extrudeY(G.rrect(p.w - 0.6, p.d - 0.6, 1, [G.rrectHole(p.w - 0.6 - 2 * w, p.d - 0.6 - 2 * w, 0.5)]), 3), [lx, w - 0.05, 0]);
  },
});

R('bolt', {
  name: '螺栓與螺帽', cat: 'print', icon: '🔩', kw: ['螺絲', '螺栓', '螺帽', '螺母', 'bolt', 'nut'],
  desc: '六角頭螺栓＋螺帽（示意螺紋，大尺寸可實際列印鎖合；精密螺紋請用「螺絲3D產生器」）。',
  parts: { bolt: ['螺栓', '#9CA3AF', 'metal'], nut: ['螺帽', '#6B7280', 'metal'] },
  params: [['dia', '螺紋直徑', 12, 4, 40, 0.5, 'mm'], ['len', '螺桿長度', 40, 8, 150, 1, 'mm'], ['pitch', '螺距', 1.75, 0.5, 5, 0.05, 'mm'], ['nut', '附螺帽', true, 'bool']],
  build(p, add) {
    const r = p.dia / 2, hh = p.dia * 0.7, hr = p.dia * 0.95;
    add('bolt', G.cylB(hr, hr, hh, 6), [0, 0, 0], [0, PI / 6, 0]);
    const pts = [[0, hh - 0.1], [r * 0.82, hh - 0.1]];
    const n = Math.max(2, Math.floor(p.len / p.pitch));
    for (let i = 0; i < n; i++) { const y = hh + i * p.pitch; pts.push([r, y + p.pitch * 0.35], [r * 0.82, y + p.pitch * 0.85]); }
    pts.push([r * 0.6, hh + p.len], [0, hh + p.len]);
    add('bolt', G.lathe(pts, 32));
    if (p.nut) add('nut', G.extrudeY(G.polyShape([0, 1, 2, 3, 4, 5].map((i) => [hr * Math.cos((i * PI) / 3), hr * Math.sin((i * PI) / 3)]), [G.circleHole(r + 0.25, 0, 0, 32)]), p.dia * 0.8), [hr * 2 + 8, 0, 0]);
  },
});

R('coaster', {
  name: '六角鏤空杯墊', cat: 'print', icon: '🍵', kw: ['杯墊', '墊子', '隔熱墊', 'coaster'],
  desc: '圓形杯墊，中間六角鏤空花紋，外圈加高防滑。',
  parts: { base: ['杯墊', '#F59E0B', 'plastic'], rim: ['外圈', '#B45309', 'plastic'] },
  params: [['dia', '直徑', 95, 50, 200, 1, 'mm'], ['thick', '厚度', 4, 2, 10, 0.5, 'mm'], ['cell', '六角大小', 9, 4, 20, 0.5, 'mm'], ['rim', '外圈高', 2, 0, 8, 0.5, 'mm']],
  build(p, add) {
    const R0 = p.dia / 2, holes = [], c = p.cell, gap = 2;
    for (let iy = -20; iy <= 20; iy++) for (let ix = -20; ix <= 20; ix++) {
      const x = ix * (c + gap) * 1.0 + (iy % 2 ? (c + gap) / 2 : 0), y = iy * (c + gap) * 0.866;
      if (Math.hypot(x, y) + c * 0.6 > R0 - 5) continue;
      holes.push(new THREE.Path([0, 1, 2, 3, 4, 5].map((i) => new THREE.Vector2(x + (c / 2) * Math.cos((i * PI) / 3 + PI / 6), y + (c / 2) * Math.sin((i * PI) / 3 + PI / 6)))));
    }
    add('base', G.extrudeY(G.circleShape(R0, holes), p.thick, 64));
    if (p.rim > 0) add('rim', G.ring(R0, R0 - 3, p.rim + 0.1, 96), [0, p.thick - 0.1, 0]);
  },
});

// ================================================================ 遊戲道具
R('tree', {
  name: '低多邊形樹', cat: 'game', icon: '🌲', kw: ['樹', '松樹', '樹木', 'tree', '森林'],
  desc: '低多邊形風格的樹，可選圓錐（松樹）或圓球樹冠，種子換一下就是不同的樹。',
  parts: { trunk: ['樹幹', '#7C4A21', 'wood'], leaves: ['樹葉', '#2F9E44', 'leaf'] },
  params: [['height', '高度', 3500, 300, 20000, 50, 'mm'], ['crown', '樹冠', 'cone', 'select', [['cone', '圓錐（松樹）'], ['sphere', '圓球（闊葉樹）']]],
    ['layers', '層數', 3, 1, 6, 1, '層'], ['seed', '種子', 1, 1, 999, 1, '']],
  build(p, add) {
    const H = p.height, rnd = G.rng(p.seed), tr = H * 0.045;
    add('trunk', G.cylB(tr * 0.7, tr, H * 0.42, 7));
    if (p.crown === 'cone') {
      for (let i = 0; i < p.layers; i++) {
        const k = i / p.layers, r = H * (0.3 - k * 0.13) * (0.9 + rnd() * 0.2), h = H * (0.42 - k * 0.08);
        add('leaves', G.cone(r, h, 7), [0, H * 0.25 + k * H * 0.5, 0], [0, rnd() * PI, 0]);
      }
    } else {
      for (let i = 0; i < p.layers + 1; i++) {
        const r = H * (0.18 + rnd() * 0.1), a = rnd() * PI * 2, d = i ? H * 0.12 : 0;
        add('leaves', G.ico(r, 0), [Math.cos(a) * d, H * (0.62 + rnd() * 0.12) - (i ? H * 0.05 : 0), Math.sin(a) * d], [rnd(), rnd(), rnd()]);
      }
    }
  },
});

R('rock', {
  name: '岩石', cat: 'game', icon: '🪨', kw: ['石頭', '岩石', 'rock', '石'],
  desc: '用雜訊變形的低多邊形岩石，換種子產生不同形狀。',
  parts: { rock: ['岩石', '#8B8F96', 'stone'] },
  params: [['size', '大小', 900, 50, 10000, 10, 'mm'], ['rough', '粗糙度', 0.35, 0, 0.8, 0.01, ''], ['flat', '扁平度', 0.65, 0.3, 1.2, 0.01, ''], ['seed', '種子', 4, 1, 999, 1, '']],
  build(p, add) {
    const g = G.ico(p.size / 2, 2).toNonIndexed();
    const n = G.noise2(p.seed), pos = g.attributes.position, v = new THREE.Vector3(), cache = new Map();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      const k = v.x.toFixed(2) + ',' + v.y.toFixed(2) + ',' + v.z.toFixed(2);
      let f = cache.get(k);
      if (f === undefined) { f = 1 + (n(v.x / p.size * 3 + 10, v.z / p.size * 3 + v.y / p.size * 2) - 0.5) * 2 * p.rough; cache.set(k, f); }
      v.multiplyScalar(f); v.y *= p.flat;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.translate(0, -g.boundingBox.min.y * 0.92, 0);
    add('rock', g);
  },
});

R('crate', {
  name: '木箱', cat: 'game', icon: '🗃️', kw: ['木箱', '箱子', '貨箱', 'crate'],
  desc: '遊戲常見的補給木箱：中間面板＋外框木條＋斜撐。',
  parts: { panel: ['面板', '#B7834A', 'wood'], frame: ['外框', '#7C5230', 'wood'] },
  params: [['size', '邊長', 700, 100, 3000, 10, 'mm'], ['frame', '木條寬', 0.12, 0.05, 0.25, 0.01, '比例']],
  build(p, add) {
    const s = p.size, f = s * p.frame, e = f * 0.35;
    add('panel', G.boxB(s - e, s - e, s - e), [0, e / 2, 0]);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add('frame', G.boxB(f, s, f), [x * (s - f) / 2, 0, z * (s - f) / 2]);
    for (const y of [f / 2, s - f / 2]) for (const z of [-1, 1]) { add('frame', G.box(s, f, f), [0, y, z * (s - f) / 2]); add('frame', G.box(f, f, s), [z * (s - f) / 2, y, 0]); }
    const dl = Math.hypot(s - 2 * f, s - 2 * f);
    for (const z of [-1, 1]) add('frame', G.box(f * 0.8, dl, f * 0.6), [0, s / 2, z * (s / 2 - f * 0.1)], [0, 0, PI / 4 * z]);
  },
});

R('barrel', {
  name: '木桶', cat: 'game', icon: '🛢️', kw: ['木桶', '桶子', '酒桶', 'barrel', '桶'],
  desc: '中間鼓起的木桶＋三道鐵箍。',
  parts: { body: ['桶身', '#9A6532', 'wood'], hoop: ['鐵箍', '#4B5563', 'metal'] },
  params: [['h', '高度', 900, 100, 3000, 10, 'mm'], ['bulge', '鼓起', 0.12, 0, 0.3, 0.01, '比例'], ['ratio', '寬高比', 0.65, 0.4, 1, 0.01, '']],
  build(p, add) {
    const R0 = (p.h * p.ratio) / 2;
    const rf = (y) => R0 * (1 + p.bulge * Math.sin(PI * y)) * (1 - p.bulge * 0.5);
    add('body', G.shell((t, y) => rf(y) - (Math.abs(((t * 18) % 1) - 0.5) < 0.04 ? R0 * 0.01 : 0), p.h, { wall: 0, seg: 72, layers: 24 }));
    for (const y of [0.12, 0.5, 0.88]) add('hoop', G.torus(rf(y) + p.h * 0.004, p.h * 0.012, 48), [0, y * p.h, 0], [PI / 2, 0, 0]);
  },
});

R('chest', {
  name: '寶箱', cat: 'game', icon: '🧳', kw: ['寶箱', '箱', '寶物', 'chest', '寶藏'],
  desc: '圓弧蓋寶箱，蓋子可調打開角度，金屬包邊＋金鎖。',
  parts: { wood: ['木頭', '#8B5A2B', 'wood'], metal: ['包邊', '#C9A227', 'metal'], gold: ['金幣', '#FACC15', 'metal'] },
  params: [['w', '寬度', 900, 100, 3000, 10, 'mm'], ['lid', '蓋子打開', 0, 0, 110, 1, '度'], ['coins', '顯示金幣', true, 'bool']],
  build(p, add) {
    const w = p.w, d = w * 0.6, h = w * 0.42, b = w * 0.03;
    add('wood', G.boxB(w, h, d));
    for (const x of [-1, 1]) add('metal', G.boxB(b, h + 2, d + 4), [x * (w / 2 - b * 2), 0, 0]);
    add('metal', G.boxB(w * 0.1, h * 0.25, b), [0, h * 0.7, d / 2 + b / 2]);
    if (p.coins) for (let i = 0; i < 9; i++) add('gold', G.cyl(w * 0.035, w * 0.035, w * 0.01, 16), [(i % 3 - 1) * w * 0.15, h - w * 0.005 + (i % 2) * w * 0.01, (Math.floor(i / 3) - 1) * d * 0.25], [0.3 * (i % 2), 0, 0.2]);
    const lidMesh = new THREE.CylinderGeometry(d / 2, d / 2, w, 24, 1, false, 0, PI);
    lidMesh.rotateZ(PI / 2);
    lidMesh.rotateX(-PI / 2);
    lidMesh.translate(0, 0, d / 2);
    const lidBand = new THREE.CylinderGeometry(d / 2 + 3, d / 2 + 3, b, 24, 1, false, 0, PI);
    lidBand.rotateZ(PI / 2); lidBand.rotateX(-PI / 2); lidBand.translate(0, 0, d / 2);
    const a = -p.lid * D2R;
    add('wood', lidMesh, [0, h, -d / 2], [a, 0, 0]);
    for (const x of [-1, 1]) add('metal', lidBand.clone(), [x * (w / 2 - b * 2), h, -d / 2], [a, 0, 0]);
  },
});

R('house', {
  name: '小屋', cat: 'vr', icon: '🏠', kw: ['房子', '小屋', '房屋', '屋子', 'house', '建築', '木屋'],
  desc: '有門、窗、煙囪的小屋，VR 場景或遊戲地圖用。',
  parts: { wall: ['牆', '#F3E9D2', 'plastic'], roof: ['屋頂', '#B91C1C', 'plastic'], door: ['門', '#7C4A21', 'wood'], window: ['窗', '#7DD3FC', 'glass'], chimney: ['煙囪', '#6B7280', 'stone'] },
  params: [['w', '寬', 3000, 500, 15000, 50, 'mm'], ['d', '深', 2600, 500, 15000, 50, 'mm'], ['wall_h', '牆高', 2400, 500, 8000, 50, 'mm'],
    ['roof_h', '屋頂高', 1300, 200, 6000, 50, 'mm'], ['windows', '每面窗數', 1, 0, 4, 1, '扇'], ['chimney', '煙囪', true, 'bool']],
  build(p, add) {
    const { w, d } = p, H = p.wall_h, o = w * 0.06;
    add('wall', G.boxB(w, H, d));
    const roof = G.extrudeX(G.polyShape([[-d / 2 - o, 0], [d / 2 + o, 0], [0, p.roof_h]]), w + o * 2);
    add('roof', roof, [0, H - 1, 0]);
    add('wall', G.extrudeX(G.polyShape([[-d / 2, 0], [d / 2, 0], [0, p.roof_h * 0.93]]), w - 2), [0, H - 1, 0]);
    const dw = Math.min(w * 0.25, 1000), dh = Math.min(H * 0.8, 2100);
    add('door', G.boxB(dw, dh, 60), [0, 0, d / 2 + 10]);
    const ww = Math.min(w * 0.18, 900), wh = H * 0.32;
    for (let i = 0; i < p.windows; i++) {
      const x = (-w / 2 + ((i + 0.5) * w) / p.windows) * 0.8;
      if (Math.abs(x) < dw) { add('window', G.boxB(ww, wh, 50), [x * 0.3 + (x >= 0 ? 1 : -1) * w * 0.32, H * 0.45, d / 2 + 10]); }
      else add('window', G.boxB(ww, wh, 50), [x, H * 0.45, d / 2 + 10]);
      add('window', G.boxB(50, wh, ww), [w / 2 + 10, H * 0.45, -d / 2 + ((i + 0.5) * d) / p.windows]);
      add('window', G.boxB(50, wh, ww), [-w / 2 - 10, H * 0.45, -d / 2 + ((i + 0.5) * d) / p.windows]);
    }
    if (p.chimney) add('chimney', G.boxB(w * 0.12, p.roof_h * 0.9, w * 0.12), [w * 0.28, H + p.roof_h * 0.35, -d * 0.18]);
  },
});

R('table', {
  name: '桌子', cat: 'vr', icon: '🪑', kw: ['桌子', '餐桌', '書桌', 'table', '桌'],
  desc: '四腳木桌，VR 房間或遊戲場景家具。',
  parts: { top: ['桌面', '#A16207', 'wood'], leg: ['桌腳', '#713F12', 'wood'] },
  params: [['w', '寬', 1200, 300, 4000, 10, 'mm'], ['d', '深', 700, 300, 2000, 10, 'mm'], ['h', '高', 750, 300, 1200, 10, 'mm'], ['top_t', '桌面厚', 40, 10, 120, 1, 'mm'], ['leg', '桌腳粗', 60, 20, 200, 1, 'mm'], ['round', '圓桌', false, 'bool']],
  build(p, add) {
    if (p.round) add('top', G.cylB(p.w / 2, p.w / 2, p.top_t, 48), [0, p.h - p.top_t, 0]);
    else add('top', G.rboxB(p.w, p.top_t, p.d, 8), [0, p.h - p.top_t, 0]);
    const lx = p.round ? p.w * 0.3 : p.w / 2 - p.leg, lz = p.round ? p.w * 0.3 : p.d / 2 - p.leg;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add('leg', G.boxB(p.leg, p.h - p.top_t + 1, p.leg), [x * lx, 0, z * lz]);
  },
});

R('chair', {
  name: '椅子', cat: 'vr', icon: '💺', kw: ['椅子', '座椅', 'chair', '椅'],
  desc: '有靠背的木椅。',
  parts: { seat: ['座面', '#B45309', 'wood'], leg: ['椅腳', '#78350F', 'wood'], back: ['靠背', '#B45309', 'wood'] },
  params: [['w', '寬', 450, 250, 1200, 10, 'mm'], ['seat_h', '座高', 450, 200, 900, 10, 'mm'], ['back_h', '靠背高', 450, 100, 1200, 10, 'mm'], ['leg', '椅腳粗', 40, 15, 120, 1, 'mm']],
  build(p, add) {
    const w = p.w, t = 35, l = p.leg;
    add('seat', G.rboxB(w, t, w, 6), [0, p.seat_h - t, 0]);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add('leg', G.boxB(l, p.seat_h - t + 1, l), [x * (w / 2 - l), 0, z * (w / 2 - l)]);
    for (const x of [-1, 1]) add('leg', G.boxB(l, p.back_h, l), [x * (w / 2 - l), p.seat_h - 1, -w / 2 + l]);
    add('back', G.rboxB(w - l, p.back_h * 0.45, 25, 6), [0, p.seat_h + p.back_h * 0.5, -w / 2 + l]);
  },
});

R('sword', {
  name: '劍', cat: 'game', icon: '🗡️', kw: ['劍', '刀', '武器', 'sword', '寶劍'],
  desc: '奇幻遊戲的單手劍：劍身、護手、握把、配重球。',
  parts: { blade: ['劍身', '#D1D5DB', 'metal'], guard: ['護手', '#B45309', 'metal'], grip: ['握把', '#3F2A1D', 'fabric'], pommel: ['配重球', '#F59E0B', 'metal'] },
  params: [['blade', '劍身長', 750, 100, 2000, 10, 'mm'], ['width', '劍身寬', 55, 10, 200, 1, 'mm'], ['guard', '護手寬', 200, 40, 500, 5, 'mm'], ['grip', '握把長', 180, 60, 500, 5, 'mm']],
  build(p, add) {
    const g = p.grip, w = p.width / 2;
    add('pommel', G.sphere(p.width * 0.45, 16), [0, p.width * 0.4, 0]);
    add('grip', G.cylB(p.width * 0.28, p.width * 0.3, g, 12), [0, p.width * 0.6, 0]);
    const gy = p.width * 0.6 + g;
    add('guard', G.rboxB(p.guard, p.width * 0.45, p.width * 0.55, 6), [0, gy, 0]);
    const bs = G.polyShape([[-w, 0], [w, 0], [w * 0.9, p.blade * 0.85], [0, p.blade], [-w * 0.9, p.blade * 0.85]]);
    const bg = new THREE.ExtrudeGeometry(bs, { depth: p.width * 0.12, bevelEnabled: true, bevelThickness: p.width * 0.08, bevelSize: w * 0.35, bevelSegments: 1 });
    bg.translate(0, 0, -p.width * 0.06);
    add('blade', bg, [0, gy + p.width * 0.45, 0]);
  },
});

R('fence', {
  name: '柵欄', cat: 'vr', icon: '🚧', kw: ['柵欄', '籬笆', '圍欄', 'fence'],
  desc: '木柵欄：尖頭立柱＋兩條橫木，可調根數與間距。',
  parts: { post: ['立柱', '#A47148', 'wood'], rail: ['橫木', '#8B5E34', 'wood'] },
  params: [['posts', '立柱數', 6, 2, 30, 1, '根'], ['spacing', '間距', 800, 100, 3000, 10, 'mm'], ['height', '高度', 900, 200, 3000, 10, 'mm']],
  build(p, add) {
    const L = (p.posts - 1) * p.spacing, s = p.height * 0.09;
    for (let i = 0; i < p.posts; i++) {
      const x = -L / 2 + i * p.spacing;
      add('post', G.boxB(s, p.height, s), [x, 0, 0]);
      add('post', G.cone(s * 0.72, s * 1.2, 4), [x, p.height, 0], [0, PI / 4, 0]);
    }
    for (const y of [0.35, 0.75]) add('rail', G.box(L + s, s * 0.7, s * 0.45), [0, p.height * y, s * 0.6]);
  },
});

R('lamp_post', {
  name: '路燈', cat: 'vr', icon: '💡', kw: ['路燈', '燈柱', '街燈', 'lamp', '燈'],
  desc: '復古路燈，燈罩會發光（夜景、VR 場景）。',
  parts: { pole: ['燈柱', '#1F2937', 'metal'], light: ['燈光', '#FDE68A', 'emissive'] },
  params: [['height', '高度', 3200, 500, 10000, 50, 'mm'], ['arm', '燈臂', 600, 0, 2000, 10, 'mm']],
  build(p, add) {
    const H = p.height, r = H * 0.018;
    add('pole', G.cylB(r * 2.2, r * 2.8, H * 0.05, 12));
    add('pole', G.cylB(r, r * 1.3, H, 12));
    if (p.arm > 0) add('pole', G.box(p.arm, r * 1.2, r * 1.2), [p.arm / 2, H - r * 2, 0]);
    const x = p.arm > 0 ? p.arm : 0, y = p.arm > 0 ? H - r * 2 : H;
    add('pole', G.cone(H * 0.07, H * 0.05, 8), [x, y - H * 0.02, 0]);
    add('light', G.cylB(H * 0.035, H * 0.05, H * 0.06, 8), [x, y - H * 0.08, 0]);
  },
});

R('robot', {
  name: '積木機器人', cat: 'game', icon: '🤖', kw: ['機器人', '小柯', '角色', 'robot', '人物', '公仔'],
  desc: '積木風格機器人角色：頭、發光眼睛、天線、身體、手腳。',
  parts: { head: ['頭', '#E5E7EB', 'glossy'], body: ['身體', '#2563EB', 'glossy'], limb: ['手腳', '#9CA3AF', 'metal'], eye: ['眼睛', '#22D3EE', 'emissive'] },
  params: [['height', '身高', 1600, 100, 5000, 10, 'mm'], ['head', '頭身比', 0.3, 0.15, 0.5, 0.01, ''], ['arm', '手臂長', 0.38, 0.2, 0.6, 0.01, '比例'], ['wave', '揮手', true, 'bool']],
  build(p, add) {
    const H = p.height, hs = H * p.head, leg = H * 0.3, bodyH = H - hs - leg - H * 0.06, bw = H * 0.32;
    for (const x of [-1, 1]) { add('limb', G.rboxB(bw * 0.28, leg, bw * 0.3, bw * 0.05), [x * bw * 0.24, 0, 0]); add('limb', G.rboxB(bw * 0.34, H * 0.04, bw * 0.45, bw * 0.03), [x * bw * 0.24, 0, bw * 0.05]); }
    add('body', G.rboxB(bw, bodyH, bw * 0.62, bw * 0.08), [0, leg - 1, 0]);
    add('eye', G.cyl(bw * 0.09, bw * 0.09, 6, 16), [0, leg + bodyH * 0.62, bw * 0.31], [PI / 2, 0, 0]);
    const al = H * p.arm, ay = leg + bodyH * 0.92;
    add('limb', G.cyl(bw * 0.08, bw * 0.08, al, 12).translate(0, -al / 2, 0), [-bw * 0.62, ay, 0], [0, 0, -0.15]);
    add('limb', G.cyl(bw * 0.08, bw * 0.08, al, 12).translate(0, -al / 2, 0), [bw * 0.62, ay, 0], [0, 0, p.wave ? 2.6 : 0.15]);
    add('head', G.rboxB(hs * 1.15, hs, hs, hs * 0.18), [0, leg + bodyH + H * 0.04, 0]);
    add('limb', G.cylB(bw * 0.1, bw * 0.12, H * 0.05, 12), [0, leg + bodyH - 2, 0]);
    for (const x of [-1, 1]) add('eye', G.sphere(hs * 0.12, 16), [x * hs * 0.25, leg + bodyH + H * 0.04 + hs * 0.55, hs * 0.48]);
    add('limb', G.cylB(hs * 0.03, hs * 0.03, hs * 0.35, 8), [0, leg + bodyH + H * 0.04 + hs - 1, 0]);
    add('eye', G.sphere(hs * 0.08, 12), [0, leg + bodyH + H * 0.04 + hs * 1.38, 0]);
  },
});

R('car', {
  name: '低多邊形汽車', cat: 'game', icon: '🚗', kw: ['車', '汽車', '車子', '賽車', 'car', '轎車'],
  desc: '遊戲用低多邊形汽車：車身、車艙玻璃、四個輪子、車燈。',
  parts: { body: ['車身', '#DC2626', 'glossy'], glass: ['車窗', '#1E293B', 'glass'], wheel: ['輪胎', '#111827', 'rubber'], light: ['車燈', '#FEF3C7', 'emissive'] },
  params: [['len', '車長', 4200, 500, 8000, 10, 'mm'], ['width', '車寬', 1800, 300, 3000, 10, 'mm'], ['wheel', '輪徑', 650, 100, 1500, 10, 'mm'], ['cabin', '車艙長', 0.5, 0.3, 0.8, 0.01, '比例']],
  build(p, add) {
    const L = p.len, W = p.width, wr = p.wheel / 2, bh = L * 0.13, by = wr * 0.7;
    add('body', G.rboxB(L, bh, W, bh * 0.25), [0, by, 0]);
    const cl = L * p.cabin;
    add('glass', G.rboxB(cl, bh * 0.85, W * 0.86, bh * 0.25), [-L * 0.05, by + bh - 2, 0]);
    add('body', G.rboxB(cl * 0.92, bh * 0.08, W * 0.88, 4), [-L * 0.05, by + bh * 1.8, 0]);
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) add('wheel', G.cyl(wr, wr, W * 0.16, 16), [x * L * 0.32, wr, z * (W / 2 - W * 0.06)], [PI / 2, 0, 0]);
    for (const z of [-1, 1]) add('light', G.boxB(20, bh * 0.25, W * 0.18), [L / 2, by + bh * 0.55, z * W * 0.3]);
  },
});

R('spaceship', {
  name: '飛行器', cat: 'game', icon: '🚀', kw: ['飛行器', '飛機', '太空船', '飛船', '火箭', 'spaceship', 'plane', '戰機'],
  desc: '未來感飛行器：流線機身、三角翼、雙引擎噴焰。',
  parts: { hull: ['機身', '#E5E7EB', 'glossy'], wing: ['機翼', '#6366F1', 'glossy'], cockpit: ['座艙', '#0EA5E9', 'glass'], engine: ['噴焰', '#F97316', 'emissive'] },
  params: [['len', '機身長', 3000, 200, 15000, 10, 'mm'], ['span', '翼展', 2600, 200, 15000, 10, 'mm'], ['sweep', '後掠', 0.55, 0.2, 0.9, 0.01, '比例']],
  build(p, add) {
    const L = p.len, r = L * 0.09;
    const hull = G.lathe([[0, 0], [r * 0.8, L * 0.05], [r, L * 0.3], [r * 0.9, L * 0.7], [r * 0.35, L * 0.98], [0, L]], 24);
    hull.rotateX(-PI / 2); hull.translate(0, r * 1.2, L / 2);
    add('hull', hull);
    add('cockpit', G.sphere(r * 0.7, 16).scale(1, 0.7, 2.2), [0, r * 1.8, L * 0.18]);
    const s = p.span / 2;
    const wing = G.extrudeY(G.polyShape([[0, L * 0.12], [s, -L * 0.25 - L * p.sweep * 0.4], [s, -L * 0.25 - L * p.sweep * 0.55], [0, -L * 0.25]]), r * 0.18);
    for (const k of [1, -1]) { const g = wing.clone(); if (k < 0) g.scale(-1, 1, 1); add('wing', g, [0, r * 1.0, 0]); }
    for (const x of [-1, 1]) { add('hull', G.cyl(r * 0.45, r * 0.55, L * 0.35, 16), [x * r * 1.5, r * 1.1, -L * 0.3], [PI / 2, 0, 0]); add('engine', G.cone(r * 0.4, L * 0.12, 12), [x * r * 1.5, r * 1.1, -L * 0.47], [-PI / 2, 0, 0]); }
  },
});

R('terrain', {
  name: '地形', cat: 'vr', icon: '⛰️', kw: ['地形', '地面', '草地', '山', '地板', 'terrain', '地圖'],
  desc: '起伏草地地形（VR 場景地板、遊戲地圖），中間保留平地放建築。',
  parts: { ground: ['草地', '#4D7C0F', 'grass'] },
  params: [['size', '邊長', 12000, 1000, 100000, 100, 'mm'], ['height', '起伏高度', 500, 0, 10000, 10, 'mm'], ['seg', '細緻度', 48, 8, 128, 1, '格'], ['flat', '中央平地', 0.3, 0, 0.8, 0.01, '比例'], ['seed', '種子', 7, 1, 999, 1, '']],
  build(p, add) {
    const g = new THREE.PlaneGeometry(p.size, p.size, p.seg, p.seg);
    g.rotateX(-PI / 2);
    const n = G.noise2(p.seed), pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), d = Math.max(Math.abs(x), Math.abs(z)) / (p.size / 2);
      const k = Math.max(0, Math.min(1, (d - p.flat) / (1 - p.flat + 1e-6)));
      const hgt = (n(x / p.size * 4 + 3, z / p.size * 4 + 5) * 0.7 + n(x / p.size * 9, z / p.size * 9) * 0.3) * p.height * k * k;
      pos.setY(i, hgt);
    }
    g.computeVertexNormals();
    add('ground', g).userData.open = true;
  },
});

R('room', {
  name: 'VR 房間', cat: 'vr', icon: '🚪', kw: ['房間', '教室', '室內', 'room', '客廳'],
  desc: 'VR 練習用房間：地板、四面牆（含門口與窗洞），可選天花板。',
  parts: { floor: ['地板', '#C2A27A', 'wood'], wall: ['牆', '#E7E5E4', 'plastic'], ceiling: ['天花板', '#FAFAF9', 'plastic'] },
  params: [['w', '寬', 5000, 2000, 30000, 50, 'mm'], ['d', '深', 4000, 2000, 30000, 50, 'mm'], ['h', '高', 2800, 2000, 8000, 50, 'mm'], ['wall_t', '牆厚', 150, 50, 500, 10, 'mm'], ['ceiling', '天花板', false, 'bool']],
  build(p, add) {
    const { w, d, h } = p, t = p.wall_t, dw = 1000, dh = 2100;
    add('floor', G.boxB(w + t * 2, 60, d + t * 2), [0, -60, 0]);
    add('wall', G.boxB(w + t * 2, h, t), [0, 0, -d / 2 - t / 2]);
    const sw = (w + t * 2 - dw) / 2;
    add('wall', G.boxB(sw, h, t), [-(dw + sw) / 2, 0, d / 2 + t / 2]);
    add('wall', G.boxB(sw, h, t), [(dw + sw) / 2, 0, d / 2 + t / 2]);
    add('wall', G.boxB(dw, h - dh, t), [0, dh, d / 2 + t / 2]);
    add('wall', G.boxB(t, h, d), [-w / 2 - t / 2, 0, 0]);
    const ww = Math.min(1600, d * 0.4), wy0 = 900, wy1 = 2000, sd = (d - ww) / 2;
    add('wall', G.boxB(t, h, sd), [w / 2 + t / 2, 0, -(ww + sd) / 2]);
    add('wall', G.boxB(t, h, sd), [w / 2 + t / 2, 0, (ww + sd) / 2]);
    add('wall', G.boxB(t, wy0, ww), [w / 2 + t / 2, 0, 0]);
    add('wall', G.boxB(t, h - wy1, ww), [w / 2 + t / 2, wy1, 0]);
    if (p.ceiling) add('ceiling', G.boxB(w + t * 2, 60, d + t * 2), [0, h, 0]);
  },
});

R('tower', {
  name: '城堡塔', cat: 'vr', icon: '🏰', kw: ['城堡', '塔', '城牆', 'tower', 'castle'],
  desc: '石砌圓塔：城垛＋尖屋頂，奇幻場景用。',
  parts: { stone: ['石牆', '#A8A29E', 'stone'], roof: ['屋頂', '#1D4ED8', 'plastic'] },
  params: [['height', '高度', 6000, 1000, 30000, 50, 'mm'], ['radius', '半徑', 1200, 300, 8000, 10, 'mm'], ['merlons', '城垛數', 10, 4, 24, 1, '個'], ['roof', '尖屋頂', true, 'bool']],
  build(p, add) {
    const H = p.height, r = p.radius;
    add('stone', G.cylB(r, r * 1.08, H, 24));
    add('stone', G.cylB(r * 1.15, r * 1.15, H * 0.05, 24), [0, H - 1, 0]);
    const top = H + H * 0.05 - 2, mh = r * 0.35;
    for (let i = 0; i < p.merlons; i++) { const a = (i / p.merlons) * PI * 2; add('stone', G.boxB(r * 0.35, mh, r * 0.25), [Math.cos(a) * r * 1.02, top, Math.sin(a) * r * 1.02], [0, -a, 0]); }
    if (p.roof) add('roof', G.cone(r * 1.05, H * 0.45, 24), [0, top, 0]);
  },
});

// ================================================================ 產品原型（仿 ApexForge 的品類）
R('radio', {
  name: '復古收音機', cat: 'proto', icon: '📻', kw: ['收音機', '音響', 'radio', '復古', '廣播'],
  desc: '圓角機身、後殼、前面板、喇叭格柵、顯示窗、伸縮天線、雙旋鈕、頂部提把和腳墊。',
  parts: { body: ['機身', '#B45309', 'glossy'], panel: ['前面板', '#F5F5F4', 'plastic'], grille: ['喇叭格柵', '#292524', 'metal'], display: ['顯示窗', '#FDE68A', 'screen'], knob: ['旋鈕', '#78716C', 'metal'], handle: ['提把', '#1C1917', 'rubber'] },
  params: [['w', '寬', 280, 80, 800, 1, 'mm'], ['h', '高', 170, 60, 500, 1, 'mm'], ['d', '深', 90, 30, 300, 1, 'mm'], ['round', '圓角', 22, 2, 80, 1, 'mm'], ['antenna', '天線', true, 'bool']],
  build(p, add) {
    const { w, h, d } = p, f = 8;
    add('body', G.rboxB(w, h, d, p.round, 4), [0, f, 0]);
    add('panel', G.rboxB(w * 0.9, h * 0.8, 6, 6), [0, f + h * 0.1, d / 2 - 2]);
    const gr = Math.min(h * 0.32, w * 0.2), gx = -w * 0.22, gy = f + h * 0.5;
    add('grille', G.cyl(gr, gr, 4, 48), [gx, gy, d / 2 + 4], [PI / 2, 0, 0]);
    for (let i = -3; i <= 3; i++) add('panel', G.box(gr * 1.8 * Math.sqrt(1 - (i / 3.6) ** 2), gr * 0.08, 3), [gx, gy + i * gr * 0.26, d / 2 + 6.5]);
    add('display', G.rbox(w * 0.36, h * 0.2, 4, 3), [w * 0.2, f + h * 0.66, d / 2 + 4]);
    for (const k of [0, 1]) add('knob', G.cyl(h * 0.075, h * 0.075, 14, 24), [w * (0.1 + k * 0.2), f + h * 0.32, d / 2 + 9], [PI / 2, 0, 0]);
    const hw = w * 0.6;
    add('handle', G.torus(hw / 2, 6, 32, PI), [0, f + h - 6, 0], [0, 0, 0]);
    for (const x of [-1, 1]) add('handle', G.cylB(12, 12, f + 1, 16), [x * w * 0.38, 0, 0]);
    if (p.antenna) add('knob', G.cyl(2.5, 4, h * 1.2, 12).translate(0, h * 0.6, 0), [w * 0.4, f + h - 4, -d * 0.2], [0, 0, -0.4]);
  },
});

R('headphones', {
  name: '頭戴式耳機', cat: 'proto', icon: '🎧', kw: ['耳機', '頭戴', 'headphone', 'headphones', '耳罩'],
  desc: '頭帶＋伸縮滑桿＋兩個耳罩（皮質耳墊）。',
  parts: { band: ['頭帶', '#111827', 'rubber'], cup: ['耳罩', '#E5E7EB', 'glossy'], pad: ['耳墊', '#374151', 'fabric'], metal: ['滑桿', '#9CA3AF', 'metal'] },
  params: [['size', '頭帶寬', 180, 100, 300, 1, 'mm'], ['cup', '耳罩直徑', 85, 40, 140, 1, 'mm'], ['tilt', '耳罩角度', 8, 0, 25, 1, '度']],
  build(p, add) {
    const R0 = p.size / 2, cr = p.cup / 2, base = cr + 10;
    add('band', G.torus(R0, 9, 48, PI), [0, base + R0 * 0.2, 0]);
    for (const x of [-1, 1]) {
      add('metal', G.box(5, R0 * 0.35, 14), [x * R0, base + R0 * 0.02, 0]);
      add('cup', G.cyl(cr, cr * 0.92, 36, 40), [x * (R0 + 6), base - cr * 0.2, 0], [0, 0, PI / 2 + x * p.tilt * D2R]);
      add('pad', G.torus(cr * 0.78, 12, 32), [x * (R0 - 16), base - cr * 0.2, 0], [0, PI / 2, 0]);
    }
  },
});

R('smart_mirror', {
  name: '智慧鏡子', cat: 'proto', icon: '🪞', kw: ['鏡子', '智慧鏡', '化妝鏡', 'mirror'],
  desc: '圓角鏡框＋鏡面＋發光燈條＋底座。',
  parts: { frame: ['鏡框', '#F5F5F4', 'glossy'], mirror: ['鏡面', '#D1D5DB', 'metal'], led: ['燈條', '#FFFBEB', 'emissive'], base: ['底座', '#A8A29E', 'brushed'] },
  params: [['w', '寬', 400, 150, 1500, 5, 'mm'], ['h', '高', 600, 200, 2000, 5, 'mm'], ['round', '圓角', 120, 0, 400, 5, 'mm'], ['stand', '桌上底座', true, 'bool']],
  build(p, add) {
    const { w, h } = p, r = Math.min(p.round, w / 2 - 2, h / 2 - 2), fy = p.stand ? 60 : 0;
    add('frame', G.extrudeZ(G.rrect(w, h, r, [G.rrectHole(w - 40, h - 40, Math.max(r - 20, 1))]), 30), [0, fy + h / 2, 0]);
    add('mirror', G.extrudeZ(G.rrect(w - 38, h - 38, Math.max(r - 19, 1)), 6), [0, fy + h / 2, 0]);
    add('led', G.extrudeZ(G.rrect(w - 30, h - 30, Math.max(r - 15, 1), [G.rrectHole(w - 40, h - 40, Math.max(r - 20, 1))]), 4), [0, fy + h / 2, 15]);
    if (p.stand) { add('base', G.rboxB(w * 0.6, 20, 160, 8)); add('base', G.boxB(40, fy + 40, 30), [0, 10, 0]); }
  },
});

R('camera', {
  name: '相機', cat: 'proto', icon: '📷', kw: ['相機', '照相機', '單眼', 'camera'],
  desc: '類單眼相機：機身、握把、鏡頭、快門、觀景窗。',
  parts: { body: ['機身', '#1F2937', 'rubber'], lens: ['鏡頭', '#111827', 'metal'], glass: ['鏡片', '#38BDF8', 'glass'], button: ['快門', '#DC2626', 'metal'] },
  params: [['w', '寬', 130, 60, 300, 1, 'mm'], ['h', '高', 90, 40, 200, 1, 'mm'], ['lens', '鏡頭長', 70, 10, 250, 1, 'mm']],
  build(p, add) {
    const { w, h } = p, d = h * 0.6;
    add('body', G.rboxB(w, h * 0.75, d, 8), [0, 0, 0]);
    add('body', G.rboxB(w * 0.3, h * 0.25, d * 0.8, 6), [0, h * 0.73, -d * 0.05]);
    add('body', G.rboxB(w * 0.2, h * 0.72, d * 1.15, 8), [-w * 0.4, 0, d * 0.08]);
    const lr = h * 0.3;
    add('lens', G.cyl(lr, lr * 1.08, p.lens, 40), [w * 0.08, h * 0.38, d / 2 + p.lens / 2], [PI / 2, 0, 0]);
    add('glass', G.cyl(lr * 0.8, lr * 0.8, 3, 40), [w * 0.08, h * 0.38, d / 2 + p.lens + 0.5], [PI / 2, 0, 0]);
    add('button', G.cylB(w * 0.045, w * 0.045, 6, 20), [-w * 0.38, h * 0.75 - 2, d * 0.15]);
  },
});

R('watch', {
  name: '手錶', cat: 'proto', icon: '⌚', kw: ['手錶', '錶', '智慧手錶', 'watch'],
  desc: '圓形錶殼、錶圈、錶面、指針、錶冠和錶帶。',
  parts: { case: ['錶殼', '#D4D4D8', 'metal'], dial: ['錶面', '#0F172A', 'screen'], hand: ['指針', '#F8FAFC', 'metal'], strap: ['錶帶', '#7C2D12', 'rubber'] },
  params: [['dia', '錶徑', 42, 20, 60, 0.5, 'mm'], ['thick', '厚度', 11, 5, 20, 0.5, 'mm'], ['strap', '錶帶寬', 20, 10, 30, 0.5, 'mm']],
  build(p, add) {
    const r = p.dia / 2, t = p.thick;
    add('case', G.cylB(r, r, t, 64));
    add('case', G.torus(r - 1, 1.6, 64), [0, t, 0], [PI / 2, 0, 0]);
    add('dial', G.cylB(r - 2.5, r - 2.5, 0.8, 64), [0, t - 0.6, 0]);
    add('hand', G.boxB(1.2, 0.6, r * 0.6), [0, t + 0.2, -r * 0.25]);
    add('hand', G.boxB(1.2, 0.6, r * 0.45), [r * 0.18, t + 0.3, 0], [0, PI / 2, 0]);
    add('case', G.cyl(1.8, 1.8, 3, 16), [r + 1.2, t / 2, 0], [0, 0, PI / 2]);
    for (const z of [-1, 1]) add('strap', G.boxB(p.strap, 3, r * 2.2), [0, t * 0.25, z * (r + r * 1.1 - 2)]);
  },
});

R('speaker', {
  name: '藍牙喇叭', cat: 'proto', icon: '🔊', kw: ['喇叭', '音箱', '藍牙喇叭', 'speaker', '揚聲器'],
  desc: '圓筒布面喇叭＋上下橡膠蓋＋發光燈環。',
  parts: { body: ['布面', '#475569', 'fabric'], cap: ['上下蓋', '#111827', 'rubber'], led: ['燈環', '#22D3EE', 'emissive'] },
  params: [['dia', '直徑', 80, 30, 300, 1, 'mm'], ['height', '高度', 180, 40, 600, 1, 'mm']],
  build(p, add) {
    const r = p.dia / 2, H = p.height;
    add('cap', G.cylB(r * 0.98, r * 0.9, 10, 48));
    add('body', G.cylB(r, r, H - 20, 48), [0, 10, 0]);
    add('cap', G.cylB(r * 0.92, r * 0.98, 10, 48), [0, H - 10, 0]);
    add('led', G.torus(r * 0.6, 2, 48), [0, H, 0], [PI / 2, 0, 0]);
  },
});

R('mug', {
  name: '馬克杯', cat: 'proto', icon: '☕', kw: ['馬克杯', '杯子', '咖啡杯', 'mug', '茶杯'],
  desc: '陶瓷馬克杯（中空，可直接列印成筆筒）。',
  parts: { body: ['杯身', '#FAFAF9', 'ceramic'], handle: ['把手', '#FAFAF9', 'ceramic'] },
  params: [['dia', '直徑', 82, 40, 160, 1, 'mm'], ['height', '高度', 95, 40, 200, 1, 'mm'], ['wall', '杯壁', 4, 1.5, 8, 0.5, 'mm']],
  build(p, add) {
    const r = p.dia / 2;
    add('body', G.shell((t, y) => r * (0.94 + 0.06 * y), p.height, { wall: p.wall, floor: p.wall * 1.5, seg: 64, layers: 8 }));
    add('handle', G.torus(p.height * 0.28, p.wall * 1.3, 24, PI * 1.2), [r + p.height * 0.08, p.height * 0.52, 0], [0, 0, -PI * 0.6]);
  },
});

export function defaults(id) {
  const r = RECIPES[id];
  const o = {};
  for (const q of r ? r.params : []) o[q[0]] = q[2];
  return o;
}

/** 把參數限制在範圍內（自然語言或人工智慧給的數字可能超出範圍） */
export function clampParams(id, p) {
  const r = RECIPES[id], out = defaults(id);
  if (!r) return out;
  for (const q of r.params) {
    const v = p ? p[q[0]] : undefined;
    if (v === undefined || v === null || v === '') continue;
    if (q[3] === 'bool') out[q[0]] = v === true || v === 1 || v === '1' || v === 'true';
    else if (q[3] === 'select') { if (q[4].some((o) => o[0] === v)) out[q[0]] = v; }
    else { const n = Number(v); if (Number.isFinite(n)) out[q[0]] = Math.min(q[4], Math.max(q[3], Math.round(n / q[5]) * q[5])); }
  }
  for (const q of r.params) if (typeof out[q[0]] === 'number') out[q[0]] = +out[q[0]].toFixed(4);
  return out;
}
