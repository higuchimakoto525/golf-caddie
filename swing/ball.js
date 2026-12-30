'use strict';
// 空気の力の係数は、公表されているツアー平均（球の速さ・打ち出し角・回転・キャリー）に合わせて決めた
// 後ろから撮った動画で、当たった後の白い球を追い、重力と空気の力の式に合う速さ・打ち出し・曲がりを探す
const BALL = { R: .02135, M: .0459, D: .0427, RHO: 1.2 }; BALL.K = .5 * BALL.RHO * Math.PI * BALL.R ** 2 / BALL.M;
function fly(v, th, az, spin, ax, T, dt) { // x=右 y=上 z=前（m）
  let u = [v * Math.cos(th) * Math.sin(az), v * Math.sin(th), v * Math.cos(th) * Math.cos(az)], p = [0, 0, 0]; const O = [], w = spin * 2 * Math.PI / 60, ca = Math.cos(ax), sa = Math.sin(ax), K = BALL.K;
  for (let i = 0, n = Math.floor(T / dt) + 2; i < n; i++) {
    O.push(p); const s = Math.hypot(...u), S = w * BALL.R / s, cd = .1627 + .3377 * S, cl = .3819 * S / (.2339 + S), d = u.map(a => a / s), g = Math.hypot(d[0], d[2]) || 1e-9;
    const r = [-d[2] / g, 0, d[0] / g], L = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
    const a = [0, 1, 2].map(k => -K * cd * s * u[k] + K * cl * s * s * (L[k] * ca + r[k] * sa) - (k === 1 ? 9.8 : 0));
    u = u.map((q, k) => q + a[k] * dt); p = p.map((q, k) => q + u[k] * dt); if (T > 3 && p[1] < 0 && i > 20) { O.push(p); break; }
  }
  return O;
}
// 最小二乗（外れ値に強い）。q=初期値, lo/hi=範囲, sc=刻み
function solve(f, q, lo, hi, sc, iter = 40) {
  const rob = e => { const c = e.map(x => { const a = Math.abs(x); return a <= 2 ? 1 : Math.sqrt(2 / a); }); return c; };
  const cost = e => e.reduce((s, x) => { const a = Math.abs(x); return s + (a <= 2 ? a * a : 4 * a - 4); }, 0), n = q.length;
  let e = f(q), c = cost(e), lam = .01;
  for (let it = 0; it < iter; it++) {
    const w = rob(e), J = q.map((_, k) => { const h = sc[k] * 1e-3, z = q.slice(); z[k] += z[k] + h > hi[k] ? -h : h; const g = f(z), hh = z[k] - q[k]; return g.map((x, i) => (x - e[i]) / hh * w[i]); });
    const A = J.map(a => J.map(b => a.reduce((s, x, i) => s + x * b[i], 0))), G = J.map(a => a.reduce((s, x, i) => s + x * e[i] * w[i], 0)); let ok = false;
    for (let t = 0; t < 9 && !ok; t++) {
      const m = A.map((r, i) => [...r.map((x, j) => i === j ? x * (1 + lam) + 1e-9 : x), -G[i]]);
      for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r; [m[i], m[p]] = [m[p], m[i]]; if (!m[i][i]) m[i][i] = 1e-12; for (let r = 0; r < n; r++) if (r !== i) { const k = m[r][i] / m[i][i]; for (let j = i; j <= n; j++) m[r][j] -= k * m[i][j]; } }
      const z = q.map((x, i) => Math.max(lo[i], Math.min(hi[i], x + m[i][n] / m[i][i]))), g = f(z), k = cost(g);
      if (k < c) { const d = c - k; q = z; e = g; c = k; lam = Math.max(1e-7, lam / 5); ok = true; if (d < c * 1e-5) return { q, e, c }; } else lam *= 5;
    }
    if (!ok) break;
  }
  return { q, e, c };
}
const TOP = { '1Wシム': 80, '1Wゼク': 80, '4U': 70, '5U': 68, '6U': 65, '6I': 62, '7I': 59, '8I': 56, '9I': 53, PW: 50, AW: 48, 52: 48, 56: 46 }; // これより速い球（m/s）は、男子プロの平均も大きく超えるので計算違いとみなす
// 軌跡（i=コマ番号, x, y）と置いた球（x, y, 直径px）から弾道を求める
const SPIN = { '1Wシム': 3, '1Wゼク': 3.3, '4U': 4.3, '5U': 4.7, '6U': 5.2, '6I': 6, '7I': 6.8, '8I': 7.6, '9I': 8.3, PW: 9, AW: 9.5, 52: 9.5, 56: 9.5 }; // 番手ごとの回転の目安（千回転/分）
function trajectory(P, rest, W, H, club) {
  const sp0 = SPIN[club] || 7, F = .78 * Math.max(W, H), I0 = P[0].i;
  const make = (tt, spinFix, free) => q => { // q=[速さ,高さ,左右,当たった時刻,曲がり,回転(千),f,直径,水平線,(1秒あたりのコマ)]
    const [v, th, az, t0, ax] = q, sp = spinFix || q[5] * 1000, f = q[6], z0 = f * BALL.D / q[7], yh = q[8], h = z0 * (rest.y - yh) / f, t = P.map((p, k) => Math.max(0, (free ? (p.i - I0) / q[9] : tt[k]) - t0)), dt = .006, O = fly(v, th, az, sp, ax, t[t.length - 1] + .03, dt), A = [], B = [];
    P.forEach((p, k) => { const a = t[k] / dt, j = Math.min(O.length - 2, Math.floor(a)), X = [0, 1, 2].map(m => O[j][m] + (O[j + 1][m] - O[j][m]) * (a - j)), z = X[2] + z0; A.push((W / 2 + f * (X[0] + (rest.x - W / 2) / f * z0) / z - p.x) * 720 / W); B.push((yh - f * (X[1] - h) / z - p.y) * 720 / W); });
    return [...A, ...B, 3 * (f - F) / (.05 * F), 3 * (q[7] - rest.d) / (.05 * rest.d), 3 * (yh - H / 2) / (.012 * H), 3 * (q[5] - sp0) / 2.5];
  };
  const lo = [10, .02, -.5, -.12, -1.2, .5, .8 * F, .8 * rest.d, .44 * H, 25], hi = [90, 1.1, .5, .02, 1.2, 13, 1.2 * F, 1.2 * rest.d, .56 * H, 300], sc = [10, .1, .05, .01, .2, 2, .05 * F, .05 * rest.d, .01 * H, 50];
  const q0 = r => [45, .35, -.01, -.005, 0, sp0, F, rest.d, H / 2, r];
  // まず時間の縮み方も未知のまま合わせ、球の進み方が元のコマの何枚分かを読む
  let a = null; for (const r of [120, 200]) { const z = solve(make(null, sp0 * 1000, true), q0(r), lo, hi, sc); if (!a || z.c < a.c) a = z; }
  const [v, th, az, t0, ax, , f, dia, yh, rate] = a.q, z0 = f * BALL.D / dia, h = z0 * (rest.y - yh) / f, O = fly(v, th, az, sp0 * 1000, ax, 1, .001), Y = O.map(p => yh - f * (p[1] - h) / (p[2] + z0));
  let k = 0; const T = P.map(p => { while (k < Y.length - 2 && Y[k + 1] > p.y) k++; return k * .001 + (Y[k] - p.y) / ((Y[k] - Y[k + 1]) || 1) * .001; });
  const S = []; for (let j = 1; j < P.length && Math.abs(P[j].y - P[j - 1].y) > 1.8 * W / 720; j++) S.push((T[j] - T[j - 1]) * rate);
  const use = S.slice(1); if (use.length < 12) return null;
  let u = null; for (let x = .3; x < .72; x += .005) { const e = Math.sqrt(use.reduce((s, y) => s + (y - Math.max(1, Math.round(y / x)) * x) ** 2, 0) / use.length) / x; if (!u || e < u.e) u = { x, e }; }
  const reg = use.filter(y => Math.abs(y - 1) < .22).length / use.length, tries = [];
  if (reg > .9) for (const r of [240, 120, 60, 30]) tries.push(P.map(p => (p.i - I0) / r)); // 間引かれていない
  else if (u.e < .24) { const n = S.map(y => Math.max(1, Math.min(6, Math.round(y / u.x)))), m = n.slice(1).reduce((x, y) => x + y, 0) / (n.length - 1), tt = [0]; for (let j = 1; j < P.length; j++) tt.push(tt[j - 1] + (j <= n.length ? n[j - 1] : m * (P[j].i - P[j - 1].i)) / 240); tries.push(tt); }
  else return null;
  let b = null; for (const tt of tries) { const z = solve(make(tt), q0(1), lo, hi, sc); if (!b || z.c < b.c) b = { ...z, tt }; }
  const o = fly(b.q[0], b.q[1], b.q[2], b.q[5] * 1000, b.q[4], 12, .01), E = o[o.length - 1], yd = Math.hypot(E[0], E[2]) / .9144;
  const N = 2 * P.length, rms = Math.sqrt(b.e.slice(0, N).reduce((s, x) => s + x * x, 0) / N * 2);
  if (rms > 5 || yd < 5 || yd > 350) return null; if (b.q[0] > (TOP[club] || 80)) return { why: '球は追えましたが、計算した速さが番手に合わないため、飛距離は出しません。' };
  return { yd, side: E[0] / .9144, v: b.q[0], th: b.q[1] * 180 / Math.PI, n: P.length, rms };
}
// 白さ（RGBの一番小さい値）だけの画像にする
function white(ctx, W, H) { const d = ctx.getImageData(0, 0, W, H).data, o = new Uint8Array(W * H); for (let i = 0, j = 0; j < o.length; i += 4, j++) o[j] = Math.min(d[i], d[i + 1], d[i + 2]); return o; }
function blobs(m, W, x0, y0, x1, y1, th, max) { // しきい値より明るい、つながった点の集まり
  const seen = new Uint8Array(m.length), R = [];
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const s = y * W + x; if (seen[s] || m[s] < th) continue; const q = [s]; seen[s] = 1; let n = 0, w = 0, a = 0, b = 0, l = x, r = x, t = y, d = y, pk = 0;
    while (q.length) { const c = q.pop(), cx = c % W, cy = (c - cx) / W, v = m[c]; n++; w += v; a += v * cx; b += v * cy; if (v > pk) pk = v; if (cx < l) l = cx; if (cx > r) r = cx; if (cy < t) t = cy; if (cy > d) d = cy;
      for (const e of [c - 1, c + 1, c - W, c + W, c - W - 1, c - W + 1, c + W - 1, c + W + 1]) { const ex = e % W; if (e < 0 || e >= m.length || seen[e] || Math.abs(ex - cx) > 1 || m[e] < th) continue; seen[e] = 1; q.push(e); } }
    if (n <= max) R.push({ x: a / w, y: b / w, n, pk, w: r - l + 1, h: d - t + 1 }); }
  return R;
}
// G=白さの画像の列（コマ番号順）。foot=両足首の中間、leg=脚の長さ
function track(G, W, H, foot, leg) {
  const k = W / 720, N = G.length, D = i => { const o = new Uint8Array(W * H), a = G[i], b = G[Math.max(0, i - 3)], c = G[Math.min(N - 1, i + 3)]; for (let j = 0; j < o.length; j++) { const v = a[j] - Math.max(b[j], c[j]); o[j] = v > 0 ? v : 0; } return o; };
  // 置いてあった球：最初はあって、最後に無くなった白い丸
  const A = G[0], Z = G[N - 1], m = new Uint8Array(W * H); for (let j = 0; j < m.length; j++) { const v = Math.min(A[j], G[2][j]) - Z[j]; m[j] = v > 0 ? v : 0; }
  const RR = blobs(m, W, Math.max(1, Math.round(foot[0] - leg * .3)), Math.max(1, Math.round(foot[1] - leg * .35)), Math.min(W - 1, Math.round(foot[0] + leg * 1.6)), Math.min(H - 1, Math.round(foot[1] + leg * .4)), 60, 900 * k * k).filter(b => b.n >= 40 * k * k && b.w / b.h < 1.9 && b.h / b.w < 1.9 && b.n / (b.w * b.h) > .55);
  const C = G.map((_, i) => blobs(D(i), W, 1, Math.round(H * .05), W - 1, H - 1, 26, 1600 * k * k).filter(b => b.pk >= 45 && b.n >= 3)); let best = null;
  for (const r of RR) for (let s = 1; s < N - 15; s++) for (const c of C[s]) {
    const dx = c.x - r.x, dy = c.y - r.y; if (dy > -12 * k || dy < -130 * k || Math.abs(dx) > -dy * 1.2) continue;
    const P = [{ i: s, x: c.x, y: c.y }]; let vx = dx * .8, vy = dy * .8, miss = 0;
    for (let i = s + 1; i < N && miss < 4; i++) { const l = P[P.length - 1], g = miss + 1, sp = Math.hypot(vx, vy); let q = null;
      for (const b of C[i]) { const ex = b.x - l.x, ey = b.y - l.y, al = (ex * vx + ey * vy) / (sp || 1), pe = Math.abs(ex * vy - ey * vx) / (sp || 1); if (al < .25 * sp - 2 * k || al > 2.4 * sp * g + 2.5 * k || pe > .3 * sp * g + 2.2 * k) continue; const e = Math.abs(al - sp * g * .93) / (sp + 3 * k) + pe / (.2 * sp + 2 * k) - b.pk / 200; if (!q || e < q.e) q = { e, b }; }
      if (!q) { miss++; continue; }
      const nx = (q.b.x - l.x) / g, ny = (q.b.y - l.y) / g; vx = vx * .5 + nx * .45; vy = vy * .5 + ny * .45; miss = 0; P.push({ i, x: q.b.x, y: q.b.y }); }
    if (!best || P.length > best.P.length) best = { P, r };
  }
  if (!best || best.P.length < 25) return null;
  // 球の直径：中心の明るさの半分を境目にして測る（端末ごとの明るさの違いで大きさが変わらないように）
  const cx = Math.round(best.r.x), cy = Math.round(best.r.y), q = Math.round(13 * k), o = []; for (let y = -q; y <= q; y++) for (let x = -q; x <= q; x++) { const j = (cy + y) * W + cx + x; if (j >= 0 && j < A.length) o.push([Math.hypot(x, y), Math.min(A[j], G[2][j]) - Z[j]]); }
  const c = o.filter(p => p[0] <= 2.5 * k).map(p => p[1]).sort((a, b) => a - b), half = c[c.length >> 1] / 2, d = .95 * Math.sqrt(4 / Math.PI * o.filter(p => p[1] >= half).length), body = leg / 20.9; // body=脚の長さから見た直径（5球の実測）
  return { P: best.P, rest: { x: best.r.x, y: best.r.y, d: Math.abs(d / body - 1) > .15 ? body : d } };
}
// 手持ちの揺れ。体の外の動かない模様を最初のコマと比べ、各コマのずれ（px）を返す
function shake(G, W, H, foot, leg) {
  const r = Math.round(16 * W / 720), S = 4, A = G[0], C = [], x0 = foot[0] - leg * .75, x1 = foot[0] + leg * .7;
  for (let y = Math.round(H * .13); y < H * .67; y += r) for (let x = r + 24; x < W - r - 24; x += r) { if (x > x0 && x < x1) continue; let a = 0, b = 0;
    for (let v = -r; v < r; v += 2) for (let u = -r; u < r; u += 2) { const k = (y + v) * W + x + u; a += Math.min(40, Math.abs(A[k + 1] - A[k - 1])); b += Math.min(40, Math.abs(A[k + W] - A[k - W])); } C.push({ x, y, q: Math.min(a, b) }); }
  C.sort((p, q) => q.q - p.q); const T = []; for (const c of C) { if (T.length >= 24 || c.q < 250) break; if (T.every(t => Math.abs(t.x - c.x) + Math.abs(t.y - c.y) > 2 * r)) T.push(c); }
  if (T.length < 5) return null; const O = [[0, 0]]; let X = 0, Y = 0; const med = a => a.sort((p, q) => p - q)[a.length >> 1];
  for (let i = 1; i < G.length; i++) { const B = G[i], cx = Math.round(X), cy = Math.round(Y), D = [];
    for (const t of T) { const e = []; let m = Infinity, mu = 0, mv = 0; for (let v = -S; v <= S; v++) for (let u = -S; u <= S; u++) { let s = 0; const yy = t.y + cy + v, xx = t.x + cx + u; if (yy - r < 0 || yy + r >= H || xx - r < 0 || xx + r >= W) s = 1e9; else for (let q = -r; q < r; q += 2) { let k = (t.y + q) * W + t.x - r, j = (yy + q) * W + xx - r; for (let p = -r; p < r; p += 2, k += 2, j += 2) { const d = A[k] - B[j]; s += d < 0 ? -d : d; } } e.push(s); if (s < m) { m = s; mu = u; mv = v; } }
      const at = (u, v) => e[(v + S) * (2 * S + 1) + u + S], sub = (a, b, c) => a + c - 2 * b > 0 ? (a - c) / (2 * (a + c - 2 * b)) : 0; if (Math.abs(mu) < S && Math.abs(mv) < S) D.push([cx + mu + sub(at(mu - 1, mv), m, at(mu + 1, mv)), cy + mv + sub(at(mu, mv - 1), m, at(mu, mv + 1))]); }
    if (D.length >= 5) { X = med(D.map(d => d[0])); Y = med(D.map(d => d[1])); } O.push([X, Y]); }
  return O;
}
