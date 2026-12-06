// 匯出：STL（二進位）、3MF（Bambu Studio）、OBJ＋MTL（DesignSpark Mechanical）、GLB（Meta Quest／Godot／Unity）、ZIP。
// 3D列印格式：Z 朝上、mm；每個物件的零件用 manifold（wasm）合併成一個封閉實體（失敗就直接合在一起）。
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { zipSync, strToU8 } from 'three/addons/libs/fflate.module.js';
import Module from '../../lib/manifold.js';

let MF = null;
export async function manifold() {
  if (!MF) {
    MF = await Module({ locateFile: (p) => new URL('../../lib/' + p, import.meta.url).href });
    MF.setup();
  }
  return MF;
}

/** 把每個 Mesh 的世界座標烤進幾何（只留位置），回傳 [{geo, color, part, objId, name, open}] */
export function bakeMeshes(root, onlyObjId) {
  root.updateMatrixWorld(true);
  const out = [];
  root.traverse((m) => {
    if (!m.isMesh || !m.visible) return;
    let o = m;
    while (o.parent && o.parent !== root) o = o.parent;
    if (onlyObjId && o.userData.objId !== onlyObjId) return;
    let g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    const pos = new THREE.BufferGeometry();
    pos.setAttribute('position', g.attributes.position.clone());
    pos.applyMatrix4(m.matrixWorld);
    if (m.matrixWorld.determinant() < 0) {                      // 鏡射過：三角形要反過來
      const a = pos.attributes.position.array;
      for (let i = 0; i < a.length; i += 9) for (let k = 0; k < 3; k++) { const t = a[i + 3 + k]; a[i + 3 + k] = a[i + 6 + k]; a[i + 6 + k] = t; }
    }
    g.dispose();
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    out.push({ geo: pos, color: mat && mat.color ? '#' + mat.color.getHexString() : '#9ca3af', part: m.userData.part || 'model',
      objId: o.userData.objId, name: o.name || 'object', open: !!m.userData.open, hole: !!m.userData.hole });
  });
  return out;
}

function toMesh(M, geo, cap) {
  const w = mergeVertices(geo, 1e-4);
  const vp = new Float32Array(w.attributes.position.array);
  let idx = w.index ? new Uint32Array(w.index.array) : new Uint32Array([...Array(vp.length / 3).keys()]);
  let pos = vp;
  if (cap) [pos, idx] = capHoles(vp, idx);
  const mesh = new M.Mesh({ numProp: 3, vertProperties: pos, triVerts: idx });
  mesh.merge();
  return mesh;
}
/** 補洞：沒封口的邊（半圓柱、半圈圓環的切口）用扇形三角形封起來，方向和旁邊的面一致 */
function capHoles(vp, idx) {
  const key = (a, b) => a + ',' + b;
  const he = new Set();
  for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) he.add(key(idx[i + k], idx[i + (k + 1) % 3]));
  const next = new Map();
  for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) {
    const a = idx[i + k], b = idx[i + (k + 1) % 3];
    if (!he.has(key(b, a))) next.set(a, b);                        // 邊界半邊 a→b
  }
  if (!next.size) return [vp, idx];
  const verts = Array.from(vp), tris = Array.from(idx), seen = new Set();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop = [];
    let v = start;
    while (v !== undefined && !seen.has(v) && loop.length < 100000) { seen.add(v); loop.push(v); v = next.get(v); }
    if (loop.length < 3) continue;
    let cx = 0, cy = 0, cz = 0;
    loop.forEach((i) => { cx += vp[i * 3]; cy += vp[i * 3 + 1]; cz += vp[i * 3 + 2]; });
    const c = verts.length / 3;
    verts.push(cx / loop.length, cy / loop.length, cz / loop.length);
    for (let k = 0; k < loop.length; k++) tris.push(loop[(k + 1) % loop.length], loop[k], c);
  }
  return [new Float32Array(verts), new Uint32Array(tris)];
}
function tryManifold(M, geo) {
  for (const cap of [false, true]) {
    try { const m = new M.Manifold(toMesh(M, geo, cap)); if (!m.isEmpty()) return m; m.delete(); } catch (e) { /* 換補洞再試 */ }
  }
  return null;
}
function fromManifold(man) {
  const mesh = man.getMesh(), np = mesh.numProp, vp = mesh.vertProperties, n = vp.length / np;
  const pos = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { pos[i * 3] = vp[i * np]; pos[i * 3 + 1] = vp[i * np + 1]; pos[i * 3 + 2] = vp[i * np + 2]; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  return g;
}
function concat(geos) {
  let n = 0;
  for (const g of geos) n += g.attributes.position.count;
  const a = new Float32Array(n * 3);
  let o = 0;
  for (const g of geos) { const src = (g.index ? g.toNonIndexed() : g).attributes.position.array; a.set(src, o); o += src.length; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  return g;
}

/**
 * 每個場景物件合併成一個實體：回傳 [{name, color, geo(Y 朝上 mm), merged:true/false, open}]
 * merge=false 時每個零件分開（多色列印用）。
 */
export async function solids(root, opts) {
  const o = Object.assign({ merge: true }, opts || {});
  const parts = bakeMeshes(root, o.only);
  const groups = new Map();
  for (const p of parts) {
    const k = o.merge ? p.objId : p.objId + ':' + p.part;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(p);
  }
  const M = o.merge || o.union ? await manifold() : null;
  const out = [];
  for (const [, list] of groups) {
    const open = list.some((p) => p.open);
    const holes = list.filter((p) => p.hole), body = list.filter((p) => !p.hole);
    let geo = null, merged = false;
    if (M && !open && body.length) {
      const made = [], raw = [];
      try {
        let acc = null;
        for (const p of body) {
          const m = tryManifold(M, p.geo);
          if (!m) { raw.push(p.geo); continue; }                // 這個零件不是封閉實體：不合併，直接放進去
          made.push(m); acc = acc ? acc.add(m) : m; if (acc !== m) made.push(acc);
        }
        for (const p of holes) { const hm = acc && tryManifold(M, p.geo); if (!hm) continue; made.push(hm); acc = acc.subtract(hm); made.push(acc); }
        if (acc && !acc.isEmpty()) { geo = fromManifold(acc); merged = !raw.length; if (raw.length) geo = concat([geo].concat(raw)); }
      } catch (e) { console.warn('合併失敗，改用直接組合', e); geo = null; }
      for (const m of made) { try { m.delete(); } catch (e) { /* 已釋放 */ } }
    }
    if (!geo) geo = concat(body.map((p) => p.geo));
    out.push({ name: list[0].name + (o.merge ? '' : '-' + list[0].part), color: body[0] ? body[0].color : '#9ca3af', geo, merged, open });
    list.forEach((p) => p.geo.dispose());
  }
  return out;
}

const zUp = (g) => g.clone().rotateX(Math.PI / 2);     // Y 朝上 → Z 朝上

/** 二進位 STL（全部物件放在一個檔） */
export function stl(solidList) {
  const geos = solidList.map((s) => { const g = zUp(s.geo); return g.index ? g.toNonIndexed() : g; });
  let tris = 0;
  for (const g of geos) tris += g.attributes.position.count / 3;
  const buf = new ArrayBuffer(84 + tris * 50), dv = new DataView(buf);
  const head = 'ZMS Param3D STL (mm, Z up)';
  for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i));
  dv.setUint32(80, tris, true);
  let o = 84;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const g of geos) {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 9) {
      a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
      n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
      for (const v of [n, a, b, c]) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
      o += 2;
    }
  }
  return new Uint8Array(buf);
}

/** 3MF：每個物件一個 object（顏色寫進 basematerials），整組放在列印床中央 */
export function threemf(solidList, printer, title) {
  const P = printer || { x: 256, y: 256 };
  const geos = solidList.map((s) => mergeVertices(zUp(s.geo), 1e-4));
  const box = new THREE.Box3();
  geos.forEach((g) => { g.computeBoundingBox(); box.union(g.boundingBox); });
  const dx = P.x / 2 - (box.min.x + box.max.x) / 2, dy = P.y / 2 - (box.min.y + box.max.y) / 2, dz = -box.min.z;
  const esc = (s) => String(s).replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch]));
  const f = (v) => +v.toFixed(4);
  let mats = '<basematerials id="1">';
  solidList.forEach((s, i) => { mats += '<base name="' + esc(s.name || '物件' + (i + 1)) + '" displaycolor="' + s.color.toUpperCase() + 'FF"/>'; });
  mats += '</basematerials>';
  const objs = [], items = [];
  geos.forEach((g, i) => {
    const p = g.attributes.position.array, idx = g.index.array, id = i + 2;
    const vs = [], ts = [];
    for (let k = 0; k < p.length; k += 3) vs.push('<vertex x="' + f(p[k] + dx) + '" y="' + f(p[k + 1] + dy) + '" z="' + f(p[k + 2] + dz) + '"/>');
    for (let k = 0; k < idx.length; k += 3) if (idx[k] !== idx[k + 1] && idx[k + 1] !== idx[k + 2] && idx[k] !== idx[k + 2]) ts.push('<triangle v1="' + idx[k] + '" v2="' + idx[k + 1] + '" v3="' + idx[k + 2] + '"/>');
    objs.push('<object id="' + id + '" type="model" name="' + esc(solidList[i].name || '物件') + '" pid="1" pindex="' + i + '"><mesh><vertices>' + vs.join('') + '</vertices><triangles>' + ts.join('') + '</triangles></mesh></object>');
    items.push('<item objectid="' + id + '"/>');
  });
  const model = '<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="zh-TW" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    '<metadata name="Title">' + esc(title || '參數化建模') + '</metadata><metadata name="Application">資料助秘參數化建模</metadata>' +
    '<resources>' + mats + objs.join('') + '</resources><build>' + items.join('') + '</build></model>';
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'),
    '3D/3dmodel.model': strToU8(model),
  }, { level: 6 });
}

/** OBJ＋MTL（每個零件一組，帶顏色；Z 朝上 mm，DesignSpark Mechanical 匯入後可「轉成實體」） */
export function obj(root, base, zup) {
  const parts = bakeMeshes(root);
  let o = '# 資料助秘參數化建模\nmtllib ' + base + '.mtl\n', m = '# 資料助秘參數化建模\n', vi = 1;
  const seen = {};
  parts.forEach((p, i) => {
    const g = zup === false ? p.geo : zUp(p.geo);
    const w = mergeVertices(g, 1e-4), a = w.attributes.position.array, idx = w.index.array;
    const mn = 'm_' + p.color.slice(1);
    if (!seen[mn]) { seen[mn] = 1; const c = new THREE.Color(p.color); m += 'newmtl ' + mn + '\nKd ' + c.r.toFixed(4) + ' ' + c.g.toFixed(4) + ' ' + c.b.toFixed(4) + '\nKa 0 0 0\nd 1\n\n'; }
    o += 'o ' + (p.name + '_' + p.part + '_' + i).replace(/\s+/g, '_') + '\nusemtl ' + mn + '\n';
    for (let k = 0; k < a.length; k += 3) o += 'v ' + a[k].toFixed(4) + ' ' + a[k + 1].toFixed(4) + ' ' + a[k + 2].toFixed(4) + '\n';
    for (let k = 0; k < idx.length; k += 3) o += 'f ' + (idx[k] + vi) + ' ' + (idx[k + 1] + vi) + ' ' + (idx[k + 2] + vi) + '\n';
    vi += a.length / 3;
    p.geo.dispose();
  });
  return { obj: o, mtl: m };
}

/** GLB（遊戲／VR）：預設換算成公尺（1 單位＝1 公尺），保留材質、顏色、貼圖 */
export async function glb(root, opts) {
  const o = Object.assign({ meters: true }, opts || {});
  const wrap = new THREE.Group();
  wrap.name = o.name || 'model';
  const c = root.clone(true);
  if (o.meters) c.scale.multiplyScalar(0.001);
  wrap.add(c);
  wrap.updateMatrixWorld(true);
  const ex = new GLTFExporter();
  const r = await ex.parseAsync(wrap, { binary: true, onlyVisible: true, maxTextureSize: o.maxTexture || 2048 });
  return new Uint8Array(r);
}

export function zip(files) {
  const z = {};
  for (const [k, v] of Object.entries(files)) z[k] = typeof v === 'string' ? strToU8(v) : v;
  return zipSync(z, { level: 6 });
}

/** 估算：實心體積（mm³，封閉網格才準）與表面積 */
export function volumeArea(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.attributes.position.array;
  let v = 0, area = 0;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < p.length; i += 9) {
    a.fromArray(p, i); b.fromArray(p, i + 3); c.fromArray(p, i + 6);
    v += a.dot(t.copy(b).cross(c)) / 6;
    area += t.subVectors(b, a).cross(c.clone().sub(a)).length() / 2;
  }
  return { volume: Math.abs(v), area };
}
