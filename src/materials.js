// 材料定义：外观 + 破坏表现。耐久值(hp)在 config.js 的 materials 中可调。
import { CFG } from './config.js';

export const MATERIALS = {
  glass: {
    label: '玻璃 Glass', color: 0xa8dcff, opacity: 0.38, metalness: 0.1, roughness: 0.05,
    debris: { count: 10, size: [0.05, 0.16], shape: 'shard', speed: 9, bounce: 0.3, friction: 0.35, color: 0xd4f0ff },
    dust: { count: 6, color: 0xe8f6ff, size: 0.25 }, sparks: 4, shatterSpread: 0.35,
  },
  wood: {
    label: '木材 Wood', color: 0x9a6b3f, metalness: 0, roughness: 0.85,
    debris: { count: 6, size: [0.05, 0.32], shape: 'splinter', speed: 7, bounce: 0.25, friction: 0.6, color: 0xb07d4b },
    dust: { count: 8, color: 0x9c7a55, size: 0.5 }, sparks: 0,
  },
  concrete: {
    label: '混凝土 Concrete', color: 0xa9a8a2, metalness: 0, roughness: 0.95,
    debris: { count: 6, size: [0.09, 0.24], shape: 'chunk', speed: 6, bounce: 0.15, friction: 0.75, color: 0x9c9b95 },
    dust: { count: 14, color: 0xb6b2aa, size: 0.9 }, sparks: 3,
  },
  steel: {
    label: '钢铁 Steel', color: 0x707a85, metalness: 0.85, roughness: 0.35,
    debris: { count: 3, size: [0.08, 0.22], shape: 'plate', speed: 8, bounce: 0.35, friction: 0.5, color: 0x5d666f },
    dust: { count: 3, color: 0x777777, size: 0.4 }, sparks: 34, deform: true,
  },
  dirt: {
    label: '泥土 Dirt', color: 0x6b4a2e, metalness: 0, roughness: 1,
    debris: { count: 9, size: [0.06, 0.16], shape: 'chunk', speed: 6, bounce: 0.05, friction: 0.92, color: 0x5e4128 },
    dust: { count: 20, color: 0x7a5a3a, size: 1.0 }, sparks: 0,
  },
  rock: {
    label: '岩石 Rock', color: 0x7c7a74, metalness: 0, roughness: 0.9,
    debris: { count: 7, size: [0.08, 0.24], shape: 'chunk', speed: 7, bounce: 0.2, friction: 0.7, color: 0x6f6d67 },
    dust: { count: 10, color: 0x8a8780, size: 0.8 }, sparks: 8,
  },
  // 灰盒静态墙：本阶段不可破坏，只产生弹痕和碎屑喷溅
  static: {
    label: '静态墙', color: 0x8d9096, metalness: 0, roughness: 0.9,
    debris: { count: 3, size: [0.05, 0.12], shape: 'chunk', speed: 5, bounce: 0.15, friction: 0.75, color: 0x8a8c90 },
    dust: { count: 12, color: 0xa9abae, size: 0.9 }, sparks: 4,
  },
  // 地面：本阶段不做地形挖掘，只喷溅泥土
  ground: {
    label: '地面', color: 0x7d7566,
    debris: { count: 5, size: [0.05, 0.13], shape: 'chunk', speed: 6, bounce: 0.05, friction: 0.9, color: 0x5e4a36 },
    dust: { count: 18, color: 0x8a7660, size: 1.1 }, sparks: 0,
  },
};

export function materialHP(type) {
  const m = CFG.materials[type];
  return m ? m.hp : Infinity;
}
