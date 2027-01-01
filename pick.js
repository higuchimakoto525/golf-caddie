'use strict';
// 使うコースを決める。位置が取れると、今いるコースへ自動で切り替わる（app.js の here 側から autoCourse を呼ぶ）
const COURSES = [ABIDING, LAVISTA], PICK_KEY = 'golf-caddie-course';
let picked = null; try { picked = localStorage.getItem(PICK_KEY); } catch (e) {}
const COURSE = COURSES.find(c => c.name === picked) || COURSES[0], HAZARDS = COURSE.haz;
// 一番近いホールまでの距離（m）
function courseDist(c, la, lo) { const k = Math.cos(la * Math.PI / 180) * 111320; return Math.min(...c.holes.flatMap(h => [...h.line, h.green[0]]).map(p => Math.hypot((c.base[0] + p[0] / 1e6 - la) * 110950, (c.base[1] + p[1] / 1e6 - lo) * k))); }
function courseAt(la, lo) { const a = COURSES.map(c => [courseDist(c, la, lo), c]).sort((x, y) => x[0] - y[0])[0]; return a[0] < 800 ? a[1] : null; }
function useCourse(name) { try { localStorage.setItem(PICK_KEY, name); } catch (e) { return false; } location.reload(); return true; }
