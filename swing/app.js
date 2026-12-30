'use strict';
const $ = i => document.getElementById(i), NAMES = ['構え', '一番上', '当たる所'];
const CLUBS = ['1Wシム', '1Wゼク', '4U', '5U', '6U', '6I', '7I', '8I', '9I', 'PW', 'AW', '52', '56'];
const YD = { '1Wシム': 230, '1Wゼク': 200, '4U': 190, '5U': 180, '6U': 170, '6I': 160, '7I': 150, '8I': 140, '9I': 130, PW: 120, AW: 100, 52: 50, 56: 30 };
let set = { place: 'range', club: '7I', view: 'back' }, shots = [], cur = null, scene = 1, run = 0, url = '';
try { set = { ...set, ...JSON.parse(localStorage.getItem('swing-set')) }; } catch (e) {}
// ---- 端末の中への保存
const db = new Promise((ok, ng) => { const r = indexedDB.open('swing', 1); r.onupgradeneeded = () => r.result.createObjectStore('shots', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => ng(r.error); });
const store = async (mode, f) => { const t = (await db).transaction('shots', mode), q = f(t.objectStore('shots')); return new Promise((ok, ng) => { t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => ng(t.error); }); };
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
function hands(F, T) { // 後ろから見た、つま先から手元までの横の距離（cm、球の方が正）
  const x = f => (mid(f.L, 15, 16)[0] - mid(f.L, 31, 32)[0]) / leg(f.L) * 80, near = t => { const a = F.filter(f => f.L).sort((p, q) => Math.abs(p.t - t) - Math.abs(q.t - t)).slice(0, 3).map(x).sort((p, q) => p - q); return a[a.length >> 1]; };
  const b = F.filter(f => f.L && f.t > T[0] && f.t < T[1]).map(x); if (b.length < 3) return null; const c = b.map((v, i) => [b[i - 1], v, b[i + 1]].filter(y => y != null).sort((p, q) => p - q)[1]);
  const w = F.filter(f => f.L && f.t <= T[0]).map(x).sort((p, q) => p - q); // 構え＝動き出す前の普段の位置
  return { ad: w.length >= 3 ? w[Math.floor((w.length - 1) / 2)] : near(T[0]), max: Math.max(...c), imp: near(T[2]) };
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
    const n = Math.round(Math.min(240, Math.max(40, V.duration * 4, Math.min(90, V.duration * 8)))), F = await scan(0, V.duration, n, 0, 65); if (!F) return;
    let T = pick(F), st = V.duration / n, all = F;
    const w = fast(F); // 普通の速さの動画は一瞬で終わるので、その前後だけを細かく見る
    if (w != null) { const A = Math.max(0, w - 1.8), B = Math.min(V.duration, w + 1.8), m = Math.round((B - A) * 20), F2 = await scan(A, B, m, 65, 85); if (!F2) return; const q = pick(F2); if (q) { T = q; st = (B - A) / m; all = F2; } }
    const auto = !!T; T = T || [V.duration * .08, V.duration * .5, V.duration * .7];
    if (auto) for (const k of [1, 2]) { // 前後を細かく見直す
      let b = null;
      for (let j = -4; j <= 4; j++) { const f = await frame(T[k] + st * j / 4, j === -4); if (id !== run) return; if (f.L) { const h = hand(f.L) * (k === 1 ? 1 : -1); if (!b || h > b.h + .01) b = { h, t: f.t }; } }
      if (b) T[k] = b.t; $('bar').value = 85 + k * 5; }
    const sc = []; for (const t of T) { const f = await frame(t, true); if (id !== run) return; sc.push({ t, img: draw(f), m: measure(f.L) }); }
    cur.sc = sc; cur.live = true; cur.hand = cur.view === 'back' && auto ? hands(all, T) : null; cur.est = null; cur.why = '';
    if (cur.view === 'back') { say('球を追っています'); $('bar').value = 95; const s = cur, r = await flight(T[2], id); if (id !== run) return; if (r.yd) { s.est = r; s.dir = Math.abs(r.side) < r.yd * .04 ? '真っすぐ' : r.side < 0 ? '左' : '右'; } else s.why = r.why; } $('bar').hidden = true; scene = 1;
    say(auto ? '' : '3つの場面を自動で見つけられませんでした。下のつまみと「少し前へ」「少し先へ」で合わせてください。'); showShot();
  } catch (e) { bad(e.message === 'load' ? 'この動画を開けませんでした。結果だけ記録できます。' : 'この端末では体の線を測れませんでした。結果だけ記録できます。（' + (e.message || e) + '）'); }
}
// ---- 画面
const btn = (t, f, on) => { const b = document.createElement('button'); b.textContent = t; b.onclick = f; b.classList.toggle('on', !!on); return b; };
const el = (t, x) => { const e = document.createElement(t); if (x != null) e.textContent = x; return e; };
const side = (v, a, b, u) => Math.abs(v) < .5 ? '0' + u : (v > 0 ? a : b) + Math.round(Math.abs(v)) + u;
const fmt = { tilt: (v, w) => w === 'front' ? side(v, '左足側へ', '右足側へ', '度') : Math.round(Math.abs(v)) + '度', head: (v, w) => w === 'front' ? side(v, '左足側へ', '右足側へ', 'cm') : side(v, 'つま先側へ', 'かかと側へ', 'cm') };
const val = (s, k) => { const a = s.sc && s.sc[0].m, m = s.sc && s.sc[k].m; return m ? { tilt: s.view === 'front' ? m.tilt : Math.abs(m.tilt), head: a ? m.head - a.head : null, kl: m.kl, kr: m.kr } : null; };
// 「こうなっている → こうした方がいい」。測った数字から言えることだけ。角度は数度ずれるので小さな差は言わない
function talk(s) {
  const o = [], v = [0, 1, 2].map(k => val(s, k)), add = (now, tip) => o.push({ now, tip }); if (!v[0] || !v[1] || !v[2]) return [{ now: '体の線が見つからない場面があります。', tip: '場面を動かすか、全身が入るように撮り直してください。' }];
  const G = shots.filter(x => x.good && x.id !== s.id && x.club === s.club && x.view === s.view && x.place === s.place), g = k => { const a = G.map(x => val(x, k)).filter(Boolean), q = a.filter(x => x.head != null); return a.length ? { tilt: avg(a.map(x => x.tilt)), head: q.length ? avg(q.map(x => x.head)) : null } : null; };
  if (G.length) { let n = 0; for (const k of [1, 2]) { const b = g(k); if (!b) continue;
      if (Math.abs(v[k].tilt - b.tilt) >= 5) { n++; add(`${NAMES[k]}の${s.view === 'front' ? '背骨の傾き' : '前傾'}が、良い球と${Math.round(Math.abs(v[k].tilt - b.tilt))}度違います。`, `良い球の時の「${fmt.tilt(b.tilt, s.view)}」に近づけます（今回は${fmt.tilt(v[k].tilt, s.view)}）。`); }
      if (b.head != null && Math.abs(v[k].head - b.head) >= 4) { n++; add(`${NAMES[k]}の頭が、良い球より${fmt.head(v[k].head - b.head, s.view)}ずれています。`, '良い球の時の頭の位置に戻します。'); } }
    if (!n) add('良い球の時と、形はほぼ同じです。', '形は変えず、このまま続けます。'); return o; }
  if (s.good) add('良い球です。', '直すより、今の感覚を残します。下の欄に、打った時のイメージを書いておきましょう。');
  if (s.view === 'front') {
    if (v[1].tilt >= 3) add(`一番上で、背骨が左足側へ${Math.round(v[1].tilt)}度傾いています。`, '左肩を右ひざの上まで回します。背骨は、真っすぐか少し右足側が一般的な目安です。');
    if (v[1].head <= -5) add(`一番上で、頭が右足側へ${Math.round(-v[1].head)}cm動いています。`, '右足の内側に体重を受けて、その場で回ります。'); else if (v[1].head >= 5) add(`一番上で、頭が左足側へ${Math.round(v[1].head)}cm動いています。`, '頭を球の少し右に置いたまま、肩を回します。');
    if (v[2].tilt >= 2) add(`当たる所で、背骨が左足側へ${Math.round(v[2].tilt)}度傾いています。`, '頭を球の後ろに残して、腰から先に左へ動きます。');
    if (!o.length) add('頭も背骨も、大きなずれはありません。', '形は変えず、飛距離と方向のばらつきを見ていきます。');
  } else {
    const d = v[2].tilt - v[0].tilt, u = v[1].tilt - v[0].tilt;
    if (d <= -6) add(`当たる所で、構えより体が${Math.round(-d)}度起きています。`, 'お尻を後ろの壁に付けたままのつもりで、当たるまで胸を球に向けておきます。'); else if (d >= 6) add(`当たる所で、構えより${Math.round(d)}度深く前に傾いています。`, '頭の高さを変えずに、腰を回して打ちます。');
    if (v[1].head <= -5 || u <= -8) add(`一番上で、${v[1].head <= -5 ? '頭が構えよりかかと側へ' + Math.round(-v[1].head) + 'cm動き' : ''}${v[1].head <= -5 && u <= -8 ? '、' : ''}${u <= -8 ? '体が' + Math.round(-u) + '度起き' : ''}ています。`, '体重を足の裏の真ん中に置いたまま、前傾を変えずに肩を回します。'); else if (v[1].head >= 5) add(`一番上で、頭がつま先側（球の方）へ${Math.round(v[1].head)}cm動いています。`, 'つま先に体重が乗らないように、足の裏の真ん中で受けます。');
    if (s.hand && s.hand.max - s.hand.ad >= 9) add(`バックスイングの途中で、手元が構えより${Math.round(s.hand.max - s.hand.ad)}cm球の方へ出ています。`, '手だけで上げず、胸を回して手元を体の正面に保ちます。腰の高さで、手元がつま先の上あたりを通るのが目標です。');
    if (!o.length) add('構えの前傾が、当たる所まで保てています。', '形は変えず、飛距離と方向のばらつきを見ていきます。');
  }
  return o;
}
// 書かれた言葉を拾い、測った数字で答える。q=true は質問、false は打った時のイメージ
function reply(s, t, q) {
  const v = [0, 1, 2].map(k => val(s, k)), o = []; if (!(t || '').trim() || !v[0] || !v[1] || !v[2]) return o;
  const n = Math.round, F = s.view === 'front', has = r => r.test(t), up = v[0].tilt - v[2].tilt;
  if (has(/手元|手が|手の|グリップ|腕/)) { const h = s.hand; if (F) o.push('手元：前に出ているかは、後ろからの動画で測ります。'); else if (!h) o.push('手元：この記録では測っていません。動画を選び直すと測れます。'); else {
      const a = n(h.max - h.ad), b = n(h.imp - h.ad); o.push(`手元：つま先からの距離は、構え${n(h.ad)}cm、バックスイングの途中で最大${n(h.max)}cm、当たる所${n(h.imp)}cmです。${a >= 9 ? `構えより${a}cm前（球の方）に出ています。` : '大きく前には出ていません。'}`);
      if (a >= 9) o.push('こうする：手だけで上げず、胸を回して手元を体の正面に保ちます。腰の高さで、手元がつま先の上あたりを通るのが目標です。');
      if (b >= 9) o.push(`当たる所でも、構えより${b}cm前です。${up >= 6 ? '体が起きて、手元が押し出されている可能性があります。胸を球に向けたまま打つ意識が、両方に効きます。' : 'お尻の位置を変えずに回ってみてください。'}`); } }
  if (has(/[膝]|ひざ|ヒザ/)) { if (F) o.push('ひざ：曲がりは、後ろからの動画で測ります。'); else if (v[1].kl == null) o.push('ひざ：この記録では測っていません。動画を選び直すと測れます。'); else { const l = n(v[1].kl - v[0].kl), r = n(v[1].kr - v[0].kr), g = x => (x >= 0 ? '＋' : '−') + Math.abs(x) + '度', same = has(/均等|同じ|両/);
      o.push(`ひざ：構えから一番上までに、左${g(l)}、右${g(r)}曲がりました。${same ? (Math.abs(l - r) <= 8 ? 'イメージどおり、ほぼ均等です。' : '均等ではなく、' + (l > r ? '左' : '右') + 'の方が多く曲がっています。') : ''}`);
      if (same && r >= 8) o.push('次の意識：両ひざをそろえるより、「右の股関節に乗って、左肩を回す」を優先します。右ひざは、構えの曲がりのままか少し伸びるくらいで構いません。両方を深く曲げると、腰が回りにくく、手で上げやすくなることがあります。'); } }
  if (has(/傾/) && has(/左/)) o.push(F ? `左への傾き：一番上は${fmt.tilt(v[1].tilt, 'front')}。${v[1].tilt >= 3 ? 'まだ左に傾いています。頭を球1個分だけ右に置いて構え、そのまま肩を回してみてください。' : '抑えられています。この意識を続けます。'}` : '左への傾き：左右の傾きは、後ろからの動画では測れません。同じ意識で、正面から1本撮ると確かめられます。');
  if (has(/頭/)) o.push(`頭：構えから一番上で${fmt.head(v[1].head, s.view)}、当たる所で${fmt.head(v[2].head, s.view)}。${Math.max(Math.abs(v[1].head), Math.abs(v[2].head)) < 5 ? 'ほぼ動いていません。' : '動いています。足の裏の真ん中で体重を受けたまま回ります。'}`);
  if (has(/前傾|起き|伸び上/)) o.push(F ? '前傾：後ろからの動画で測ります。' : `前傾：構え${n(v[0].tilt)}度 → 一番上${n(v[1].tilt)}度 → 当たる所${n(v[2].tilt)}度。${up >= 6 ? '起きています。お尻を後ろの壁に付けたままのつもりで、胸を球に向けておきます。' : '保てています。'}`);
  if (q && has(/飛距離|距離|何ヤード|曲が(る|り|っ)|方向|スライス|フック|右に|左に/) && s.est && !has(/[膝]|ひざ/)) o.push(`球：推定${est(s)}y、${Math.abs(s.est.side) < est(s) * .04 ? 'ほぼ真っすぐ' : (s.est.side < 0 ? '左へ' : '右へ') + n(Math.abs(s.est.side)) + 'y'}です。`);
  if (!o.length) o.push(q ? 'この質問は、アプリの中だけでは答えられません。下のボタンで数字と質問をコピーして、クロードの会話に貼ってください。' : 'このイメージは、アプリだけでは確かめられませんでした。言葉は記録に残るので、良い球の時と見比べてください。');
  if (!q && !F && up >= 6 && !has(/前傾|起き/)) o.push(`次に1つだけ足すなら：当たるまで胸を球に向けておくこと。当たる所で、体が${n(up)}度起きています。`);
  return o;
}
// 会話に貼るための文
function memo(s) {
  const v = [0, 1, 2].map(k => val(s, k)), l = [`スイングの質問です。`, `クラブ：${s.club}　場所：${s.place === 'range' ? '練習場' : '家のネット'}　撮影：${s.view === 'back' ? '後ろから' : '正面から'}`];
  if (s.est) l.push(`推定キャリー：${est(s)}y　横：${Math.round(s.est.side)}y（右が＋）　球の速さ：${Math.round(s.est.v)}m/s　打ち出し：${Math.round(s.est.th)}度`); if (s.yd > 0) l.push(`見えた着地点：${s.yd}y`); if (s.dir) l.push('方向：' + s.dir);
  v.forEach((m, k) => m && l.push(`${NAMES[k]}：${s.view === 'front' ? '背骨' : '前傾'}${fmt.tilt(m.tilt, s.view)}${k && m.head != null ? '、頭' + fmt.head(m.head, s.view) : ''}${s.view === 'back' && m.kl != null ? `、ひざ左${Math.round(m.kl)}度・右${Math.round(m.kr)}度` : ''}`));
  if (s.hand) l.push(`つま先から手元：構え${Math.round(s.hand.ad)}cm、途中の最大${Math.round(s.hand.max)}cm、当たる所${Math.round(s.hand.imp)}cm`);
  if (s.image) l.push('打った時のイメージ：' + s.image); l.push('質問：' + (s.ask || '')); return l.join('\n');
}
const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
function showShot() {
  const s = cur; $('home').hidden = true; $('shot').hidden = false; $('ttl').textContent = s.club + '　' + (s.place === 'range' ? '練習場' : '家のネット');
  $('form').hidden = !s.sc; $('step').hidden = $('seekL').hidden = !s.live;
  if (s.live) { $('seek').max = V.duration; $('seek').value = s.sc[scene].t; }
  if (s.sc) {
    $('tabs').replaceChildren(...NAMES.map((n, i) => btn(n, () => { scene = i; showShot(); }, i === scene))); $('still').src = s.sc[scene].img;
    $('talk').replaceChildren(...talk(s).map(t => { const l = el('li'); l.append(el('span', t.now), el('b', '→ ' + t.tip)); return l; })); showReply(); if (document.activeElement !== $('image')) $('image').value = s.image || ''; if (document.activeElement !== $('ask')) $('ask').value = s.ask || '';
    const m = val(s, scene), N = [];
    const box = (t, x) => { const d = el('div'); d.className = 'num'; d.append(el('span', t), el('b', x)); N.push(d); };
    if (m) { box(s.view === 'front' ? '背骨の傾き' : '前傾の角度', fmt.tilt(m.tilt, s.view)); if (scene && m.head != null) box('頭の動き（目安）', fmt.head(m.head, s.view)); } else box('体の線', '見つかりません');
    $('nums').replaceChildren(...N);
    const G = shots.filter(o => o.good && o.id !== s.id && o.club === s.club && o.view === s.view && o.place === s.place).map(o => val(o, scene)).filter(Boolean);
    if (!G.length || !m) $('cmp').replaceChildren(Object.assign(el('p', '同じクラブ・同じ向きで「良い球」を保存すると、ここで違いを比べられます。'), { className: 'note' }));
    else { const t = el('table'), r = (a, b, c, h) => { const x = el('tr'); for (const y of [a, b, c]) x.append(el(h ? 'th' : 'td', y)); t.append(x); };
      r(NAMES[scene], 'この球', '良い球' + G.length + '球の平均', 1); r(s.view === 'front' ? '背骨' : '前傾', fmt.tilt(m.tilt, s.view), fmt.tilt(avg(G.map(x => x.tilt)), s.view));
      const H = G.filter(x => x.head != null); if (scene && m.head != null && H.length) r('頭の動き', fmt.head(m.head, s.view), fmt.head(avg(H.map(x => x.head)), s.view)); $('cmp').replaceChildren(t); }
  }
  const rg = s.place === 'range', e = est(s); $('est').hidden = e == null;
  if (e != null) $('est').replaceChildren(el('span', '推定キャリー（球から着地点まで）'), el('b', e + 'y'), el('span', `${Math.round(e * .87)}〜${Math.round(e * 1.13)}yの間　${Math.abs(s.est.side) < e * .04 ? 'ほぼ真っすぐ' : (s.est.side < 0 ? '左へ' : '右へ') + Math.round(Math.abs(s.est.side)) + 'y'}`), el('br'), el('span', `球の速さ ${Math.round(s.est.v)}m/s　打ち出し ${Math.round(s.est.th)}度`));
  $('why').hidden = !s.why; $('why').textContent = s.why || ''; $('ydbox').hidden = !rg; $('netnote').hidden = rg || e != null; $('netnote').textContent = `この球の飛距離は、まだ動画から測れません。ふだんの${s.club}は${YD[s.club]}yです。`; $('dirT').textContent = rg ? '球の方向（見た通りに押す）' : '出だしの方向（見た感じ）';
  if (document.activeElement !== $('yd')) $('yd').value = s.yd ?? '';
  for (const b of $('dir').children) b.classList.toggle('on', b.dataset.d === s.dir);
  $('good').classList.toggle('on', !!s.good); $('good').textContent = s.good ? '★ 良い球' : '良い球にする';
}
function showReply() { for (const [box, ul, r] of [['replyBox', 'reply', reply(cur, cur.image, false)], ['ansBox', 'ans', reply(cur, cur.ask, true)]]) { $(box).hidden = !r.length; $(ul).replaceChildren(...r.map(t => el('li', t))); } }
async function showHome() {
  run++; cur = null; V.pause(); V.removeAttribute('src'); V.load(); say(''); $('bar').hidden = true; $('shot').hidden = true; $('home').hidden = false;
  try { shots = (await store('readonly', o => o.getAll())).sort((a, b) => b.id - a.id); } catch (e) { $('lh').textContent = 'この端末では記録を保存できません'; }
  for (const b of $('place').children) b.classList.toggle('on', b.dataset.p === set.place); for (const b of $('view').children) b.classList.toggle('on', b.dataset.v === set.view); $('club').value = set.club;
  const S = shots.filter(s => s.place === set.place && s.club === set.club), Y = S.map(dist0).filter(y => y > 0), D = d => S.filter(s => s.dir === d).length;
  $('sum').replaceChildren(); if (S.length) { const d = el('div'); d.className = 'num'; d.append(el('span', set.club + '　' + S.length + '球' + (Y.length ? 'の平均' : '')), el('b', Y.length ? Math.round(avg(Y)) + 'y' : '左' + D('左') + '・真' + D('真っすぐ') + '・右' + D('右')), el('span', Y.length ? '一番短い' + Math.min(...Y) + 'y〜一番長い' + Math.max(...Y) + 'y　左' + D('左') + '・真' + D('真っすぐ') + '・右' + D('右') : '')); $('sum').append(d); }
  $('lh').hidden = !shots.length;
  $('list').replaceChildren(...shots.slice(0, 60).map(s => { const b = el('button'); b.className = 'row'; if (s.sc) { const i = el('img'); i.src = s.sc[1].img; i.alt = ''; b.append(i); } const t = el('span'), d = new Date(s.id);
    t.append(el('b', (s.good ? '★ ' : '') + s.club + (s.yd > 0 ? '　' + s.yd + 'y' : est(s) ? '　推定' + est(s) + 'y' : '') + (s.dir ? '　' + s.dir : '')), `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}　${s.place === 'range' ? '練習場' : '家のネット'}`); b.append(t); b.onclick = () => { cur = { ...s }; scene = 1; showShot(); scrollTo(0, 0); }; return b; }));
}
const keep = () => { try { localStorage.setItem('swing-set', JSON.stringify(set)); } catch (e) {} };
$('club').append(...CLUBS.map(c => { const o = el('option', c); o.value = c; return o; }));
$('club').onchange = e => { set.club = e.target.value; keep(); showHome(); };
for (const b of $('place').children) b.onclick = () => { set.place = b.dataset.p; set.view = set.place === 'range' ? 'back' : 'front'; keep(); showHome(); };
for (const b of $('view').children) b.onclick = () => { set.view = b.dataset.v; keep(); showHome(); };
const start = () => { cur = { id: Date.now(), ...set, yd: null, dir: '', good: false }; showShot(); scrollTo(0, 0); };
$('file').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) { start(); analyse(f); } };
$('plain').onclick = start;
let busy = false, want = null;
async function move(t) { // 場面の時刻を変えて測り直す。動かしている間は最後の位置だけを使う
  want = t; if (busy || !cur.live) return; busy = true; const s = cur, k = scene;
  try { while (want != null && cur === s && scene === k) { const x = Math.max(0, Math.min(V.duration - .02, want)); want = null; const f = await frame(x, true); if (cur === s) { s.sc[k] = { t: x, img: draw(f), m: measure(f.L) }; showShot(); } } } finally { busy = false; want = null; }
}
for (const b of $('step').children) b.onclick = () => move(cur.sc[scene].t + b.dataset.s / 30);
$('seek').onchange = e => move(+e.target.value);
$('ask').oninput = e => { cur.ask = e.target.value; showReply(); };
$('copy').onclick = async () => { const t = memo(cur), b = $('copy'); try { await navigator.clipboard.writeText(t); } catch (e) { const a = el('textarea'); a.value = t; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } b.textContent = 'コピーしました。会話に貼ってください'; setTimeout(() => { b.textContent = '数字と質問をコピーする'; }, 4000); };
$('image').oninput = e => { cur.image = e.target.value; showReply(); };
$('yd').oninput = e => { cur.yd = +e.target.value || null; };
for (const b of document.querySelectorAll('[data-y]')) b.onclick = () => { cur.yd = cur.yd == null ? (est(cur) ?? YD[cur.club]) : Math.max(0, cur.yd + +b.dataset.y); $('yd').value = cur.yd; };
for (const b of $('dir').children) b.onclick = () => { cur.dir = cur.dir === b.dataset.d ? '' : b.dataset.d; showShot(); };
$('good').onclick = () => { cur.good = !cur.good; showShot(); };
$('save').onclick = async () => { const s = { ...cur }; delete s.live; try { await store('readwrite', o => o.put(s)); scrollTo(0, 0); showHome(); } catch (e) { say('保存できませんでした。端末の空き容量を確かめてください。'); scrollTo(0, 0); } };
$('del').onclick = async () => { if (!confirm('この球を消しますか？元に戻せません。')) return; try { await store('readwrite', o => o.delete(cur.id)); } catch (e) {} scrollTo(0, 0); showHome(); };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
showHome();
