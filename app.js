'use strict';
const $ = id => document.getElementById(id);
const KEY = 'golf-caddie-v1', Y = 1.0936133;
const DIRS = ['左', 'やや左', '狙い\n通り', 'やや右', '右'];
const LIES = ['フェアウェイ', 'ラフ', 'グリーン', 'バンカー', '木・林', 'OB・池'];
const CLUBS = '1Wシム 1Wゼク 4U 5U 6U 6I 7I 8I 9I 9I½ PW PW½ AW AW70 AW転 52 56'.split(' ');
// 以前の版の初期値。手で変えていなければ新しい初期値に入れ替える
const OLD_CLUBS = ['1W 3W 5W 4U 5U 6I 7I 8I 9I 9I½ PW PW½ AW SW LW', '1Wシム 1Wゼク 4U 5U 6U 6I 7I 8I 9I 9I½ PW PW½ AW 52 56'];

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

// ---- 保存 ----
const newRound = () => ({ id: Date.now(), course: COURSE.name, hole: 0, holes: COURSE.holes.map(() => ({ shots: [], putts: null, pen: 0, done: false })), pending: null, land: null, fin: false, cmp: [] });
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (S && S.clubs && OLD_CLUBS.includes(S.clubs.join(' '))) S.clubs = CLUBS;
if (!S || !S.cur) S = { clubs: CLUBS, cur: newRound(), past: [] };
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; }
  catch (e) { toast('保存できませんでした。すぐ書き出してください', 6000); return false; }
}
const H = () => S.cur.holes[S.cur.hole];

// ---- 位置 ----
let fixes = [], watch = null, poll = 0, gpsErr = '';
function startGps() {
  if (!navigator.geolocation) { gpsErr = 'この端末では位置を使えません'; draw(); return; }
  if (watch !== null) return;
  const got = p => {
    gpsErr = '';
    fixes.push({ la: p.coords.latitude, lo: p.coords.longitude, ac: p.coords.accuracy, t: Date.now() });
    fixes = fixes.slice(-12);
    drawDist();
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
let lock = null;
async function awake() { try { lock = await navigator.wakeLock.request('screen'); } catch (e) { lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.hidden) stopGps(); else { startGps(); awake(); draw(); } });

// ---- 表示 ----
let tt;
function toast(s, ms = 2200) { $('toast').textContent = s; $('toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('toast').hidden = true; }, ms); }
const strokes = h => h.shots.length + (h.putts || 0) + h.pen;
function drawDist() {
  const p = here(), n = S.cur.hole, set = (i, v) => { $(i).textContent = v == null ? '--' : Math.round(v); };
  const g = $('gps');
  if (!p) { set('c'); set('f'); set('b'); g.textContent = gpsErr || '位置を確認しています'; g.className = gpsErr ? 'warn' : ''; }
  else {
    const d = greenDist(pt(p), n), e = Math.round(p.ac * Y);
    if (d.mid > 1500) { set('c'); set('f'); set('b'); g.textContent = 'コースから離れています（位置の誤差 ±' + e + 'y）'; g.className = ''; }
    else {
      set('c', d.mid); set('f', d.front); set('b', d.back);
      const bad = p.ac > 10;
      g.textContent = (d.on ? 'グリーンの上です。' : '') + '位置の誤差 ±' + e + 'y' + (bad ? '　ずれが大きめです' : '');
      g.className = bad ? 'warn' : '';
    }
  }
  if (S.cur.pending) {
    const q = S.cur.pending;
    $('flyT').textContent = q.club + 'で打った' + (p && q.from ? '：ここまで ' + Math.round(yards(pt(q.from), pt(p))) + 'y' : '');
  }
  $('cmpNow').textContent = 'アプリの数字：' + $('c').textContent + 'y（' + (n + 1) + '番）';
}
function draw() {
  const c = S.cur, h = H(), L = COURSE.holes[c.hole].line.map(ll);
  let len = 0; for (let i = 1; i < L.length; i++) len += yards(L[i - 1], L[i]);
  $('hn').textContent = (c.hole + 1) + '番';
  $('hs').textContent = h.done ? 'スコア ' + strokes(h) : (h.shots.length + (c.pending || c.land ? 0 : 1) + (c.pending ? 1 : 0)) + '打目';
  $('pick').hidden = !!(c.pending || c.land || c.fin || h.done);
  $('fly').hidden = !c.pending || !!c.land;
  $('rec').hidden = !c.land;
  $('fin').hidden = !c.fin;
  $('toFin').disabled = !!(c.pending || c.land || c.fin || h.done);
  $('toFin').style.opacity = $('toFin').disabled ? .4 : 1;
  if (c.land) {
    $('recT').textContent = c.pending.club + (c.land.dist == null ? '：距離は測れませんでした' : '：' + c.land.dist + 'y');
    $('dirBox').hidden = c.land.dir != null; $('lieBox').hidden = c.land.dir == null;
  }
  if (c.fin) {
    [...$('putts').children].forEach((b, i) => b.classList.toggle('on', h.putts === i));
    $('pen').textContent = '罰打 ' + h.pen;
    $('done').textContent = h.putts == null ? 'パット数を選ぶ' : 'スコア ' + strokes(h) + ' で次へ';
    $('done').disabled = h.putts == null; $('done').style.opacity = h.putts == null ? .5 : 1;
  }
  $('log').replaceChildren(...h.shots.map((s, i) => li((i + 1) + '. ' + s.club + (s.dist == null ? '' : ' ' + s.dist + 'y'), s.dir + '・' + s.lie)).reverse());
  drawDist();
}
function li(a, b) { const e = document.createElement('li'); for (const t of [a, b]) { const s = document.createElement('span'); s.textContent = t; e.append(s); } return e; }
function btn(t, f) { const b = document.createElement('button'); b.textContent = t; b.onclick = f; return b; }
const act = f => () => { f(); save(); draw(); };
function drawClubs() { $('clubs').replaceChildren(...S.clubs.map(k => btn(k, act(() => { S.cur.pending = { club: k, from: here(), t: Date.now() }; if (!here()) toast('位置なしで記録します'); })))); }

// ---- 1打の記録：着いた → 方向 → 場所 ----
$('arrive').onclick = act(() => {
  const p = here(), q = S.cur.pending;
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
$('putts').append(...[0, 1, 2, 3, 4].map(n => btn(String(n), act(() => { H().putts = n; }))));
$('penP').onclick = act(() => { H().pen++; });
$('penM').onclick = act(() => { H().pen = Math.max(0, H().pen - 1); });
$('toFin').onclick = act(() => { S.cur.fin = true; });
$('done').onclick = act(() => { H().done = true; S.cur.fin = false; if (S.cur.hole < 17) S.cur.hole++; else toast('お疲れさまでした。メニューから書き出してください', 5000); });
$('undo').onclick = act(() => {
  const c = S.cur, h = H();
  if (c.land) { if (c.land.dir != null) c.land.dir = null; else c.land = null; }
  else if (c.pending) c.pending = null;
  else if (h.done) { h.done = false; c.fin = true; }
  else if (c.fin && h.putts != null) h.putts = null;
  else if (h.shots.length) { const s = h.shots.pop(); c.fin = false; if (s.lie === 'OB・池') h.pen = Math.max(0, h.pen - 1); toast('最後の1打を消しました'); }
  else if (c.fin) c.fin = false;
  else toast('戻すものがありません');
});
const move = d => act(() => {
  const c = S.cur;
  if (c.pending || c.land) { toast('先にこの1打を記録するか、1つ戻してください'); return; }
  c.fin = false; c.hole = (c.hole + d + 18) % 18;
});
$('prev').onclick = move(-1); $('next').onclick = move(1);

// ---- メニュー ----
function show(more) { $('play').hidden = more; $('more').hidden = !more; if (more) drawMore(); else draw(); scrollTo(0, 0); }
$('menu').onclick = () => show(true); $('back').onclick = () => show(false);
function drawMore() {
  drawDist();
  $('cl').value = S.clubs.join(' ');
  $('cmpLog').replaceChildren(...S.cur.cmp.map(c => li(c.hole + '番 アプリ' + c.app + 'y（±' + c.acc + '）', [c.t9 ? 'T9 ' + c.t9 : '', c.pole ? '杭 ' + c.pole : ''].filter(Boolean).join(' / '))));
  const d = S.cur.holes.map((h, i) => [h, i]).filter(([h]) => h.done);
  $('score').replaceChildren(...d.map(([h, i]) => li((i + 1) + '番', strokes(h) + '（パット' + h.putts + '）')), li('合計（' + d.length + 'ホール）', String(d.reduce((a, [h]) => a + strokes(h), 0))));
}
$('cmpSave').onclick = () => {
  const p = here(), t9 = +$('t9').value || null, pole = +$('pole').value || null;
  if (!p) return toast('位置を取れていません');
  if (!t9 && !pole) return toast('T9か杭の数字を入れてください');
  S.cur.cmp.push({ hole: S.cur.hole + 1, app: Math.round(greenDist(pt(p), S.cur.hole).mid), acc: Math.round(p.ac * Y), t9, pole, at: p });
  $('t9').value = $('pole').value = ''; if (save()) toast('記録しました'); drawMore();
};
$('clSave').onclick = () => {
  const a = [...new Set($('cl').value.split(/[\s、,]+/).filter(Boolean))].slice(0, 24);
  if (!a.length) return toast('クラブを1つ以上入れてください');
  S.clubs = a; if (save()) toast('クラブを保存しました'); drawClubs();
};
let sure = 0;
$('fresh').onclick = () => {
  if (Date.now() - sure > 4000) { sure = Date.now(); $('fresh').textContent = 'もう一度押すと始まります'; setTimeout(() => { $('fresh').textContent = '新しいラウンドを始める'; }, 4000); return; }
  sure = 0; if (S.cur.holes.some(h => h.shots.length || h.done) || S.cur.cmp.length) S.past.push(S.cur);
  S.cur = newRound(); save(); show(false);
};
const dump = () => JSON.stringify({ app: 'golf-caddie', v: 1, exported: new Date().toISOString(), clubs: S.clubs, rounds: [...S.past, S.cur] });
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

drawClubs(); draw(); startGps(); awake();
setInterval(() => { if (!document.hidden) drawDist(); }, 2000);
