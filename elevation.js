'use strict';
// 高低差。国土地理院の標高タイル（1mメッシュ）を、この端末が地理院のサーバーから直接読み込み、約8m四方の平均にして端末の中だけに保存する。
// このファイルや公開ページに標高データは含めない。
const DEM_KEY = 'golf-caddie-dem1:' + COURSE.name, DEM_Z = 17, CELL = 8, PER = 256 / CELL;
let DEM = null, demMsg = '';
const merc = p => { const M = 2 ** DEM_Z; return [(p[1] + 180) / 360 * M, (1 - Math.asinh(Math.tan(p[0] * Math.PI / 180)) / Math.PI) / 2 * M]; };
// コースの線とグリーンの周り（約15m余分）が入るタイル
function demTiles() {
  const s = new Set();
  for (const h of COURSE.holes) for (const P of [h.line, h.green]) for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[i + 1] || a;
    for (let t = 0; t <= 1; t += .05) { const [x, y] = merc([COURSE.base[0] + (a[0] + t * (b[0] - a[0])) / 1e6, COURSE.base[1] + (a[1] + t * (b[1] - a[1])) / 1e6]);
      for (const u of [-.06, .06]) for (const v of [-.06, .06]) s.add(Math.floor(x + u) + '/' + Math.floor(y + v)); }
  }
  return [...s].map(k => k.split('/').map(Number));
}
// PNGの色の値をそのまま読む（画面に描いてから読むと、値が変わる端末があるため）
async function readPng(buf) {
  const d = new Uint8Array(buf), v = new DataView(buf); let i = 8, w, h, type, pal; const parts = [];
  while (i < d.length) { const n = v.getUint32(i), t = String.fromCharCode(...d.subarray(i + 4, i + 8)), b = i + 8;
    if (t === 'IHDR') { w = v.getUint32(b); h = v.getUint32(b + 4); type = d[b + 9]; if (d[b + 8] !== 8 || d[b + 12]) throw Error('png'); }
    if (t === 'PLTE') pal = d.subarray(b, b + n);
    if (t === 'IDAT') parts.push(d.subarray(b, b + n));
    i = b + n + 4; }
  const c = { 2: 3, 3: 1, 6: 4 }[type]; if (!c) throw Error('png');
  const raw = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const W = w * c, out = new Uint8Array(W * h);
  for (let y = 0; y < h; y++) { const f = raw[y * (W + 1)];
    for (let x = 0; x < W; x++) { const o = y * W + x, A = x >= c ? out[o - c] : 0, B = y ? out[o - W] : 0, C = x >= c && y ? out[o - W - c] : 0; let p = 0;
      if (f === 1) p = A; else if (f === 2) p = B; else if (f === 3) p = (A + B) >> 1; else if (f === 4) { const q = A + B - C, a = Math.abs(q - A), b = Math.abs(q - B), e = Math.abs(q - C); p = a <= b && a <= e ? A : b <= e ? B : C; }
      out[o] = raw[y * (W + 1) + 1 + x] + p; } }
  return { w, h, at: k => { const o = k * c; return type === 3 ? [pal[out[o] * 3], pal[out[o] * 3 + 1], pal[out[o] * 3 + 2]] : [out[o], out[o + 1], out[o + 2]]; } };
}
async function loadDem(done) {
  try { const s = JSON.parse(localStorage.getItem(DEM_KEY)); if (s) { DEM = { ...s, d: Uint16Array.from(atob(s.d).match(/../gs), q => q.charCodeAt(0) | q.charCodeAt(1) << 8) }; demMsg = '準備できています'; return done(); } } catch (e) { DEM = null; }
  demMsg = '読み込んでいます'; done();
  try {
    const T = demTiles(), xs = T.map(t => t[0]), ys = T.map(t => t[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = (Math.max(...xs) - x0 + 1) * PER, h = (Math.max(...ys) - y0 + 1) * PER, d = new Uint16Array(w * h);
    for (let i = 0; i < T.length; i += 4) await Promise.all(T.slice(i, i + 4).map(async ([x, y]) => {
      const r = await fetch(`https://cyberjapandata.gsi.go.jp/xyz/dem1a_png/${DEM_Z}/${x}/${y}.png`); if (!r.ok) throw Error('tile');
      const g = await readPng(await r.arrayBuffer()); if (g.w !== 256 || g.h !== 256) throw Error('png');
      for (let v = 0; v < PER; v++) for (let u = 0; u < PER; u++) { let s = 0, n = 0;
        for (let q = 0; q < CELL * CELL; q++) { const [R, G, B] = g.at((v * CELL + (q / CELL | 0)) * 256 + u * CELL + q % CELL), z = R * 65536 + G * 256 + B; if (z === 8388608) continue; s += z > 8388608 ? z - 16777216 : z; n++; }
        if (n) d[((y - y0) * PER + v) * w + (x - x0) * PER + u] = Math.max(1, Math.round(s / n / 10) + 1000); } // 0.1m単位＋1000。0はデータなし
    }));
    // 水面はデータがないので、周りの高さで埋める
    for (let k = 0; k < 14; k++) { const e = d.slice(); for (let i = 0; i < d.length; i++) if (!e[i]) { const x = i % w, N = [x ? e[i - 1] : 0, x < w - 1 ? e[i + 1] : 0, e[i - w] || 0, e[i + w] || 0].filter(Boolean); if (N.length) d[i] = Math.round(N.reduce((a, b) => a + b) / N.length); } }
    DEM = { x0, y0, w, h, d }; demMsg = '準備できています';
    let s = ''; for (const z of d) s += String.fromCharCode(z & 255, z >> 8);
    try { localStorage.setItem(DEM_KEY, JSON.stringify({ x0, y0, w, h, d: btoa(s) })); } catch (e) { demMsg = '保存できませんでした。圏外では使えません'; }
  } catch (e) { DEM = null; demMsg = 'まだ読み込めていません。電波のある所で開き直してください'; }
  done();
}
// 標高（m）。範囲の外や、データがない時は null
function elev(p) {
  if (!DEM) return null;
  const m = merc(p), x = (m[0] - DEM.x0) * PER - .5, y = (m[1] - DEM.y0) * PER - .5, i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
  if (i < 0 || j < 0 || i + 1 >= DEM.w || j + 1 >= DEM.h) return null;
  const k = j * DEM.w + i, a = DEM.d[k], b = DEM.d[k + 1], c = DEM.d[k + DEM.w], e = DEM.d[k + DEM.w + 1];
  return a && b && c && e ? ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v - 1000) / 10 : null;
}
