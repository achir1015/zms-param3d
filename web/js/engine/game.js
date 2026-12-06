// 遊戲資源包：GLB（公尺）＋簡化版 LOD1／LOD2＋碰撞盒 JSON＋Godot 場景（.tscn）＋Unity／Meta Quest 說明，打包成 ZIP。
import * as THREE from 'three';
import { SimplifyModifier } from 'three/addons/modifiers/SimplifyModifier.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { glb, zip } from './exporters.js';

function simplified(root, ratio) {
  const c = root.clone(true);
  const mod = new SimplifyModifier();
  c.traverse((m) => {
    if (!m.isMesh) return;
    let g = m.geometry.clone();
    g.deleteAttribute('uv'); g.deleteAttribute('normal');
    g = mergeVertices(g, 1e-3);
    const n = g.attributes.position.count;
    if (n > 60) {
      try { g = mod.modify(g, Math.floor(n * (1 - ratio))); } catch (e) { /* 簡化失敗就用原本的 */ }
    }
    g.computeVertexNormals();
    m.geometry = g;
    m.userData.shared = false;
  });
  return c;
}

function colliders(root, objects) {
  root.updateMatrixWorld(true);
  const out = [];
  for (const ch of root.children) {
    const b = new THREE.Box3().setFromObject(ch);
    if (b.isEmpty()) continue;
    const c = new THREE.Vector3(), s = new THREE.Vector3();
    b.getCenter(c); b.getSize(s);
    const o = (objects || []).find((x) => x.id === ch.userData.objId) || {};
    out.push({ name: ch.name, recipe: o.recipe || 'import', center: [c.x, c.y, c.z].map((v) => +(v / 1000).toFixed(4)), size: [s.x, s.y, s.z].map((v) => +(v / 1000).toFixed(4)) });
  }
  return out;
}

function godotScene(base, cols) {
  let s = '[gd_scene load_steps=' + (2 + cols.length) + ' format=3]\n\n[ext_resource type="PackedScene" path="res://' + base + '/' + base + '.glb" id="1_model"]\n\n';
  cols.forEach((c, i) => { s += '[sub_resource type="BoxShape3D" id="box_' + i + '"]\nsize = Vector3(' + c.size.join(', ') + ')\n\n'; });
  s += '[node name="' + base + '" type="Node3D"]\n\n[node name="Model" parent="." instance=ExtResource("1_model")]\n\n[node name="Body" type="StaticBody3D" parent="."]\n\n';
  cols.forEach((c, i) => { s += '[node name="Col' + i + '" type="CollisionShape3D" parent="Body"]\ntransform = Transform3D(1, 0, 0, 0, 1, 0, 0, 0, 1, ' + c.center.join(', ') + ')\nshape = SubResource("box_' + i + '")\n\n'; });
  return s;
}

/** 回傳 ZIP（Uint8Array）；lod＝是否產生簡化版（面數很多時會花幾秒） */
export async function gamePack(root, opts) {
  const o = Object.assign({ name: 'model', lod: true, objects: [], thumb: '' }, opts || {});
  const base = (o.name || 'model').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 40) || 'model';
  const files = {};
  files[base + '/' + base + '.glb'] = await glb(root, { name: base });
  let tris = 0;
  root.traverse((m) => { if (m.isMesh) tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; });
  const lods = [];
  if (o.lod && tris > 400 && tris < 400000) {
    for (const [k, r] of [[1, 0.5], [2, 0.2]]) {
      const s = simplified(root, r);
      files[base + '/' + base + '_LOD' + k + '.glb'] = await glb(s, { name: base + '_LOD' + k });
      lods.push(k);
    }
  }
  const cols = colliders(root, o.objects);
  files[base + '/collision.json'] = JSON.stringify({ unit: 'meter', up: 'Y', colliders: cols }, null, 2);
  files[base + '.tscn'] = godotScene(base, cols);
  if (o.thumb && o.thumb.startsWith('data:image/')) {
    const b = atob(o.thumb.split(',')[1]), u = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    files[base + '/preview.jpg'] = u;
  }
  files['讀我.txt'] = [
    '資料助秘參數化建模 遊戲資源包：' + base,
    '',
    '單位：1 = 1 公尺，Y 軸朝上，模型底部在地面（y = 0）。三角形約 ' + Math.round(tris).toLocaleString() + ' 個。',
    '',
    '【Godot 4】把整個資料夾拖進專案的 res:// 根目錄，打開 ' + base + '.tscn（已含 StaticBody3D 碰撞盒）。',
    '【Unity】安裝 glTFast（Package Manager → Add package by name：com.unity.cloud.gltfast），把 .glb 拖進 Assets；碰撞盒尺寸在 collision.json。',
    '【Meta Quest】在 Quest 瀏覽器開啟線上版「參數化建模」→ 匯入 .glb → 按「VR 預覽」；或把 .glb 放進 Unity／Godot 的 Quest（OpenXR）專案。',
    lods.length ? '【LOD】' + lods.map((k) => base + '_LOD' + k + '.glb').join('、') + ' 是遠距離用的簡化版。' : '',
    '',
    '開發：吳玉柱 先生 與 Claude AI Opus 5.5',
  ].join('\r\n');
  return { zip: zip(files), lods, colliders: cols.length, tris: Math.round(tris), base };
}
