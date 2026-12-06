// 3D 檢視器：場景、燈光、陰影、格線、列印床、軌道控制、選取＋移動旋轉縮放、縮圖、VR 預覽（WebXR）。
// 作品內容（data）：{v:1, objects:[{id, kind:'recipe'|'import', recipe, name, params, parts:{零件:{color, material, tex}}, pos, rot, scale, file?}], textures:{id:{name,data,repeat}}, settings:{}}
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { VRButton } from 'three/addons/webxr/VRButton.js';
import { RECIPES, clampParams } from './recipes.js';
import { makeMaterial } from './mats.js';
import { parseImport } from './importers.js';

export const PRINTERS = {
  A1: { name: 'Bambu Lab A1', x: 256, y: 256, z: 256 },
  A1M: { name: 'Bambu Lab A1 mini', x: 180, y: 180, z: 180 },
  P1S: { name: 'Bambu Lab P1S／P1P', x: 256, y: 256, z: 256 },
  X1C: { name: 'Bambu Lab X1 Carbon', x: 256, y: 256, z: 256 },
  H2D: { name: 'Bambu Lab H2D', x: 350, y: 320, z: 325 },
  MK4: { name: 'Prusa MK4', x: 250, y: 210, z: 220 },
  K1: { name: 'Creality K1', x: 220, y: 220, z: 250 },
};

let uidN = 0;
export const newId = () => 'o' + Date.now().toString(36) + (uidN++).toString(36);

/** 依物件設定產生一個 THREE.Group（零件各自一個 Mesh，userData.part＝零件代號） */
export async function buildObject(obj, textures) {
  const g = new THREE.Group();
  g.userData.objId = obj.id;
  g.name = obj.name || obj.recipe || 'object';
  if (obj.kind === 'import') {
    const imp = await parseImport(obj.file);
    const ov = (obj.parts && obj.parts.model) || {};
    imp.traverse((m) => {
      if (!m.isMesh) return;
      m.userData.part = 'model';
      if (ov.color || ov.material || ov.tex) m.material = makeMaterial(ov.material || 'plastic', ov.color || '#9ca3af', ov.tex && textures ? textures[ov.tex] : null);
      m.castShadow = m.receiveShadow = true;
    });
    g.add(imp);
  } else {
    const R = RECIPES[obj.recipe];
    if (!R) throw new Error('找不到模型：' + obj.recipe);
    const p = clampParams(obj.recipe, obj.params);
    const mats = {};
    const matFor = (part) => {
      if (mats[part]) return mats[part];
      const d = R.parts[part] || ['零件', '#9ca3af', 'plastic'];
      const ov = (obj.parts && obj.parts[part]) || {};
      return (mats[part] = makeMaterial(ov.material || d[2], ov.color || d[1], ov.tex && textures ? textures[ov.tex] : null, { flat: obj.lowpoly }));
    };
    const add = (part, geo, pos, rot) => {
      if (!geo.attributes.uv) { /* 沒有 UV 的幾何（自製殼）仍可上色，只是貼圖不會出現 */ }
      const m = new THREE.Mesh(geo, matFor(part));
      m.userData.part = part;
      if (pos) m.position.set(pos[0], pos[1], pos[2]);
      if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
      return m;
    };
    R.build(p, add);
  }
  applyTransform(g, obj);
  return g;
}

export function applyTransform(g, obj) {
  const p = obj.pos || [0, 0, 0], r = obj.rot || [0, 0, 0], s = obj.scale || 1;
  g.position.set(p[0], p[1], p[2]);
  g.rotation.set(r[0] || 0, r[1] || 0, r[2] || 0);
  if (Array.isArray(s)) g.scale.set(s[0], s[1], s[2]); else g.scale.setScalar(s);
}

/** 依作品內容建好整個場景根節點 */
export async function buildRoot(data) {
  const root = new THREE.Group();
  root.name = 'root';
  for (const o of (data && data.objects) || []) {
    try { root.add(await buildObject(o, data.textures)); } catch (e) { console.warn(e); }
  }
  return root;
}

export class Viewer {
  constructor(el, opts) {
    this.el = el;
    this.opts = Object.assign({ shadows: true }, opts || {});
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: false, alpha: false }));
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.shadowMap.enabled = this.opts.shadows;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.xr.enabled = true;
    el.appendChild(r.domElement);
    const s = (this.scene = new THREE.Scene());
    s.background = new THREE.Color('#1b2230');
    const pm = new THREE.PMREMGenerator(r);
    s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 1e6);
    this.camera.position.set(220, 180, 260);
    this.hemi = new THREE.HemisphereLight('#ffffff', '#445566', 0.6);
    s.add(this.hemi);
    const sun = (this.sun = new THREE.DirectionalLight('#ffffff', 1.6));
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    s.add(sun, sun.target);
    this.world = new THREE.Group();          // VR 時整個縮成公尺
    s.add(this.world);
    this.helpers = new THREE.Group();
    this.world.add(this.helpers);
    this.root = new THREE.Group();
    this.world.add(this.root);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.28 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.helpers.add(this.ground);
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = true;
    this.controls.screenSpacePanning = true;
    this.tc = new TransformControls(this.camera, r.domElement);
    this.tc.setSize(0.9);
    this.tc.addEventListener('dragging-changed', (e) => { this.controls.enabled = !e.value; if (!e.value && this.onTransformEnd) this.onTransformEnd(this.tc.object); });
    this.tc.addEventListener('objectChange', () => { if (this.onTransform) this.onTransform(this.tc.object); });
    s.add(this.tc.getHelper());
    this.mode = 'print';
    this.printer = PRINTERS.A1;
    this.selected = null;
    this.box = new THREE.Box3();
    this.selBox = new THREE.BoxHelper(new THREE.Object3D(), '#fbbf24');
    this.selBox.visible = false;
    this.world.add(this.selBox);
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down = null;
    r.domElement.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    r.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5 || this.tc.dragging) return;
      const rc = r.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
      ray.setFromCamera(ndc, this.camera);
      const hit = ray.intersectObjects(this.root.children, true)[0];
      let o = hit ? hit.object : null;
      while (o && o.parent !== this.root) o = o.parent;
      if (this.onPick) this.onPick(o ? o.userData.objId : null, hit ? hit.object.userData.part : null);
    });
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
    r.setAnimationLoop(() => this.frame());
  }

  resize() {
    const w = Math.max(10, this.el.clientWidth), h = Math.max(10, this.el.clientHeight);
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  frame() {
    if (!this.renderer.xr.isPresenting) this.controls.update();
    if (this.selBox.visible && this.selected) this.selBox.setFromObject(this.selected);
    if (this.spin && !this.renderer.xr.isPresenting) this.root.rotation.y += 0.004;
    this.renderer.render(this.scene, this.camera);
  }

  /** 換整個場景內容；keepView＝不要重新對準鏡頭 */
  setRoot(root, keepView) {
    this.tc.detach();
    this.world.remove(this.root);
    dispose(this.root);
    this.root = root;
    this.world.add(root);
    this.selected = null;
    this.selBox.visible = false;
    this.updateHelpers();
    if (!keepView) this.frameAll();
  }

  replaceObject(id, g) {
    const old = this.root.children.find((c) => c.userData.objId === id);
    const wasSel = this.selected && this.selected === old;
    if (old) { if (this.tc.object === old) this.tc.detach(); this.root.remove(old); dispose(old); }
    this.root.add(g);
    if (wasSel) this.select(id, this.tcMode);
    this.updateHelpers();
  }

  removeObject(id) {
    const old = this.root.children.find((c) => c.userData.objId === id);
    if (!old) return;
    if (this.tc.object === old) this.tc.detach();
    this.root.remove(old);
    dispose(old);
    if (this.selected === old) { this.selected = null; this.selBox.visible = false; }
    this.updateHelpers();
  }

  get(id) { return this.root.children.find((c) => c.userData.objId === id) || null; }

  select(id, mode) {
    const o = id ? this.get(id) : null;
    this.selected = o;
    this.tcMode = mode || this.tcMode || 'translate';
    if (o && mode !== 'none') { this.tc.attach(o); this.tc.setMode(this.tcMode); } else this.tc.detach();
    this.selBox.visible = !!o;
    if (o) this.selBox.setFromObject(o);
  }

  setTool(mode) {
    this.tcMode = mode;
    if (mode === 'none') this.tc.detach();
    else if (this.selected) { this.tc.attach(this.selected); this.tc.setMode(mode); }
  }

  setMode(mode, printer) {
    this.mode = mode;
    if (printer) this.printer = PRINTERS[printer] || PRINTERS.A1;
    this.updateHelpers();
  }

  bounds() {
    this.box.makeEmpty();
    this.root.updateMatrixWorld(true);
    this.root.traverse((m) => { if (m.isMesh) this.box.expandByObject(m); });
    return this.box;
  }

  /** 格線大小跟著場景與用途：3D列印畫出成形空間；遊戲／VR 用公尺格線 */
  updateHelpers() {
    for (const c of [...this.helpers.children]) if (c !== this.ground) { this.helpers.remove(c); dispose(c); }
    const b = this.bounds();
    const size = b.isEmpty() ? 200 : Math.max(b.max.x - b.min.x, b.max.z - b.min.z, b.max.y - b.min.y);
    let gs;
    if (this.mode === 'print') {
      const P = this.printer;
      gs = Math.max(P.x, P.y, size * 1.4);
      const bed = new THREE.Mesh(new THREE.PlaneGeometry(P.x, P.y), new THREE.MeshStandardMaterial({ color: '#2b3443', roughness: 0.9 }));
      bed.rotation.x = -Math.PI / 2; bed.position.y = -0.3; bed.receiveShadow = true;
      this.helpers.add(bed);
      const vol = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(P.x, P.z, P.y)), new THREE.LineBasicMaterial({ color: '#4b84d6', transparent: true, opacity: 0.45 }));
      vol.position.y = P.z / 2;
      this.helpers.add(vol);
      const g = new THREE.GridHelper(Math.max(P.x, P.y), Math.round(Math.max(P.x, P.y) / 10), '#5a6b86', '#3a4558');
      g.position.y = -0.2; g.scale.set(P.x / Math.max(P.x, P.y), 1, P.y / Math.max(P.x, P.y));
      this.helpers.add(g);
    } else {
      const step = size > 20000 ? 5000 : size > 4000 ? 1000 : size > 800 ? 100 : 10;
      gs = Math.ceil((size * 1.6) / step) * step;
      const g = new THREE.GridHelper(gs, Math.max(4, Math.round(gs / step)), '#5a6b86', '#323c4e');
      g.position.y = -0.5;
      this.helpers.add(g);
    }
    this.ground.scale.set(gs * 2, gs * 2, 1);
    const sz = Math.max(gs, size) * 1.2;
    this.sun.position.set(sz * 0.6, sz * 1.2, sz * 0.8);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -sz; sc.right = sc.top = sz; sc.near = 1; sc.far = sz * 4;
    sc.updateProjectionMatrix();
    this.camera.near = Math.max(0.5, size / 2000);
    this.camera.far = sz * 30;
    this.camera.updateProjectionMatrix();
  }

  frameAll(dir) {
    const b = this.bounds();
    const c = new THREE.Vector3(), s = new THREE.Vector3();
    if (b.isEmpty()) { c.set(0, 50, 0); s.set(200, 200, 200); } else { b.getCenter(c); b.getSize(s); }
    const r = Math.max(s.x, s.y, s.z, 10) * 0.5;
    const d = (r / Math.sin((this.camera.fov * Math.PI) / 360)) * 1.15;
    const v = dir ? new THREE.Vector3(...dir).normalize() : new THREE.Vector3(0.75, 0.55, 1).normalize();
    this.camera.position.copy(c).addScaledVector(v, d);
    this.controls.target.copy(c);
    this.controls.update();
  }

  view(name) {
    const D = { front: [0, 0.05, 1], back: [0, 0.05, -1], left: [-1, 0.05, 0], right: [1, 0.05, 0], top: [0, 1, 0.001], iso: [0.75, 0.55, 1] };
    this.frameAll(D[name] || D.iso);
  }

  /** 目前畫面截圖（縮圖）：寬 w、JPEG */
  snapshot(w, h, quality) {
    const W = w || 360, H = h || Math.round(W * 0.75);
    const old = new THREE.Vector2();
    this.renderer.getSize(old);
    const sel = this.selBox.visible, tcv = this.tc.getHelper().visible;
    this.selBox.visible = false; this.tc.getHelper().visible = false;
    const helpersV = this.helpers.visible;
    this.camera.aspect = W / H; this.camera.updateProjectionMatrix();
    this.renderer.setSize(W, H, false);
    this.renderer.render(this.scene, this.camera);
    const url = this.renderer.domElement.toDataURL('image/jpeg', quality || 0.82);
    this.selBox.visible = sel; this.tc.getHelper().visible = tcv; this.helpers.visible = helpersV;
    this.resize();
    return url;
  }

  /** VR：Meta Quest 瀏覽器有 WebXR 時顯示「進入 VR」按鈕；進入後整個場景換算成公尺、放在面前 */
  vrButton(scaleFn) {
    const btn = VRButton.createButton(this.renderer);
    this.renderer.xr.addEventListener('sessionstart', () => {
      const b = this.bounds(), s = new THREE.Vector3(); b.getSize(s);
      const k = scaleFn ? scaleFn(s) : 0.001;
      this.world.scale.setScalar(k);
      const c = new THREE.Vector3(); b.getCenter(c);
      this.world.position.set(-c.x * k, 0, -c.z * k - (s.z * k > 3 ? 0 : 1.2));
      this.tc.getHelper().visible = false;
    });
    this.renderer.xr.addEventListener('sessionend', () => { this.world.scale.setScalar(1); this.world.position.set(0, 0, 0); this.tc.getHelper().visible = true; this.resize(); });
    return btn;
  }

  destroy() {
    this.renderer.setAnimationLoop(null);
    this.ro.disconnect();
    dispose(this.root);
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export function dispose(o) {
  o.traverse((m) => {
    if (m.userData && m.userData.shared) return;          // 匯入模型的幾何有快取共用，不能釋放
    if (m.geometry) m.geometry.dispose();
    if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => x.dispose && x.dispose());
  });
}

/** 離線算縮圖（作品庫第一次顯示範例用）：共用一個小畫布 */
let thumbR = null;
export async function renderThumb(data, mode) {
  if (!thumbR) {
    const div = document.createElement('div');
    div.style.cssText = 'position:fixed;left:-9999px;top:0;width:360px;height:270px';
    document.body.appendChild(div);
    thumbR = new Viewer(div, { shadows: true });
    thumbR.renderer.setAnimationLoop(null);
  }
  const root = await buildRoot(data);
  thumbR.setMode(mode === 'print' ? 'print' : 'game', (data.settings && data.settings.printer) || 'A1');
  thumbR.setRoot(root);
  thumbR.helpers.visible = true;
  return thumbR.snapshot(360, 270, 0.8);
}
