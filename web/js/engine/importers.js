// 匯入模型：GLB／GLTF／OBJ／STL／3MF／PLY。統一成 mm、Y 朝上、底部貼地、XZ 置中。
// 檔案內容以 base64 存在作品裡（file.b64），所以作品庫、線上版、手機版都能重新打開。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { ThreeMFLoader } from 'three/addons/loaders/3MFLoader.js';

export const IMPORT_EXT = ['glb', 'gltf', 'obj', 'stl', '3mf'];
const cache = new Map();

export function b64ToBuf(b64) {
  const s = atob(b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  return u.buffer;
}
export function bufToB64(buf) {
  const u = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}

/** 讀使用者選的檔案 → {name, ext, b64, units} */
export async function readFile(file) {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (!IMPORT_EXT.includes(ext)) throw new Error('不支援的格式：.' + ext + '（可以匯入 ' + IMPORT_EXT.join('、').toUpperCase() + '）');
  if (file.size > 30 * 1024 * 1024) throw new Error('檔案太大（' + (file.size / 1048576).toFixed(1) + ' MB）：請先簡化到 30 MB 以內');
  const buf = await file.arrayBuffer();
  return { name: file.name, ext, b64: bufToB64(buf), units: ext === 'glb' || ext === 'gltf' ? 'm' : 'mm' };
}

async function parseRaw(f) {
  const buf = b64ToBuf(f.b64);
  if (f.ext === 'stl') {
    const g = new STLLoader().parse(buf);
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#9ca3af', roughness: 0.6 }));
    const o = new THREE.Group(); o.add(m); o.rotation.x = -Math.PI / 2;      // 切片軟體 Z 朝上 → Y 朝上
    return o;
  }
  if (f.ext === '3mf') {
    const o = new ThreeMFLoader().parse(buf);
    o.rotation.set(-Math.PI / 2, 0, 0);
    return o;
  }
  if (f.ext === 'obj') return new OBJLoader().parse(new TextDecoder().decode(buf));
  return new Promise((res, rej) => new GLTFLoader().parse(buf, '', (g) => res(g.scene), rej));
}

export async function parseImport(f) {
  if (!f || !f.b64) throw new Error('匯入檔案內容不見了');
  const key = f.name + ':' + f.b64.length + ':' + f.b64.slice(-40);
  if (!cache.has(key)) {
    const raw = await parseRaw(f);
    const wrap = new THREE.Group();
    wrap.add(raw);
    const k = f.units === 'm' ? 1000 : f.units === 'cm' ? 10 : f.units === 'in' ? 25.4 : 1;
    wrap.scale.setScalar(k);
    wrap.updateMatrixWorld(true);
    const b = new THREE.Box3().setFromObject(wrap);
    const c = new THREE.Vector3(); b.getCenter(c);
    const out = new THREE.Group();
    wrap.position.set(-c.x, -b.min.y, -c.z);
    out.add(wrap);
    out.traverse((m) => { if (m.isMesh) { m.userData.shared = true; m.castShadow = m.receiveShadow = true; if (m.material && !m.material.isMeshStandardMaterial && !m.material.isMeshPhysicalMaterial) m.material = new THREE.MeshStandardMaterial({ color: m.material.color || '#9ca3af', map: m.material.map || null, roughness: 0.6 }); } });
    cache.set(key, out);
    if (cache.size > 12) cache.delete(cache.keys().next().value);
  }
  return cache.get(key).clone(true);
}
