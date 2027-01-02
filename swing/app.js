'use strict';
const $ = i => document.getElementById(i), NAMES = ['構え', '一番上', '当たる所'];
const CLUBS = ['1Wシム', '1Wゼク', '4U', '5U', '6U', '6I', '7I', '8I', '9I', 'PW', 'AW', '52', '56', 'パター'];
const isPutt = s => s.club === 'パター';
const YD = { '1Wシム': 230, '1Wゼク': 200, '4U': 190, '5U': 180, '6U': 170, '6I': 160, '7I': 150, '8I': 140, '9I': 130, PW: 120, AW: 100, 52: 50, 56: 30 };
let set = { place: 'range', club: '7I', view: 'back' }, shots = [], cur = null, scene = 1, run = 0, url = '';
try { set = { ...set, ...JSON.parse(localStorage.getItem('swing-set')) }; } catch (e) {}
// ---- 端末の中への保存
const db = new Promise((ok, ng) => { const r = indexedDB.open('swing', 2); r.onupgradeneeded = () => { for (const n of ['shots', 'films']) if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'id' }); }; r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => ng(r.error); });
const store = async (mode, f, n = 'shots') => { const t = (await db).transaction(n, mode), q = f(t.objectStore(n)); return new Promise((ok, ng) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ng(t.error); }); };
const say = t => { $('msg').hidden = !t; $('msg').textContent = t; };
// ---- 体の線
let pose = null, got = null;
async function detect(cv, fresh) {
  if (!pose) { pose = new Pose({ locateFile: f => 'pose/' + f }); pose.setOptions({ modelComplexity: 1, smoothLandmarks: false, minDetectionConfidence: .5, minTrackingConfidence: .5 }); pose.onResults(r => { got = r.poseLandmarks || null; }); await pose.initialize(); }
  if (fresh) pose.reset();
  got = null; await pose.send({ image: cv });
  return got && got.map(l => [l.x * cv.width, l.y * cv.height, l.visibility]);
}
const V = $('v'), CV = document.createElement('canvas');
function seek(t) { return new Promise(ok => { let d = false; const f = () => { if (!d) { d = true; clearTimeout(h); V.removeEventListener('seeked', f); ok(); } }, h = setTimeout(f, 4000); V.addEventListener('seeked', f); V.currentTime = Math.max(0, Math.min(V.duration - .02, t)); }); }
async function frame(t, fresh) {
  await seek(t);
  const k = Math.min(1, 960 / Math.max(V.videoWidth, V.videoHeight)); CV.width = Math.round(V.videoWidth * k); CV.height = Math.round(V.videoHeight * k);
  CV.getContext('2d').drawImage(V, 0, 0, CV.width, CV.height);
  return { t, L: await detect(CV, fresh) };
}
const mid = (L, a, b) => [(L[a][0] + L[b][0]) / 2, (L[a][1] + L[b][1]) / 2], dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const leg = L => Math.max(dist(L[23], L[25]) + dist(L[25], L[27]), dist(L[24], L[26]) + dist(L[26], L[28]));
const hand = L => { const w = mid(L, 15, 16), h = mid(L, 23, 24); return (h[1] - w[1]) / leg(L); }; // 腰から手までの高さ
// 手が最初に高く上がりきる所＝一番上。その後に最初に下がりきる所＝当たる所。上がり始める前＝構え
function pick(F) {
  const g = F.filter(f => f.L).map(f => ({ t: f.t, h: hand(f.L) })); if (g.length < 8) return null;
  const s = g.map((f, i) => ({ t: f.t, h: [g[i - 1], f, g[i + 1]].filter(Boolean).map(x => x.h).sort((a, b) => a - b)[Math.min(1, g.length - 1)] }));
  const hs = s.map(x => x.h).sort((a, b) => a - b), lo = hs[Math.floor(hs.length * .1)], hi = Math.max(...hs), R = hi - lo; if (R < .35) return null;
  let i = s.findIndex(x => x.h > lo + R * .6); if (i < 1) return null;
  let top = i; for (let j = i; j < s.length && s[j].h > lo + R * .45; j++) if (s[j].h > s[top].h) top = j;
  let imp = top; for (let j = top; j < s.length; j++) { if (s[j].h < s[imp].h) imp = j; else if (s[imp].h < lo + R * .3 && s[j].h > s[imp].h + R * .12) break; }
  const low = s[imp].h; for (let j = top; j <= imp; j++) if (s[j].h <= low + R * .05) { imp = j; break; }
  let ad = 0; const base = Math.min(...s.slice(0, top + 1).map(x => x.h)); for (let j = 0; j < top; j++) if (s[j].h <= base + R * .08) ad = j;
  return [s[ad].t, s[top].t, s[imp].t];
}
// 手が高い時間が短ければ（約1.2秒以内）、その始まりの時刻を返す
function fast(F) {
  const g = F.filter(f => f.L).map(f => ({ t: f.t, h: hand(f.L) })); if (g.length < 8) return null;
  const hs = g.map(x => x.h).sort((a, b) => a - b), lo = hs[Math.floor(hs.length * .1)], R = hs[hs.length - 1] - lo; if (R < .35) return null;
  const i = g.findIndex(x => x.h > lo + R * .6); if (i < 1) return null;
  let a = i; while (a > 0 && g[a - 1].h > lo + R * .2) a--; // 上がり始めてから高くなるまでが速いか
  return g[i].t - g[a].t <= .8 ? g[i].t : null;
}
function draw(f) {
  const c = document.createElement('canvas'), k = Math.min(1, 560 / CV.width); c.width = CV.width * k; c.height = CV.height * k;
  const x = c.getContext('2d'); x.drawImage(CV, 0, 0, c.width, c.height);
  if (f.L) { const L = f.L.map(p => [p[0] * k, p[1] * k]), line = (a, b, col, w) => { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); }; x.lineCap = 'round';
    for (const [a, b] of [[11, 12], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [24, 26], [26, 28]]) line(L[a], L[b], '#d2ffb8', 3);
    const s = mid(L, 11, 12), h = mid(L, 23, 24), e = [h[0] + (s[0] - h[0]) * 1.4, h[1] + (s[1] - h[1]) * 1.4]; line(h, [h[0], e[1]], '#fff', 3); line(h, e, '#ffd23f', 6); }
  return c.toDataURL('image/jpeg', .8);
}
const bend = (L, a, b, c) => { const u = Math.atan2(L[a][1] - L[b][1], L[a][0] - L[b][0]) - Math.atan2(L[c][1] - L[b][1], L[c][0] - L[b][0]), d = Math.abs(u) * 180 / Math.PI; return 180 - (d > 180 ? 360 - d : d); }; // ひざの曲がり。0=真っすぐ
function measure(L) {
  if (!L) return null;
  const s = mid(L, 11, 12), h = mid(L, 23, 24), foot = cur.view === 'front' ? L[27] : mid(L, 27, 28);
  return { tilt: Math.atan2(s[0] - h[0], h[1] - s[1]) * 180 / Math.PI, head: (mid(L, 7, 8)[0] - foot[0]) / leg(L) * 80, kl: bend(L, 23, 25, 27), kr: bend(L, 24, 26, 28) }; // 腰から足首までを80cmと見た目安
}
// 当たる前後のコマを1コマずつ取り出し、球を追う
// 背骨の線の移り変わり（コマ送りで線を引くため。0〜1の位置で残す）
const series = F => F.filter(f => f.L).map(f => { const a = mid(f.L, 11, 12), b = mid(f.L, 23, 24), r = x => Math.round(x * 1e4) / 1e4; return [r(f.t), r(a[0] / CV.width), r(a[1] / CV.height), r(b[0] / CV.width), r(b[1] / CV.height)]; });
const lean = f => { const a = mid(f.L, 11, 12), b = mid(f.L, 23, 24); return Math.abs(Math.atan2(a[0] - b[0], b[1] - a[1]) * 180 / Math.PI); };
// 前傾が、構え→腰の高さ→一番上→下ろした腰の高さ→当たる所 でどう変わったか
function rising(F, T) {
  const g = F.filter(f => f.L), med = a => { a = a.slice().sort((x, y) => x - y); return a.length ? a[a.length >> 1] : null; }, at = t => med(g.slice().sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t)).slice(0, 3).map(lean)), half = (a, b) => { const c = g.filter(f => f.t > a && f.t < b).sort((p, q) => Math.abs(hand(p.L) - .3) - Math.abs(hand(q.L) - .3))[0]; return c ? at(c.t) : null; };
  const w = g.filter(f => f.t <= T[0]).map(lean); return { a: w.length >= 3 ? med(w) : at(T[0]), w: half(T[0], T[1]), b: at(T[1]), d: half(T[1], T[2]), i: at(T[2]) };
}
// 構えの少し前から振り終わりまでを、1コマずつの画像にする
let film = null, at = 0;
const near = t => film.reduce((m, f, i) => Math.abs(f.t - t) < Math.abs(film[m].t - t) ? i : m, 0);
async function setFilm(F) { if (film) film.forEach(f => f.u && URL.revokeObjectURL(f.u)); film = F; at = 0; if (!F) return; for (const f of F) { f.im = new Image(); f.im.src = f.b ? (f.u = URL.createObjectURL(f.b)) : f.src; } await F[0].im.decode().catch(() => {}); }
async function makeFilm(T, id) {
  const a = T ? Math.max(0, T[0] - .15) : 0, z = Math.min(V.duration - .02, T ? T[2] + Math.max(1.2, (T[2] - T[0]) * .8) : V.duration), n = Math.max(2, Math.min(180, Math.round((z - a) * 30))), c = document.createElement('canvas'), k = Math.min(1, 480 / V.videoWidth), F = []; c.width = Math.round(V.videoWidth * k); c.height = Math.round(V.videoHeight * k); const x = c.getContext('2d');
  for (let i = 0; i < n; i++) { const t = a + (z - a) * i / (n - 1); await seek(t); if (id !== run) return false; x.drawImage(V, 0, 0, c.width, c.height); F.push({ t, b: await new Promise(r => c.toBlob(r, 'image/jpeg', .6)) }); $('bar').value = 97 + 3 * i / n; }
  await setFilm(F); at = T ? near(T[0]) : 0; return true;
}
function hands(F, T) { // 後ろから見た、つま先から手元までの横の距離（cm、球の方が正）
  const x = f => (mid(f.L, 15, 16)[0] - mid(f.L, 31, 32)[0]) / leg(f.L) * 80, near = t => { const a = F.filter(f => f.L).sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t)).slice(0, 3).map(x).sort((p, q) => p - q); return a[a.length >> 1]; };
  const b = F.filter(f => f.L && f.t > T[0] && f.t < T[1]).map(x); if (b.length < 3) return null; const c = b.map((v, i) => [b[i - 1], v, b[i + 1]].filter(y => y != null).sort((p, q) => p - q)[1]);
  const w = F.filter(f => f.L && f.t <= T[0]).map(x).sort((p, q) => p - q); // 構え＝動き出す前の普段の位置
  return { ad: w.length >= 3 ? w[Math.floor((w.length - 1) / 2)] : near(T[0]), max: Math.max(...c), imp: near(T[2]) };
}
// 下ろす途中の位置が、構えより何cm球の方へ出たか（つま先が基準）。手元は腰から約30cm上、腰とひざは手が腰の高さに来た時
async function hipOut(F, T, id) {
  const med = a => { a = a.slice().sort((p, q) => p - q); return a[a.length >> 1]; }, B = F.filter(f => f.L && f.t <= T[0] && f.t > T[0] - 1.5), A = B.slice(0, Math.ceil(B.length / 2)); if (!A.length) return null; // 動き出す前の、早い方のコマを構えとする
  const g = med(A.map(f => leg(f.L))), pos = L => { const t = mid(L, 31, 32)[0]; return [L[24][0], L[23][0], L[26][0], mid(L, 15, 16)[0]].map(x => (x - t) / g * 80); }, y0 = med(A.map(f => mid(f.L, 23, 24)[1])), a0 = A.map(f => pos(f.L)), a = [0, 1, 2, 3].map(k => med(a0.map(p => p[k]))), D = [], span = T[2] - T[1], st = Math.max(1 / 30, span * .8 / 32);
  for (let t = T[1] + span * .2; t < T[2] + st * 1.5; t += st) { const f = await frame(t, !D.length); if (id !== run) return null; if (f.L) { const L = f.L; D.push({ t, h: (y0 - mid(L, 15, 16)[1]) / g, p: pos(L) }); } }
  if (D.length < 6) return null;
  // 前後のコマをならし、手がその高さを通る瞬間の位置を、2コマの間から割り出す
  const M = D.slice(1, -1).map((d, i) => { const m = f => (f(D[i]) + 2 * f(d) + f(D[i + 2])) / 4; return { t: d.t, h: m(q => q.h), p: [0, 1, 2, 3].map(k => m(q => q.p[k])) }; });
  const near = h => { for (let j = 1; j < M.length; j++) if (M[j].h <= h && M[j - 1].h > h) { const u = (M[j - 1].h - h) / (M[j - 1].h - M[j].h); return [M[j].t, ...[0, 1, 2, 3].map(k => M[j - 1].p[k] + u * (M[j].p[k] - M[j - 1].p[k]) - a[k])]; } return null; }, w = near(.3), c = near(.375);
  if (!w || !c) return null;
  return { t: w[0], r: w[1], l: w[2], k: w[3], ht: c[0], h: c[4] };
}
// 打ったあと：手が腰の高さを通る時の前傾、振り終わりの手の高さ（脚の長さ＝1）、振り終わりの腰の揺れ（cm）
async function follow(T, id) {
  const D = T[2] - T[1], z = Math.min(V.duration - .02, T[2] + D * 1.7), n = 30, G = []; if (z - T[2] < D * .8) return null;
  for (let i = 1; i <= n; i++) { const f = await frame(T[2] + (z - T[2]) * i / n, i === 1); if (id !== run) return null; if (f.L) G.push({ h: hand(f.L), a: lean(f), x: mid(f.L, 23, 24)[0] / leg(f.L) * 80 }); }
  if (G.length < 15) return null; let m = 0; while (m < G.length && G[m].h > .25) m++; const k = G.findIndex((g, i) => i >= m && g.h >= .3); if (k < 0) return null;
  const top = Math.max(...G.slice(k).map(g => g.h)), e = G.findIndex((g, i) => i >= k && g.h >= top * .93), w = G.slice(e, e + 7).map(g => g.x), A = [k - 1, k, k + 1].filter(i => G[i]).map(i => G[i].a).sort((p, q) => p - q);
  return { a: A[A.length >> 1], h: top, x: w.length >= 4 ? Math.max(...w) - Math.min(...w) : null };
}
async function flight(t, id) {
  try {
    const k = Math.min(1, 720 / Math.min(V.videoWidth, V.videoHeight)), W = Math.round(V.videoWidth * k), H = Math.round(V.videoHeight * k), c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true });
    const f = await frame(t, true); if (!f.L) return { why: '体が見つからず、球の位置を決められませんでした。' };
    const q = W / CV.width, foot = mid(f.L, 27, 28).map(a => a * q), g = leg(f.L) * q, i0 = Math.max(0, Math.round(t * 30) - 14), G = [];
    for (let i = i0; i < i0 + 86 && (i + .5) / 30 < V.duration - .01; i++) { await seek((i + .5) / 30); if (id !== run) return {}; x.drawImage(V, 0, 0, W, H); G.push(white(x, W, H)); }
    if (G.length < 35) return { why: '当たった後の動画が短くて、球を追えませんでした。打ってから3秒ほど残してください。' };
    await new Promise(r => setTimeout(r, 30));
    const r = track(G, W, H, foot, g); if (!r) return { why: '球を追えませんでした。後ろから、スロー（240fps）で、置いた球と空が両方入るように撮ってください。' };
    const O = shake(G, W, H, foot, g); if (O) r.P.forEach(p => { p.x -= O[p.i][0]; p.y -= O[p.i][1]; });
    return trajectory(r.P, r.rest, W, H, cur.club) || { why: '球は見えましたが、速さを計算できませんでした。スロー（240fps）で撮ってください。' };
  } catch (e) { return { why: '球を追う計算が止まりました。（' + (e.message || e) + '）' }; }
}
// 見えた着地点が3球以上たまったら、推定をその比に合わせる
function fix(s) { const a = shots.filter(o => o.est && o.yd > 0 && o.id !== s.id).map(o => o.yd / o.est.yd).sort((x, y) => x - y); return a.length < 3 ? 1 : Math.max(.7, Math.min(1.4, a[a.length >> 1])); }
const est = s => s.est ? Math.round(s.est.yd * fix(s)) : null, dist0 = s => s.yd > 0 ? s.yd : est(s);
async function analyse(file) {
  const id = ++run, bad = t => { if (id === run) { $('bar').hidden = true; say(t); } };
  try {
    say('準備しています。初めての時は少し長くかかります'); $('bar').hidden = false; $('bar').value = 0;
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(file);
    await new Promise((ok, ng) => { const h = setTimeout(() => ng(Error('load')), 30000); V.onloadeddata = () => { clearTimeout(h); ok(); }; V.onerror = () => { clearTimeout(h); ng(Error('load')); }; V.src = url; V.load(); V.play().then(() => V.pause()).catch(() => {}); });
    V.pause(); if (!isFinite(V.duration) || !V.videoWidth) throw Error('load');
    if (V.duration > 95) return bad('動画が長すぎます（' + Math.round(V.duration) + '秒）。1分半までに切って、選び直してください。');
    const scan = async (from, to, n, p0, p1) => { const F = []; for (let i = 0; i < n; i++) { F.push(await frame(from + (to - from) * (i + .5) / n, i === 0)); if (id !== run) return null; $('bar').value = p0 + (p1 - p0) * i / n; } return F; };
    say('測っています。画面を開いたままお待ちください');
    const n = Math.round(Math.min(240, Math.max(40, V.duration * 4, Math.min(90, V.duration * 8)))), P0 = isPutt(cur), F = P0 ? [] : await scan(0, V.duration, n, 0, 65); if (!F) return; // パターは振りが小さく、場面を自動で見つけられないので、本人が決める
    let T = pick(F), st = V.duration / n, all = F;
    const w = fast(F); // 普通の速さの動画は一瞬で終わるので、その前後だけを細かく見る
    if (w != null) { const A = Math.max(0, w - 1.8), B = Math.min(V.duration, w + 1.8), m = Math.round((B - A) * 20), F2 = await scan(A, B, m, 65, 85); if (!F2) return; const q = pick(F2); if (q) { T = q; st = (B - A) / m; all = F2; } }
    const auto = !!T; T = T || [V.duration * .08, V.duration * .5, V.duration * .7];
    if (auto) for (const k of [1, 2]) { // 前後を細かく見直す
      let b = null;
      for (let j = -4; j <= 4; j++) { const f = await frame(T[k] + st * j / 4, j === -4); if (id !== run) return; if (f.L) { const h = hand(f.L) * (k === 1 ? 1 : -1); if (!b || h > b.h + .01) b = { h, t: f.t }; } }
      if (b) T[k] = b.t; $('bar').value = 85 + k * 5; }
    const sc = []; for (const t of T) { const f = await frame(t, true); if (id !== run) return; sc.push({ t, img: draw(f), m: measure(f.L) }); }
    cur.sc = sc; cur.mk = P0 ? [false, false, false] : null; cur.live = true; cur.hand = cur.view === 'back' && auto ? hands(all, T) : null; cur.line = series(all); cur.rise = cur.view === 'back' && auto ? rising(all, T) : null; cur.hip = null; cur.fol = null;
    if (cur.view === 'back' && auto) { const s = cur, h = await hipOut(all, T, id); if (id !== run) return; s.hip = h; s.fol = await follow(T, id); if (id !== run) return; } cur.est = null; cur.why = '';
    if (P0) {} else if (cur.view === 'back') { say('球を追っています'); $('bar').value = 95; const s = cur, r = await flight(T[2], id); if (id !== run) return; if (r.yd) { s.est = r; if (!s.dir) s.dir = Math.abs(r.side) < r.yd * .04 ? '真っすぐ' : r.side < 0 ? '左' : '右'; } else s.why = r.why; }
    else if (cur.place === 'range') cur.why = '飛距離と方向は、後ろから撮った動画で出ます。';
    say('コマ送りを準備しています'); $('bar').value = 97; if (!await makeFilm(auto ? T : null, id)) return;
    $('bar').hidden = true;
    say(auto ? '' : P0 ? 'コマを動かし、「場面を決める」で3つのボタンを押してください。' : '3つの場面を自動で見つけられませんでした。コマを動かし、「場面がずれている時」のボタンで決めてください。'); if (!P0) same(cur); showShot(); const ok = await persist(true); if (ok && id === run && auto && cur) say('自動で保存しました。');
  } catch (e) { bad(e.message === 'load' ? 'この動画を開けませんでした。結果だけ記録できます。' : 'この端末では体の線を測れませんでした。結果だけ記録できます。（' + (e.message || e) + '）'); }
}
// ---- 画面
const btn = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; b.classList.toggle('on', !!on); return b; };
const el = (t, x) => { const e = document.createElement(t); if (x != null) e.textContent = x; return e; };
const side = (v, a, b, u) => Math.abs(v) < .5 ? '0' + u : (v > 0 ? a : b) + Math.round(Math.abs(v)) + u;
const fmt = { tilt: (v, w) => w === 'front' ? side(v, '左足側へ', '右足側へ', '度') : Math.round(Math.abs(v)) + '度', head: (v, w) => w === 'front' ? side(v, '左足側へ', '右足側へ', 'cm') : side(v, 'つま先側へ', 'かかと側へ', 'cm') };
const val = (s, k) => { const a = s.sc && s.sc[0].m, m = s.sc && s.sc[k].m; return m ? { tilt: s.view === 'front' ? m.tilt : s.rise ? [s.rise.a, s.rise.b, s.rise.i][k] : Math.abs(m.tilt), head: a ? m.head - a.head : null, kl: m.kl, kr: m.kr } : null; };
// 前傾がどこで失われたか。5度までは測り方の誤差もあるので言わない
function lost(s) {
  let r = s.rise; if (!r) { const v = [0, 1, 2].map(k => val(s, k)); if (!v[0] || !v[1] || !v[2]) return null; r = { a: v[0].tilt, w: null, b: v[1].tilt, d: null, i: v[2].tilt }; }
  const up = r.a - r.b, all = r.a - r.i, m = Math.max(up, all); if (m < 6) return null; const n = Math.round, back = up >= m * .5, early = r.w != null && r.a - r.w >= up * .5;
  return { r, back, text: `体が起き始めるのは${back ? (r.w == null ? 'バックスイング' : early ? 'バックスイングの早い時（腰の高さまで）' : 'バックスイングの後半（腰の高さから一番上）') : r.d != null && r.b - r.d >= (r.b - r.i) * .5 ? '下ろし始め' : '当たる直前'}です。前傾は、構え${n(r.a)}度 → 一番上${n(r.b)}度 → 当たる所${n(r.i)}度です。` };
}
// 練習方法。1度に出すのは一番上の1つだけ
const cm1 = x => Math.abs(x).toFixed(1) + 'cm', out = x => (x >= 0 ? '球の方へ' : '後ろへ') + cm1(x);
const DRILL = {
  setup: { t: '構えのおじぎを少し深くする', s: ['クラブを両手で太ももの付け根に当てます。', '背中を丸めず、付け根でクラブをはさむようにお尻を後ろへ出します。', '最後に、ひざを軽くゆるめます。腕をだらんと下げた所で握ります。'], g: '構えの前傾が22度以上（一度に5度まで）' },
  riseB: { t: 'バックスイングで前傾を保つ', s: ['クラブなしで、お尻を壁に軽く付けて構えます。上げる時は右のお尻、下ろす時は左のお尻を壁に付けたまま回ります（10回）。壁から離れたら、起き上がっている合図です。', 'クラブを持ち、腰の高さで止めます。前傾がそのままか確かめ、そこから左肩をあごの下へ回します（10回）。', '短いクラブのハーフスイングで打ちます（10球）。保てたら、少しずつ大きくします。'], g: '一番上の前傾が、構えから4度以内' },
  riseD: { t: '下ろす時に前傾を保つ', s: ['お尻を壁に軽く付けて、一番上の形を作ります。左のお尻を壁へ押し付けながら、ゆっくり下ろします（10回）。', '当たる所で止め、お尻が壁に付いたままか確かめます（10回）。', '短いクラブのハーフスイングで打ちます（10球）。'], g: '当たる所の前傾が、構えから5度以内' },
  hand: { t: '手元を体の正面に保つ', s: ['腰の高さまで上げて止め、手元がつま先の上あたりにあるか見ます（10回）。', '腕と胸を一緒に回して、腰の高さまで上げます（10回）。', 'その続きで一番上まで上げ、短いクラブで打ちます（10球）。'], g: '途中の手元が、構えから8cm以内' },
  head: { t: '頭の位置を保つ', s: ['壁におでこを軽く付けて構え、クラブなしで肩を回します（10回）。', '足の裏の真ん中に体重を感じたまま、ゆっくり素振りします（10回）。', '短いクラブのハーフスイングで打ちます（10球）。'], g: '一番上の頭の動きが5cm未満' },
  dip: { t: '頭の高さを保つ', s: ['壁におでこを軽く付け、クラブなしで当たる形までゆっくり回ります（10回）。', '当たる所で止め、ひざの曲がりが構えと同じくらいか見ます（10回）。', '短いクラブのハーフスイングで打ちます（10球）。'], g: '当たる所の前傾が、構えから5度以内' },
  left: { t: '一番上で左に傾かない', s: ['頭を球1個分だけ右に置いて構えます。', 'クラブを肩にかつぎ、左肩を右ひざの上まで回して2秒止まります（10回）。', '同じ所まで回すつもりで、ゆっくり打ちます（10球）。'], g: '一番上の背骨が、真っすぐか右足側' },
  sway: { t: '右へ流れずに回る', s: ['右の腰のすぐ外に壁が来るように構えます。', '右の腰で壁を押さないように、その場で回って2秒止まります（クラブなしで10回）。', '短いクラブのハーフスイングで打ちます（10球）。'], g: '一番上の頭の動きが5cm未満' },
  ahead: { t: '頭を球の後ろに残す', s: ['当たる形を作り、頭が球より右にあるか見ます（10回）。', '腰から先に動かし、頭を残したまま下ろします（10回）。', '短いクラブのハーフスイングで打ちます（10球）。'], g: '当たる所の背骨が、真っすぐか右足側' },
};
// 一番上に出す、短いひとこと。用語を使わず、良い所1つ・直す所1つ・やること1つ・成功の目印1つ
const COACH = {
  setup: ['立ち姿が少し高く、おじぎが浅めです。腕の通り道が狭くなって、当たりが散りやすくなります。', 'お尻をほんの少し後ろへ出して構える。', '腕がだらんと真下に下がれば成功です。'],
  riseB: ['クラブを上げる間に、体が少し起きています。起きた分だけ、当たる場所が毎回変わってしまいます。', 'すぐ後ろに壁があるつもりで、右のお尻を壁に付けたまま上げる。', '一番上で、まだ右のお尻が後ろに残っていれば成功です。'],
  riseD: ['下ろす時に、体が少し起きています。起きた分だけ、当たる場所が毎回変わってしまいます。', 'すぐ後ろに壁があるつもりで、左のお尻で壁を押しながら下ろす。', '当たる所で、お尻が後ろに残っていれば成功です。'],
  hand: ['上げる時に、手が体から離れています。遠回りした手は、同じ道で帰って来にくくなります。', '胸を右へ向けて、手は胸の前に置いておく。', '腰の高さで、手がつま先の上にあれば成功です。'],
  head: ['上げる時に、頭が動いています。頭が動くと、球との距離も変わってしまいます。', '足の裏の真ん中で立ったまま回る。', '振り終わるまで、足の裏全体を感じられれば成功です。'],
  dip: ['当たる時に、体が沈んでいます。球の手前をたたきやすくなります。', '頭の高さを変えずに回る。', '素振りで、毎回同じ所の芝をこすれば成功です。'],
  left: ['一番上で、体が球の飛ぶ方へ傾いています。上から打ち込みすぎて、力が逃げやすい形です。', '左肩を、右ひざの上まで持っていく。', '一番上で、右足にしっかり乗れていれば成功です。'],
  sway: ['上げる時に、体が右へ流れています。戻る分だけ、当たる場所がずれやすくなります。', '右足の内側で受けて、その場で回る。', '右足の外側に体重が逃げなければ成功です。'],
  ahead: ['当たる時に、体が球より先に行っています。球をつぶす力が逃げやすくなります。', '顔を球の後ろに残して打つ。', '打ったあとも、球のあった所を見ていれば成功です。'],
};
function praise(s) { // 測った数字で言える「良い所」だけ
  const v = [0, 1, 2].map(k => val(s, k)), b = s.view === 'back', p = shots.filter(o => o.id < s.id && o.sc && o.club === s.club && o.view === s.view && o.place === s.place).sort((x, y) => y.id - x.id)[0], w = p && [0, 1, 2].map(k => val(p, k)), n = Math.round;
  if (w && w.every(Boolean) && v.every(Boolean)) {
    if (b && (w[0].tilt - w[2].tilt) - (v[0].tilt - v[2].tilt) >= 3) return `前の球より、体の起き上がりが${n((w[0].tilt - w[2].tilt) - (v[0].tilt - v[2].tilt))}度減りました。良くなっています。`;
    if (w[1].head != null && v[1].head != null && Math.abs(w[1].head) - Math.abs(v[1].head) >= 4) return `前の球より、頭の動きが${n(Math.abs(w[1].head) - Math.abs(v[1].head))}cm減りました。良くなっています。`; }
  const e = est(s); if (e && Math.abs(s.est.side) < e * .04) return `${e}ヤードを、ほぼ真っすぐ打てています。`;
  if (v[0] && v[2] && b && Math.abs(v[0].tilt - v[2].tilt) < 6) return '構えの姿勢を、当たる所まで保てています。';
  if (v[1] && v[1].head != null && Math.abs(v[1].head) < 5) return '上げる時に、頭がほとんど動いていません。';
  if (b && s.hip && Math.abs(s.hip.r) < 1.5) return '下ろす時に、右の腰を後ろに残せています。ここは今のままで大丈夫です。';
  if (e && e >= YD[s.club] * .95) return `${s.club}で推定${e}ヤード。距離は十分に出ています。`;
  return '';
}
function coach(s) {
  if (isPutt(s)) return putt(s);
  const T = talk(s), good = praise(s), k = (T.find(x => x.drill) || {}).drill, c = COACH[k], o = [];
  if (good) o.push(['良い所', good]);
  if (s.good) return [...o, ['次は', '今日は直しません。今の気持ちよさを、もう1球くり返しましょう。']];
  if (!c) return [...o, ['次は', /^(構えの前傾が、|頭も背骨も)/.test(T[0].now) ? '形に大きなずれはありません。形は変えずに、同じ球を続けて打てるか試しましょう。' : T[0].now + T[0].tip]];
  return [...o, ['もったいない所', c[0]], ['やることは1つ', c[1]], ['練習', 'ゆっくり素振りを2回、そのあと1球。これを5回だけ。'], ['できたかな', c[2]]];
}
// 6つの場面の点数。どの場面も70点から始め、測った数字で加点・減点する（このアプリの物差しで、公式の採点ではない）
function score(s) {
  if (isPutt(s)) return null;
  const p = (x, good, bad, plus, minus) => Math.round(plus - (plus + minus) * Math.max(0, Math.min(1, (x - good) / (bad - good)))), n = Math.round, r = s.rise, v = [0, 1, 2].map(k => val(s, k)), h = s.hand, u = s.hip, w = s.fol; if (s.view !== 'back' || !r || !v[0]) return null;
  const up = x => x < 1 ? '構えのまま' : '構えから' + n(x) + '度起きた', lost = (x, good, bad, plus, minus) => x == null ? null : ['おじぎの保ち方：' + up(r.a - x), p(r.a - x, good, bad, plus, minus)], head = (k, bad, plus, minus) => !v[k] || v[k].head == null ? null : ['頭の位置：' + (Math.abs(v[k].head) < 1 ? '動いていない' : fmt.head(v[k].head, 'back') + '動いた'), p(Math.abs(v[k].head), 3, bad, plus, minus)];
  const kn = v[0].kr, P = [
    ['アドレス', [`おじぎの深さ：${n(r.a)}度${r.a < 24 ? '（浅め）' : r.a > 37 ? '（深め）' : ''}`, r.a <= 31 ? p(28 - r.a, 0, 14, 20, 25) : p(r.a, 35, 45, 20, 25)], kn == null ? null : [`右ひざのゆるみ：${n(kn)}度${kn < 12 ? '（伸び気味）' : kn > 38 ? '（曲げすぎ）' : ''}`, p(Math.max(0, 15 - kn, kn - 35), 0, 10, 10, 10)]],
    ['バックスイング（腰の高さ）', lost(r.w, 2, 9, 15, 15), h && ['手の通り道：構えより' + out(h.max - h.ad), p(h.max - h.ad, 4, 18, 15, 25)]],
    ['トップ', lost(r.b, 4, 12, 15, 25), head(1, 15, 15, 20)],
    ['ダウン（腰の高さ）', lost(r.d, 6, 14, 15, 20), u && u.h != null && ['手の通り道：構えより' + out(u.h), p(u.h, 1, 10, 15, 20)]],
    ['インパクト', lost(r.i, 7, 15, 15, 25), head(2, 12, 10, 15), h && ['手の位置：構えより' + out(h.imp - h.ad), p(h.imp - h.ad, 7, 17, 5, 15)]],
    ['フォロー', w && lost(w.a, 9, 20, 15, 20), w && [w.h >= .95 ? '振り切り：手が高い所まで上がった' : '振り切り：途中で止まっている', p(-w.h, -1.2, -.7, 10, 15)], w && w.x != null && [`振り終わりの立ち方：腰の揺れ${n(w.x)}cm`, p(w.x, 4, 14, 5, 15)]],
  ].map(([t, ...a]) => { const need = a.length, I = a.filter(Boolean); return { t, I, s: I.length < need ? null : Math.max(0, Math.min(100, I.reduce((x, i) => x + i[1], 70))) }; });
  return { P, all: P.every(x => x.s != null) ? n(avg(P.map(x => x.s))) : null };
}
function showScore(s) {
  const S = score(s), box = $('score'); box.replaceChildren(); $('scoreNo').hidden = !!S; $('scoreNo').textContent = isPutt(s) ? '点数は、フルスイングのための物差しなので、パターには出しません。' : s.view === 'back' ? 'この球は点数を出せませんでした。動画を選び直すと出ることがあります。' : '点数は、後ろから撮った動画で出ます。'; $('scoreNote').hidden = !S; if (!S) return;
  const b4 = shots.filter(o => o.id < s.id && o.club === s.club && o.place === s.place && o.sc).sort((x, y) => y.id - x.id).map(score).find(o => o && o.all != null), d = el('div'), g = b4 && S.all != null ? S.all - b4.all : null; d.className = 'num'; d.append(el('span', '合計（6つの平均）'), el('b', S.all == null ? '−' : S.all + '点'), el('span', S.all == null ? '測っていない場面があります。動画を選び直すと出ます。' : g == null ? '' : `前の球（${b4.all}点）${g === 0 ? 'と同じ' : 'より' + (g > 0 ? '＋' : '−') + Math.abs(g) + '点'}`)); box.append(d);
  for (const x of S.P) { const c = el('div'), t = el('div'), m = el('i'), ul = el('ul'); c.className = 'sc'; t.append(el('b', x.t), el('b', x.s == null ? '−' : x.s + '点')); m.style.setProperty('--w', (x.s || 0) + '%'); for (const i of x.I.slice().sort((a, b) => b[1] - a[1])) { const l = el('li'); l.className = i[1] < 0 ? 'dn' : 'up'; l.append(el('b', (i[1] < 0 ? '−' : i[1] > 0 ? '＋' : '±') + Math.abs(i[1])), el('span', i[0])); ul.append(l); } c.append(t, m, ul); box.append(c); }
}
const drillOf = s => DRILL[(talk(s).find(x => x.drill) || {}).drill];
// 「こうなっている → こうした方がいい」。測った数字から言えることだけ。角度は数度ずれるので小さな差は言わない
// パター：本人が決めた3つの場面から、頭の動きと、上げる・下ろすの時間の比を出す
const ratio = s => { const [a, b, c] = s.sc.map(x => x.t); return b > a && c > b ? (b - a) / (c - b) : null; };
function putt(s) {
  const left = (s.mk || [true, true, true]).map((x, k) => x ? '' : NAMES[k]).filter(Boolean); if (left.length) return [['まず場面を決める', 'コマを動かして合う所で止め、下の「場面を決める」のボタンを押します。あと：' + left.join('・')]];
  const v = [0, 1, 2].map(k => val(s, k)), r = ratio(s), o = []; if (r == null) return [['場面の順番', '構え → 一番上 → 当たる所の順になっていません。決め直してください。']];
  const H = [1, 2].map(k => v[k] && v[k].head != null ? v[k].head : null); if (H.every(x => x != null)) { const m = Math.max(...H.map(Math.abs)); o.push(['頭の動き', `一番上で${fmt.head(H[0], s.view)}、当たる所で${fmt.head(H[1], s.view)}。` + (m < 3 ? 'ほとんど動いていません。このままで大丈夫です。' : '2cmくらいは測り方のずれです。何球か撮って、いつも同じ向きに動くか見てください。')]); if (m >= 3) o.push(['やることは1つ', '打ち終わるまで、球のあった所を見ておく。カップに入る音は耳で聞く。']); } else o.push(['頭の動き', '体の線が見つからない場面があり、測れませんでした。全身が入るように撮ってください。']);
  o.push(['リズム', `上げる時間は、下ろす時間の${r.toFixed(1)}倍です。2倍くらいがよくある目安ですが、毎回同じになることの方が大事です。`]); return o;
}
function talk(s) {
  if (isPutt(s)) return putt(s).map(([a, b]) => ({ now: a, tip: b }));
  const o = [], v = [0, 1, 2].map(k => val(s, k)), add = (now, tip, drill) => o.push({ now, tip, drill }); if (!v[0] || !v[1] || !v[2]) return [{ now: '体の線が見つからない場面があります。', tip: '場面を動かすか、全身が入るように撮り直してください。' }];
  const G = shots.filter(x => x.good && x.id !== s.id && x.club === s.club && x.view === s.view && x.place === s.place), g = k => { const a = G.map(x => val(x, k)).filter(Boolean), q = a.filter(x => x.head != null); return a.length ? { tilt: avg(a.map(x => x.tilt)), head: q.length ? avg(q.map(x => x.head)) : null } : null; };
  if (G.length) { let n = 0; for (const k of [1, 2]) { const b = g(k); if (!b) continue;
      if (Math.abs(v[k].tilt - b.tilt) >= 5) { n++; add(`${NAMES[k]}の${s.view === 'front' ? '背骨の傾き' : '前傾'}が、良い球と${Math.round(Math.abs(v[k].tilt - b.tilt))}度違います。`, `良い球の時の「${fmt.tilt(b.tilt, s.view)}」に近づけます（今回は${fmt.tilt(v[k].tilt, s.view)}）。`); }
      if (b.head != null && Math.abs(v[k].head - b.head) >= 4) { n++; add(`${NAMES[k]}の頭が、良い球より${fmt.head(v[k].head - b.head, s.view)}ずれています。`, '良い球の時の頭の位置に戻します。'); } }
    if (!n) add('良い球の時と、形はほぼ同じです。', '形は変えず、このまま続けます。'); return o; }
  if (s.good) add('良い球です。', '直すより、今の感覚を残します。下の欄に、打った時のイメージを書いておきましょう。');
  if (s.view === 'front') {
    if (v[1].tilt >= 3) add(`一番上で、背骨が左足側へ${Math.round(v[1].tilt)}度傾いています。`, '左肩を右ひざの上まで回します。背骨は、真っすぐか少し右足側が一般的な目安です。', 'left');
    if (v[1].head <= -5) add(`一番上で、頭が右足側へ${Math.round(-v[1].head)}cm動いています。`, '右足の内側に体重を受けて、その場で回ります。', 'sway'); else if (v[1].head >= 5) add(`一番上で、頭が左足側へ${Math.round(v[1].head)}cm動いています。`, '頭を球の少し右に置いたまま、肩を回します。', 'left');
    if (v[2].tilt >= 2) add(`当たる所で、背骨が左足側へ${Math.round(v[2].tilt)}度傾いています。`, '頭を球の後ろに残して、腰から先に左へ動きます。', 'ahead');
    if (!o.length) add('頭も背骨も、大きなずれはありません。', '形は変えず、飛距離と方向のばらつきを見ていきます。');
  } else {
    const q = lost(s), h = s.hand && s.hand.max - s.hand.ad;
    if (v[0].tilt < 22) add(`構えの前傾が${Math.round(v[0].tilt)}度で、浅めです（女子プロの一例は28度）。`, '背中を丸めず、お尻を少し後ろへ出して、5度ほど深くします。', 'setup');
    if (q) add(q.text, q.back ? '下ろす時より先に、上げる時を直します。前傾したまま、右のお尻を後ろへ引いて回ります。' : '上げ方はそのままで、下ろす時に左のお尻を後ろへ引いて、当たるまで胸を球に向けておきます。', q.back ? 'riseB' : 'riseD');
    else if (v[2].tilt - v[0].tilt >= 6) add(`当たる所で、構えより${Math.round(v[2].tilt - v[0].tilt)}度深く前に傾いています。`, '頭の高さを変えずに、腰を回して打ちます。', 'dip');
    if (h >= 9) add(`バックスイングの途中で、手元が構えより${Math.round(h)}cm球の方へ出ています。`, '手だけで上げず、胸を回して手元を体の正面に保ちます。', 'hand');
    if (!q && v[1].head <= -5) add(`一番上で、頭が構えよりかかと側へ${Math.round(-v[1].head)}cm動いています。`, '体重を足の裏の真ん中に置いたまま、前傾を変えずに肩を回します。', 'head'); else if (v[1].head >= 5) add(`一番上で、頭がつま先側（球の方）へ${Math.round(v[1].head)}cm動いています。`, 'つま先に体重が乗らないように、足の裏の真ん中で受けます。', 'head');
    if (!o.length) add('構えの前傾が、当たる所まで保てています。', '形は変えず、飛距離と方向のばらつきを見ていきます。');
  }
  return o;
}
// 書かれた言葉を拾い、測った数字で答える。q=true は質問、false は打った時のイメージ
function reply(s, t, q) {
  if (isPutt(s)) return (t || '').trim() && q ? ['パターの質問には、まだ自動で答えられません。「数字と質問をコピーする」を押して、会話に貼ってください。'] : [];
  const v = [0, 1, 2].map(k => val(s, k)), o = []; if (!(t || '').trim() || !v[0] || !v[1] || !v[2]) return o;
  const n = Math.round, F = s.view === 'front', has = r => r.test(t), up = v[0].tilt - v[2].tilt;
  if (!F && s.hip && s.hip.h != null && has(/手元|手が|手の|グリップ|腕|下ろ|降ろ|おろ/)) o.push(`下ろす時の手元：みぞおちのあたりで、構えより${out(s.hip.h)}。数字が小さいほど、体の近くを通っています。2〜3cmの差は測定のずれの範囲なので、何球か保存して見比べてください。イメージは、右ポケットの前へ真下に落とす、です。`);
  if (has(/手元|手が|手の|グリップ|腕/)) { const h = s.hand; if (F) o.push('手元：前に出ているかは、後ろからの動画で測ります。'); else if (!h) o.push('手元：この記録では測っていません。動画を選び直すと測れます。'); else {
      const a = n(h.max - h.ad), b = n(h.imp - h.ad); o.push(`手元：つま先からの距離は、構え${n(h.ad)}cm、バックスイングの途中で最大${n(h.max)}cm、当たる所${n(h.imp)}cmです。${a >= 9 ? `構えより${a}cm前（球の方）に出ています。` : '大きく前には出ていません。'}`);
      if (a >= 9) o.push('こうする：手だけで上げず、胸を回して手元を体の正面に保ちます。腰の高さで、手元がつま先の上あたりを通るのが目標です。');
      if (b >= 9) o.push(`当たる所でも、構えより${b}cm前です。${up >= 6 ? '体が起きて、手元が押し出されている可能性があります。胸を球に向けたまま打つ意識が、両方に効きます。' : 'お尻の位置を変えずに回ってみてください。'}`); } }
  if (has(/腰|お尻|おしり|尻|シャンク/) && !has(/腰の高さ/)) { const h = s.hip; o.push(F ? '腰：前に出ているかは、後ろからの動画で測ります。' : !h ? '腰：この記録では測っていません。動画を選び直すと測れます。' : `腰：下ろす途中（手が腰の高さ）で、右の腰は構えより${out(h.r)}、左の腰は${out(h.l)}、右ひざは${out(h.k)}です。数字が小さいほど、後ろに残せています。1〜2cmの差は測定のずれの範囲です。`); }
  if (has(/シャンク/)) { const h = s.hand, d = h ? n(h.imp - h.ad) : 0, l = !F && lost(s); o.push('シャンク：クラブの根元に当たった球です。体や手元が球の方へ出ると、起きやすくなります。', F ? '後ろからの動画で確かめられます。' : d >= 9 ? `この球は、当たる所の手元が構えより${d}cm前です。` : l ? 'この球は、腰や手元より、体の起き上がりが目立ちます。' : 'この球では、大きなずれは見つかりませんでした。シャンクした球の動画と比べてください。'); }
  if (has(/[膝]|ひざ|ヒザ/)) { if (F) o.push('ひざ：曲がりは、後ろからの動画で測ります。'); else if (v[1].kl == null) o.push('ひざ：この記録では測っていません。動画を選び直すと測れます。'); else { const l = n(v[1].kl - v[0].kl), r = n(v[1].kr - v[0].kr), g = x => (x >= 0 ? '＋' : '−') + Math.abs(x) + '度', same = has(/均等|同じ|両/);
      o.push(`ひざ：構えから一番上までに、左${g(l)}、右${g(r)}曲がりました。${same ? (Math.abs(l - r) <= 8 ? 'イメージどおり、ほぼ均等です。' : '均等ではなく、' + (l > r ? '左' : '右') + 'の方が多く曲がっています。') : ''}`);
      if (same && r >= 8) o.push('次の意識：両ひざをそろえるより、「右の股関節に乗って、左肩を回す」を優先します。右ひざは、構えの曲がりのままか少し伸びるくらいで構いません。両方を深く曲げると、腰が回りにくく、手で上げやすくなることがあります。'); } }
  if (has(/傾/) && has(/左/)) o.push(F ? `左への傾き：一番上は${fmt.tilt(v[1].tilt, 'front')}。${v[1].tilt >= 3 ? 'まだ左に傾いています。頭を球1個分だけ右に置いて構え、そのまま肩を回してみてください。' : '抑えられています。この意識を続けます。'}` : '左への傾き：左右の傾きは、後ろからの動画では測れません。同じ意識で、正面から1本撮ると確かめられます。');
  if (has(/頭/)) o.push(`頭：構えから一番上で${fmt.head(v[1].head, s.view)}、当たる所で${fmt.head(v[2].head, s.view)}。${Math.max(Math.abs(v[1].head), Math.abs(v[2].head)) < 5 ? 'ほぼ動いていません。' : '動いています。足の裏の真ん中で体重を受けたまま回ります。'}`);
  if (has(/前傾|起き|伸び上/)) { const l = !F && lost(s); o.push(F ? '前傾：後ろからの動画で測ります。' : l ? l.text + (q ? '手元が前に出たり、当たりが散ったりしやすい動きです。' : '') : '前傾：構えから当たる所まで、ほぼ保てています。'); }
  if (q && has(/直し|直す|直せ|治|なお|どうすれば|どうしたら|練習|ドリル/)) { const d = drillOf(s); if (d) o.push(`直し方は「${d.t}」。`, ...d.s.map((x, i) => `${i + 1}. ${x}`), '直った目安：' + d.g); else o.push('今回の動画では、直した方がいい大きなずれは見つかりませんでした。'); }
  if (q && has(/飛距離|距離|何ヤード|曲が(る|り|っ)|方向|スライス|フック|右に|左に/) && s.est && !has(/[膝]|ひざ/)) o.push(`球：推定${est(s)}y、${Math.abs(s.est.side) < est(s) * .04 ? 'ほぼ真っすぐ' : (s.est.side < 0 ? '左へ' : '右へ') + n(Math.abs(s.est.side)) + 'y'}です。`);
  if (!o.length) o.push(q ? 'この質問は、アプリの中だけでは答えられません。下のボタンで数字と質問をコピーして、クロードの会話に貼ってください。' : 'このイメージは、アプリだけでは確かめられませんでした。言葉は記録に残るので、良い球の時と見比べてください。');
  if (!q && !F && !has(/前傾|起き/)) { const l = lost(s); if (l) o.push(`次に1つだけ足すなら：${l.back ? 'バックスイングで、前傾したまま右のお尻を後ろへ引くこと' : '下ろす時に、当たるまで胸を球に向けておくこと'}。${l.text}`); }
  return o;
}
// 会話に貼るための文
function memo(s) {
  const v = [0, 1, 2].map(k => val(s, k)), l = [`スイングの質問です。`, `クラブ：${s.club}　場所：${s.place === 'range' ? '練習場' : '家のネット'}　撮影：${s.view === 'back' ? '後ろから' : '正面から'}`];
  if (s.est) l.push(`推定キャリー：${est(s)}y　横：${Math.round(s.est.side)}y（右が＋）　球の速さ：${Math.round(s.est.v)}m/s　打ち出し：${Math.round(s.est.th)}度`); if (s.yd > 0) l.push(`見えた着地点：${s.yd}y`); if (s.dir) l.push('方向：' + s.dir);
  v.forEach((m, k) => m && l.push(`${NAMES[k]}：${s.view === 'front' ? '背骨' : '前傾'}${fmt.tilt(m.tilt, s.view)}${k && m.head != null ? '、頭' + fmt.head(m.head, s.view) : ''}${s.view === 'back' && m.kl != null ? `、ひざ左${Math.round(m.kl)}度・右${Math.round(m.kr)}度` : ''}`));
  if (isPutt(s) && s.sc && ratio(s) != null && !(s.mk || []).includes(false)) l.push(`上げる時間÷下ろす時間：${ratio(s).toFixed(1)}`);
  if (s.hip) l.push(`下ろす途中の構えからの動き：${s.hip.h != null ? '手元' + out(s.hip.h) + '、' : ''}右の腰${out(s.hip.r)}、左の腰${out(s.hip.l)}、右ひざ${out(s.hip.k)}`);
  if (s.hand) l.push(`つま先から手元：構え${Math.round(s.hand.ad)}cm、途中の最大${Math.round(s.hand.max)}cm、当たる所${Math.round(s.hand.imp)}cm`);
  const S = score(s); if (S) l.push('点数：' + (S.all != null ? `合計${S.all}、` : '') + S.P.map(x => x.t + (x.s ?? '−')).join('、'));
  if (s.image) l.push('打った時のイメージ：' + s.image); l.push('質問：' + (s.ask || '')); return l.join('\n');
}
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
function showShot() {
  const s = cur; $('home').hidden = true; $('shot').hidden = false; $('ttl').textContent = s.club + '　' + (s.place === 'range' ? '練習場' : '家のネット');
  $('form').hidden = !s.sc; $('marks').hidden = !s.live; const few = !!s.old && !s.live && $('bar').hidden && !(film && film[0].b); $('againL').hidden = !few; $('few').hidden = !few || !s.sc; $('fNav').hidden = !s.live && !(film && film[0].b); $('fNo').hidden = $('fNav').hidden; $('three').hidden = !$('fNav').hidden;
  if (s.sc) {
    $('film').hidden = !film; if (film) showFrame();
    showScore(s); $('coach').replaceChildren(...coach(s).flatMap(([a, b]) => [el('dt', a), el('dd', b)]));
    $('talk').replaceChildren(...talk(s).map(t => { const l = el('li'); l.append(el('span', t.now), el('b', '→ ' + t.tip)); return l; })); const D = drillOf(s); $('drill').hidden = !D; if (D) { $('drillT').textContent = D.t + '（手順）'; $('drillS').replaceChildren(...D.s.map(t => el('li', t))); $('drillG').textContent = '直った目安：' + D.g; }
    showReply(); if (document.activeElement !== $('image')) $('image').value = s.image || ''; if (document.activeElement !== $('ask')) $('ask').value = s.ask || '';
    const G = shots.filter(o => o.good && o.id !== s.id && o.club === s.club && o.view === s.view && o.place === s.place), t = el('table'), r = (h, ...c) => { const x = el('tr'); for (const y of c) x.append(el(h ? 'th' : 'td', y)); t.append(x); };
    const cell = (k, q, a) => { const x = a.map(o => val(o, k)).filter(m => m && m[q] != null); return x.length ? fmt[q](avg(x.map(m => m[q])), s.view) : '−'; };
    r(1, '', 'この球', ...(G.length ? ['良い球' + G.length + '球'] : [])); for (const [k, q] of [[0, 'tilt'], [1, 'tilt'], [2, 'tilt'], [1, 'head'], [2, 'head']]) r(0, NAMES[k] + (q === 'tilt' ? 'の' + (s.view === 'front' ? '背骨' : '前傾') : 'の頭の動き'), cell(k, q, [s]), ...(G.length ? [cell(k, q, G)] : []));
    if (s.view === 'back' && !isPutt(s)) for (const [n, k] of [['下ろす途中の手元', 'h'], ['下ろす途中の右の腰', 'r']]) { const c = a => { const x = a.filter(o => o.hip && o.hip[k] != null); return x.length ? out(avg(x.map(o => o.hip[k]))) : '−'; }; r(0, n, c([s]), ...(G.length ? [c(G)] : [])); }
    $('cmp').replaceChildren(t, ...(G.length ? [] : [Object.assign(el('p', '同じクラブ・同じ向きで「良い球」を保存すると、横に並べて比べられます。'), { className: 'note' })]));
  }
  const rg = s.place === 'range', e = est(s); $('est').hidden = e == null;
  if (e != null) $('est').replaceChildren(el('span', '推定キャリー（球から着地点まで）'), el('b', e + 'y'), el('span', `${Math.round(e * .87)}〜${Math.round(e * 1.13)}yの間　${Math.abs(s.est.side) < e * .04 ? 'ほぼ真っすぐ' : (s.est.side < 0 ? '左へ' : '右へ') + Math.round(Math.abs(s.est.side)) + 'y'}`), el('br'), el('span', `球の速さ ${Math.round(s.est.v)}m/s　打ち出し ${Math.round(s.est.th)}度`));
  $('why').hidden = !s.why; $('why').textContent = s.why || ''; $('ydbox').hidden = !rg || isPutt(s); $('netnote').hidden = rg || e != null || isPutt(s); $('marks').open = $('marks').open || (isPutt(s) && !!s.mk && s.mk.includes(false)); $('marksT').textContent = isPutt(s) ? '場面を決める' : '場面がずれている時'; $('netnote').textContent = `この球の飛距離は、まだ動画から測れません。ふだんの${s.club}は${YD[s.club]}yです。`; $('dirT').textContent = rg ? '球の方向（見た通りに押す）' : '出だしの方向（見た感じ）';
  if (document.activeElement !== $('yd')) $('yd').value = s.yd ?? '';
  for (const b of $('dir').children) b.classList.toggle('on', b.dataset.d === s.dir);
  $('save').textContent = s.sc ? '一覧へ戻る（自動で保存済み）' : '保存する'; $('good').classList.toggle('on', !!s.good); $('good').textContent = s.good ? '★ 良い球' : '良い球にする';
}
// いまのコマを描く。背骨の線は、前後の測った位置からつなぐ
function showFrame() {
  const f = film[at], s = cur, c = $('still'), im = f.im, S = s.sc || []; $('fNo').textContent = `${at + 1} / ${film.length}コマ`; $('fw').max = film.length - 1; $('fw').value = at;
  const hit = S.findIndex(x => near(x.t) === at); $('fName').textContent = hit >= 0 ? NAMES[hit] : s.hip && near(s.hip.t) === at ? '下ろした腰の高さ' : s.hip && s.hip.ht && near(s.hip.ht) === at ? '下ろしたみぞおちの高さ' : f.t < S[0].t ? '構えの前' : f.t < S[1].t ? 'バックスイング' : f.t < S[2].t ? 'ダウンスイング' : '当たった後';
  const L = !f.src && s.line && s.line.length ? s.line : null; let g = null; if (L) { const k = L.findIndex(p => p[0] >= f.t); if (k > 0) { const p = L[k - 1], q = L[k], u = (f.t - p[0]) / (q[0] - p[0] || 1); g = p.map((x, i) => x + (q[i] - x) * u); } else g = k === 0 ? L[0] : L[L.length - 1]; }
  const paint = () => { if (!film || film[at] !== f) return; c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); $('fTilt').textContent = ''; if (!g) return;
    const W = c.width, H = c.height, a = [g[1] * W, g[2] * H], b = [g[3] * W, g[4] * H], e = [b[0] + (a[0] - b[0]) * 1.4, b[1] + (a[1] - b[1]) * 1.4]; x.lineCap = 'round';
    for (const [p, col, w] of [[[b[0], e[1]], '#fff', 3], [e, '#ffd23f', 6]]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.moveTo(...b); x.lineTo(...p); x.stroke(); }
    $('fTilt').textContent = (s.view === 'front' ? '背骨 ' : '前傾 ') + fmt.tilt(Math.atan2(a[0] - b[0], b[1] - a[1]) * 180 / Math.PI, s.view); };
  if (im.complete && im.naturalWidth) paint(); else im.onload = paint;
}
function go(d) { if (!film) return; at = Math.max(0, Math.min(film.length - 1, at + d)); showFrame(); }
async function openShot(s) {
  cur = { ...s, old: true }; if (s.sc) { let f = null; try { f = await store('readonly', o => o.get(s.id), 'films'); } catch (e) {} await setFilm(f ? f.F.map(x => ({ t: x.t, b: x.b || new Blob([x.a], { type: 'image/jpeg' }) })) : s.sc.map(x => ({ t: x.t, src: x.img }))); at = near(s.sc[0].t); } else await setFilm(null);
  showShot(); scrollTo(0, 0);
}
function showReply() { for (const [box, ul, r] of [['replyBox', 'reply', reply(cur, cur.image, false)], ['ansBox', 'ans', reply(cur, cur.ask, true)]]) { $(box).hidden = !r.length; $(ul).replaceChildren(...r.map(t => el('li', t))); } }
async function showHome() {
  setFilm(null); run++; cur = null; V.pause(); V.removeAttribute('src'); V.load(); say(''); $('bar').hidden = true; $('shot').hidden = true; $('home').hidden = false;
  try { shots = (await store('readonly', o => o.getAll())).sort((a, b) => b.id - a.id); } catch (e) { $('lh').textContent = 'この端末では記録を保存できません'; }
  for (const b of $('place').children) b.classList.toggle('on', b.dataset.p === set.place); for (const b of $('view').children) b.classList.toggle('on', b.dataset.v === set.view); $('club').value = set.club;
  const S = shots.filter(s => s.place === set.place && s.club === set.club), Y = S.map(dist0).filter(y => y > 0), D = d => S.filter(s => s.dir === d).length;
  $('sum').replaceChildren(); if (S.length) { const d = el('div'); d.className = 'num'; d.append(el('span', set.club + '　' + S.length + '球' + (Y.length ? 'の平均' : '')), el('b', Y.length ? Math.round(avg(Y)) + 'y' : '左' + D('左') + '・真' + D('真っすぐ') + '・右' + D('右')), el('span', Y.length ? '一番短い' + Math.min(...Y) + 'y〜一番長い' + Math.max(...Y) + 'y　左' + D('左') + '・真' + D('真っすぐ') + '・右' + D('右') : '')); $('sum').append(d); }
  $('lh').hidden = !shots.length;
  $('list').replaceChildren(...shots.slice(0, 60).map(s => { const b = el('button'); b.className = 'row'; if (s.sc) { const i = el('img'); i.src = s.sc[1].img; i.alt = ''; b.append(i); } const t = el('span'), d = new Date(s.id);
    t.append(el('b', (s.good ? '★ ' : '') + s.club + (s.yd > 0 ? '　' + s.yd + 'y' : est(s) ? '　推定' + est(s) + 'y' : '') + (s.dir ? '　' + s.dir : '')), `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}　${s.place === 'range' ? '練習場' : '家のネット'}`); b.append(t); b.onclick = () => openShot(s); return b; }));
}
const keep = () => { try { localStorage.setItem('swing-set', JSON.stringify(set)); } catch (e) {} };
$('club').append(...CLUBS.map(c => { const o = el('option', c); o.value = c; return o; }));
$('club').onchange = e => { set.club = e.target.value; keep(); showHome(); };
for (const b of $('place').children) b.onclick = () => { set.place = b.dataset.p; set.view = set.place === 'range' ? 'back' : 'front'; keep(); showHome(); };
for (const b of $('view').children) b.onclick = () => { set.view = b.dataset.v; keep(); showHome(); };
const start = () => { setFilm(null); cur = { id: Date.now(), ...set, yd: null, dir: '', good: false }; showShot(); scrollTo(0, 0); };
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { start(); analyse(f); } };
for (const b of $('three').children) b.onclick = () => { at = +b.dataset.k; showFrame(); };
$('again').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f && cur) { $('againL').hidden = $('few').hidden = true; scrollTo(0, 0); analyse(f).then(() => { if (cur && cur.live) say('自動で保存しました。'); else if (cur) $('againL').hidden = false; }); } };
$('plain').onclick = start;
$('fNext').onclick = () => go(1); $('fPrev').onclick = () => go(-1); $('fw').oninput = e => { at = +e.target.value; showFrame(); };
let busy = false, want = null;
async function move(t) { // 場面の時刻を変えて測り直す。動かしている間は最後の位置だけを使う
  want = t; if (busy || !cur.live) return; busy = true; const s = cur, k = scene;
  try { while (want != null && cur === s) { const x = Math.max(0, Math.min(V.duration - .02, want)); want = null; const f = await frame(x, true); if (cur === s) { s.rise = s.hand = s.hip = s.fol = null; s.sc[k] = { t: x, img: draw(f), m: measure(f.L) }; showShot(); } } } finally { busy = false; want = null; }
}
for (const b of $('mk').children) b.onclick = async () => { if (busy) return; scene = +b.dataset.k; if (cur.mk) cur.mk[scene] = true; b.textContent = '測っています'; await move(film[at].t); b.textContent = NAMES[+b.dataset.k]; soon(); };
$('ask').oninput = e => { cur.ask = e.target.value; showReply(); soon(); };
$('copy').onclick = async () => { const t = memo(cur), b = $('copy'); try { await navigator.clipboard.writeText(t); } catch (e) { const a = el('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } b.textContent = 'コピーしました。会話に貼ってください'; setTimeout(() => { b.textContent = '数字と質問をコピーする'; }, 4000); };
$('image').oninput = e => { cur.image = e.target.value; showReply(); soon(); };
$('yd').oninput = e => { cur.yd = +e.target.value || null; soon(); };
for (const b of document.querySelectorAll('[data-y]')) b.onclick = () => { cur.yd = cur.yd == null ? (est(cur) ?? YD[cur.club]) : Math.max(0, cur.yd + +b.dataset.y); $('yd').value = cur.yd; soon(); };
for (const b of $('dir').children) b.onclick = () => { cur.dir = cur.dir === b.dataset.d ? '' : b.dataset.d; showShot(); soon(); };
$('good').onclick = () => { cur.good = !cur.good; showShot(); soon(); };
// 測り終えたら自動で残す。あとから書き足した分も残す
let later = 0;
function same(s) { const o = s.old ? null : shots.find(x => x.id !== s.id && x.sc && x.club === s.club && x.view === s.view && x.place === s.place && x.sc.every((c, k) => Math.abs(c.t - s.sc[k].t) < .04)); if (o) { s.id = o.id; for (const k of ['yd', 'good', 'image', 'ask']) if (o[k]) s[k] = o[k]; if (o.yd > 0 && o.dir) s.dir = o.dir; } } // 同じ動画を選び直した時は、球を増やさず前の記録を新しくする
async function persist(films) { clearTimeout(later); if (!cur) return true; const s = { ...cur }, live = films && cur.live && film && film[0].b ? film : null; delete s.live; delete s.old; try { const F = live ? await Promise.all(live.map(async f => ({ t: f.t, a: await new Response(f.b).arrayBuffer() }))) : null; await store('readwrite', o => o.put(s)); if (F) try { await store('readwrite', o => o.put({ id: s.id, F }), 'films'); } catch (e) { alert('結果は保存しましたが、コマ送りの画像を保存できませんでした。端末の空き容量を確かめてください。'); } return true; } catch (e) { say('保存できませんでした。端末の空き容量を確かめてください。'); return false; } }
const soon = () => { clearTimeout(later); if (cur && cur.sc && $('bar').hidden) later = setTimeout(() => persist(false), 500); };
addEventListener('visibilitychange', () => { if (document.hidden && cur && cur.sc && $('bar').hidden) persist(false); });
$('save').onclick = async () => { const ok = await persist(false); scrollTo(0, 0); if (ok) showHome(); };
$('del').onclick = async () => { if (!confirm('この球を消しますか？元に戻せません。')) return; clearTimeout(later); try { const x = cur.id; await store('readwrite', o => o.delete(x)); await store('readwrite', o => o.delete(x), 'films'); } catch (e) {} scrollTo(0, 0); showHome(); };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) { const had = !!navigator.serviceWorker.controller; navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !cur) location.reload(); }); } // 新しい版が届いたら、一覧を見ている時だけ自動で切り替える
showHome();
