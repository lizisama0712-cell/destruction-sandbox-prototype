// 所有关键参数集中在这里。游戏内按 T 打开调参面板可实时修改，
// 面板里点「保存」会写入浏览器 localStorage，点「复制 JSON」可粘回本文件作为新默认值。

export const DEFAULT_CONFIG = {
  player: {
    walkSpeed: 5.6,          // 基础移动速度 m/s（战地1节奏：偏快）
    sprintSpeed: 8.2,        // 冲刺速度 m/s
    adsSpeed: 3.6,           // 开镜移动速度
    backwardMul: 0.85,       // 后退速度倍率
    firingSpeedMul: 0.92,    // 开火时移动速度倍率（体现机炮重量）
    groundAccel: 55,         // 地面加速度 m/s²
    groundFriction: 42,      // 松开按键后的减速度 m/s²
    airAccel: 10,            // 空中控制加速度
    jumpVelocity: 6.2,
    gravity: 20,
    height: 1.8,
    eyeHeight: 1.62,
    radius: 0.35,
    stepHeight: 0.42,        // 可自动跨上的台阶高度
    mantleHeight: 1.7,       // 攀爬/翻越的最大高度（相对脚底）
    mantleTime: 0.32,        // 攀爬耗时
    mouseSensitivity: 0.0022,
    adsSensitivityMul: 0.65,
    invertY: false,
    sprintRequiresForward: true,
    fireWhileSprinting: true,
  },
  camera: {
    fov: 85,
    adsFov: 62,
    sprintFovAdd: 6,
    fovLerp: 12,
    headBob: 0.045,
    headBobFreq: 1.8,        // 每米相位（越大步频越高）
  },
  dash: {
    distance: 2.0,           // 约两个角色身位（米）
    duration: 0.1,           // 位移耗时（秒），越短越像瞬移
    cooldown: 1.2,           // 独立冷却（秒）
    allowInAir: true,        // 空中允许一次
    exitSpeedMul: 1.0,       // 位移结束后保留的速度（相对当前移动速度）
    fovPunch: 14,
    rollDeg: 4,
  },
  weapon: {
    fireRate: 7.5,           // 每秒发射数
    magazineSize: 30,        // 可拆卸弹匣
    reloadTime: 2.6,         // 空仓换弹（含拉机柄）
    tacticalReloadTime: 2.1, // 战术换弹（膛内还有一发）
    chamberRound: true,      // 战术换弹后弹药 = 弹匣 + 1
    infiniteAmmo: false,
    projectileSpeed: 170,    // m/s，故意偏慢以便看清弹丸飞行
    projectileGravity: 3,
    projectileLife: 3,
    spreadBase: 0.25,        // 度
    spreadMove: 0.6,
    spreadSprint: 1.4,
    spreadAir: 1.5,
    spreadPerShot: 0.13,     // 连射扩散累积
    spreadMax: 2.4,
    spreadRecovery: 5,       // 度/秒
    adsSpreadMul: 0.35,
    recoilPitch: 1.15,       // 每发上跳（度）
    recoilYaw: 0.45,         // 每发水平随机（度）
    recoilRecovery: 8,       // 后坐力回正速度
    recoilKeep: 0.3,         // 不回正、需要玩家自己压枪的比例
    adsRecoilMul: 0.7,
    fireShake: 0.14,
    kickBack: 0.085,         // 枪模后坐位移
    kickRot: 0.09,
  },
  explosion: {
    radius: 2.4,
    damage: 100,
    directHitBonus: 70,
    falloffPow: 1.2,
    impulse: 10,             // 对碎片的冲击
    playerKnockback: 4,      // 对玩家自身的冲击（0 关闭）
    shakeRadius: 25,
    maxShake: 0.9,
  },
  debris: {
    maxDebris: 1000,         // 刚体碎块上限（超出回收最旧的）
    maxParticles: 4000,      // 粒子上限
    smallLife: 4,
    mediumLife: 14,
    largeLife: 45,
    gravity: 18,
  },
  terrain: {
    craterRadius: 1.5,       // 泥土中的弹坑半径（米）
    rockHardness: 0.65,      // 岩石中的弹坑半径倍率（越小越难挖）
    craterJitter: 0.08,      // 弹坑边缘的随机起伏
  },
  graphics: {
    shadows: true,
    pixelRatioMax: 1.5,
  },
  audio: {
    masterVolume: 0.7,
    speedOfSound: 343,       // 声音传播延迟（远处爆炸先看到后听到）
  },
  materials: {
    glass:    { hp: 10 },
    wood:     { hp: 55 },
    concrete: { hp: 120 },
    steel:    { hp: 380 },
    dirt:     { hp: 60 },
    rock:     { hp: 200 },
  },
};

const STORAGE_KEY = 'destruction-proto-config-v2';

function deepClone(o) { return JSON.parse(JSON.stringify(o)); }

function deepMerge(target, src) {
  for (const k of Object.keys(src || {})) {
    if (!(k in target)) continue; // 忽略旧版本残留的键
    if (typeof target[k] === 'object' && target[k] !== null) deepMerge(target[k], src[k]);
    else if (typeof src[k] === typeof target[k]) target[k] = src[k];
  }
  return target;
}

export const CFG = deepClone(DEFAULT_CONFIG);
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved) deepMerge(CFG, JSON.parse(saved));
} catch (e) { console.warn('读取保存的参数失败', e); }

export function saveConfig() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(CFG));
}

export function resetConfig() {
  localStorage.removeItem(STORAGE_KEY);
  deepMerge(CFG, deepClone(DEFAULT_CONFIG)); // 原地覆盖，保持对象引用不变
}
