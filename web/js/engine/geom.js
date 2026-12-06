// 幾何小工具：圓角矩形、擠出（沿 +Y）、旋轉體、可列印的封閉旋轉殼（花瓶、筆筒、杯子、木桶）、雜訊。
// 單位一律 mm；Y 軸朝上；零件底部在 y=0。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PI = Math.PI;

function rrPath(p, w, d, r) {
  r = Math.max(0.01, Math.min(r, w / 2 - 0.01, d / 2 - 0.01));
  const x = -w / 2, y = -d / 2;
  p.moveTo(x + r, y);
  p.lineTo(x + w - r, y);
  p.absarc(x + w - r, y + r, r, -PI / 2, 0, false);
  p.lineTo(x + w, y + d - r);
  p.absarc(x + w - r, y + d - r, r, 0, PI / 2, false);
  p.lineTo(x + r, y + d);
  p.absarc(x + r, y + d - r, r, PI / 2, PI, false);
  p.lineTo(x, y + r);
  p.absarc(x + r, y + r, r, PI, PI * 1.5, false);
  return p;
}
/** 圓角矩形（置中）；holes＝[Path…] */
export function rrect(w, d, r, holes) {
  const s = rrPath(new THREE.Shape(), w, d, r);
  if (holes) s.holes.push(...holes);
  return s;
}
export function rrectHole(w, d, r, cx, cy) {
  const p = rrPath(new THREE.Path(), w, d, r);
  if (!cx && !cy) return p;
  return new THREE.Path(p.getPoints(12).map((v) => new THREE.Vector2(v.x + (cx || 0), v.y + (cy || 0))));
}
export function circleHole(r, cx, cy, seg) {
  const p = new THREE.Path();
  p.absarc(cx || 0, cy || 0, r, 0, PI * 2, true);
  if (seg) return new THREE.Path(p.getPoints(seg));
  return p;
}
export function circleShape(r, holes) {
  const s = new THREE.Shape();
  s.absarc(0, 0, r, 0, PI * 2, false);
  if (holes) s.holes.push(...holes);
  return s;
}
export function polyShape(pts, holes) {
  const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  if (holes) s.holes.push(...holes);
  return s;
}
/** 平面形狀沿 +Y 擠出 depth（形狀的 x→X、y→-Z；底面在 y=0） */
export function extrudeY(shape, depth, seg) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: seg || 16 });
  g.rotateX(-PI / 2);
  return g;
}
/** 平面形狀沿 +X 擠出（側面輪廓：形狀 x→Z、y→Y），置中於 x=0 */
export function extrudeX(shape, width, seg) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false, curveSegments: seg || 16 });
  g.rotateY(PI / 2);
  g.translate(-width / 2, 0, 0);
  return g;
}
/** 平面形狀沿 +Z 擠出（正面輪廓：形狀 x→X、y→Y），置中於 z=0 */
export function extrudeZ(shape, depth, seg) {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: seg || 16 });
  g.translate(0, 0, -depth / 2);
  return g;
}
export const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
/** 底部在 y=0 的方塊 */
export const boxB = (w, h, d) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);
export const rbox = (w, h, d, r, seg) => new RoundedBoxGeometry(w, h, d, seg || 3, Math.max(0.01, Math.min(r, w / 2, h / 2, d / 2) - 0.01));
export const rboxB = (w, h, d, r, seg) => rbox(w, h, d, r, seg).translate(0, h / 2, 0);
export const cyl = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 32);
export const cylB = (rt, rb, h, seg) => new THREE.CylinderGeometry(rt, rb, h, seg || 32).translate(0, h / 2, 0);
export const sphere = (r, seg) => new THREE.SphereGeometry(r, seg || 24, Math.max(8, Math.round((seg || 24) * 0.66)));
export const ico = (r, detail) => new THREE.IcosahedronGeometry(r, detail || 1);
export const torus = (R, r, seg, arc) => new THREE.TorusGeometry(R, r, 12, seg || 40, arc || PI * 2);
export const cone = (r, h, seg) => new THREE.ConeGeometry(r, h, seg || 24).translate(0, h / 2, 0);
/** 旋轉體：pts＝[[半徑, 高度]…]（要封閉就頭尾半徑設 0） */
export const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg || 48);
/** 環形（中空圓柱） */
export const ring = (R, r, h, seg) => extrudeY(circleShape(R, [circleHole(r, 0, 0)]), h, seg || 48);

/**
 * 可列印的封閉旋轉殼：外壁半徑 rf(θ 0~1, y 0~1)，壁厚 wall、底厚 floor；wall<=0 時是實心。
 * 產生的是封閉、法線朝外的網格（切片軟體與 manifold 合併都能用）。
 */
export function shell(rf, h, opts) {
  const o = Object.assign({ seg: 64, layers: 32, wall: 2, floor: 2 }, opts || {});
  const M = o.seg, L = o.layers;
  const pos = [], idx = [];
  const P = (x, y, z) => (pos.push(x, y, z), pos.length / 3 - 1);
  const outer = [], inner = [];
  const solid = !(o.wall > 0);
  for (let i = 0; i <= L; i++) {
    const t = i / L, y = t * h;
    const row = [];
    for (let j = 0; j < M; j++) {
      const a = (j / M) * PI * 2, r = rf(j / M, t);
      row.push(P(r * Math.cos(a), y, -r * Math.sin(a)));
    }
    outer.push(row);
  }
  if (!solid) {
    for (let i = 0; i <= L; i++) {
      const t = i / L;
      const y = o.floor + t * (h - o.floor);
      const row = [];
      for (let j = 0; j < M; j++) {
        const a = (j / M) * PI * 2, r = Math.max(0.2, rf(j / M, y / h) - o.wall);
        row.push(P(r * Math.cos(a), y, -r * Math.sin(a)));
      }
      inner.push(row);
    }
  }
  const q = (a, b, c, d) => idx.push(a, b, c, a, c, d);
  for (let i = 0; i < L; i++) for (let j = 0; j < M; j++) {
    const j1 = (j + 1) % M;
    q(outer[i][j], outer[i][j1], outer[i + 1][j1], outer[i + 1][j]);
    if (!solid) q(inner[i][j], inner[i + 1][j], inner[i + 1][j1], inner[i][j1]);
  }
  const cb = P(0, 0, 0);
  for (let j = 0; j < M; j++) idx.push(cb, outer[0][(j + 1) % M], outer[0][j]);
  if (solid) {
    const ct = P(0, h, 0);
    for (let j = 0; j < M; j++) idx.push(ct, outer[L][j], outer[L][(j + 1) % M]);
  } else {
    for (let j = 0; j < M; j++) { const j1 = (j + 1) % M; q(outer[L][j], outer[L][j1], inner[L][j1], inner[L][j]); }
    const cf = P(0, o.floor, 0);
    for (let j = 0; j < M; j++) idx.push(cf, inner[0][j], inner[0][(j + 1) % M]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 正多邊形的半徑（θ 0~1 一圈） */
export function polyR(R, n, t, rot) {
  const seg = (PI * 2) / n;
  const a = ((t * PI * 2 + (rot || 0)) % seg + seg) % seg;
  return (R * Math.cos(PI / n)) / Math.cos(a - seg / 2);
}

/** 可重現的亂數（同一個種子每次一樣） */
export function rng(seed) {
  let s = (Math.abs(Math.floor(seed || 1)) % 2147483646) + 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
/** 平滑雜訊（2D value noise） */
export function noise2(seed) {
  const r = rng(seed), P = new Float32Array(512);
  for (let i = 0; i < 512; i++) P[i] = r();
  const h = (x, y) => P[((x * 73856093) ^ (y * 19349663)) & 511];
  const s = (t) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = s(x - xi), yf = s(y - yi);
    const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

/** 正齒輪輪廓（漸開線齒形，壓力角 20°）：齒數 n、模數 m、軸孔半徑 bore */
export function gearShape(n, m, bore, holes) {
  const rp = (m * n) / 2, ra = rp + m, rr = Math.max(rp - 1.25 * m, bore + 1), rb = rp * Math.cos((20 * PI) / 180);
  const inv = (r) => { if (r <= rb) return 0; const a = Math.acos(rb / r); return Math.tan(a) - a; };
  const half = PI / (2 * n) + inv(rp);
  const psi = (r) => half - inv(Math.max(r, rb));
  const pts = [];
  const r0 = Math.max(rr, rb);
  const steps = 6;
  for (let k = 0; k < n; k++) {
    const c = (k / n) * PI * 2;
    if (rb > rr) pts.push([rr, c - psi(rb)]);
    for (let s = 0; s <= steps; s++) { const r = r0 + ((ra - r0) * s) / steps; pts.push([r, c - psi(r)]); }
    for (let s = steps; s >= 0; s--) { const r = r0 + ((ra - r0) * s) / steps; pts.push([r, c + psi(r)]); }
    if (rb > rr) pts.push([rr, c + psi(rb)]);
  }
  const shape = new THREE.Shape(pts.map(([r, a]) => new THREE.Vector2(r * Math.cos(a), r * Math.sin(a))));
  if (bore > 0) shape.holes.push(circleHole(bore, 0, 0));
  if (holes) shape.holes.push(...holes);
  return shape;
}

export { THREE };
