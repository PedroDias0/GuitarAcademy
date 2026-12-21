const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const path = require('node:path');
const fs = require('node:fs');

const dataDir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(path.join(dataDir, 'academy.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pw_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','teacher','student')),
  instruments TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
-- Horário semanal fixo de um aluno com um professor
CREATE TABLE IF NOT EXISTS enrollments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instrument TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 6), -- 1=segunda ... 6=sábado
  time TEXT NOT NULL,                                       -- HH:MM
  duration INTEGER NOT NULL CHECK (duration IN (30,45,60)),
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY,
  enrollment_id INTEGER REFERENCES enrollments(id) ON DELETE SET NULL,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  instrument TEXT NOT NULL,
  date TEXT NOT NULL,       -- YYYY-MM-DD
  time TEXT NOT NULL,
  duration INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','done','missed','cancelled')),
  notes TEXT NOT NULL DEFAULT '',
  homework TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_lessons_student ON lessons(student_id, date);
CREATE INDEX IF NOT EXISTS idx_lessons_teacher ON lessons(teacher_id, date);
CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY,
  teacher_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  student_id INTEGER REFERENCES users(id) ON DELETE CASCADE, -- NULL = todos os alunos desse professor
  title TEXT NOT NULL,
  url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  label TEXT NOT NULL,      -- ex.: "Mensalidade 2026-09" ou "Inscrição"
  due_date TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
  paid_at TEXT
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY,
  from_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  read_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(from_id, to_id);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  message TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS closed_days (
  date TEXT PRIMARY KEY,
  reason TEXT NOT NULL
);
`);

// ---------- migrações para bases de dados já existentes ----------
const lessonCols = db.prepare('PRAGMA table_info(lessons)').all().map((c) => c.name);
if (!lessonCols.includes('cancel_reason')) db.exec("ALTER TABLE lessons ADD COLUMN cancel_reason TEXT NOT NULL DEFAULT ''");
if (!lessonCols.includes('cancelled_by')) db.exec("ALTER TABLE lessons ADD COLUMN cancelled_by TEXT NOT NULL DEFAULT ''");
function addCols(table, defs) {
  const have = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  for (const [name, def] of Object.entries(defs)) if (!have.includes(name)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${def}`);
}
addCols('users', {
  must_change_pw: 'INTEGER NOT NULL DEFAULT 0',   // obriga a trocar a palavra-passe temporária no 1.º login
  totp_secret: "TEXT NOT NULL DEFAULT ''",        // verificação em dois passos (app autenticadora)
  totp_enabled: 'INTEGER NOT NULL DEFAULT 0',
  totp_last: 'INTEGER NOT NULL DEFAULT 0',        // último código aceite (impede reutilização)
  guardian_name: "TEXT NOT NULL DEFAULT ''",      // encarregado de educação (alunos menores)
  guardian_contact: "TEXT NOT NULL DEFAULT ''",
  consent_date: "TEXT NOT NULL DEFAULT ''",       // data em que o consentimento RGPD foi registado
});
addCols('contacts', { consent_at: "TEXT NOT NULL DEFAULT ''" });

// ---------- palavras-passe (scrypt, sem dependências) ----------
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(pw, salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [saltHex, keyHex] = stored.split(':');
  const key = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(key, Buffer.from(keyHex, 'hex'));
}

// ---------- dias sem aulas: calendário 2026/2027 (do site atual) ----------
function seedClosedDays() {
  const n = db.prepare('SELECT COUNT(*) c FROM closed_days').get().c;
  if (n) return;
  const ins = db.prepare('INSERT OR IGNORE INTO closed_days(date, reason) VALUES (?,?)');
  const fixed = [
    ['2026-10-05', 'Implantação da República'],
    ['2026-12-01', 'Restauração da Independência'],
    ['2026-12-08', 'Imaculada Conceição'],
    ['2027-02-09', 'Carnaval'],
    ['2027-05-27', 'Corpo de Deus'],
    ['2027-06-10', 'Dia de Portugal'],
  ];
  for (const [d, r] of fixed) ins.run(d, r);
  // Férias de Natal: 21 dez a 2 jan
  for (let d = new Date('2026-12-21'); d <= new Date('2027-01-02'); d.setDate(d.getDate() + 1)) {
    ins.run(d.toISOString().slice(0, 10), 'Férias de Natal');
  }
  // Agosto encerrado
  for (const y of [2026, 2027]) {
    for (let d = new Date(`${y}-08-01`); d.getMonth() === 7; d.setDate(d.getDate() + 1)) {
      ins.run(d.toISOString().slice(0, 10), 'Encerramento de Agosto');
    }
  }
}
seedClosedDays();

// ---------- administrador inicial ----------
function ensureAdmin() {
  const has = db.prepare("SELECT 1 FROM users WHERE role='admin' LIMIT 1").get();
  if (has) return;
  const email = (process.env.ADMIN_EMAIL || 'admin@guitaracademy.local').toLowerCase();
  const generated = !process.env.ADMIN_PASSWORD;
  const pw = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString('base64url');
  // palavra-passe gerada: tem de ser trocada no 1.º login
  db.prepare("INSERT INTO users(name,email,pw_hash,role,must_change_pw) VALUES (?,?,?,'admin',?)")
    .run('Administração', email, hashPassword(pw), generated ? 1 : 0);
  if (!generated && pw.length < 12) console.warn('AVISO: ADMIN_PASSWORD tem menos de 12 caracteres. Altere-a no portal.');
  console.log('\n=== Administrador criado ===');
  console.log(`  email: ${email}`);
  if (generated) console.log(`  palavra-passe (guarde-a e altere-a no portal): ${pw}`);
  console.log('============================\n');
}
ensureAdmin();

module.exports = { db, hashPassword, verifyPassword };
