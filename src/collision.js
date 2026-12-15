// 碰撞基础：轴对齐包围盒(AABB)、空间网格、射线检测。
// 碰撞体格式：{ min:[x,y,z], max:[x,y,z], kind:'static'|'brick', mat, brick? }

export class SpatialGrid {
  constructor(cell = 2) {
    this.cell = cell;
    this.map = new Map();
    this.stamp = 0;
  }
  _key(ix, iy, iz) { return ((ix + 512) * 1024 + (iy + 512)) * 1024 + (iz + 512); }
  _range(minX, minY, minZ, maxX, maxY, maxZ, fn) {
    const c = this.cell;
    const x0 = Math.floor(minX / c), x1 = Math.floor(maxX / c);
    const y0 = Math.floor(minY / c), y1 = Math.floor(maxY / c);
    const z0 = Math.floor(minZ / c), z1 = Math.floor(maxZ / c);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) fn(this._key(x, y, z));
  }
  insert(col) {
    col._cells = [];
    this._range(col.min[0], col.min[1], col.min[2], col.max[0], col.max[1], col.max[2], (k) => {
      let b = this.map.get(k);
      if (!b) { b = []; this.map.set(k, b); }
      b.push(col);
      col._cells.push(k);
    });
  }
  remove(col) {
    if (!col._cells) return;
    for (const k of col._cells) {
      const b = this.map.get(k);
      if (!b) continue;
      const i = b.indexOf(col);
      if (i >= 0) { b[i] = b[b.length - 1]; b.pop(); }
    }
    col._cells = null;
  }
  query(minX, minY, minZ, maxX, maxY, maxZ, out = []) {
    out.length = 0;
    const s = ++this.stamp;
    this._range(minX, minY, minZ, maxX, maxY, maxZ, (k) => {
      const b = this.map.get(k);
      if (!b) return;
      for (const c of b) if (c._stamp !== s) { c._stamp = s; out.push(c); }
    });
    return out;
  }
}

// 射线与 AABB 相交（slab 法）。返回命中距离 t，未命中返回 -1；outN 写入表面法线。
export function rayAABB(o, d, maxT, c, outN) {
  let tmin = 0, tmax = maxT, axis = -1, sign = 0;
  for (let a = 0; a < 3; a++) {
    const oa = o[a], da = d[a], mn = c.min[a], mx = c.max[a];
    if (Math.abs(da) < 1e-9) {
      if (oa < mn || oa > mx) return -1;
      continue;
    }
    const inv = 1 / da;
    let t1 = (mn - oa) * inv, t2 = (mx - oa) * inv, s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = a; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return -1;
  }
  if (outN) {
    outN[0] = outN[1] = outN[2] = 0;
    if (axis >= 0) outN[axis] = sign;
    else { // 起点在盒内：取与射线相反方向
      let best = 0;
      for (let a = 1; a < 3; a++) if (Math.abs(d[a]) > Math.abs(d[best])) best = a;
      outN[best] = d[best] > 0 ? -1 : 1;
    }
  }
  return tmin;
}

// 点到 AABB 的最近距离
export function distPointAABB(p, c) {
  let s = 0;
  for (let a = 0; a < 3; a++) {
    const v = p[a];
    if (v < c.min[a]) s += (c.min[a] - v) ** 2;
    else if (v > c.max[a]) s += (v - c.max[a]) ** 2;
  }
  return Math.sqrt(s);
}
