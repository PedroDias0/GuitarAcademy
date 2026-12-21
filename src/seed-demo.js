// Dados de demonstração (NÃO usar em produção). Todas as contas usam a palavra-passe "demo1234".
// Os professores são os da escola; alunos, emails e mensagens são fictícios.
const { db, hashPassword } = require('./db');

function run() {
if (process.env.NODE_ENV === 'production') {
  console.error('Recusado: dados de demonstração não podem ser criados em produção.');
  return;
}
if (db.prepare("SELECT COUNT(*) c FROM users WHERE role<>'admin'").get().c > 0) {
  console.log('Já existem utilizadores — nada a fazer.');
  return;
}
const pw = hashPassword('demo1234');
const addUser = (name, email, role, instruments, phone = '', bio = '') =>
  Number(
    db
      .prepare('INSERT INTO users(name,email,pw_hash,role,instruments,phone,bio) VALUES (?,?,?,?,?,?,?)')
      .run(name, email, pw, role, instruments, phone, bio).lastInsertRowid
  );

const ivo = addUser('Ivo Dias', 'ivo@demo.guitaracademy.pt', 'teacher', 'Guitarra, Baixo, Canto', '', 'Coordenador');
const david = addUser('David Uricchio', 'david@demo.guitaracademy.pt', 'teacher', 'Guitarra, Harmonia, Piano');
const miguel = addUser('Miguel Cação', 'miguel@demo.guitaracademy.pt', 'teacher', 'Guitarra, Bateria');
const gabriel = addUser('Gabriel Mendes', 'gabriel@demo.guitaracademy.pt', 'teacher', 'Bateria');
const rui = addUser('Rui Caetano', 'rui@demo.guitaracademy.pt', 'teacher', 'Piano');

const alunos = [
  ['Tiago Ferreira', 'tiago@demo.guitaracademy.pt', ivo, 'Guitarra', 2, '17:00', 45],
  ['Marta Gomes', 'marta@demo.guitaracademy.pt', ivo, 'Canto', 3, '18:00', 30],
  ['Pedro Santos', 'pedro@demo.guitaracademy.pt', miguel, 'Bateria', 4, '16:30', 60],
  ['Inês Carvalho', 'ines@demo.guitaracademy.pt', rui, 'Piano', 5, '17:30', 45],
  ['João Almeida', 'joao@demo.guitaracademy.pt', david, 'Guitarra', 1, '18:30', 60],
  ['Sofia Lopes', 'sofia@demo.guitaracademy.pt', gabriel, 'Bateria', 6, '10:00', 45],
];

const closed = new Set(db.prepare('SELECT date FROM closed_days').all().map((r) => r.date));
const insEnr = db.prepare('INSERT INTO enrollments(student_id,teacher_id,instrument,weekday,time,duration) VALUES (?,?,?,?,?,?)');
const insL = db.prepare('INSERT INTO lessons(enrollment_id,student_id,teacher_id,instrument,date,time,duration,status,notes,homework) VALUES (?,?,?,?,?,?,?,?,?,?)');
const insP = db.prepare('INSERT INTO payments(student_id,label,due_date,amount,status,paid_at) VALUES (?,?,?,?,?,?)');
const price = { 30: 80, 45: 100, 60: 120 };

const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);

for (const [name, email, teacher, instr, wd, time, dur] of alunos) {
  const sid = addUser(name, email, 'student', instr);
  const eid = Number(insEnr.run(sid, teacher, instr, wd, time, dur).lastInsertRowid);
  // 4 semanas passadas e 8 futuras
  for (let d = new Date(today.getTime() - 28 * 864e5); d <= new Date(today.getTime() + 56 * 864e5); d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== wd || closed.has(iso(d))) continue;
    const past = iso(d) < iso(today);
    insL.run(eid, sid, teacher, instr, iso(d), time, dur, past ? 'done' : 'scheduled',
      past ? 'Boa evolução na aula. Trabalhámos técnica e repertório.' : '',
      past ? 'Treinar 15 minutos por dia com metrónomo a 70 bpm.' : '');
  }
  const m = iso(today).slice(0, 7);
  insP.run(sid, `Mensalidade ${m}`, `${m}-08`, price[dur], 'paid', `${m}-05`);
  const nx = new Date(today.getFullYear(), today.getMonth() + 1, 8);
  insP.run(sid, `Mensalidade ${iso(nx).slice(0, 7)}`, iso(nx), price[dur], 'pending', null);
}

db.prepare('INSERT INTO materials(teacher_id,student_id,title,url) VALUES (?,?,?,?)').run(
  ivo, null, 'Escalas maiores — exercícios (exemplo)', 'https://www.youtube.com/channel/UCcyDhpSIOSXgZ9qKco4V09Q/');
db.prepare('INSERT INTO announcements(title,body) VALUES (?,?)').run(
  'Bem-vindos ao novo portal', 'Aqui pode consultar as suas aulas, falar com o professor e ver os pagamentos.');
const tiago = db.prepare("SELECT id FROM users WHERE email='tiago@demo.guitaracademy.pt'").get().id;
db.prepare('INSERT INTO messages(from_id,to_id,body) VALUES (?,?,?)').run(ivo, tiago, 'Olá Tiago! Para a próxima aula traz a música que queres tocar.');

console.log('Dados de demonstração criados. Todas as contas: palavra-passe "demo1234".');
console.log('  Professor: ivo@demo.guitaracademy.pt   Aluno: tiago@demo.guitaracademy.pt');
}
module.exports = run;
if (require.main === module) run();
