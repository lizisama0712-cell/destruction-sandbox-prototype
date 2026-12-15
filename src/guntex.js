// 程序化 PBR 枪械与战术装备表面纹理工厂（零外部图片依赖，模拟战地 3/4 级金属烤漆、实木、胶木、防滑纹与迷彩质感）
import * as THREE from 'three';

function hash(x, y, s = 0) {
  const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
  return v - Math.floor(v);
}

function makeTex(size, draw, { srgb = false, repeat = [2, 2] } = {}) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let _cache = null;

export function gunTextures() {
  if (_cache) return _cache;

  // 1) 金属喷砂 + 细拉丝划痕（用于枪身金属的 bumpMap 与 roughnessMap）
  const metalBump = makeTex(256, (g, S) => {
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const streak = (hash(0, y, 3) - 0.5) * 20;
      for (let x = 0; x < S; x++) {
        const grain = (hash(x, y, 1) - 0.5) * 34 + (hash(x >> 1, y >> 1, 2) - 0.5) * 18;
        const v = Math.max(0, Math.min(255, Math.round(128 + grain + streak)));
        const idx = (y * S + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    // 叠加几条轻微金属磨损细划痕
    g.strokeStyle = 'rgba(215,215,215,0.22)';
    for (let i = 0; i < 28; i++) {
      const x = hash(i, 1, 9) * S, y = hash(i, 2, 9) * S;
      const len = 14 + hash(i, 3, 9) * 45;
      const ang = (hash(i, 4, 9) - 0.5) * 0.35;
      g.lineWidth = 0.7 + hash(i, 5, 9) * 1.1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      g.stroke();
    }
  }, { repeat: [6, 6] });

  // 金属漫反射微斑驳（轻微油渍与边角磨损明暗，叠乘在材质基础色上）
  const metalColor = makeTex(256, (g, S) => {
    g.fillStyle = '#dcdcdc';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 260; i++) {
      const x = hash(i, 1, 11) * S, y = hash(i, 2, 11) * S;
      const r = 6 + hash(i, 3, 11) * 26;
      const dark = hash(i, 4, 11) > 0.45;
      g.fillStyle = dark ? 'rgba(175,180,188,0.09)' : 'rgba(250,252,255,0.08)';
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(255,255,255,0.14)';
    for (let i = 0; i < 36; i++) {
      const x = hash(i, 1, 12) * S, y = hash(i, 2, 12) * S;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + 12 + hash(i, 3, 12) * 32, y + (hash(i, 4, 12) - 0.5) * 6);
      g.stroke();
    }
  }, { srgb: true, repeat: [6, 6] });

  // 2) 金属粗糙度变化贴图（磨亮区域更低 roughness，油污/喷砂区域更高）
  const metalRough = makeTex(256, (g, S) => {
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 200; i++) {
      const x = hash(i, 1, 21) * S, y = hash(i, 2, 21) * S;
      const r = 8 + hash(i, 3, 21) * 30;
      const v = Math.round(110 + hash(i, 4, 21) * 90);
      g.fillStyle = `rgba(${v},${v},${v},0.16)`;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
  }, { repeat: [6, 6] });

  // 3) 聚合物喷塑磨砂凹凸贴图（尼龙玻纤颗粒感）
  const polyBump = makeTex(128, (g, S) => {
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let i = 0; i < S * S; i++) {
      const x = i % S, y = (i / S) | 0;
      const v = Math.round(110 + hash(x, y, 31) * 48 + hash(x >> 1, y >> 1, 32) * 20);
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = Math.min(255, v);
      d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [10, 10] });

  // 4) 菱形防滑滚花纹（握把、消音器防滑段、橡胶托垫）
  const knurlBump = makeTex(128, (g, S) => {
    g.fillStyle = '#505050';
    g.fillRect(0, 0, S, S);
    const step = 8;
    for (let y = 0; y < S; y += step) {
      for (let x = 0; x < S; x += step) {
        g.fillStyle = '#dcdcdc';
        g.beginPath();
        g.moveTo(x + step / 2, y + 1);
        g.lineTo(x + step - 1, y + step / 2);
        g.lineTo(x + step / 2, y + step - 1);
        g.lineTo(x + 1, y + step / 2);
        g.closePath();
        g.fill();
      }
    }
  }, { repeat: [22, 22] });

  // 5) AKM 层压实木贴图（温润红棕木纹 + 细腻清漆凹凸）
  const woodColor = makeTex(256, (g, S) => {
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const warp = Math.sin(x * 0.025) * 3.2 + Math.sin(x * 0.06 + y * 0.02) * 1.4;
        const ring = Math.sin((y + warp) * 0.16) * 0.5 + 0.5;
        const fiber = Math.sin(x * 0.18 + hash(x >> 2, y, 40) * 1.5) * 0.06;
        const fine = hash(x, y >> 1, 41) * 0.08;
        const k = 0.72 + ring * 0.2 + fiber + fine;
        const idx = (y * S + x) * 4;
        d[idx] = Math.min(255, Math.round(148 * k));
        d[idx + 1] = Math.min(255, Math.round(78 * k));
        d[idx + 2] = Math.min(255, Math.round(38 * k));
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { srgb: true, repeat: [3.5, 3.5] });

  const woodBump = makeTex(256, (g, S) => {
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const warp = Math.sin(x * 0.025) * 3.2 + Math.sin(x * 0.06 + y * 0.02) * 1.4;
        const ring = Math.sin((y + warp) * 0.16) * 0.5 + 0.5;
        const pore = hash(x, y, 42) > 0.94 ? -32 : 0;
        const v = Math.max(0, Math.min(255, Math.round(115 + ring * 40 + pore)));
        const idx = (y * S + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = v;
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { repeat: [3.5, 3.5] });

  // 6) 苏系 AK 胶木（Bakelite）弹匣斑驳大理石纤维纹
  const bakeliteColor = makeTex(256, (g, S) => {
    const img = g.createImageData(S, S);
    const d = img.data;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const swirl = Math.sin(x * 0.06 + Math.sin(y * 0.05) * 3.0) * 0.5 + 0.5;
        const fleck = hash(x >> 1, y >> 2, 51) * 0.25;
        const k = 0.68 + swirl * 0.26 + fleck;
        const idx = (y * S + x) * 4;
        d[idx] = Math.min(255, Math.round(168 * k));
        d[idx + 1] = Math.min(255, Math.round(72 * k));
        d[idx + 2] = Math.min(255, Math.round(32 * k));
        d[idx + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
  }, { srgb: true, repeat: [5, 6] });

  // 7) 战术迷彩作战服袖口贴图（类似 BF3/BF4 美军/多地形迷彩）
  const camoColor = makeTex(256, (g, S) => {
    g.fillStyle = '#5c614c';
    g.fillRect(0, 0, S, S);
    const palette = ['#444b36', '#726b51', '#3b3c30', '#847e63', '#4e553e'];
    for (let i = 0; i < 65; i++) {
      g.fillStyle = palette[i % palette.length];
      const cx = hash(i, 1, 61) * S, cy = hash(i, 2, 61) * S;
      const rx = 14 + hash(i, 3, 61) * 34, ry = 8 + hash(i, 4, 61) * 20;
      const ang = hash(i, 5, 61) * Math.PI;
      g.save();
      g.translate(cx, cy);
      g.rotate(ang);
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // 织物斜纹微明暗
    g.strokeStyle = 'rgba(0,0,0,0.08)';
    g.lineWidth = 1;
    for (let i = -S; i < S * 2; i += 4) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i + S, S);
      g.stroke();
    }
  }, { srgb: true, repeat: [5, 5] });

  // 8) 织物布料斜纹凹凸（手套与袖口共用）
  const fabricBump = makeTex(128, (g, S) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, S, S);
    g.strokeStyle = '#b4b4b4';
    g.lineWidth = 1;
    for (let i = 0; i < S; i += 3) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
    }
  }, { repeat: [16, 16] });

  _cache = { metalBump, metalColor, metalRough, polyBump, knurlBump, woodColor, woodBump, bakeliteColor, camoColor, fabricBump };
  return _cache;
}
