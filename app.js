'use strict';
const $ = id => document.getElementById(id);
const KEY = 'golf-caddie-v1', Y = 1.0936133;
const DIRS = ['左', 'やや左', '狙い\n通り', 'やや右', '右'];
const YARDS = { '1Wシム': 230, '1Wゼク': 200, '4U': 190, '5U': 180, '6U': 170, '6I': 160, '7I': 150, '8I': 140, '9I': 130, '9I½': 100, 'PW': 120, 'PW½': 90, 'AW': 100, 'AW70': 70, '52': 50, '56': 30 };
const LIES = ['フェアウェイ', 'ラフ', 'グリーン', 'バンカー', '木・林', 'OB・池'];
const CLUBS = '1Wシム 1Wゼク 4U 5U 6U 6I 7I 8I 9I 9I½ PW PW½ AW AW70 AW転 52 56'.split(' ');
// 以前の版の初期値。手で変えていなければ新しい初期値に入れ替える
const OLD_CLUBS = ['1Wシム 1Wゼク 4U 5U 6U 6I 7I 8I 9I 9I½ PW PW½ AW AW70 AW転 52 56', '1W 3W 5W 4U 5U 6I 7I 8I 9I 9I½ PW PW½ AW SW LW', '1Wシム 1Wゼク 4U 5U 6U 6I 7I 8I 9I 9I½ PW PW½ AW 52 56'];

// ---- 距離の計算 ----
const rad = d => d * Math.PI / 180;
function meters(a, b) {
  const s = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(s));
}
const yards = (a, b) => meters(a, b) * Y;
const ll = p => [COURSE.base[0] + p[0] / 1e6, COURSE.base[1] + p[1] / 1e6];
const GREENS = COURSE.holes.map(h => h.green.map(ll));
function centroid(poly) {
  const o = poly[0]; let A = 0, x = 0, y = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const px = p[1] - o[1], py = p[0] - o[0], qx = q[1] - o[1], qy = q[0] - o[0], k = px * qy - qx * py;
    A += k; x += (px + qx) * k; y += (py + qy) * k;
  }
  return [o[0] + y / (3 * A), o[1] + x / (3 * A)];
}
const CENTERS = GREENS.map(centroid);
// いまの位置からグリーン中央へ引いた線が、グリーンの縁と交わる手前と奥
function greenDist(pos, n) {
  const c = CENTERS[n], kx = Math.cos(rad(c[0])) * 111320, ky = 110950;
  const cx = (c[1] - pos[1]) * kx, cy = (c[0] - pos[0]) * ky, L = Math.hypot(cx, cy), mid = yards(pos, c);
  if (L < 1) return { mid, on: true };
  const ts = [], P = GREENS[n].map(p => [(p[1] - pos[1]) * kx, (p[0] - pos[0]) * ky]);
  for (let i = 0; i < P.length; i++) {
    const [ax, ay] = P[i], [bx, by] = P[(i + 1) % P.length], ex = bx - ax, ey = by - ay, det = ex * cy - ey * cx;
    if (Math.abs(det) < 1e-9) continue;
    const t = (ex * ay - ey * ax) / det, u = (cx * ay - cy * ax) / det;
    if (u >= 0 && u < 1) ts.push(t);
  }
  const fw = ts.filter(t => t > 0).sort((a, b) => a - b);
  const on = fw.length % 2 === 1;
  return { mid, on, front: on || !fw.length ? null : mid * fw[0], back: fw.length ? mid * fw[fw.length - 1] : null };
}

// ---- ホールの上での計算（単位はヤード。グリーン中央が原点、東がx、北がy） ----
const frame = n => { const c = CENTERS[n], kx = Math.cos(rad(c[0])) * 111320 * Y, ky = 110950 * Y; return { to: p => [(p[1] - c[1]) * kx, (p[0] - c[0]) * ky], from: q => [c[0] + q[1] / ky, c[1] + q[0] / kx] }; };
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function segNear(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)); return { q: [a[0] + t * dx, a[1] + t * dy], t }; }
function inside(p, P) { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < (P[j][0] - P[i][0]) * (p[1] - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; }
const polyDist = (p, P) => inside(p, P) ? 0 : Math.min(...P.map((a, i) => hyp(p, segNear(p, a, P[(i + 1) % P.length]).q)));
function crossings(a, b, P) { // 線分abが図形の縁と交わる所までの、aからの距離
  const r = []; for (let i = 0; i < P.length; i++) { const c = P[i], d = P[(i + 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], ex = d[0] - c[0], ey = d[1] - c[1], k = x * ey - y * ex; if (Math.abs(k) < 1e-9) continue;
    const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / k, u = ((c[0] - a[0]) * y - (c[1] - a[1]) * x) / k; if (t >= 0 && t <= 1 && u >= 0 && u < 1) r.push(t * hyp(a, b)); } return r;
}
const HOLES = COURSE.holes.map((h, n) => {
  const F = frame(n), line = h.line.map(p => F.to(ll(p))), cum = [0]; line[line.length - 1] = [0, 0];
  for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + hyp(line[i - 1], line[i]));
  const H = { F, line, cum, T: cum[cum.length - 1], green: GREENS[n].map(F.to) };
  H.haz = HAZARDS.map(([t, P]) => { const Q = P.map(p => F.to(ll(p))), m = Q.reduce((a, q) => [a[0] + q[0] / Q.length, a[1] + q[1] / Q.length], [0, 0]); return { t, P: Q, m }; })
    .map(z => ({ ...z, off: Math.min(...z.P.map(q => proj(H, q).off)) }));
  return H;
});
// 道のりから40y以内。ただしバンカーは、隣のホールの方が近ければ22y以内だけ
const closest = HAZARDS.map((_, i) => Math.min(...HOLES.map(H => H.haz[i].off)));
HOLES.forEach(H => { H.haz = H.haz.filter((z, i) => z.off < 40 && (z.t !== 'b' || z.off < 22 || z.off === closest[i])); });
// 道のりの上に落とした位置 s と、左右のずれ lat（右が正）、離れ off
function proj(H, p) {
  let best = null;
  for (let i = 1; i < H.line.length; i++) { const a = H.line[i - 1], b = H.line[i], { q, t } = segNear(p, a, b), off = hyp(p, q);
    if (!best || off < best.off) best = { off, s: H.cum[i - 1] + t * (H.cum[i] - H.cum[i - 1]), lat: Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * -off }; }
  return best;
}
function along(H, s) {
  let i = 1; while (i < H.line.length - 1 && s > H.cum[i]) i++;
  const a = H.line[i - 1], b = H.line[i], t = (s - H.cum[i - 1]) / (H.cum[i] - H.cum[i - 1]); return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}
// 高低差（ヤード、上りが正）。1y上るごとに1y長く、1y下るごとに1y短く見る
function rise(H, a, b) { const p = elev(H.F.from(a)), q = elev(H.F.from(b)); return p == null || q == null ? 0 : (q - p) * Y; }
function landing(H, B, d) { let s = proj(H, B).s; const end = H.T + 60; while (s < end && hyp(along(H, s), B) + rise(H, B, along(H, s)) < d) s += 1; return { p: along(H, s), s }; }
const NAME = { b: 'バンカー', w: '池', c: 'クリーク' };
const side = lat => lat > 8 ? '右' : lat < -8 ? '左' : '正面';
// クラブごとに、落ちる所・残り・危険をまとめる
function plan(H, B, k) {
  const d = S.yd[k], { p, s } = landing(H, B, d), rem = Math.round(hyp(p, [0, 0])), on = inside(p, H.green), over = !on && s > H.T, warn = [];
  for (const z of H.haz) {
    if (z.t !== 'b') { const c = crossings(B, p, z.P); if (c.length > 1 || (c.length && !inside(p, z.P))) warn.push(NAME[z.t] + '越え' + Math.round(Math.max(...c)) + 'y'); }
    if (polyDist(p, z.P) < 18) warn.push((inside(p, z.P) ? '' : side(proj(H, z.m).lat)) + NAME[z.t]);
  }
  let w = [...new Set(warn)];
  if (w.includes('左バンカー') && w.includes('右バンカー')) w = ['左右バンカー', ...w.filter(x => !/^[左右]バンカー$/.test(x))];
  if (w.some(x => x.startsWith('池越え'))) w.sort((x, y) => y.startsWith('池越え') - x.startsWith('池越え'));
  return { k, d, p, rem, play: Math.round(rem + rise(H, p, [0, 0])), on, over, warn: w };
}
function hazardList(H, B) {
  const s0 = proj(H, B).s, out = [];
  for (const z of H.haz) {
    if (Math.max(...z.P.map(q => proj(H, q).s)) < s0 + 8) continue;
    const near = polyDist(B, z.P), far = Math.max(...z.P.map(q => hyp(B, q))), sd = side(proj(H, z.m).lat);
    if (near > 260) continue;
    const m = out.find(o => o.t === z.t && o.sd === sd && near < o.far + 6 && far > o.near - 6);
    if (m) { m.near = Math.min(m.near, near); m.far = Math.max(m.far, far); m.m.push(z.m); } else out.push({ t: z.t, sd, near, far, m: [z.m] });
  }
  return out.sort((a, b) => a.near - b.near);
}

// ---- 保存 ----
const newRound = () => ({ id: Date.now(), course: COURSE.name, hole: 0, holes: COURSE.holes.map(() => ({ shots: [], putts: null, pen: 0, done: false })), pending: null, land: null, fin: false, cmp: [] });
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (S && S.clubs && OLD_CLUBS.includes(S.clubs.join(' '))) S.clubs = CLUBS;
if (!S || !S.cur) S = { clubs: CLUBS, cur: newRound(), past: [] };
const used = r => r.holes.some(h => h.shots.length || h.done || h.pen || h.putts != null) || r.cmp.length || r.pending || r.land;
if (S.cur.course !== COURSE.name) { // コースが替わった時：前のラウンドは残し、半日以内の続きがあれば戻す
  if (used(S.cur)) S.past.push(S.cur);
  const i = S.past.findIndex(r => r.course === COURSE.name && Date.now() - r.id < 12 * 36e5); S.cur = i >= 0 ? S.past.splice(i, 1)[0] : newRound();
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {}
}
if (!S.yd) S.yd = Object.fromEntries(S.clubs.filter(k => YARDS[k]).map(k => [k, YARDS[k]]));
// 12/26に届いた3本の距離。まだ空の時だけ入れる
if (!S.yd2) { for (const k of ['6I', '8I', 'PW']) if (S.clubs.includes(k) && !S.yd[k]) S.yd[k] = YARDS[k]; S.yd2 = true; }
if (!S.fav) S.fav = 100;
function save() {
  S.cur.holes.forEach((h, n) => h.shots.forEach(s => { s.miss = miss(n, s); })); // ずれも一緒に残す
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
  catch (e) { toast('保存できませんでした。すぐ書き出してください', 6000); return false; }
}
const H = () => S.cur.holes[S.cur.hole];

// ---- 位置 ----
let moving = false, fixes = [], watch = null, poll = 0, gpsErr = '';
function startGps() {
  if (!navigator.geolocation) { gpsErr = 'この端末では位置を使えません'; draw(); return; }
  if (watch !== null) return;
  const got = p => {
    gpsErr = '';
    if (p.coords.accuracy < 200) { const c = courseAt(p.coords.latitude, p.coords.longitude); if (c && c !== COURSE && !moving) { moving = true; toast(c.name + 'に切り替えます', 3000); setTimeout(() => useCourse(c.name), 1200); return; } }
    fixes.push({ la: p.coords.latitude, lo: p.coords.longitude, ac: p.coords.accuracy, t: Date.now() });
    fixes = fixes.slice(-12);
    tick();
  };
  const bad = e => {
    gpsErr = e.code === 1 ? '位置の利用が許可されていません。iPhoneの設定で許可してください' : '位置を取れません。空の開けた所で少し待ってください';
    drawDist();
  };
  watch = navigator.geolocation.watchPosition(got, bad, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  // 立ち止まると通知が来なくなる端末があるため、5秒ごとに取り直す
  poll = setInterval(() => navigator.geolocation.getCurrentPosition(got, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 8000 }), 5000);
}
function stopGps() { if (watch !== null) navigator.geolocation.clearWatch(watch); clearInterval(poll); watch = null; fixes = []; }
// 最新の位置。3秒以内かつ8m以内に、より誤差の小さいものがあればそちら。20秒より古い位置は使わない
function here() {
  const n = fixes[fixes.length - 1];
  if (!n || Date.now() - n.t > 20000) return null;
  return fixes.filter(f => n.t - f.t < 3000 && meters(pt(f), pt(n)) < 8).reduce((a, b) => b.ac <= a.ac ? b : a);
}
const pt = f => [f.la, f.lo];
// ボールの位置。地図で指定していればそこ、なければ今いる所
const ball = () => S.cur.ball ? { la: S.cur.ball[0], lo: S.cur.ball[1], ac: null, map: true } : here();
const near = f => f && yards(pt(f), CENTERS[S.cur.hole]) < 1500;
// 表示の起点。コースの外で開いた時は、ティーから見た見本を出す
function origin() { const b = ball(); return near(b) ? { p: pt(b) } : { p: ll(COURSE.holes[S.cur.hole].line[0]), demo: true }; }
let lock = null;
async function awake() { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.hidden) stopGps(); else { startGps(); awake(); draw(); } });

// ---- 表示 ----
let tt;
function toast(s, ms = 2200) { $('toast').textContent = s; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('toast').hidden = true; }, ms); }
const toGreen = h => h.shots.length + (h.more || 0); // グリーンまでの打数。more は、クラブを記録しなかった打数
const strokes = h => toGreen(h) + (h.putts || 0) + h.pen;
let bg = false; // 位置の更新による描き直しか
const tick = () => { bg = true; drawDist(); bg = false; };
function drawDist() {
  const n = S.cur.hole, H1 = HOLES[n], o = origin(), me = here(), set = (i, v) => { $(i).textContent = v == null ? '--' : Math.round(v); };
  const d = greenDist(o.p, n), g = $('gps'), e = me && Math.round(me.ac * Y), poor = me && me.ac > 10 && !S.cur.ball;
  set('c', d.mid); set('f', d.front); set('b', d.back);
  g.textContent = S.cur.ball ? '地図で決めたボールの位置から' : !me ? (gpsErr || '位置を確認しています') + '。ティーからの見本です' : o.demo ? 'コースの外です。ティーからの見本です' : '位置の誤差 ±' + e + 'y' + (poor ? '　ずれが大きめ' : '');
  g.className = (!me && gpsErr) || poor ? 'warn' : '';
  const B = H1.F.to(o.p);
  $('haz').replaceChildren(...hazardList(H1, B).slice(0, 4).map(z => {
    const l = document.createElement('li'), v = document.createElement('b'); l.className = z.t === 'b' ? 'b' : 'w';
    v.textContent = Math.round(z.near) + '〜' + Math.round(z.far); l.append((z.sd === '正面' ? '' : z.sd) + NAME[z.t] + ' ', v); return l;
  }));
  const up1 = Math.round(rise(H1, B, [0, 0])), play = Math.round(d.mid) + up1, sl = up1 ? (up1 > 0 ? '上り' : '下り') + Math.abs(up1) + 'y' : '高低差なし';
  $('slope').hidden = !!S.comp; $('slopeN').textContent = DEM && d.mid <= 240 ? play : ''; $('slopeT').textContent = !DEM ? '高低差は未反映' : d.mid <= 240 ? '打つ距離（' + sl + '）' : 'グリーンまで ' + sl;
  $('ptQ').style.order = d.mid <= 50 ? -1 : 1; $('all').style.order = $('clubs').style.order = 2; drawRows(H1, B, play); drawMap(H1, B, me);
  if (S.cur.pending) {
    const q = S.cur.pending, p = ball();
    $('flyT').textContent = q.club + 'で打った' + (p && q.from ? '：ここまで ' + Math.round(yards(pt(q.from), pt(p))) + 'y' : '');
  }
  if (!$('pad').hidden) {
    let t = '図を押すか、ボタンで動かしてください。'; if (S.cur.ball && near(me)) { const m = H1.F.to(pt(me)), u = up(m), w = [B[0] - m[0], B[1] - m[1]], f = Math.round(w[0] * u[0] + w[1] * u[1]), r = Math.round(w[0] * u[1] - w[1] * u[0]); t = '今いる所から ' + (f >= 0 ? 'グリーン側' : 'ティー側') + Math.abs(f) + 'y、' + (r >= 0 ? '右' : '左') + Math.abs(r) + 'y'; }
    $('padT').textContent = t;
  }
  drawBag(H1, me, d.mid, play);
  $('demS').textContent = '高低差：' + demMsg;
  const real = near(me) ? Math.round(greenDist(pt(me), n).mid) : '--';
  $('cmpNow').textContent = 'アプリの数字：' + real + 'y（' + (n + 1) + '番）';
}
let aheadY = 0;
const real1 = k => k.replace(/½|70|転/g, ''); // ハーフや打ち分けは、同じ1本として数える
function drawBag(H1, me, mid, rem) {
  if (!S.cur.ball) aheadY = 0;
  [...$('ahead').children].forEach(b => b.classList.toggle('on', +b.dataset.v === aheadY));
  const best = {}; for (const k of S.clubs) if (S.yd[k] && !k.startsWith('1W')) { const c = real1(k), e = Math.abs(S.yd[k] - aim(rem)); if (!best[c] || e < best[c].e) best[c] = { c, e, y: S.yd[k], half: k !== c }; }
  const three = Object.values(best).sort((a, b) => a.e - b.e).slice(0, 3).sort((a, b) => b.y - a.y);
  $('bagR').textContent = Math.round(mid); $('bagP').textContent = S.comp || Math.round(mid) === rem ? '' : '→ 打つ距離 ' + rem + 'y'; $('bagL').hidden = $('bag3').hidden = $('bagT').hidden = !!S.comp;
  $('cart').textContent = S.cur.ball && $('pad').hidden ? '球に着いた（今いる所で測る）' : S.comp ? 'カートから：球の位置を決める' : 'カートから：持っていく3本';
  $('bag3').replaceChildren(...three.map(x => { const d = document.createElement('div'), m = document.createElement('small'); m.textContent = x.y + 'y'; d.append(x.c, m); return d; }));
  $('bagT').textContent = !three.length ? '' : rem > 195 ? '1打では届かないので、約' + S.fav + 'y残す番手です'   : '打つ距離が ' + (three[three.length - 1].y - 5) + '〜' + (three[0].y + 5) + 'y なら、この中で合います';
}
const aim = r => r > 195 ? r - S.fav : r; // 届かない時は、残したい距離を残す番手
const up = p => { const L = Math.hypot(p[0], p[1]) || 1; return [-p[0] / L, -p[1] / L]; }; // グリーンの向き
let plans = [], rowSig = '', touched = 0;
addEventListener('pointerdown', () => { touched = Date.now(); }, true);
function drawRows(H1, B, mid) {
  const list = S.clubs.filter(k => S.yd[k] && S.yd[k] <= mid + 15 && !(k.startsWith('1W') && H().shots.length)).sort((a, b) => S.yd[b] - S.yd[a]);
  plans = S.comp ? [] : list.map(k => plan(H1, B, k));
  const all = plans, star = mid <= 195 ? undefined : all.filter(r => !r.on && !r.over && !r.warn.length && Math.abs(r.play - S.fav) <= 12).sort((a, b) => Math.abs(a.play - S.fav) - Math.abs(b.play - S.fav))[0];
  plans = all.slice(0, 6); if (star && !plans.includes(star)) plans.push(star); // ★は必ず見せる
  // 押している間や、数字が変わらない時は作り直さない（押した瞬間に消えるのを防ぐ）
  const sig = JSON.stringify([plans, star && star.k, S.fav, S.cur.hole]);
  plans.star = star;
  $('all').hidden = !!S.comp; $('clubs').hidden = !S.comp && !openAll; $('all').textContent = openAll ? 'ほかのクラブを閉じる' : 'ほかのクラブ';
  if (sig === rowSig || (bg && Date.now() - touched < 700)) return;
  rowSig = sig;
  $('rows').replaceChildren(...plans.map(r => {
    const x = btn('', hit(r.k)), sp = (c, t, tag = 'span') => { const q = document.createElement(tag); q.className = c; q.textContent = t; return q; };
    const a = sp('', r.k), y = sp('y', r.d + 'y'); a.append(y);
    const m = sp('r', ''); m.append(sp('', r.on || r.over ? '' : '残 ', 'small'), r.on ? 'グリーン' : r.over ? '奥へ' + r.rem : String(r.rem));
    if (r.on || r.over) m.style.fontSize = '19px'; else if (Math.abs(r.play - r.rem) >= 3) m.append(sp('y', '打つ距離' + r.play));
    const nx = r.on || r.over ? [] : S.clubs.filter(k => S.yd[k] >= 70 && !k.startsWith('1W') && Math.abs(S.yd[k] - r.play) <= 6);
    const e = sp('n', ''); if (r.warn.length) e.append(sp('bad', '⚠' + r.warn.slice(0, 2).join('・'), 'div'));
    if (r === star) e.append(sp('', '★約' + S.fav + '残し', 'div'));
    if (nx.length) e.append(sp('', '次 ' + nx.slice(0, 2).join('か'), 'div')); else if (!r.on && !r.over && r.play < 70) e.append(sp('', '次は加減', 'div'));
    if (r === star) x.classList.add('best');
    x.append(a, m, e); return x;
  }));
}
// 図：ティーからグリーンが上になるように回して描く
let view = null;
// 曲がる所：向きが15度以上変わる点。なければ、ゆるく曲がるホールの一番大きく変わる点。近い点どうしは1つにまとめる
function bends(H) {
  const a = []; for (let i = 1; i < H.line.length - 1; i++) { const [p, q, r] = H.line.slice(i - 1, i + 2), t = Math.abs(((Math.atan2(r[1] - q[1], r[0] - q[0]) - Math.atan2(q[1] - p[1], q[0] - p[0])) * 180 / Math.PI + 540) % 360 - 180); a.push({ p: q, s: H.cum[i], t }); }
  let v = a.filter(b => b.t >= 15); if (!v.length && a.reduce((s, b) => s + b.t, 0) >= 20) v = [a.slice().sort((x, y) => y.t - x.t)[0]];
  v.sort((x, y) => y.t - x.t); const o = []; for (const b of v) if (b.s > 90 && H.T - b.s > 60 && o.every(c => Math.abs(c.s - b.s) > 90)) o.push(b); return o.slice(0, 2);
}
// 図の中の文字。ほかの文字・球・グリーン・バンカーに重ならない所を探して置く
function placeLabels(L, solid, W, Ht) {
  const hit = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])), done = []; let o = '';
  for (const l of L) { const w = Math.max(...l.t.map(t => [...t].reduce((s, c) => s + (/[0-9]/.test(c) ? 8.6 : 14), 0))) + 4, h = l.t.length * 16 + 2; let best = null;
    for (const dx of [10, -10 - w, -w / 2]) for (let dy = -84; dy <= 84; dy += 6) { if (dx === -w / 2 && Math.abs(dy) < h / 2 + 8) continue; const x = l.x + dx, y = l.y + dy - h / 2, b = [x, y, x + w, y + h]; if (x < 4 || x + w > W - 4 || y < 4 || y + h > Ht - 4) continue;
      const c = Math.abs(dy) * 1.2 + done.reduce((s, q) => s + hit(b, q) * 9, 0) + solid.reduce((s, q) => s + hit(b, q) * 1.5, 0); if (!best || c < best.c) best = { c, b, dx }; }
    if (!best || done.some(q => hit(best.b, q) > 8)) continue; const b = best.b; done.push(b);
    const ex = Math.max(b[0], Math.min(b[2], l.x)), ey = Math.max(b[1], Math.min(b[3], l.y)); if (Math.hypot(ex - l.x, ey - l.y) > 12) o += `<path d="M${l.x.toFixed(1)} ${l.y.toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}" stroke="${l.c}" stroke-width="1.5"/>`;
    l.t.forEach((t, i) => { o += `<text x="${((b[0] + b[2]) / 2).toFixed(1)}" y="${(b[1] + 14 + i * 16).toFixed(1)}" text-anchor="middle" font-size="14" font-weight="800" fill="${l.c}" stroke="#10201a" stroke-width="3.5" stroke-linejoin="round" paint-order="stroke">${t}</text>`; }); }
  return o;
}
function drawMap(H1, B, me) {
  const box = $('map').getBoundingClientRect(), W = Math.round(box.width) || 196, Ht = Math.max(390, Math.round(box.height) || 390), t = H1.line[0], L = Math.hypot(t[0], t[1]), c = -t[1] / L, s = -t[0] / L;
  const rot = p => [p[0] * c - p[1] * s, -(p[0] * s + p[1] * c)]; // 画面はyが下向き
  const pts = [...H1.line, ...H1.green, B].map(rot), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs) - 25, x1 = Math.max(...xs) + 25, y0 = Math.min(...ys) - 18, y1 = Math.max(...ys) + 18;
  const k = Math.min(W / (x1 - x0), Ht / (y1 - y0)), ox = W / 2 - k * (x0 + x1) / 2, oy = Ht / 2 - k * (y0 + y1) / 2, P = p => { const q = rot(p); return [q[0] * k + ox, q[1] * k + oy]; };
  view = { inv: (u, v) => { const x = (u - ox) / k, y = -(v - oy) / k; return [x * c + y * s, -x * s + y * c]; } };
  const path = q => 'M' + q.map(p => P(p).map(v => v.toFixed(1)).join(' ')).join('L'), dot = (p, r, f, e = '') => { const q = P(p); return `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${r}" fill="${f}" ${e}/>`; };
  let o = `<path d="${path(H1.line)}" fill="none" stroke="#69b36d" stroke-width="${(32 * k).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  for (const z of H1.haz) o += `<path d="${path(z.P)}Z" fill="${z.t === 'b' ? '#f4dfa3' : '#4d9be6'}"${z.t === 'b' ? ' stroke="#f4dfa3" stroke-width="1.5"' : ''}/>`;
  o += `<path d="${path(H1.green)}Z" fill="#d2ffb8" stroke="#10201a"/>`;
  const lab = [], s0 = proj(H1, B).s, bb = q => { const v = q.map(P), x = v.map(p => p[0]), y = v.map(p => p[1]); return [Math.min(...x) - 2, Math.min(...y) - 2, Math.max(...x) + 2, Math.max(...y) + 2]; }, solid = [bb(H1.green), ...H1.haz.map(z => bb(z.P)), (q => [q[0] - 9, q[1] - 9, q[0] + 9, q[1] + 9])(P(B))];
  for (const b of bends(H1)) if (b.s > s0 + 25) { const q = P(b.p), d = Math.round(hyp(B, b.p)), g = Math.round(hyp(b.p, [0, 0])); o += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="5" fill="#fff" stroke="#10201a" stroke-width="2"/>`; solid.push([q[0] - 6, q[1] - 6, q[0] + 6, q[1] + 6]); lab.push({ x: q[0], y: q[1], t: ['曲がり' + d, '残' + g], c: '#fff' }); }
  for (const z of hazardList(H1, B).slice(0, 5)) { const v = z.m.map(P), q = v.reduce((a, p) => [a[0] + p[0] / v.length, a[1] + p[1] / v.length], [0, 0]); lab.push({ x: q[0], y: q[1], t: z.near < 1 ? ['越え' + Math.round(z.far)] : ['まで' + Math.round(z.near), '越え' + Math.round(z.far)], c: z.t === 'b' ? '#ffe9a8' : '#b5dcff' }); }
  // 目印が少ないホールは、グリーンまで残り150と100になる所に線を引き、そこまでの距離を出す
  if (lab.length < 2) for (const m of [150, 100]) { if (hyp(B, [0, 0]) < 250) continue; let s = H1.T; while (s > s0 && hyp(along(H1, s), [0, 0]) < m) s -= 1; if (s <= s0 + 30) continue;
    const a = along(H1, s), b = along(H1, Math.min(H1.T, s + 4)), w = hyp(a, b) || 1, n = [-(b[1] - a[1]) / w * 16, (b[0] - a[0]) / w * 16], q = P(a); o += `<path d="${path([[a[0] + n[0], a[1] + n[1]], [a[0] - n[0], a[1] - n[1]]])}" stroke="#fff" stroke-width="2"/>`; lab.push({ x: q[0], y: q[1], t: ['残' + m, 'まで' + Math.round(hyp(B, a))], c: '#fff' }); }
  const r = plans.star || plans.find(q => q.on);
  if (r) { const q = P(r.p); o += `<path d="${path([B, r.p, [0, 0]])}" fill="none" stroke="#fff" stroke-width="2" stroke-dasharray="4 4"/>${dot(r.p, 6, '#c2410c', 'stroke="#fff" stroke-width="2"')}`; if (!r.on) lab.push({ x: q[0], y: q[1], t: ['残' + r.rem], c: '#fff' }); }
  if (S.cur.ball && near(me)) o += dot(H1.F.to(pt(me)), 5, '#1d4ed8', 'stroke="#fff" stroke-width="2"');
  o += dot(B, 7, '#fff', 'stroke="#10201a" stroke-width="3"') + placeLabels(lab, solid, W, Ht);
  $('map').setAttribute('viewBox', `0 0 ${W} ${Ht}`); $('map').innerHTML = o;
}
function draw() {
  const c = S.cur, h = H();
  $('hn').textContent = (c.hole + 1) + '番 パー' + COURSE.par[c.hole];
  $('hs').textContent = h.done ? 'スコア ' + strokes(h) : c.fin ? 'パット数を入れる' : 'いま ' + h.shots.length + '打・次は' + (h.shots.length + 1) + '打目';
  $('pick').hidden = !$('pad').hidden || !!(c.pending || c.land || c.fin || h.done);
  $('fly').hidden = !c.pending || !!c.land;
  $('inc').hidden = !!(c.fin || h.done); $('bkQ').textContent = h.bunk || 0; $('pnQ').textContent = h.pen; $('bkQm').style.opacity = h.bunk ? 1 : .35; $('pnQm').style.opacity = h.pen ? 1 : .35; $('fixH').hidden = !h.done || c.fin;
  $('rec').hidden = !c.land;
  $('fin').hidden = !c.fin;
  $('toFin').disabled = !!(c.fin || h.done);
  $('toFin').style.opacity = $('toFin').disabled ? .4 : 1;
  if (c.land) {
    $('recT').textContent = c.pending.club + (c.land.dist == null ? '：距離は測れませんでした' : '：' + c.land.dist + 'y');
    $('dirBox').hidden = c.land.dir != null; $('lieBox').hidden = c.land.dir == null;
  }
  if (c.fin) {
    [...$('putts').children].forEach((b, i) => b.classList.toggle('on', h.putts === i));
    $('on').textContent = toGreen(h) + '打'; $('pen').textContent = '罰打 ' + h.pen; $('bk').textContent = 'バンカー ' + (h.bunk || 0);
    $('done').textContent = h.putts == null ? 'パット数を選ぶ' : toGreen(h) < 1 ? 'グリーンまでの打数を入れる' : 'スコア ' + strokes(h) + (h.done ? ' に直す' : ' で次へ');
    $('done').disabled = h.putts == null || toGreen(h) < 1; $('done').style.opacity = $('done').disabled ? .5 : 1;
  }
  $('logT').hidden = !h.shots.some(s => miss(c.hole, s)); drawLog(c, h);
  drawDist();
}
// 狙いからのずれ（ヤード）。届く距離ならグリーン中央、届かない時は道のりの上で、その番手の距離の所を狙いとする
function miss(n, s) {
  const d = S.yd[s.club]; if (!s.from || !s.to || s.dist == null || s.dist < 3 || (d && s.dist > Math.max(d * 1.4, d + 40))) return null;
  if ((s.from.ac || 0) > 15 || (s.to.ac || 0) > 15) return null;
  const H1 = HOLES[n], A = H1.F.to(pt(s.from)), T = H1.F.to(pt(s.to)), g = hyp(A, [0, 0]), aim = !d ? (g < 120 ? [0, 0] : null) : g <= d + 20 ? [0, 0] : landing(H1, A, d).p; if (!aim) return null;
  const L = hyp(A, aim); if (L < 3) return null; const u = [(aim[0] - A[0]) / L, (aim[1] - A[1]) / L], w = [T[0] - A[0], T[1] - A[1]];
  return { lat: Math.round(w[0] * u[1] - w[1] * u[0]), lon: Math.round(w[0] * u[0] + w[1] * u[1] - L), green: aim[0] === 0 && aim[1] === 0, full: !!d && L >= d * .85 };
}
const missText = m => !m ? '' : [Math.abs(m.lat) < 5 ? '左右なし' : (m.lat > 0 ? '右' : '左') + Math.abs(m.lat) + 'y', Math.abs(m.lon) < 5 ? '距離ぴったり' : (m.lon > 0 ? '奥' : '手前') + Math.abs(m.lon) + 'y'].join('・');
const sums = a => a.reduce((t, h) => ({ n: t.n + 1, all: t.all + strokes(h), on: t.on + toGreen(h), putt: t.putt + (h.putts || 0), pen: t.pen + h.pen, bunk: t.bunk + (h.bunk || 0) }), { n: 0, all: 0, on: 0, putt: 0, pen: 0, bunk: 0 });
// ---- 打った一覧。行を押すと、その1打を直せる ----
let ed = null, edHole = -1, edSure = 0;
const relink = (a, to) => { a.to = to; a.dist = a.from && to ? Math.round(yards(pt(a.from), pt(to))) : null; };
function drawLog(c, h) {
  if (edHole !== c.hole) { ed = null; edHole = c.hole; } if (ed != null && ed >= h.shots.length) ed = null;
  const out = []; $('logH').hidden = !h.shots.length;
  h.shots.forEach((s, i) => {
    const r = li((i + 1) + '. ' + s.club + (s.dist == null ? '' : s.dist < 3 ? ' 距離なし' : ' ' + s.dist + 'y'), (missText(miss(c.hole, s)) || [s.dir, s.lie].filter(x => x && x !== '記録なし').join('・')) + '　✎'); r.style.cursor = 'pointer'; r.onclick = () => { ed = ed === i ? null : i; edSure = 0; draw(); };
    if (ed !== i) { out.push([r]); return; }
    r.className = 'sel'; const box = document.createElement('li'), t = document.createElement('p'), g = document.createElement('div'), k = document.createElement('div'); box.className = 'edit'; t.textContent = (i + 1) + '打目のクラブを選び直す'; g.className = 'g4'; k.className = 'g2';
    const fix = (fn, m) => act(() => { fn(); toast(m); });
    g.replaceChildren(...S.clubs.map(x => { const b = btn(x, fix(() => { s.club = x; ed = null; }, (i + 1) + '打目を' + x + 'に直しました')); b.classList.toggle('on', x === s.club); return b; }), btn('パター', fix(() => { cut(h, i); h.putts = Math.min(9, (h.putts || 0) + 1); ed = null; if (!h.done) c.fin = true; }, 'パットに移しました')));
    const del = btn(edSure ? 'もう一度押すと消えます' : 'この1打を消す', () => { if (!edSure) { edSure = 1; draw(); return; } edSure = 0; fix(() => { cut(h, i); ed = null; }, (i + 1) + '打目を消しました')(); }); if (edSure) del.style.cssText = 'background:#c2410c;color:#fff';
    k.append(btn('この後に1打足す', fix(() => { const n = { club: s.club, dist: null, dir: '', lie: s.lie, from: null, to: s.to, t: s.t }; s.to = null; s.dist = null; s.lie = ''; s.dir = ''; h.shots.splice(i + 1, 0, n); if ((h.more || 0) > 0) h.more--; ed = i + 1; }, '足しました。クラブを選んでください')), del);
    box.append(t, g, k, btn('閉じる', () => { ed = null; draw(); })); out.push([r, box]);
  });
  $('log').replaceChildren(...out.reverse().flat());
}
// 1打を消して、前の球の行き先をつなぎ直す
function cut(h, i) { const [x] = h.shots.splice(i, 1), q = h.shots[i - 1]; if (q) { relink(q, x.to); if (x.lie) q.lie = x.lie; } }
function li(a, b) { const e = document.createElement('li'); for (const t of [a, b]) { const s = document.createElement('span'); s.textContent = t; e.append(s); } return e; }
function btn(t, f) { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b; }
const act = f => () => { f(); save(); draw(); };
// クラブを押す＝1打。前の1打の距離は、次のクラブ（またはグリーン）を押した所までで測る
let hitAt = 0;
function reach(p, lie) { const s = H().shots.at(-1); if (!s || s.to !== null || !p) { if (s && lie && !s.lie) s.lie = lie; return; } s.to = p; s.dist = s.from ? Math.round(yards(pt(s.from), pt(p))) : null; if (lie) s.lie = lie; }
const hit = k => () => { if (Date.now() - hitAt < 1000) return; hitAt = Date.now(); act(() => {
  const f = ball(); reach(f); H().shots.push({ club: k, dist: null, dir: '', lie: '', from: f, to: null, t: Date.now() });
  S.cur.ball = null; aheadY = 0; $('pad').hidden = true; openAll = false; toast(toGreen(H()) + '打目：' + k + '（違ったら「1つ戻す」）', 2600); scrollTo(0, 0); })(); };
let openAll = false;
function drawClubs() { $('clubs').replaceChildren(...S.clubs.map(k => btn(k, hit(k)))); }
$('all').onclick = () => { openAll = !openAll; drawDist(); };

// ---- カートからボールの位置を決める ----
$('ahead').replaceChildren(...[0, 20, 40, 60, 80, 100].map(v => { const b = btn(v ? v + 'y先' : '真横', () => {
  const m = here(), H1 = HOLES[S.cur.hole]; if (!near(m)) return toast(m ? 'コースの外です' : '位置を確認しています');
  S.cur.ball = H1.F.from(along(H1, Math.min(H1.T, proj(H1, H1.F.to(pt(m))).s + v))); aheadY = v; save(); draw(); }); b.dataset.v = v; return b; }));
const atBall = act(() => { S.cur.ball = null; aheadY = 0; $('pad').hidden = true; });
$('cart').onclick = () => { if ($('pad').hidden && S.cur.ball) return atBall(); $('pad').hidden = !$('pad').hidden; draw(); };
$('padOk').onclick = () => { $('pad').hidden = true; draw(); };
$('padX').onclick = atBall;
$('map').onclick = e => { if ($('pad').hidden || !view) return; const r = $('map').getBoundingClientRect(), v = $('map').viewBox.baseVal, F = HOLES[S.cur.hole].F; S.cur.ball = F.from(view.inv((e.clientX - r.left) * v.width / r.width, (e.clientY - r.top) * v.height / r.height)); aheadY = null; save(); draw(); };

// ---- 1打の記録：着いた → 方向 → 場所 ----
$('arrive').onclick = act(() => {
  const p = ball(), q = S.cur.pending;
  S.cur.land = { to: p, dist: p && q.from ? Math.round(yards(pt(q.from), pt(p))) : null, dir: null };
});
$('cancel').onclick = act(() => { S.cur.pending = null; });
$('dirs').append(...DIRS.map(d => btn(d, act(() => { S.cur.land.dir = d.replace('\n', ''); }))));
$('lies').append(...LIES.map(l => btn(l, act(() => {
  const c = S.cur, h = H();
  h.shots.push({ club: c.pending.club, dist: c.land.dist, dir: c.land.dir, lie: l, from: c.pending.from, to: c.land.to, t: Date.now() });
  c.pending = c.land = null;
  if (l === 'OB・池') { h.pen++; toast('罰打を1つ足しました'); } else toast('保存しました');
  if (l === 'グリーン') c.fin = true;
}))));
$('putts').append(...[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => btn(String(n), act(() => { H().putts = n; }))));
// 記録の途中の1打を、分かっている所まででしまう
function keep(lie) {
  const c = S.cur; if (!c.pending) { c.land = null; return; }
  const p = c.land ? c.land.to : lie === 'グリーン' ? ball() : null, d = c.land ? c.land.dist : p && c.pending.from ? Math.round(yards(pt(c.pending.from), pt(p))) : null;
  H().shots.push({ club: c.pending.club, dist: d, dir: c.land && c.land.dir || '記録なし', lie, from: c.pending.from, to: p, t: Date.now() }); c.pending = c.land = null;
}
$('bkP').onclick = act(() => { H().bunk = (H().bunk || 0) + 1; });
$('bkM').onclick = act(() => { H().bunk = Math.max(0, (H().bunk || 0) - 1); });
$('bkQp').onclick = act(() => { H().bunk = (H().bunk || 0) + 1; }); $('bkQm').onclick = act(() => { H().bunk = Math.max(0, (H().bunk || 0) - 1); });
$('pnQp').onclick = act(() => { H().pen++; }); $('pnQm').onclick = act(() => { H().pen = Math.max(0, H().pen - 1); });
$('fixH').onclick = act(() => { S.cur.fin = true; });
$('penP').onclick = act(() => { H().pen++; });
$('penM').onclick = act(() => { H().pen = Math.max(0, H().pen - 1); });
$('toFin').onclick = act(() => { reach(ball(), 'グリーン'); S.cur.ball = null; $('pad').hidden = true; if (toGreen(H()) < 1) H().more = 1 - H().shots.length; S.cur.fin = true; });
const putt = () => { if (Date.now() - hitAt < 700) return; hitAt = Date.now(); act(() => {
  const h = H(); if (!S.cur.fin) { reach(ball(), 'グリーン'); S.cur.ball = null; $('pad').hidden = true; if (toGreen(h) < 1) h.more = 1 - h.shots.length; S.cur.fin = true; }
  h.putts = Math.min(9, (h.putts || 0) + 1); toast(h.putts + 'パット目'); })(); };
$('ptQ').onclick = $('ptP').onclick = putt;
$('onP').onclick = act(() => { const h = H(); h.more = (h.more || 0) + 1; });
$('onM').onclick = act(() => { const h = H(); if (toGreen(h) > 1) h.more = (h.more || 0) - 1; });
$('done').onclick = act(() => { const fix = H().done; H().done = true; S.cur.fin = false; S.cur.ball = null; $('pad').hidden = true; if (S.cur.ret != null || fix) { const r = S.cur.ret; S.cur.ret = null; if (r != null && r !== S.cur.hole) { S.cur.hole = r; toast('直しました'); return; } if (fix) { toast('直しました'); return; } } if (S.cur.hole < 17) S.cur.hole++; else toast('お疲れさまでした。メニューから書き出してください', 5000); });
$('undo').onclick = act(() => {
  const c = S.cur, h = H();
  if (c.land) { if (c.land.dir != null) c.land.dir = null; else c.land = null; }
  else if (c.pending) c.pending = null;
  else if (h.done && !c.fin) c.fin = true;
  else if (h.done) c.fin = false;
  else if (c.fin && h.putts != null) h.putts = null;
  else if (c.fin) { c.fin = false; h.more = 0; const s = h.shots.at(-1); if (s && s.lie === 'グリーン') { s.to = null; s.dist = null; s.lie = ''; } }
  else if (h.shots.length) { const s = h.shots.pop(), q = h.shots.at(-1); if (q) { q.to = null; q.dist = null; } if (s.lie === 'OB・池') h.pen = Math.max(0, h.pen - 1); toast('最後の1打を消しました'); }
  else if (c.fin) c.fin = false;
  else toast('戻すものがありません');
});
const move = d => act(() => {
  const c = S.cur;
  c.fin = false; c.ret = null; c.ball = null; $('pad').hidden = true; c.hole = (c.hole + d + 18) % 18;
});
$('prev').onclick = move(-1); $('next').onclick = move(1);

// ---- メニュー ----
function show(v) { v = v === true ? 'more' : v || 'play'; for (const k of ['play', 'sheet', 'more']) $(k).hidden = k !== v; if (v === 'more') drawMore(); else if (v === 'sheet') drawSheet(); else draw(); scrollTo(0, 0); }
for (const b of document.querySelectorAll('.tP')) b.onclick = () => show('play');
for (const b of document.querySelectorAll('.tS')) b.onclick = () => show('sheet');
$('menu').onclick = () => show(true); $('back').onclick = () => show(false);
// 番手ごとの平均。距離は、その番手の距離を狙った球だけで出す
function drawClubAvg() {
  const G = {}; S.cur.holes.forEach((h, n) => h.shots.forEach(s => { const m = miss(n, s); if (m) (G[s.club] = G[s.club] || []).push({ ...m, dist: s.dist }); }));
  const av = a => a.reduce((x, y) => x + y, 0) / a.length, cell = (t, sub) => { const e = document.createElement('td'); e.textContent = t; if (sub) { const q = document.createElement('small'); q.textContent = sub; e.append(q); } return e; }, tr = (...c) => { const r = document.createElement('tr'); r.append(...c); return r; };
  const word = (v, a, b) => Math.abs(v) < 1 ? '0' : (v > 0 ? a : b) + Math.abs(Math.round(v)), count = (L, a, b) => { const p = L.filter(x => x >= 5).length, q = L.filter(x => x <= -5).length; return [p && a + p + '球', q && b + q + '球'].filter(Boolean).join(' ') || '5y以内'; };
  const keys = [...S.clubs.filter(k => G[k]), ...Object.keys(G).filter(k => !S.clubs.includes(k))], head = document.createElement('tr'); for (const t of ['番手', '球数', '平均距離', '左右', '奥・手前']) { const e = document.createElement('th'); e.textContent = t; head.append(e); }
  $('clubNo').hidden = keys.length > 0; $('clubT').hidden = !keys.length;
  $('clubAvg').replaceChildren(...(keys.length ? [head, ...keys.map(k => { const a = G[k], F = a.filter(x => x.full), lat = a.map(x => x.lat), lon = a.map(x => x.lon); return tr(cell(k), cell(a.length), cell(F.length ? Math.round(av(F.map(x => x.dist))) + 'y' : '−', S.yd[k] ? 'いつも' + S.yd[k] : ''), cell(word(av(lat), '右', '左'), count(lat, '右', '左')), cell(word(av(lon), '奥', '手前'), count(lon, '奥', '手前'))); })] : []));
}
function drawSheet() {
  drawClubAvg();
  const q = sums(S.cur.holes.filter(h => h.done)), d = q.all - S.cur.holes.reduce((x, h, i) => x + (h.done ? COURSE.par[i] : 0), 0), e = (t, x, c) => { const n = document.createElement(t); n.textContent = x; if (c) n.className = c; return n; }, k = e('div', '', 'k');
  for (const [n, v] of [['グリーンまで', q.on], ['パット', q.putt], ['罰打', q.pen], ['バンカー', q.bunk]]) { const c = e('span', n); c.prepend(e('b', v)); k.append(c); }
  $('sum').replaceChildren(e('div', COURSE.name + '　' + q.n + 'ホール終了'), e('div', q.all + '打', 'big'), e('div', q.n ? 'パーとの差 ' + (d > 0 ? '＋' + d : d < 0 ? '−' + -d : '±0') : 'まだ終わったホールがありません'), k);
  const row = (v, t = 'td') => { const r = document.createElement('tr'); for (const x of v) { const e = document.createElement(t); e.textContent = x; r.append(e); } return r; };
  const tot = (name, from, to) => { const a = S.cur.holes.slice(from, to), z = sums(a.filter(h => h.done)), r = row([name, COURSE.par.slice(from, to).reduce((x, y) => x + y), z.n ? z.all : '−', z.n ? z.on : '−', z.n ? z.putt : '−', z.n ? z.pen : '−', z.n ? z.bunk : '−']); r.className = 'sum'; return r; };
  const one = (h, i) => { const r = row([i + 1, COURSE.par[i], ...(h.done ? [strokes(h), toGreen(h), h.putts, h.pen, h.bunk || 0] : ['−', '−', '−', '−', '−'])]); r.onclick = () => { const c = S.cur; if (c.hole !== i || !h.done) { if (c.ret == null) c.ret = c.hole; } c.hole = i; c.ball = null; if (!h.done && toGreen(h) < 1) h.more = 1 - h.shots.length; c.fin = true; save(); show(false); $('fin').scrollIntoView(); }; return r; };
  const R = S.cur.holes.map(one); $('score').replaceChildren(row(['番', 'パー', '打数', 'グリーンまで', 'パット', '罰打', 'バンカー'], 'th'), ...R.slice(0, 9), tot('OUT', 0, 9), ...R.slice(9), tot('IN', 9, 18), tot('合計', 0, 18));
}
function drawMore() {
  drawDist();
  $('cl').value = S.clubs.map(k => k + (S.yd[k] ? ' ' + S.yd[k] : '')).join('\n'); $('fav').value = S.fav;
  $('comp').textContent = S.comp ? '競技モード：入（押すと切）' : '競技モード：切（押すと入）'; $('comp').className = S.comp ? 'on' : '';
  $('cmpLog').replaceChildren(...S.cur.cmp.map(c => li(c.hole + '番 アプリ' + c.app + 'y（±' + c.acc + '）', [c.t9 ? 'T9 ' + c.t9 : '', c.pole ? '杭 ' + c.pole : ''].filter(Boolean).join(' / '))));
}
$('cmpSave').onclick = () => {
  const p = here(), t9 = +$('t9').value || null, pole = +$('pole').value || null;
  if (!near(p)) return toast('コースの中で、位置が取れてから使ってください');
  if (!t9 && !pole) return toast('T9か杭の数字を入れてください');
  S.cur.cmp.push({ hole: S.cur.hole + 1, app: Math.round(greenDist(pt(p), S.cur.hole).mid), acc: Math.round(p.ac * Y), t9, pole, at: p });
  $('t9').value = $('pole').value = ''; if (save()) toast('記録しました'); drawMore();
};
$('clSave').onclick = () => {
  const a = $('cl').value.split('\n').map(l => l.trim().split(/[\s　]+/)).filter(l => l[0]).slice(0, 24);
  if (!a.length) return toast('クラブを1つ以上入れてください');
  S.clubs = [...new Set(a.map(l => l[0]))]; S.yd = Object.fromEntries(a.filter(l => +l[1] > 0 && +l[1] < 400).map(l => [l[0], +l[1]]));
  if (save()) toast('クラブを保存しました'); drawClubs(); drawMore();
};
$('comp').onclick = () => { S.comp = !S.comp; save(); drawMore(); };
$('fav').onchange = () => { const v = +$('fav').value; if (v >= 50 && v <= 180) { S.fav = v; if (save()) toast('保存しました'); } else drawMore(); };
let sure = 0;
$('fresh').onclick = () => {
  if (Date.now() - sure > 4000) { sure = Date.now(); $('fresh').textContent = 'もう一度押すと始まります'; setTimeout(() => { $('fresh').textContent = '新しいラウンドを始める'; }, 4000); return; }
  sure = 0; if (S.cur.holes.some(h => h.shots.length || h.done) || S.cur.cmp.length) S.past.push(S.cur);
  S.cur = newRound(); save(); show(false);
};
const dump = () => JSON.stringify({ app: 'golf-caddie', v: 1, exported: new Date().toISOString(), clubs: S.clubs, yards: S.yd, rounds: [...S.past, S.cur] });
$('exp').onclick = async () => {
  const d = new Date(), z = n => String(n).padStart(2, '0'), name = `golf_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`;
  const file = new File([dump()], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
$('copy').onclick = async () => { try { await navigator.clipboard.writeText(dump()); toast('コピーしました'); } catch (e) { toast('コピーできませんでした'); } };

// ---- 圏外の準備 ----
function off(ok, s) { $('off').textContent = s; $('off').className = ok ? '' : 'warn'; }
off(false, '圏外で使う準備ができていません。電波のある所で開き直してください');
if ('serviceWorker' in navigator) {
  // 新しい版に入れ替わったら開き直す（初回は除く）。記録は保存済みなので消えない
  if (navigator.serviceWorker.controller) navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(() => off(true, '圏外で使う準備ができています'));
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

if (S.cur.pending) { keep('記録なし'); save(); } // 前の版の途中の1打
drawClubs(); draw(); startGps(); awake();
setInterval(() => { if (!document.hidden) tick(); }, 2000);
loadDem(drawDist);
addEventListener('online', () => { if (!DEM && demMsg !== '読み込んでいます') loadDem(drawDist); });
$('cn').textContent = COURSE.name; $('part').hidden = !COURSE.part;
$('courses').replaceChildren(...COURSES.map(c => { const b = document.createElement('button'); b.textContent = c.name; b.classList.toggle('on', c === COURSE); b.onclick = () => { if (c !== COURSE) useCourse(c.name); }; return b; }));
