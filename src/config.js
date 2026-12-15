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
    // —— 第三阶段：对人物的伤害 ——
    damage: 70,              // 直接命中的伤害（另有爆炸溅射）
    penetration: 6,          // 穿甲等级（高于任何插板）
    armorDamage: 1.1,        // 对护甲耐久的伤害倍率
    impactFx: 1.0,           // 命中火光/爆炸效果倍率（全游戏最大）
    adsTime: 0.26,           // 开镜耗时（秒）
    moveMul: 1.0,            // 移动速度倍率
    drawTime: 0.55,          // 切出耗时
  },
  // 常规枪械（场景破坏火力已强化，但总威力与命中火光仍严格小于 HC-30 机炮的一半）。按 T 可调。
  guns: {
    ak: {
      fireRate: 10, magazineSize: 30, reloadTime: 2.5, tacticalReloadTime: 2.0, chamberRound: true,
      damage: 40, penetration: 4, armorDamage: 1.0, headMul: 2.2, limbMul: 0.6,
      brickDamage: 48, brickSplash: 0.5, craterRadius: 0.65, impactFx: 0.42,
      projectileSpeed: 420, projectileGravity: 4, projectileLife: 1.5,
      spreadBase: 0.15, spreadMove: 0.9, spreadSprint: 2.2, spreadAir: 2.4, spreadPerShot: 0.12, spreadMax: 2.6, spreadRecovery: 6, adsSpreadMul: 0.25,
      recoilPitch: 0.8, recoilYaw: 0.42, recoilKeep: 0.35, adsRecoilMul: 0.75,
      fireShake: 0.06, kickBack: 0.05, kickRot: 0.05,
      adsFov: 64, adsTime: 0.24, moveMul: 1.03, drawTime: 0.45, loudness: 0.85,
    },
    ar: {
      fireRate: 13, magazineSize: 30, reloadTime: 2.3, tacticalReloadTime: 1.85, chamberRound: true,
      damage: 32, penetration: 3, armorDamage: 1.0, headMul: 2.2, limbMul: 0.65,
      brickDamage: 38, brickSplash: 0.44, craterRadius: 0.55, impactFx: 0.36,
      projectileSpeed: 460, projectileGravity: 4, projectileLife: 1.5,
      spreadBase: 0.12, spreadMove: 0.75, spreadSprint: 2.0, spreadAir: 2.2, spreadPerShot: 0.09, spreadMax: 2.2, spreadRecovery: 7, adsSpreadMul: 0.22,
      recoilPitch: 0.55, recoilYaw: 0.3, recoilKeep: 0.3, adsRecoilMul: 0.72,
      fireShake: 0.045, kickBack: 0.04, kickRot: 0.04,
      adsFov: 64, adsTime: 0.22, moveMul: 1.04, drawTime: 0.42, loudness: 0.8,
    },
    smg: {
      fireRate: 14, magazineSize: 30, reloadTime: 2.2, tacticalReloadTime: 1.7, chamberRound: true,
      damage: 24, penetration: 2, armorDamage: 0.6, headMul: 1.9, limbMul: 0.7,
      brickDamage: 24, brickSplash: 0.32, craterRadius: 0.42, impactFx: 0.26,
      projectileSpeed: 330, projectileGravity: 5, projectileLife: 1.2,
      spreadBase: 0.3, spreadMove: 0.5, spreadSprint: 1.2, spreadAir: 1.4, spreadPerShot: 0.08, spreadMax: 2.4, spreadRecovery: 8, adsSpreadMul: 0.4,
      recoilPitch: 0.42, recoilYaw: 0.32, recoilKeep: 0.25, adsRecoilMul: 0.8,
      fireShake: 0.03, kickBack: 0.03, kickRot: 0.03,
      adsFov: 66, adsTime: 0.17, moveMul: 1.08, drawTime: 0.35, loudness: 0.65,
    },
    pistol: {
      fireRate: 6.5, magazineSize: 17, reloadTime: 1.7, tacticalReloadTime: 1.35, chamberRound: true,
      damage: 30, penetration: 2, armorDamage: 0.55, headMul: 2.0, limbMul: 0.7,
      brickDamage: 28, brickSplash: 0.34, craterRadius: 0.42, impactFx: 0.24,
      projectileSpeed: 300, projectileGravity: 5, projectileLife: 1.2,
      spreadBase: 0.35, spreadMove: 0.6, spreadSprint: 1.3, spreadAir: 1.6, spreadPerShot: 0.35, spreadMax: 2.2, spreadRecovery: 9, adsSpreadMul: 0.45,
      recoilPitch: 1.3, recoilYaw: 0.35, recoilKeep: 0.1, adsRecoilMul: 0.8,
      fireShake: 0.04, kickBack: 0.035, kickRot: 0.09,
      adsFov: 70, adsTime: 0.14, moveMul: 1.1, drawTime: 0.3, loudness: 0.6,
    },
  },
  // 人形靶：三套独立数值 —— 生命值（击杀判定）、身体结构耐久（肢体断裂/彻底破坏）、插板耐久
  targets: {
    health: 100,             // 生命值：归零记一次击杀（靶子不倒，可以继续破坏）
    bodyDurability: 540,     // 身体累计结构伤害达到此值 → 彻底破坏（HC-30 无甲 4 发 / 有甲 5 发，低威力武器约一个弹匣）
    partHp: { head: 110, chest: 170, abdomen: 150, pelvis: 150, armUpper: 80, armLower: 65, legUpper: 100, legLower: 90 },
    chestMul: 1.0,           // 生命伤害的部位倍率（头部/四肢倍率由武器决定）
    stomachMul: 0.9,
    blockedDamage: 0.2,      // 未击穿插板时仍造成的钝伤比例
    penOverMul: 0.9,         // 穿甲等级高于插板等级时的伤害保留
    penEqualMul: 0.7,        // 穿甲等级等于插板等级时的伤害保留
    armorStructMul: 0.35,    // 插板挡住时，身体结构受到的伤害比例
    worndown: 0.3,           // 插板耐久低于该比例时视为低一级
    plateDurability: { lv3: 110, lv4: 130, lv5: 150 },  // 主插板（前胸/后背）
    smallPlateMul: 0.55,     // 侧板、肩板、裆部小插板的耐久倍率
    helmetDurability: { lv2: 70, lv3: 90, lv4: 110 },
    explosionDamage: 110,    // 机炮爆炸对生命值的中心伤害
    explosionStruct: 65,     // 机炮爆炸对身体结构的中心伤害
    explosionPlate: 0.3,     // 爆炸对插板耐久的伤害比例
    explosionRadius: 3.0, explosionPartRadius: 0.55, explosionPartMul: 0.7,
    detachedLife: 30,        // 脱落肢体在场景中保留的时间（秒）
    respawnTime: 6,          // 彻底破坏后自动复活（秒）；也可以对准后按 0 立即复活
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

const STORAGE_KEY = 'destruction-proto-config-v5';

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
