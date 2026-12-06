// 材質：霧面塑膠、亮面塑膠、金屬、木頭、玻璃、橡膠、陶瓷、布、石頭、草地、發光…（MeshPhysicalMaterial 分層表現）
// 木紋、石頭、草地用畫布即時產生（不用外部圖檔，線上版、手機版離線也能用）。
import * as THREE from 'three';

export const MATERIALS = {
  plastic: { name: '霧面塑膠（PLA）', rough: 0.62, metal: 0 },
  glossy: { name: '亮面塑膠（PETG）', rough: 0.22, metal: 0, clearcoat: 0.6 },
  metal: { name: '金屬', rough: 0.28, metal: 1 },
  brushed: { name: '霧面金屬', rough: 0.5, metal: 0.9 },
  wood: { name: '木頭', rough: 0.75, metal: 0, tex: 'wood' },
  glass: { name: '玻璃', rough: 0.05, metal: 0, transmission: 0.9, opacity: 0.35 },
  rubber: { name: '橡膠（TPU）', rough: 0.95, metal: 0 },
  ceramic: { name: '陶瓷', rough: 0.3, metal: 0, clearcoat: 1 },
  fabric: { name: '布料', rough: 1, metal: 0, sheen: 1 },
  stone: { name: '石頭', rough: 0.9, metal: 0, tex: 'stone' },
  grass: { name: '草地', rough: 1, metal: 0, tex: 'grass' },
  leaf: { name: '樹葉（平面著色）', rough: 0.85, metal: 0, flat: true },
  emissive: { name: '發光', rough: 0.4, metal: 0, emissive: 1 },
  screen: { name: '螢幕', rough: 0.15, metal: 0, emissive: 0.35, clearcoat: 1 },
};

const TEX = {};
function canvasTex(kind) {
  if (TEX[kind]) return TEX[kind];
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  let seed = kind.length * 99;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (kind === 'wood') {
    g.fillStyle = '#c8c8c8'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 70; i++) {
      const y = rnd() * 256, a = 0.08 + rnd() * 0.18;
      g.strokeStyle = 'rgba(40,30,20,' + a + ')'; g.lineWidth = 1 + rnd() * 3;
      g.beginPath();
      for (let x = 0; x <= 256; x += 8) g.lineTo(x, y + Math.sin(x / 40 + i) * 3);
      g.stroke();
    }
  } else {
    g.fillStyle = kind === 'grass' ? '#bcbcbc' : '#b4b4b4'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const v = Math.floor(120 + rnd() * 135);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + (kind === 'grass' ? 0.5 : 0.35) + ')';
      const s = kind === 'grass' ? 1 + rnd() * 2 : 2 + rnd() * 5;
      if (kind === 'grass') g.fillRect(rnd() * 256, rnd() * 256, 1, s * 2);
      else { g.beginPath(); g.arc(rnd() * 256, rnd() * 256, s, 0, 7); g.fill(); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(kind === 'grass' ? 8 : 2, kind === 'grass' ? 8 : 2);
  return (TEX[kind] = t);
}

const imgTex = {};
/** 使用者上傳的貼圖（data: 網址）→ 材質貼圖（同一張圖共用） */
export function userTexture(tex) {
  if (!tex || !tex.data) return null;
  const k = tex.data.length + ':' + tex.data.slice(-64) + ':' + (tex.repeat || 1);
  if (imgTex[k]) return imgTex[k];
  const t = new THREE.TextureLoader().load(tex.data);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(tex.repeat || 1, tex.repeat || 1);
  return (imgTex[k] = t);
}

/** 建立材質：kind＝MATERIALS 的代號；color＝#RRGGBB；texture＝{data, repeat}（使用者貼圖） */
export function makeMaterial(kind, color, texture, opts) {
  const m = MATERIALS[kind] || MATERIALS.plastic;
  const p = { color: new THREE.Color(color || '#9ca3af'), roughness: m.rough, metalness: m.metal, flatShading: !!(m.flat || (opts && opts.flat)) };
  if (m.clearcoat) { p.clearcoat = m.clearcoat; p.clearcoatRoughness = 0.15; }
  if (m.sheen) { p.sheen = m.sheen; p.sheenColor = new THREE.Color(color || '#ffffff'); }
  if (m.transmission) { p.transmission = m.transmission; p.transparent = true; p.opacity = m.opacity; p.thickness = 2; p.ior = 1.5; }
  if (m.emissive) { p.emissive = new THREE.Color(color || '#ffffff'); p.emissiveIntensity = m.emissive; }
  const ut = userTexture(texture);
  if (ut) p.map = ut;
  else if (m.tex) p.map = canvasTex(m.tex);
  const mat = new THREE.MeshPhysicalMaterial(p);
  mat.userData.kind = kind;
  return mat;
}
