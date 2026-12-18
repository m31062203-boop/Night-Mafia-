const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const PORT = process.env.PORT || 3000;
const ICE = [{ urls: 'stun:stun.l.google.com:19302' }];
if (process.env.TURN_URL) ICE.push({ urls: process.env.TURN_URL.split(','), username: process.env.TURN_USER, credential: process.env.TURN_PASS });

const STATIC = { '/manifest.webmanifest': ['application/manifest+json', 'manifest.webmanifest'], '/sw.js': ['text/javascript', 'sw.js'], '/icon-192.png': ['image/png', 'icon-192.png'], '/icon-512.png': ['image/png', 'icon-512.png'] };
const srv = http.createServer((q, r) => {
  const u = q.url.split('?')[0];
  if (STATIC[u]) { r.setHeader('content-type', STATIC[u][0]); return r.end(fs.readFileSync(path.join(__dirname, 'public', STATIC[u][1]))); }
  if (u == '/config') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ ice: ICE })); }
  if (u == '/health') return r.end('ok');
  if (u == '/') { r.setHeader('content-type', 'text/html; charset=utf-8'); return r.end(fs.readFileSync(path.join(__dirname, 'public', 'index.html'))); }
  r.statusCode = 404; r.end('404');
});
const wss = new WebSocketServer({ server: srv });
const RN = { k: 'قاتل', d: 'دكتور', s: 'الشايب', c: 'مواطن' };
const rooms = new Map(); let uid = 0;

const send = (p, o) => { if (p.ws && p.ws.readyState == 1) p.ws.send(JSON.stringify(o)); };
const all = r => [...r.ps.values()];
const alive = r => all(r).filter(p => p.alive);
const host = r => all(r).find(p => p.on);
const sys = (r, text) => all(r).forEach(x => send(x, { t: 'chat', from: '', text, ch: 'sys' }));
const newCode = () => { let c; do { c = Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.random() * 24 | 0]).join(''); } while (rooms.has(c)); return c; };

function state(r, p) {
  const end = r.phase == 'ended', you = { role: p.role, alive: p.alive, result: p.result };
  if (p.role == 'k') you.mates = all(r).filter(x => x.role == 'k' && x !== p).map(x => x.id);
  if (p.role == 'd') you.last = r.last;
  if (r.phase == 'night' && p.alive && 'kds'.includes(p.role || '-')) { you.act = true; you.picked = p.pick && p.pick.id; }
  if (r.phase == 'vote') you.vote = p.vote;
  const h = host(r);
  return {
    t: 'state', code: r.code, me: p.id, host: h && h.id, phase: r.phase, N: r.N, msg: r.msg, winner: r.winner, you,
    players: all(r).map(x => ({
      id: x.id, name: x.name, alive: x.alive, on: x.on, voice: x.voice,
      voted: r.phase == 'vote' ? x.vote !== undefined : undefined,
      role: (end || (!x.alive && r.rv) || x === p) ? x.role : undefined
    }))
  };
}
const push = r => all(r).forEach(p => send(p, state(r, p)));

function startNight(r) {
  r.phase = 'night';
  all(r).forEach(p => { p.pick = null; p.result = null; p.vote = undefined; });
}
function fin(r) {
  const k = alive(r).filter(p => p.role == 'k').length, o = alive(r).length - k;
  const w = k == 0 ? 'c' : k >= o ? 'k' : null;
  if (w) { r.phase = 'ended'; r.winner = w; }
  return !!w;
}
function resolveNight(r) {
  const picks = alive(r).filter(p => p.role == 'k' && p.pick).map(p => p.pick);
  const v = picks[Math.random() * picks.length | 0];
  const dr = alive(r).find(p => p.role == 'd'), sv = dr && dr.pick;
  r.last = sv ? sv.id : null;
  if (v && sv !== v) { v.alive = false; r.msg = '💀 قُتل ' + v.name + (r.rv ? ` (كان ${RN[v.role]})` : ''); }
  else r.msg = '🎉 لم يمت أحد هذه الليلة';
  if (!fin(r)) r.phase = 'day';
  push(r);
}
function resolveVote(r) {
  const c = {};
  alive(r).forEach(p => { if (p.vote) c[p.vote] = (c[p.vote] || 0) + 1; });
  const m = Math.max(0, ...Object.values(c)), top = Object.keys(c).filter(k => c[k] == m);
  const ex = m && top.length == 1 ? all(r).find(p => p.id == top[0]) : null;
  if (ex) { ex.alive = false; r.msg = '🚪 طُرد ' + ex.name + (r.rv ? ` (كان ${RN[ex.role]})` : ''); }
  else r.msg = '🤝 لم يُطرد أحد';
  if (!fin(r)) { r.N++; startNight(r); }
  push(r);
}
function check(r) {
  if (r.phase == 'night') {
    const need = alive(r).filter(p => p.on && 'kds'.includes(p.role));
    if (need.length && need.every(p => p.pick) && !r.t) r.t = setTimeout(() => { r.t = null; if (r.phase == 'night') resolveNight(r); }, 2500);
  } else if (r.phase == 'vote') {
    const v = alive(r).filter(p => p.on);
    if (v.length && v.every(p => p.vote !== undefined)) resolveVote(r);
  }
}
function begin(r, kc) {
  const ps = all(r), n = ps.length;
  const rl = [...Array(kc).fill('k'), 'd', 's', ...Array(n - kc - 2).fill('c')];
  for (let i = n - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [rl[i], rl[j]] = [rl[j], rl[i]]; }
  ps.forEach((p, i) => { p.role = rl[i]; p.alive = true; });
  r.N = 1; r.last = null; r.winner = null; r.msg = ''; startNight(r);
}

wss.on('connection', ws => {
  let r, p;
  ws.on('message', raw => {
    let d; try { d = JSON.parse(raw); } catch { return; }
    const err = m => ws.send(JSON.stringify({ t: 'err', m }));
    if (d.t == 'join') {
      const name = String(d.name || '').trim().slice(0, 16), tok = String(d.tok || '');
      if (!name || tok.length < 8) return err('اكتب اسمك أولاً');
      const code = String(d.room || '').toUpperCase().trim().slice(0, 4);
      let room = code ? rooms.get(code) : null;
      if (code && !room) return err('الغرفة غير موجودة');
      if (!room) { room = { code: newCode(), ps: new Map(), phase: 'lobby', N: 0, last: null, msg: '', winner: null, rv: true, t: null, idle: 0 }; rooms.set(room.code, room); }
      let me = room.ps.get(tok), fresh = false;
      if (me) { me.ws = ws; me.on = true; }
      else {
        if (room.phase != 'lobby') return err('اللعبة بدأت بالفعل');
        if (room.ps.size >= 16) return err('الغرفة ممتلئة');
        if (all(room).some(x => x.name == name)) return err('هذا الاسم مستخدم في الغرفة');
        me = { id: 'p' + (++uid), tok, name, ws, on: true, alive: true, voice: false, role: null };
        room.ps.set(tok, me); fresh = true;
      }
      r = room; p = me;
      if (fresh) sys(r, p.name + ' انضم');
      return push(r);
    }
    if (!p) return;
    if (d.t == 'ping') return;
    if (d.t == 'chat') {
      const text = String(d.text || '').trim().slice(0, 300); if (!text) return;
      let to, ch = '';
      if (r.phase == 'lobby' || r.phase == 'ended') to = all(r);
      else if (!p.alive) { to = all(r).filter(x => !x.alive); ch = 'd'; }
      else if (r.phase == 'night') { if (p.role != 'k') return; to = all(r).filter(x => x.role == 'k'); ch = 'k'; }
      else to = alive(r);
      return to.forEach(x => send(x, { t: 'chat', from: p.name, text, ch }));
    }
    if (d.t == 'voice') { p.voice = !!d.on; return push(r); }
    if (d.t == 'sig') { const x = all(r).find(y => y.id == d.to); if (x) send(x, { t: 'sig', from: p.id, data: d.data }); return; }
    const isHost = host(r) === p;
    if (d.t == 'start' && isHost && r.phase == 'lobby') {
      const n = r.ps.size; if (n < 5) return err('تحتاجون 5 لاعبين على الأقل');
      r.rv = d.rv !== false; r.kc = d.kc == 2 && n >= 7 ? 2 : 1;
      begin(r, r.kc); return push(r);
    }
    if (d.t == 'tovote' && isHost && r.phase == 'day') { r.phase = 'vote'; all(r).forEach(x => x.vote = undefined); return push(r); }
    if (d.t == 'again' && isHost && r.phase == 'ended') {
      for (const [k, x] of r.ps) if (!x.on) r.ps.delete(k);
      all(r).forEach(x => { x.role = null; x.alive = true; x.pick = null; x.result = null; x.vote = undefined; });
      r.phase = 'lobby'; r.msg = ''; r.winner = null; return push(r);
    }
    if (d.t == 'act' && r.phase == 'night' && p.alive && 'kds'.includes(p.role)) {
      const tg = alive(r).find(x => x.id == d.target); if (!tg) return;
      if (p.role == 'k' && tg.role == 'k') return;
      if (p.role == 's' && (tg === p || p.pick)) return;
      if (p.role == 'd' && tg.id === r.last) return;
      p.pick = tg;
      if (p.role == 's') p.result = { name: tg.name, k: tg.role == 'k' };
      check(r); return push(r);
    }
    if (d.t == 'vote' && r.phase == 'vote' && p.alive) {
      const tg = alive(r).find(x => x.id == d.target && x !== p);
      p.vote = tg ? tg.id : null; push(r); return check(r);
    }
  });
  ws.on('close', () => {
    if (!p || p.ws !== ws) return;
    p.on = false; p.voice = false;
    if (r.phase == 'lobby') r.ps.delete(p.tok);
    check(r); push(r);
  });
});
setInterval(() => { for (const [c, r] of rooms) { if (all(r).some(p => p.on)) r.idle = 0; else if (++r.idle > 2) rooms.delete(c); } }, 300000);
srv.listen(PORT, () => console.log('Mafia server on :' + PORT));
