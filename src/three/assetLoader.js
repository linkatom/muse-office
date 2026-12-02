import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { resolveAssetUrl } from '../utils/assetUrl.js';

const loader = new GLTFLoader();
const glbCache = new Map();
const texCache = new Map();
const texLoader = new THREE.TextureLoader();
let cachedContactShadowTex = null;
let cachedWoodBumpTex = null;
let cachedFabricBumpTex = null;

export function loadCachedTexture(url, { srgb = true, repeatX = 1, repeatY = 1 } = {}) {
  const resolved = resolveAssetUrl(url);
  const key = `${resolved}|${srgb}|${repeatX}|${repeatY}`;
  if (!texCache.has(key)) {
    const t = texLoader.load(resolved);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return texCache.get(key);
}

export function getWoodGrainBumpTexture() {
  if (cachedWoodBumpTex) return cachedWoodBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 180; i++) {
    const y = (i * 1.42) % 256;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.18)';
    ctx.lineWidth = 1 + (i % 3) * 0.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(85, y + Math.sin(i) * 4, 170, y - Math.cos(i) * 4, 256, y);
    ctx.stroke();
  }
  cachedWoodBumpTex = new THREE.CanvasTexture(canvas);
  cachedWoodBumpTex.wrapS = THREE.RepeatWrapping;
  cachedWoodBumpTex.wrapT = THREE.RepeatWrapping;
  cachedWoodBumpTex.repeat.set(2, 2);
  return cachedWoodBumpTex;
}

export function getFabricBumpTexture() {
  if (cachedFabricBumpTex) return cachedFabricBumpTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  for (let y = 0; y < 128; y += 4) {
    for (let x = 0; x < 128; x += 4) {
      if ((x + y) % 8 === 0) ctx.fillRect(x, y, 2, 2);
    }
  }
  cachedFabricBumpTex = new THREE.CanvasTexture(canvas);
  cachedFabricBumpTex.wrapS = THREE.RepeatWrapping;
  cachedFabricBumpTex.wrapT = THREE.RepeatWrapping;
  cachedFabricBumpTex.repeat.set(6, 6);
  return cachedFabricBumpTex;
}

export function createPatternedRugTexture(bgHex = '#fbf3e4', borderHex = '#d99b66', accentHex = '#e07a3f') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle woven cross-hatch fibers
  ctx.strokeStyle = 'rgba(160, 120, 80, 0.08)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 512; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Concentric woven borders
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.arc(256, 256, 226, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.setLineDash([14, 10]);
  ctx.beginPath();
  ctx.arc(256, 256, 204, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function loadGlbRaw(url) {
  const resolved = resolveAssetUrl(url);
  if (!glbCache.has(resolved)) {
    glbCache.set(
      resolved,
      loader.loadAsync(resolved).catch((err) => {
        glbCache.delete(resolved);
        throw err;
      })
    );
  }
  return glbCache.get(resolved);
}

export function getContactShadowTexture() {
  if (cachedContactShadowTex) return cachedContactShadowTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(46, 28, 12, 0.34)');
  grad.addColorStop(0.55, 'rgba(46, 28, 12, 0.14)');
  grad.addColorStop(1, 'rgba(46, 28, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  cachedContactShadowTex = new THREE.CanvasTexture(canvas);
  cachedContactShadowTex.colorSpace = THREE.SRGBColorSpace;
  return cachedContactShadowTex;
}

export function createContactShadowMesh(width = 1.2, depth = 1.0, opacity = 0.72) {
  const mat = new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), mat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.009;
  return plane;
}

export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map && m.map !== cachedContactShadowTex && m.map.userData?.disposable) {
          m.map.dispose();
        }
        m.dispose();
      });
    }
  });
}

/**
 * Clone a cached GLB, center its X/Z footprint at (0,0), snap min.y to 0,
 * uniformly scale to targetHeight, refine PBR roughness/env reflections,
 * and attach embedded animations if present.
 */
export async function loadNormalizedGlb(url, targetHeight = 1.0) {
  const gltf = await loadGlbRaw(url);
  const root = gltf.scene.clone(true);

  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.y, 0.01);
  const scale = targetHeight / maxDim;

  const wrapper = new THREE.Group();
  root.scale.setScalar(scale);
  root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);

  root.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      const hasNormalMap = mats.some((m) => Boolean(m.normalMap));
      if (!hasNormalMap && obj.geometry && !obj.geometry.userData?.smoothed) {
        try {
          obj.geometry = toCreasedNormals(obj.geometry, Math.PI * 0.28);
          obj.geometry.userData = { smoothed: true };
        } catch {
          // keep original geometry
        }
      }
      if (obj.material) {
        const upgradeMat = (m) => {
          const nm = (m.name || '').toLowerCase();
          if (m.map) m.map.anisotropy = 8;
          // Preserve real PBR normal/roughness/metallic maps from Poly Haven & Blender models!
          if (m.normalMap || m.roughnessMap || m.metalnessMap) {
            m.envMapIntensity = 0.85;
            return m.clone();
          }
          const std = new THREE.MeshStandardMaterial({
            name: m.name,
            color: m.color ? m.color.clone() : new THREE.Color('#ffffff'),
            map: m.map || null,
            vertexColors: Boolean(m.vertexColors),
            transparent: Boolean(m.transparent),
            opacity: m.opacity ?? 1,
            side: m.side ?? THREE.FrontSide,
          });
          if (nm.includes('metal') || nm.includes('alu') || nm.includes('brass')) {
            std.roughness = 0.30;
            std.metalness = 0.58;
          } else if (nm.includes('wood') || nm.includes('oak') || nm.includes('walnut')) {
            std.roughness = 0.52;
            std.metalness = 0.04;
            std.bumpMap = getWoodGrainBumpTexture();
            std.bumpScale = 0.005;
          } else if (nm.includes('carpet') || nm.includes('fur') || nm.includes('felt')) {
            std.roughness = 0.84;
            std.metalness = 0.02;
          } else if (nm.includes('lamp')) {
            std.emissive = new THREE.Color('#ffdfa8');
            std.emissiveIntensity = 0.65;
            std.roughness = 0.35;
          } else {
            std.roughness = m.roughness ?? 0.52;
            std.metalness = m.metalness ?? 0.04;
          }
          return std;
        };
        obj.material = Array.isArray(obj.material)
          ? obj.material.map(upgradeMat)
          : upgradeMat(obj.material);
      }
    }
  });

  wrapper.add(root);
  wrapper.userData.animations = gltf.animations || [];
  wrapper.userData.footprint = { x: size.x * scale, z: size.z * scale };
  return wrapper;
}

/**
 * Create distinct high-craft architectural floor material textures per renovation style.
 */
export function createWoodFloorTextures(themeId = 'warm-wood') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = 512;
  bumpCanvas.height = 512;
  const btx = bumpCanvas.getContext('2d');
  btx.fillStyle = '#808080';
  btx.fillRect(0, 0, 512, 512);

  if (themeId === 'cyber-lab' || themeId === 'cozy-night') {
    // Dark Carbon-Titanium Anti-Static Lab Tiles with Neon Cyan Micro-Grid
    ctx.fillStyle = '#182135';
    ctx.fillRect(0, 0, 512, 512);
    const tile = 128;
    for (let y = 0; y < 512; y += tile) {
      for (let x = 0; x < 512; x += tile) {
        ctx.fillStyle = ((x + y) / tile) % 2 === 0 ? '#1b263d' : '#151e30';
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.lineWidth = 2;
        ctx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
        btx.strokeStyle = '#404040';
        btx.lineWidth = 3;
        btx.strokeRect(x + 1, y + 1, tile - 2, tile - 2);
      }
    }
  } else if (themeId === 'bauhaus-gallery') {
    // Boutique Venetian Terrazzo Stone Floor
    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, 512, 512);
    const chipColors = ['#d97757', '#2563eb', '#6b9080', '#d4a373', '#3f3f46', '#e9c46a'];
    for (let i = 0; i < 320; i++) {
      const cx = (i * 73) % 500 + 6;
      const cy = (i * 137) % 500 + 6;
      const rx = 3 + (i % 7) * 1.4;
      const ry = 2 + (i % 5) * 1.2;
      ctx.fillStyle = chipColors[i % chipColors.length];
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, (i * 0.7) % Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(120, 113, 108, 0.18)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 254, 254);
    ctx.strokeRect(257, 257, 254, 254);
  } else if (themeId === 'nature-glasshouse' || themeId === 'matcha-meadow') {
    // Natural Travertine Limestone Slabs with Moss/Bamboo Joints
    const slabs = ['#e6ece0', '#dde6d5', '#d5e0cc'];
    ctx.fillStyle = slabs[0];
    ctx.fillRect(0, 0, 512, 512);
    const sz = 128;
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = slabs[(r + c) % 3];
        ctx.fillRect(c * sz + 2, r * sz + 2, sz - 4, sz - 4);
        ctx.strokeStyle = '#9db892';
        ctx.lineWidth = 3;
        ctx.strokeRect(c * sz + 1, r * sz + 1, sz - 2, sz - 2);
        btx.strokeStyle = '#555555';
        btx.lineWidth = 3;
        btx.strokeRect(c * sz + 1, r * sz + 1, sz - 2, sz - 2);
      }
    }
  } else {
    // Warm Satin Walnut & Oak Hardwood Planks
    const cols = ['#f2dec2', '#ebd2b1', '#e5c9a4', '#cda77a'];
    ctx.fillStyle = cols[0];
    ctx.fillRect(0, 0, 512, 512);
    const plankW = 64;
    const plankH = 128;
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 8; col++) {
        const offset = (col % 2) * (plankH / 2);
        const y = (row * plankH + offset) % 512;
        ctx.fillStyle = cols[(row + col) % 3];
        ctx.fillRect(col * plankW + 1, y + 1, plankW - 2, plankH - 2);
        ctx.strokeStyle = cols[3];
        ctx.lineWidth = 2;
        ctx.strokeRect(col * plankW + 0.5, y + 0.5, plankW - 1, plankH - 1);
        btx.strokeStyle = '#606060';
        btx.lineWidth = 2.5;
        btx.strokeRect(col * plankW + 0.5, y + 0.5, plankW - 1, plankH - 1);
      }
    }
  }

  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4.5, 3.5);
  map.anisotropy = 16;
  map.colorSpace = THREE.SRGBColorSpace;
  map.userData = { disposable: true };

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4.5, 3.5);
  bumpMap.anisotropy = 16;
  bumpMap.userData = { disposable: true };

  return { map, bumpMap };
}

export function createWallHeaderTexture(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fff8ec';
  roundRect(ctx, 4, 4, 632, 88, 20);
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#c48d59';
  ctx.stroke();

  ctx.fillStyle = '#5c3a18';
  ctx.font = 'bold 30px "Noto Sans SC", "Segoe UI Emoji", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 26, 36);

  ctx.fillStyle = '#9a6b3e';
  ctx.font = '600 19px "Noto Sans SC", sans-serif';
  ctx.fillText(subtitle, 28, 69);

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function createWebCardTexture(card, extractedBy = '') {
  const canvas = document.createElement('canvas');
  canvas.width = 360;
  canvas.height = 200;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = extractedBy ? '#fff7ed' : '#ffffff';
  roundRect(ctx, 4, 4, 352, 192, 26);
  ctx.fill();

  ctx.lineWidth = extractedBy ? 8 : 5;
  ctx.strokeStyle = extractedBy ? '#e07a3f' : card.color || '#6366f1';
  ctx.stroke();

  ctx.fillStyle = card.color || '#6366f1';
  roundRect(ctx, 20, 20, 320, 54, 16);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 30px "Noto Sans SC", "Segoe UI Emoji", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${card.emoji || '🌐'} ${card.name}`, 36, 48);

  ctx.fillStyle = '#4a3728';
  ctx.font = '600 21px "Noto Sans SC", sans-serif';
  const desc = (card.desc || card.url || '').slice(0, 18);
  ctx.fillText(desc, 26, 114);

  if (extractedBy) {
    ctx.fillStyle = '#e07a3f';
    roundRect(ctx, 22, 140, 316, 40, 14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "Noto Sans SC", sans-serif';
    ctx.fillText(`⚡ ${extractedBy} 抽用中`, 38, 161);
  } else {
    ctx.fillStyle = '#8d7560';
    ctx.font = '500 18px "Noto Sans SC", sans-serif';
    ctx.fillText('点击卡片直接打开网页 ↗', 26, 158);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function createMonitorScreenTexture(title, subtitle, bg = '#1e293b', badgeColor = '#38bdf8') {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 190;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 320, 190);

  ctx.fillStyle = badgeColor;
  roundRect(ctx, 22, 24, 276, 52, 14);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 26px "Noto Sans SC", sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(title || '').slice(0, 14), 36, 51);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 20px "Noto Sans SC", sans-serif';
  ctx.fillText(String(subtitle || '').slice(0, 18), 24, 120);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, 24, 148, 272, 16, 8);
  ctx.fill();
  ctx.fillStyle = badgeColor;
  roundRect(ctx, 24, 148, 180, 16, 8);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 16;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function createFeatureWallTexture(style = 'warm-wood') {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  if (style === 'bauhaus-gallery') {
    ctx.fillStyle = '#f5f2eb';
    ctx.fillRect(0, 0, 1024, 512);
    ctx.strokeStyle = '#262626';
    ctx.lineWidth = 8;
    for (let x = 64; x < 1024; x += 140) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 512);
      ctx.stroke();
    }
    const blocks = [
      { x: 90, y: 24, w: 96, h: 42, c: '#2563eb' },
      { x: 350, y: 24, w: 120, h: 42, c: '#dc2626' },
      { x: 650, y: 24, w: 96, h: 42, c: '#eab308' },
      { x: 840, y: 24, w: 96, h: 42, c: '#18181b' },
    ];
    blocks.forEach((b) => {
      ctx.fillStyle = b.c;
      ctx.fillRect(b.x, b.y, b.w, b.h);
    });
  } else if (style === 'cyber-lab' || style === 'cozy-night') {
    ctx.fillStyle = '#0e1526';
    ctx.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 24) {
      ctx.fillStyle = '#1e2c48';
      ctx.fillRect(x + 3, 0, 14, 512);
      ctx.fillStyle = '#2c4066';
      ctx.fillRect(x + 3, 0, 4, 512);
    }
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(0, 0, 1024, 10);
  } else if (style === 'nature-glasshouse' || style === 'matcha-meadow') {
    ctx.fillStyle = '#2e442b';
    ctx.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 24) {
      ctx.fillStyle = '#739968';
      ctx.fillRect(x + 3, 0, 14, 512);
      ctx.fillStyle = '#8db382';
      ctx.fillRect(x + 3, 0, 4, 512);
    }
    ctx.fillStyle = '#bbf7d0';
    ctx.fillRect(0, 0, 1024, 8);
  } else {
    // Rich warm walnut slat wall with felt backing shadow
    ctx.fillStyle = '#33261d';
    ctx.fillRect(0, 0, 1024, 512);
    for (let x = 0; x < 1024; x += 24) {
      ctx.fillStyle = '#bd8550';
      ctx.fillRect(x + 3, 0, 14, 512);
      ctx.fillStyle = '#d39d69';
      ctx.fillRect(x + 3, 0, 4, 512);
    }
    ctx.fillStyle = '#ffe1a8';
    ctx.fillRect(0, 0, 1024, 8);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = 8;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function createWainscotTexture(style = 'warm-wood') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');

  const isCyber = style === 'cyber-lab' || style === 'cozy-night';
  const isNature = style === 'nature-glasshouse' || style === 'matcha-meadow';
  const isBauhaus = style === 'bauhaus-gallery';

  ctx.fillStyle = isCyber ? '#141d30' : isNature ? '#5b7c51' : isBauhaus ? '#e5e2da' : '#8f603a';
  ctx.fillRect(0, 0, 512, 128);

  const panelColor = isCyber ? '#1e2b45' : isNature ? '#779d6c' : isBauhaus ? '#f3f1ec' : '#c28b57';
  const rimColor = isCyber ? '#38bdf8' : isBauhaus ? '#262626' : 'rgba(255,255,255,0.22)';

  for (let x = 14; x < 512; x += 124) {
    ctx.fillStyle = panelColor;
    roundRect(ctx, x, 16, 100, 96, 8);
    ctx.fill();
    ctx.strokeStyle = rimColor;
    ctx.lineWidth = isCyber || isBauhaus ? 2.5 : 2;
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function createServerRackFaceTexture(isCyber = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, 256, 512);

  for (let i = 0; i < 8; i++) {
    const y = 26 + i * 58;
    ctx.fillStyle = '#1e293b';
    roundRect(ctx, 20, y, 216, 44, 6);
    ctx.fill();

    ctx.fillStyle = isCyber ? (i % 2 ? '#a855f7' : '#38bdf8') : i % 2 ? '#38bdf8' : '#10b981';
    roundRect(ctx, 34, y + 16, 118, 12, 5);
    ctx.fill();

    ctx.fillStyle = i === 2 ? '#f59e0b' : '#34d399';
    ctx.beginPath();
    ctx.arc(204, y + 22, 8, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.userData = { disposable: true };
  return tex;
}

export function createWallClockGroup() {
  const group = new THREE.Group();
  const bezel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.08, 32),
    new THREE.MeshStandardMaterial({ color: '#b7804c', roughness: 0.55 })
  );
  bezel.rotation.x = Math.PI / 2;
  bezel.castShadow = true;
  group.add(bezel);

  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.4, 32),
    new THREE.MeshStandardMaterial({ color: '#fffcf5', roughness: 0.8 })
  );
  face.position.z = 0.045;
  group.add(face);

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const dot = new THREE.Mesh(
      new THREE.SphereGeometry(i % 3 === 0 ? 0.022 : 0.014, 8, 8),
      new THREE.MeshStandardMaterial({ color: '#5c3a18' })
    );
    dot.position.set(Math.sin(a) * 0.32, Math.cos(a) * 0.32, 0.05);
    group.add(dot);
  }

  const hourPivot = new THREE.Group();
  hourPivot.position.z = 0.055;
  const hourHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.19, 0.015),
    new THREE.MeshStandardMaterial({ color: '#3d2c20' })
  );
  hourHand.position.y = 0.08;
  hourPivot.add(hourHand);

  const minPivot = new THREE.Group();
  minPivot.position.z = 0.062;
  const minHand = new THREE.Mesh(
    new THREE.BoxGeometry(0.022, 0.28, 0.015),
    new THREE.MeshStandardMaterial({ color: '#e07a3f' })
  );
  minHand.position.y = 0.12;
  minPivot.add(minHand);

  const pin = new THREE.Mesh(
    new THREE.SphereGeometry(0.03, 10, 10),
    new THREE.MeshStandardMaterial({ color: '#d97742' })
  );
  pin.position.z = 0.068;

  group.add(hourPivot, minPivot, pin);
  group.userData = { hourPivot, minPivot };
  return group;
}

export function createCorkboardGroup() {
  const group = new THREE.Group();
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(1.75, 1.15, 0.08),
    new THREE.MeshStandardMaterial({ color: '#b7804c', roughness: 0.65 })
  );
  frame.castShadow = true;
  group.add(frame);

  const cork = new THREE.Mesh(
    new THREE.BoxGeometry(1.58, 0.98, 0.09),
    new THREE.MeshStandardMaterial({ color: '#d7a876', roughness: 0.94 })
  );
  group.add(cork);

  const notes = [
    { x: -0.46, y: 0.18, r: -0.08, c: '#fef08a' },
    { x: 0.02, y: 0.2, r: 0.06, c: '#fbcfe8' },
    { x: 0.48, y: 0.14, r: -0.05, c: '#bae6fd' },
    { x: -0.22, y: -0.22, r: 0.05, c: '#bbf7d0' },
    { x: 0.28, y: -0.2, r: -0.09, c: '#fed7aa' },
  ];
  notes.forEach((n) => {
    const note = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.3, 0.02),
      new THREE.MeshStandardMaterial({ color: n.c, roughness: 0.85 })
    );
    note.position.set(n.x, n.y, 0.055);
    note.rotation.z = n.r;
    group.add(note);
  });

  return group;
}

export function createCoffeeMugWithSteam() {
  const group = new THREE.Group();
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.055, 0.12, 16),
    new THREE.MeshStandardMaterial({ color: '#fffcf7', roughness: 0.35 })
  );
  cup.position.y = 0.06;
  cup.castShadow = true;
  group.add(cup);

  const coffee = new THREE.Mesh(
    new THREE.CircleGeometry(0.056, 16),
    new THREE.MeshStandardMaterial({ color: '#4b2e19', roughness: 0.25 })
  );
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = 0.118;
  group.add(coffee);

  const puffs = [];
  for (let i = 0; i < 3; i++) {
    const puff = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 8, 8),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45 })
    );
    puff.position.set(0, 0.18 + i * 0.08, 0);
    puff.userData.phase = i * 2.1;
    group.add(puff);
    puffs.push(puff);
  }
  group.userData.steamPuffs = puffs;
  return group;
}

export function createPlushMusePreset(presetId = 'preset:muse-chief') {
  const group = new THREE.Group();
  const furMat = new THREE.MeshStandardMaterial({ color: '#f0dfca', roughness: 0.92, metalness: 0.0 });
  const faceMat = new THREE.MeshStandardMaterial({ color: '#fae9d3', roughness: 0.85 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: '#141418', roughness: 0.15, metalness: 0.2 });
  const blushMat = new THREE.MeshStandardMaterial({ color: '#f4a4a8', roughness: 0.9 });

  const jacketColor =
    presetId === 'preset:muse-01'
      ? '#4b5563'
      : presetId === 'preset:muse-02'
        ? '#88ab97'
        : '#233c6e';
  const jacketMat = new THREE.MeshStandardMaterial({ color: jacketColor, roughness: 0.85 });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.42, 12, 24), furMat);
  body.position.y = 0.62;
  body.castShadow = true;
  group.add(body);

  [-0.16, 0.16].forEach((fx) => {
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.1, 8, 16), furMat);
    foot.position.set(fx, 0.14, 0.04);
    foot.castShadow = true;
    group.add(foot);
  });

  const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.42, 0.42, 24), jacketMat);
  coat.position.y = 0.5;
  coat.castShadow = true;
  group.add(coat);

  [-0.42, 0.42].forEach((ax, i) => {
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.22, 8, 14), jacketMat);
    arm.position.set(ax, 0.54, 0.04);
    arm.rotation.z = i === 0 ? 0.35 : -0.35;
    arm.castShadow = true;
    group.add(arm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 12), furMat);
    hand.position.set(ax * 1.15, 0.38, 0.06);
    group.add(hand);
  });

  const face = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 18), faceMat);
  face.scale.set(1.0, 0.85, 0.55);
  face.position.set(0, 0.9, 0.25);
  group.add(face);

  [-0.12, 0.12].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 12), eyeMat);
    eye.position.set(ex, 0.93, 0.4);
    group.add(eye);

    const blush = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 12), blushMat);
    blush.scale.set(1.2, 0.7, 0.3);
    blush.position.set(ex * 1.45, 0.85, 0.38);
    group.add(blush);
  });

  if (presetId === 'preset:muse-chief') {
    const tie = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: '#b91c1c', roughness: 0.6 })
    );
    tie.rotation.x = Math.PI;
    tie.position.set(0, 0.56, 0.41);
    group.add(tie);
  } else if (presetId === 'preset:muse-01') {
    const badge = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 10, 10),
      new THREE.MeshStandardMaterial({ color: '#e2e8f0', metalness: 0.6, roughness: 0.2 })
    );
    badge.position.set(0.18, 0.58, 0.39);
    group.add(badge);
  } else if (presetId === 'preset:muse-02') {
    const brush = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8),
      new THREE.MeshStandardMaterial({ color: '#c08457', roughness: 0.7 })
    );
    brush.rotation.z = -0.25;
    brush.position.set(0.18, 0.62, 0.39);
    group.add(brush);
  }

  return group;
}
