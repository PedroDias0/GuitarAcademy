const express = require('express');
const crypto = require('node:crypto');
const path = require('node:path');
const { db, hashPassword, verifyPassword } = require('./db');

if (process.env.SEED_DEMO === '1') require('./seed-demo')(); // só para pré-visualizações

const app = express();
const PORT = process.env.PORT || 3000;
const SECURE = process.env.NODE_ENV === 'production';
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-src https://www.google.com; base-uri 'self'; form-action 'self'",
  });
  next();
});

// ---------------- utilitários ----------------
const bad = (res, msg, code = 400) => res.status(code).json({ error: msg });
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s));
const isTime = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const isEmail = (s) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);

function lisbonNow() {
  // 'YYYY-MM-DD HH:MM:SS' na hora de Lisboa
  return new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Lisbon' });
}
const todayStr = () => lisbonNow().slice(0, 10);

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

// ---------------- sessões ----------------
const SESSION_DAYS = 14;
function createSession(res, userId) {
  const id = crypto.randomBytes(32).toString('base64url');
  const exp = Date.now() + SESSION_DAYS * 864e5;
  db.prepare('INSERT INTO sessions(id,user_id,expires_at) VALUES (?,?,?)').run(id, userId, exp);
  res.append(
    'Set-Cookie',
    `sid=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_DAYS * 86400}${SECURE ? '; Secure' : ''}`
  );
}
app.use((req, res, next) => {
  const sid = parseCookies(req).sid;
  req.user = null;
  if (sid) {
    const row = db
      .prepare(
        `SELECT u.id,u.name,u.email,u.role,u.instruments,u.phone,u.active,s.expires_at
         FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.id=?`
      )
      .get(sid);
    if (row && row.expires_at > Date.now() && row.active) req.user = row;
    else if (row) db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
  }
  next();
});
// Proteção CSRF: pedidos que alteram dados têm de ser JSON do mesmo site
app.use('/api', (req, res, next) => {
  if (['POST', 'PATCH', 'PUT', 'DELETE'].includes(req.method)) {
    if (!(req.headers['content-type'] || '').startsWith('application/json') && req.method !== 'DELETE')
      return bad(res, 'Pedido inválido', 415);
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return bad(res, 'Origem inválida', 403);
  }
  next();
});
const auth = (...roles) => (req, res, next) => {
  if (!req.user) return bad(res, 'Sessão expirada. Inicie sessão novamente.', 401);
  if (roles.length && !roles.includes(req.user.role)) return bad(res, 'Sem permissão', 403);
  next();
};

// limite simples de tentativas de login
const attempts = new Map();
function tooMany(key) {
  const now = Date.now();
  const a = (attempts.get(key) || []).filter((t) => now - t < 15 * 60e3);
  attempts.set(key, a);
  return a.length >= 8;
}

// ---------------- público ----------------
app.post('/api/contact', (req, res) => {
  const name = str(req.body.name, 120), email = str(req.body.email, 200), message = str(req.body.message, 3000);
  if (!name || !isEmail(email) || message.length < 5) return bad(res, 'Preencha nome, email válido e mensagem.');
  if (str(req.body.website)) return res.json({ ok: true }); // honeypot
  const k = 'c' + req.ip;
  if (tooMany(k)) return bad(res, 'Demasiados pedidos. Tente mais tarde.', 429);
  attempts.get(k).push(Date.now());
  db.prepare('INSERT INTO contacts(name,email,message) VALUES (?,?,?)').run(name, email, message);
  res.json({ ok: true });
});

// ---------------- autenticação ----------------
app.post('/api/login', (req, res) => {
  const email = str(req.body.email, 200).toLowerCase(), pw = str(req.body.password, 200);
  const key = 'l' + req.ip + email;
  if (tooMany(key)) return bad(res, 'Demasiadas tentativas. Aguarde 15 minutos.', 429);
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !u.active || !verifyPassword(pw, u.pw_hash)) {
    attempts.get(key).push(Date.now());
    return bad(res, 'Email ou palavra-passe incorretos.', 401);
  }
  createSession(res, u.id);
  res.json({ ok: true });
});
app.post('/api/logout', (req, res) => {
  const sid = parseCookies(req).sid;
  if (sid) db.prepare('DELETE FROM sessions WHERE id=?').run(sid);
  res.append('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});
app.get('/api/me', auth(), (req, res) => {
  const unread = db.prepare('SELECT COUNT(*) c FROM messages WHERE to_id=? AND read_at IS NULL').get(req.user.id).c;
  const { expires_at, active, ...u } = req.user;
  res.json({ ...u, unread });
});
app.post('/api/password', auth(), (req, res) => {
  const cur = str(req.body.current, 200), next = str(req.body.next, 200);
  if (next.length < 8) return bad(res, 'A nova palavra-passe deve ter pelo menos 8 caracteres.');
  const u = db.prepare('SELECT pw_hash FROM users WHERE id=?').get(req.user.id);
  if (!verifyPassword(cur, u.pw_hash)) return bad(res, 'Palavra-passe atual incorreta.', 403);
  db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hashPassword(next), req.user.id);
  res.json({ ok: true });
});
app.patch('/api/me', auth(), (req, res) => {
  const name = str(req.body.name, 120), phone = str(req.body.phone, 40);
  if (!name) return bad(res, 'O nome é obrigatório.');
  db.prepare('UPDATE users SET name=?, phone=? WHERE id=?').run(name, phone, req.user.id);
  res.json({ ok: true });
});

// ---------------- utilizadores (admin) ----------------
const userCols = 'id,name,email,role,instruments,phone,bio,active,created_at';
app.get('/api/users', auth('admin'), (req, res) => {
  const role = str(req.query.role, 10);
  const rows = role
    ? db.prepare(`SELECT ${userCols} FROM users WHERE role=? ORDER BY name`).all(role)
    : db.prepare(`SELECT ${userCols} FROM users ORDER BY role,name`).all();
  res.json(rows);
});
app.post('/api/users', auth('admin'), (req, res) => {
  const b = req.body, role = str(b.role, 10), email = str(b.email, 200).toLowerCase(), name = str(b.name, 120);
  const pw = str(b.password, 200);
  if (!['student', 'teacher', 'admin'].includes(role)) return bad(res, 'Perfil inválido.');
  if (!name || !isEmail(email)) return bad(res, 'Nome e email válido são obrigatórios.');
  if (pw.length < 8) return bad(res, 'A palavra-passe inicial deve ter pelo menos 8 caracteres.');
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) return bad(res, 'Já existe um utilizador com esse email.', 409);
  const r = db
    .prepare('INSERT INTO users(name,email,pw_hash,role,instruments,phone,bio) VALUES (?,?,?,?,?,?,?)')
    .run(name, email, hashPassword(pw), role, str(b.instruments, 200), str(b.phone, 40), str(b.bio, 1000));
  res.json({ id: Number(r.lastInsertRowid) });
});
app.patch('/api/users/:id', auth('admin'), (req, res) => {
  const id = +req.params.id, b = req.body;
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) return bad(res, 'Utilizador não encontrado.', 404);
  if (id === req.user.id && b.active === false) return bad(res, 'Não pode desativar a sua própria conta.');
  const email = b.email != null ? str(b.email, 200).toLowerCase() : u.email;
  if (!isEmail(email)) return bad(res, 'Email inválido.');
  const clash = db.prepare('SELECT id FROM users WHERE email=? AND id<>?').get(email, id);
  if (clash) return bad(res, 'Já existe um utilizador com esse email.', 409);
  db.prepare('UPDATE users SET name=?,email=?,instruments=?,phone=?,bio=?,active=? WHERE id=?').run(
    b.name != null ? str(b.name, 120) || u.name : u.name,
    email,
    b.instruments != null ? str(b.instruments, 200) : u.instruments,
    b.phone != null ? str(b.phone, 40) : u.phone,
    b.bio != null ? str(b.bio, 1000) : u.bio,
    b.active != null ? (b.active ? 1 : 0) : u.active,
    id
  );
  if (b.password) {
    const pw = str(b.password, 200);
    if (pw.length < 8) return bad(res, 'A palavra-passe deve ter pelo menos 8 caracteres.');
    db.prepare('UPDATE users SET pw_hash=? WHERE id=?').run(hashPassword(pw), id);
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  }
  if (b.active === false) db.prepare('DELETE FROM sessions WHERE user_id=?').run(id);
  res.json({ ok: true });
});

// professor: os seus alunos
app.get('/api/my-students', auth('teacher', 'admin'), (req, res) => {
  const rows = db
    .prepare(
      `SELECT DISTINCT u.id,u.name,u.email,u.phone,e.instrument,e.weekday,e.time,e.duration
       FROM enrollments e JOIN users u ON u.id=e.student_id
       WHERE e.active=1 AND (? = 'admin' OR e.teacher_id=?) ORDER BY u.name`
    )
    .all(req.user.role, req.user.id);
  res.json(rows);
});
// professores visíveis (para o aluno saber com quem fala)
app.get('/api/my-teachers', auth('student'), (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT DISTINCT u.id,u.name,u.instruments,e.instrument FROM enrollments e JOIN users u ON u.id=e.teacher_id
         WHERE e.active=1 AND e.student_id=?`
      )
      .all(req.user.id)
  );
});

// ---------------- horários fixos e aulas ----------------
function generateLessons(enrollment, fromDate, toDate) {
  const closed = new Set(db.prepare('SELECT date FROM closed_days').all().map((r) => r.date));
  const exists = db.prepare('SELECT 1 FROM lessons WHERE enrollment_id=? AND date=?');
  const ins = db.prepare(
    'INSERT INTO lessons(enrollment_id,student_id,teacher_id,instrument,date,time,duration) VALUES (?,?,?,?,?,?,?)'
  );
  let n = 0;
  for (let d = new Date(fromDate + 'T00:00:00Z'); d <= new Date(toDate + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() !== enrollment.weekday) continue;
    const ds = d.toISOString().slice(0, 10);
    if (closed.has(ds) || exists.get(enrollment.id, ds)) continue;
    ins.run(enrollment.id, enrollment.student_id, enrollment.teacher_id, enrollment.instrument, ds, enrollment.time, enrollment.duration);
    n++;
  }
  return n;
}
const addDays = (s, n) => {
  const d = new Date(s + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

// conflito de horário do professor
function teacherBusy(teacherId, weekday, time, duration, ignoreId = 0) {
  const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
  const s = toMin(time), e = s + duration;
  return db
    .prepare('SELECT time,duration FROM enrollments WHERE active=1 AND teacher_id=? AND weekday=? AND id<>?')
    .all(teacherId, weekday, ignoreId)
    .some((x) => s < toMin(x.time) + x.duration && toMin(x.time) < e);
}

app.get('/api/enrollments', auth('admin'), (req, res) => {
  res.json(
    db
      .prepare(
        `SELECT e.*, s.name student_name, t.name teacher_name FROM enrollments e
         JOIN users s ON s.id=e.student_id JOIN users t ON t.id=e.teacher_id
         WHERE e.active=1 ORDER BY e.weekday,e.time`
      )
      .all()
  );
});
app.post('/api/enrollments', auth('admin'), (req, res) => {
  const b = req.body;
  const e = {
    student_id: +b.student_id, teacher_id: +b.teacher_id, instrument: str(b.instrument, 60),
    weekday: +b.weekday, time: str(b.time, 5), duration: +b.duration,
  };
  const st = db.prepare("SELECT 1 FROM users WHERE id=? AND role='student'").get(e.student_id);
  const te = db.prepare("SELECT 1 FROM users WHERE id=? AND role='teacher'").get(e.teacher_id);
  if (!st || !te) return bad(res, 'Aluno ou professor inválido.');
  if (!e.instrument || !(e.weekday >= 1 && e.weekday <= 6) || !isTime(e.time) || ![30, 45, 60].includes(e.duration))
    return bad(res, 'Dados do horário inválidos.');
  if (teacherBusy(e.teacher_id, e.weekday, e.time, e.duration)) return bad(res, 'O professor já tem aula nesse horário.', 409);
  const r = db
    .prepare('INSERT INTO enrollments(student_id,teacher_id,instrument,weekday,time,duration) VALUES (?,?,?,?,?,?)')
    .run(e.student_id, e.teacher_id, e.instrument, e.weekday, e.time, e.duration);
  e.id = Number(r.lastInsertRowid);
  const weeks = Math.min(Math.max(+b.weeks || 12, 1), 52);
  const created = generateLessons(e, todayStr(), addDays(todayStr(), weeks * 7));
  res.json({ id: e.id, lessons_created: created });
});
app.post('/api/enrollments/:id/generate', auth('admin'), (req, res) => {
  const e = db.prepare('SELECT * FROM enrollments WHERE id=? AND active=1').get(+req.params.id);
  if (!e) return bad(res, 'Horário não encontrado.', 404);
  const weeks = Math.min(Math.max(+req.body.weeks || 12, 1), 52);
  res.json({ lessons_created: generateLessons(e, todayStr(), addDays(todayStr(), weeks * 7)) });
});
app.delete('/api/enrollments/:id', auth('admin'), (req, res) => {
  const id = +req.params.id;
  db.prepare('UPDATE enrollments SET active=0 WHERE id=?').run(id);
  db.prepare("DELETE FROM lessons WHERE enrollment_id=? AND status='scheduled' AND date>=?").run(id, todayStr());
  res.json({ ok: true });
});

app.get('/api/lessons', auth(), (req, res) => {
  const from = isDate(req.query.from) ? req.query.from : addDays(todayStr(), -30);
  const to = isDate(req.query.to) ? req.query.to : addDays(todayStr(), 60);
  const where = ['l.date BETWEEN ? AND ?'], args = [from, to];
  if (req.user.role === 'student') { where.push('l.student_id=?'); args.push(req.user.id); }
  if (req.user.role === 'teacher') { where.push('l.teacher_id=?'); args.push(req.user.id); }
  if (req.user.role === 'admin') {
    if (+req.query.teacher) { where.push('l.teacher_id=?'); args.push(+req.query.teacher); }
    if (+req.query.student) { where.push('l.student_id=?'); args.push(+req.query.student); }
  } else if (+req.query.student && req.user.role === 'teacher') { where.push('l.student_id=?'); args.push(+req.query.student); }
  const rows = db
    .prepare(
      `SELECT l.*, s.name student_name, t.name teacher_name FROM lessons l
       JOIN users s ON s.id=l.student_id JOIN users t ON t.id=l.teacher_id
       WHERE ${where.join(' AND ')} ORDER BY l.date,l.time`
    )
    .all(...args);
  // o servidor decide se o aluno ainda pode desmarcar (hora de Lisboa)
  if (req.user.role === 'student') for (const l of rows) l.can_cancel = canStudentCancel(l);
  res.json(rows);
});
const CANCEL_LIMIT_H = 24; // norma: desmarcar com pelo menos 24 h de antecedência
function hoursUntil(l) {
  const lesson = new Date(`${l.date}T${l.time}:00Z`).getTime();
  const now = new Date(lisbonNow().replace(' ', 'T') + 'Z').getTime();
  return (lesson - now) / 3600e3;
}
const canStudentCancel = (l) => l.status === 'scheduled' && hoursUntil(l) >= CANCEL_LIMIT_H;
app.post('/api/lessons', auth('teacher', 'admin'), (req, res) => {
  const b = req.body;
  const teacher_id = req.user.role === 'teacher' ? req.user.id : +b.teacher_id;
  const student_id = +b.student_id, date = str(b.date, 10), time = str(b.time, 5), duration = +b.duration;
  if (!db.prepare("SELECT 1 FROM users WHERE id=? AND role='teacher'").get(teacher_id)) return bad(res, 'Professor inválido.');
  if (!db.prepare("SELECT 1 FROM users WHERE id=? AND role='student'").get(student_id)) return bad(res, 'Aluno inválido.');
  if (!isDate(date) || !isTime(time) || ![30, 45, 60].includes(duration)) return bad(res, 'Dados da aula inválidos.');
  const r = db
    .prepare('INSERT INTO lessons(student_id,teacher_id,instrument,date,time,duration) VALUES (?,?,?,?,?,?)')
    .run(student_id, teacher_id, str(b.instrument, 60) || 'Aula', date, time, duration);
  res.json({ id: Number(r.lastInsertRowid) });
});
app.patch('/api/lessons/:id', auth(), (req, res) => {
  const l = db.prepare('SELECT * FROM lessons WHERE id=?').get(+req.params.id);
  if (!l) return bad(res, 'Aula não encontrada.', 404);
  const b = req.body, role = req.user.role;
  if (role === 'student') {
    // O aluno só pode desmarcar a sua própria aula com 24h de antecedência (norma 9)
    if (l.student_id !== req.user.id || b.status !== 'cancelled') return bad(res, 'Sem permissão', 403);
    if (l.status !== 'scheduled') return bad(res, 'Esta aula já não pode ser desmarcada.');
    if (!canStudentCancel(l))
      return bad(res, 'Já não é possível desmarcar: faltam menos de 24 h para a aula. Fale com o professor.');
    const reason = str(b.reason, 500);
    if (reason.length < 3) return bad(res, 'Indique o motivo da desmarcação.');
    db.prepare("UPDATE lessons SET status='cancelled', cancel_reason=?, cancelled_by='student' WHERE id=?").run(reason, l.id);
    // avisa o professor por mensagem, com o motivo
    const [y, m, d] = l.date.split('-');
    db.prepare('INSERT INTO messages(from_id,to_id,body) VALUES (?,?,?)').run(
      req.user.id, l.teacher_id,
      `Desmarquei a aula de ${l.instrument} de ${d}/${m}/${y} às ${l.time}.\nMotivo: ${reason}`
    );
    return res.json({ ok: true });
  }
  if (role === 'teacher' && l.teacher_id !== req.user.id) return bad(res, 'Sem permissão', 403);
  const status = b.status != null ? str(b.status, 12) : l.status;
  if (!['scheduled', 'done', 'missed', 'cancelled'].includes(status)) return bad(res, 'Estado inválido.');
  const date = b.date != null ? str(b.date, 10) : l.date, time = b.time != null ? str(b.time, 5) : l.time;
  if (!isDate(date) || !isTime(time)) return bad(res, 'Data ou hora inválida.');
  // motivo do cancelamento: só faz sentido em aulas canceladas
  let reason = b.cancel_reason != null ? str(b.cancel_reason, 500) : l.cancel_reason;
  let by = l.cancelled_by;
  if (status !== 'cancelled') { reason = ''; by = ''; }
  else if (l.status !== 'cancelled') by = role; // passou agora a cancelada
  db.prepare('UPDATE lessons SET status=?,notes=?,homework=?,date=?,time=?,cancel_reason=?,cancelled_by=? WHERE id=?').run(
    status,
    b.notes != null ? str(b.notes, 3000) : l.notes,
    b.homework != null ? str(b.homework, 3000) : l.homework,
    date, time, reason, by, l.id
  );
  res.json({ ok: true });
});
app.delete('/api/lessons/:id', auth('admin'), (req, res) => {
  db.prepare('DELETE FROM lessons WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

// ---------------- materiais ----------------
app.get('/api/materials', auth(), (req, res) => {
  const base = `SELECT m.*, t.name teacher_name, s.name student_name FROM materials m
    JOIN users t ON t.id=m.teacher_id LEFT JOIN users s ON s.id=m.student_id`;
  let rows;
  if (req.user.role === 'student')
    rows = db
      .prepare(
        `${base} WHERE m.student_id=? OR (m.student_id IS NULL AND m.teacher_id IN
          (SELECT teacher_id FROM enrollments WHERE student_id=? AND active=1)) ORDER BY m.created_at DESC`
      )
      .all(req.user.id, req.user.id);
  else if (req.user.role === 'teacher')
    rows = db.prepare(`${base} WHERE m.teacher_id=? ORDER BY m.created_at DESC`).all(req.user.id);
  else rows = db.prepare(`${base} ORDER BY m.created_at DESC`).all();
  res.json(rows);
});
app.post('/api/materials', auth('teacher'), (req, res) => {
  const title = str(req.body.title, 200), url = str(req.body.url, 500);
  const student_id = req.body.student_id ? +req.body.student_id : null;
  if (!title || !/^https?:\/\//i.test(url)) return bad(res, 'Indique um título e um link (http/https).');
  if (student_id && !db.prepare('SELECT 1 FROM enrollments WHERE teacher_id=? AND student_id=? AND active=1').get(req.user.id, student_id))
    return bad(res, 'Esse aluno não é seu aluno.', 403);
  db.prepare('INSERT INTO materials(teacher_id,student_id,title,url) VALUES (?,?,?,?)').run(req.user.id, student_id, title, url);
  res.json({ ok: true });
});
app.delete('/api/materials/:id', auth('teacher', 'admin'), (req, res) => {
  const m = db.prepare('SELECT * FROM materials WHERE id=?').get(+req.params.id);
  if (!m) return bad(res, 'Não encontrado.', 404);
  if (req.user.role === 'teacher' && m.teacher_id !== req.user.id) return bad(res, 'Sem permissão', 403);
  db.prepare('DELETE FROM materials WHERE id=?').run(m.id);
  res.json({ ok: true });
});

// ---------------- pagamentos ----------------
app.get('/api/payments', auth('student', 'admin'), (req, res) => {
  const rows =
    req.user.role === 'student'
      ? db.prepare('SELECT * FROM payments WHERE student_id=? ORDER BY due_date DESC').all(req.user.id)
      : db
          .prepare('SELECT p.*, u.name student_name FROM payments p JOIN users u ON u.id=p.student_id ORDER BY p.due_date DESC LIMIT 500')
          .all();
  res.json(rows);
});
app.post('/api/payments', auth('admin'), (req, res) => {
  const b = req.body, student_id = +b.student_id, amount = +b.amount;
  if (!db.prepare("SELECT 1 FROM users WHERE id=? AND role='student'").get(student_id)) return bad(res, 'Aluno inválido.');
  if (!str(b.label, 120) || !isDate(str(b.due_date, 10)) || !(amount > 0)) return bad(res, 'Dados inválidos.');
  db.prepare('INSERT INTO payments(student_id,label,due_date,amount) VALUES (?,?,?,?)').run(
    student_id, str(b.label, 120), str(b.due_date, 10), amount
  );
  res.json({ ok: true });
});
app.patch('/api/payments/:id', auth('admin'), (req, res) => {
  const paid = !!req.body.paid;
  db.prepare('UPDATE payments SET status=?, paid_at=? WHERE id=?').run(paid ? 'paid' : 'pending', paid ? todayStr() : null, +req.params.id);
  res.json({ ok: true });
});
app.delete('/api/payments/:id', auth('admin'), (req, res) => {
  db.prepare('DELETE FROM payments WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});

// ---------------- mensagens ----------------
function allowedPeers(user) {
  if (user.role === 'admin')
    return db.prepare('SELECT id,name,role FROM users WHERE id<>? AND active=1 ORDER BY role,name').all(user.id);
  const col = user.role === 'student' ? ['teacher_id', 'student_id'] : ['student_id', 'teacher_id'];
  const peers = db
    .prepare(
      `SELECT DISTINCT u.id,u.name,u.role FROM enrollments e JOIN users u ON u.id=e.${col[0]}
       WHERE e.${col[1]}=? AND e.active=1 AND u.active=1`
    )
    .all(user.id);
  const admins = db.prepare("SELECT id,name,role FROM users WHERE role='admin' AND active=1").all();
  return [...peers, ...admins];
}
app.get('/api/threads', auth(), (req, res) => {
  const out = allowedPeers(req.user).map((p) => {
    const last = db
      .prepare(
        `SELECT body,created_at,from_id FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)
         ORDER BY id DESC LIMIT 1`
      )
      .get(req.user.id, p.id, p.id, req.user.id);
    const unread = db.prepare('SELECT COUNT(*) c FROM messages WHERE from_id=? AND to_id=? AND read_at IS NULL').get(p.id, req.user.id).c;
    return { ...p, last, unread };
  });
  out.sort((a, b) => (b.last?.created_at || '').localeCompare(a.last?.created_at || ''));
  res.json(out);
});
app.get('/api/messages/:peer', auth(), (req, res) => {
  const peer = +req.params.peer;
  if (!allowedPeers(req.user).some((p) => p.id === peer)) return bad(res, 'Sem permissão', 403);
  db.prepare("UPDATE messages SET read_at=datetime('now') WHERE from_id=? AND to_id=? AND read_at IS NULL").run(peer, req.user.id);
  res.json(
    db
      .prepare(
        `SELECT id,from_id,to_id,body,created_at FROM messages
         WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 200`
      )
      .all(req.user.id, peer, peer, req.user.id)
      .reverse()
  );
});
app.post('/api/messages', auth(), (req, res) => {
  const to = +req.body.to, body = str(req.body.body, 2000);
  if (!body) return bad(res, 'Escreva uma mensagem.');
  if (!allowedPeers(req.user).some((p) => p.id === to)) return bad(res, 'Não pode enviar mensagem a este utilizador.', 403);
  db.prepare('INSERT INTO messages(from_id,to_id,body) VALUES (?,?,?)').run(req.user.id, to, body);
  res.json({ ok: true });
});

// ---------------- avisos, dias sem aulas, contactos ----------------
app.get('/api/announcements', auth(), (req, res) => {
  res.json(db.prepare('SELECT * FROM announcements ORDER BY created_at DESC LIMIT 20').all());
});
app.post('/api/announcements', auth('admin'), (req, res) => {
  const title = str(req.body.title, 150), body = str(req.body.body, 3000);
  if (!title || !body) return bad(res, 'Título e texto são obrigatórios.');
  db.prepare('INSERT INTO announcements(title,body) VALUES (?,?)').run(title, body);
  res.json({ ok: true });
});
app.delete('/api/announcements/:id', auth('admin'), (req, res) => {
  db.prepare('DELETE FROM announcements WHERE id=?').run(+req.params.id);
  res.json({ ok: true });
});
app.get('/api/closed-days', (req, res) => {
  res.json(db.prepare('SELECT * FROM closed_days WHERE date>=? ORDER BY date').all(addDays(todayStr(), -1)));
});
app.post('/api/closed-days', auth('admin'), (req, res) => {
  const date = str(req.body.date, 10), reason = str(req.body.reason, 120);
  if (!isDate(date) || !reason) return bad(res, 'Data e motivo são obrigatórios.');
  db.prepare('INSERT OR REPLACE INTO closed_days(date,reason) VALUES (?,?)').run(date, reason);
  // cancela as aulas já marcadas nesse dia
  const n = db.prepare("UPDATE lessons SET status='cancelled' WHERE date=? AND status='scheduled'").run(date).changes;
  res.json({ cancelled: Number(n) });
});
app.delete('/api/closed-days/:date', auth('admin'), (req, res) => {
  db.prepare('DELETE FROM closed_days WHERE date=?').run(req.params.date);
  res.json({ ok: true });
});
app.get('/api/contacts', auth('admin'), (req, res) => {
  res.json(db.prepare('SELECT * FROM contacts ORDER BY handled, created_at DESC LIMIT 200').all());
});
app.patch('/api/contacts/:id', auth('admin'), (req, res) => {
  db.prepare('UPDATE contacts SET handled=? WHERE id=?').run(req.body.handled ? 1 : 0, +req.params.id);
  res.json({ ok: true });
});

// ---------------- resumo (dashboard) ----------------
app.get('/api/dashboard', auth(), (req, res) => {
  const today = todayStr(), u = req.user;
  if (u.role === 'admin') {
    const c = (sql, ...a) => db.prepare(sql).get(...a).c;
    const month = today.slice(0, 7);
    return res.json({
      students: c("SELECT COUNT(*) c FROM users WHERE role='student' AND active=1"),
      teachers: c("SELECT COUNT(*) c FROM users WHERE role='teacher' AND active=1"),
      lessons_today: c("SELECT COUNT(*) c FROM lessons WHERE date=? AND status<>'cancelled'", today),
      lessons_month: c("SELECT COUNT(*) c FROM lessons WHERE substr(date,1,7)=? AND status<>'cancelled'", month),
      pending_payments: c("SELECT COUNT(*) c FROM payments WHERE status='pending'"),
      overdue_payments: c("SELECT COUNT(*) c FROM payments WHERE status='pending' AND due_date<?", today),
      pending_amount: db.prepare("SELECT COALESCE(SUM(amount),0) s FROM payments WHERE status='pending'").get().s,
      new_contacts: c('SELECT COUNT(*) c FROM contacts WHERE handled=0'),
    });
  }
  const col = u.role === 'student' ? 'student_id' : 'teacher_id';
  const next = db
    .prepare(
      `SELECT l.*, s.name student_name, t.name teacher_name FROM lessons l
       JOIN users s ON s.id=l.student_id JOIN users t ON t.id=l.teacher_id
       WHERE l.${col}=? AND l.status='scheduled' AND l.date>=? ORDER BY l.date,l.time LIMIT 5`
    )
    .all(u.id, today);
  const out = { next };
  if (u.role === 'student') {
    out.last = db
      .prepare(
        `SELECT l.*, t.name teacher_name FROM lessons l JOIN users t ON t.id=l.teacher_id
         WHERE l.student_id=? AND l.status='done' ORDER BY l.date DESC,l.time DESC LIMIT 1`
      )
      .get(u.id) || null;
    out.pending_payments = db.prepare("SELECT COUNT(*) c FROM payments WHERE student_id=? AND status='pending'").get(u.id).c;
  } else {
    out.today = db.prepare("SELECT COUNT(*) c FROM lessons WHERE teacher_id=? AND date=? AND status<>'cancelled'").get(u.id, today).c;
    out.students = db.prepare('SELECT COUNT(DISTINCT student_id) c FROM enrollments WHERE teacher_id=? AND active=1').get(u.id).c;
    out.to_review = db
      .prepare("SELECT COUNT(*) c FROM lessons WHERE teacher_id=? AND status='scheduled' AND date<?")
      .get(u.id, today).c;
  }
  res.json(out);
});

// ---------------- ficheiros estáticos ----------------
app.use('/api', (req, res) => bad(res, 'Não encontrado', 404));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'], maxAge: '1h' }));
app.use((err, req, res, next) => {
  console.error(err);
  bad(res, 'Erro interno do servidor.', 500);
});

app.listen(PORT, () => console.log(`Guitar Academy a correr em http://localhost:${PORT}`));
