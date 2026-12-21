'use strict';
// ---------- utilitários ----------
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const WD = ['', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const ROLE = { admin: 'Administração', teacher: 'Professor', student: 'Aluno' };
const STATUS = { scheduled: 'Marcada', done: 'Realizada', missed: 'Faltou', cancelled: 'Cancelada' };
const fmtDate = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('pt-PT', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayParts = (d) => {
  const x = new Date(d + 'T00:00:00Z');
  return { n: x.getUTCDate(), m: x.toLocaleDateString('pt-PT', { month: 'short', timeZone: 'UTC' }).replace('.', '') };
};
const money = (n) => Number(n).toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' });
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' });

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path !== '/login') { me = null; renderLogin(); throw new Error(j.error); }
  if (!r.ok) throw new Error(j.error || 'Erro');
  return j;
}
function toast(msg, err) {
  const t = $('#toast');
  t.textContent = msg; t.className = 'show' + (err ? ' err' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ''), 3200);
}
const run = async (fn) => { try { return await fn(); } catch (e) { if (e.message) toast(e.message, true); } };

const ICON = {
  home: 'M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  cal: 'M7 3v3M17 3v3M4 8h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  chat: 'M4 5h16v11H9l-5 4z',
  euro: 'M17 7a6 6 0 1 0 0 10M4 10h9M4 14h9',
  users: 'M16 11a3 3 0 1 0-6 0 3 3 0 0 0 6 0zM5 20c0-3.5 3-6 7-6s7 2.5 7 6',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  mail: 'M4 6h16v12H4zM4 7l8 6 8-6',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.5-6 8-6s8 2 8 6',
};
const ic = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[n]}"/></svg>`;

const NAV = {
  student: [['inicio', 'Início', 'home'], ['aulas', 'As minhas aulas', 'cal'], ['materiais', 'Materiais', 'book'], ['mensagens', 'Mensagens', 'chat'], ['pagamentos', 'Pagamentos', 'euro'], ['perfil', 'Perfil', 'user']],
  teacher: [['inicio', 'Início', 'home'], ['aulas', 'Agenda', 'cal'], ['alunos', 'Alunos', 'users'], ['materiais', 'Materiais', 'book'], ['mensagens', 'Mensagens', 'chat'], ['perfil', 'Perfil', 'user']],
  admin: [['inicio', 'Início', 'home'], ['utilizadores', 'Utilizadores', 'users'], ['horarios', 'Horários fixos', 'clock'], ['aulas', 'Aulas', 'cal'], ['pagamentos', 'Pagamentos', 'euro'], ['avisos', 'Avisos e calendário', 'bell'], ['contactos', 'Pedidos de contacto', 'mail'], ['mensagens', 'Mensagens', 'chat'], ['perfil', 'Perfil', 'user']],
};

let me = null;
const app = $('#app');

// ---------- modal genérico ----------
function formModal({ title, intro = '', fields, initial = {}, submit = 'Guardar', onSubmit }) {
  const dlg = $('#modal');
  const input = (f) => {
    const v = initial[f.name] ?? f.value ?? '';
    const req = (f.required ? 'required' : '') + (f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : '') + (f.minlength ? ` minlength="${f.minlength}"` : '');
    if (f.type === 'select')
      return `<select name="${f.name}" ${req}>${f.options.map(([val, lab]) => `<option value="${esc(val)}" ${String(val) === String(v) ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
    if (f.type === 'textarea') return `<textarea name="${f.name}" ${req}>${esc(v)}</textarea>`;
    if (f.type === 'checkbox') return `<input type="checkbox" name="${f.name}" ${v ? 'checked' : ''}>`;
    return `<input name="${f.name}" type="${f.type || 'text'}" value="${esc(v)}" ${req} ${f.min ? `min="${f.min}"` : ''} ${f.step ? `step="${f.step}"` : ''} ${f.autocomplete ? `autocomplete="${f.autocomplete}"` : ''}>`;
  };
  const cell = (f) => f.type === 'checkbox'
    ? `<label class="check">${input(f)} ${esc(f.label)}</label>`
    : `<label>${esc(f.label)}${input(f)}</label>`;
  let html = '';
  for (let i = 0; i < fields.length; i++) {
    if (fields[i].half && fields[i + 1]?.half) { html += `<div class="row">${cell(fields[i])}${cell(fields[i + 1])}</div>`; i++; }
    else html += cell(fields[i]);
  }
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${intro ? `<p class="intro">${esc(intro)}</p>` : ''}${html}<div id="mErr" class="msg err" hidden></div>
    <div class="foot"><button type="button" class="btn btn-line sm" id="mCancel">Cancelar</button><button class="btn btn-dark sm">${esc(submit)}</button></div></form>`;
  $('#mCancel').onclick = () => dlg.close();
  dlg.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const data = {};
    for (const f of fields) {
      const el = dlg.querySelector(`[name="${f.name}"]`);
      data[f.name] = f.type === 'checkbox' ? el.checked : el.value;
    }
    try { await onSubmit(data); dlg.close(); }
    catch (err) { const m = $('#mErr'); m.hidden = false; m.textContent = err.message; }
  };
  dlg.showModal();
  dlg.querySelector('input,select,textarea')?.focus();
}
const confirmBox = (msg) => confirm(msg);

// ---------- login ----------
function renderLogin(msg) {
  app.innerHTML = `<div class="login"><div class="card">
    <a class="brand" href="/" aria-label="Guitar Academy — site"><img src="/img/logo-dark.png" alt="Guitar Academy Carcavelos" width="150" height="54"></a>
    <h1>Bem-vindo de volta</h1><p class="sub">Entre para ver as suas aulas e falar com a escola.</p>
    <form id="lf"><label>Email<input name="email" type="email" autocomplete="username" required></label>
    <label>Palavra-passe<input name="password" type="password" autocomplete="current-password" required></label>
    <div id="le" class="msg err" ${msg ? '' : 'hidden'}>${esc(msg || '')}</div>
    <button class="btn btn-dark" style="justify-content:center">Entrar</button></form>
    <a class="back" href="/">← Voltar ao site</a></div></div>`;
  let pending = null; // email+palavra-passe já validados, à espera do código
  $('#lf').onsubmit = async (e) => {
    e.preventDefault();
    let f = Object.fromEntries(new FormData(e.target));
    if (pending) f = { ...pending, code: f.code };
    try {
      const r = await api('/login', 'POST', f);
      if (r.need_totp) {
        pending = f;
        $('#lf').innerHTML = `<p class="sub" style="margin:0">Abra a app autenticadora no telemóvel e escreva o código de 6 dígitos da Guitar Academy.</p>
          <label>Código de verificação<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required></label>
          <div id="le" class="msg err" hidden></div><button class="btn btn-dark" style="justify-content:center">Confirmar</button>`;
        $('#lf input').focus();
        return;
      }
      await boot();
    } catch (err) { const m = $('#le'); m.hidden = false; m.textContent = err.message; }
  };
}
// janela simples só com informação (ex.: palavra-passe temporária)
function infoModal(title, html) {
  const dlg = $('#modal');
  dlg.innerHTML = `<form method="dialog"><h2>${esc(title)}</h2>${html}<div class="foot"><button class="btn btn-dark sm">Fechar</button></div></form>`;
  dlg.showModal();
}
const tempPwHtml = (name, pw) => `<p class="intro">Entregue esta palavra-passe temporária a <b>${esc(name)}</b> (de preferência pessoalmente ou por telefone). Só é mostrada agora. No primeiro login vai ter de escolher uma nova.</p>
  <div class="secret" aria-label="Palavra-passe temporária">${esc(pw)}</div>`;

// ---------- shell ----------
function renderShell() {
  const route = (location.hash.slice(1) || 'inicio').split('/')[0];
  const items = NAV[me.role];
  const cur = me.must_change_pw ? 'perfil' : items.find((i) => i[0] === route) ? route : 'inicio';
  app.innerHTML = `<div class="shell"><aside>
    <a class="brand" href="#inicio" aria-label="Guitar Academy — início"><img src="/img/logo-light.png" alt="Guitar Academy Carcavelos" width="150" height="54"></a>
    <nav aria-label="Portal">${items.map(([k, l, i]) => `<a href="#${k}" class="${k === cur ? 'on' : ''}" ${k === cur ? 'aria-current="page"' : ''}>${ic(i)}${l}${k === 'mensagens' && me.unread ? `<span class="badge">${me.unread}</span>` : ''}</a>`).join('')}</nav>
    <div class="who"><b>${esc(me.name)}</b><span>${ROLE[me.role]}</span><button id="out">Sair</button></div>
  </aside><main class="view" id="view" tabindex="-1"></main></div>`;
  $('#out').onclick = async () => { await api('/logout', 'POST', {}); me = null; renderLogin(); };
  const v = $('#view');
  const fn = VIEWS[me.role][cur] || VIEWS.common[cur] || VIEWS.common.inicio;
  run(() => fn(v));
}
async function refreshMe() { me = await api('/me'); }
window.addEventListener('hashchange', () => { if (me) refreshMe().then(renderShell).catch(() => {}); });

// ---------- componentes ----------
const CANCELLED_BY = { student: 'pelo aluno', teacher: 'pelo professor', admin: 'pela escola' };
function lessonItem(l, { who = 'teacher', acts = '' } = {}) {
  const p = dayParts(l.date);
  const name = who === 'teacher' ? l.teacher_name : l.student_name;
  const cancel = l.status === 'cancelled' && l.cancel_reason
    ? `<div class="note-box cancel"><b>Motivo da desmarcação${l.cancelled_by ? ' ' + CANCELLED_BY[l.cancelled_by] : ''}</b>${esc(l.cancel_reason)}</div>` : '';
  return `<div class="item"><div class="date"><b>${p.n}</b><small>${esc(p.m)}</small></div>
    <div class="main"><b>${esc(l.instrument)} · ${esc(name)}</b><small>${fmtDate(l.date)} · ${l.time} · ${l.duration} min</small>
    ${cancel}${l.notes ? `<div class="note-box"><b>Notas da aula</b>${esc(l.notes)}</div>` : ''}${l.homework ? `<div class="note-box"><b>Trabalho para casa</b>${esc(l.homework)}</div>` : ''}</div>
    <span class="pill ${l.status}">${STATUS[l.status]}</span><div class="acts">${acts}</div></div>`;
}
const announcementsPanel = (rows, admin) => `<div class="panel"><h2>Avisos da escola</h2><div class="list">${rows.length
  ? rows.map((a) => `<div class="item" style="align-items:flex-start"><div class="main"><b>${esc(a.title)}</b><small>${esc(a.created_at.slice(0, 10))}</small><p style="margin:6px 0 0">${esc(a.body)}</p></div>${admin ? `<button class="btn btn-danger sm" data-del-ann="${a.id}">Apagar</button>` : ''}</div>`).join('')
  : '<div class="empty">Sem avisos.</div>'}</div></div>`;

// ---------- vistas comuns ----------
const VIEWS = { common: {}, student: {}, teacher: {}, admin: {} };

VIEWS.common.inicio = async (v) => {
  const [d, ann] = await Promise.all([api('/dashboard'), api('/announcements')]);
  const first = me.name.split(' ')[0];
  let top = '';
  if (me.role === 'admin') {
    top = `<div class="grid g4">
      <div class="stat"><b>${d.students}</b><span>Alunos ativos</span></div>
      <div class="stat"><b>${d.teachers}</b><span>Professores</span></div>
      <div class="stat"><b>${d.lessons_today}</b><span>Aulas hoje</span></div>
      <div class="stat"><b>${d.lessons_month}</b><span>Aulas este mês</span></div>
      <div class="stat ${d.overdue_payments ? 'warn' : ''}"><b>${d.pending_payments}</b><span>Pagamentos pendentes (${money(d.pending_amount)})${d.overdue_payments ? ` · ${d.overdue_payments} em atraso` : ''}</span></div>
      <div class="stat"><b>${d.new_contacts}</b><span>Pedidos de contacto por tratar</span></div></div>`;
  } else {
    const st = me.role === 'student'
      ? `<div class="stat"><b>${d.next.length ? dayParts(d.next[0].date).n + ' ' + dayParts(d.next[0].date).m : '—'}</b><span>Próxima aula${d.next[0] ? ' · ' + d.next[0].time : ''}</span></div>
         <div class="stat ${d.pending_payments ? 'warn' : ''}"><b>${d.pending_payments}</b><span>Pagamentos pendentes</span></div>
         <div class="stat"><b>${me.unread}</b><span>Mensagens por ler</span></div>`
      : `<div class="stat"><b>${d.today}</b><span>Aulas hoje</span></div><div class="stat"><b>${d.students}</b><span>Alunos</span></div>
         <div class="stat ${d.to_review ? 'warn' : ''}"><b>${d.to_review}</b><span>Aulas passadas por registar</span></div><div class="stat"><b>${me.unread}</b><span>Mensagens por ler</span></div>`;
    top = `<div class="grid g4">${st}</div>`;
    top += `<div class="grid g2" style="margin-top:16px"><div class="panel"><h2>Próximas aulas <a class="btn btn-line sm" href="#aulas">Ver todas</a></h2><div class="list">${d.next.length
      ? d.next.map((l) => lessonItem(l, { who: me.role === 'student' ? 'teacher' : 'student' })).join('') : '<div class="empty">Sem aulas marcadas.</div>'}</div></div>
      ${me.role === 'student' && d.last ? `<div class="panel"><h2>Última aula</h2><div class="list">${lessonItem(d.last)}</div></div>` : ''}</div>`;
  }
  let adminExtra = '';
  if (me.role === 'admin') {
    const backups = await api('/backups').catch(() => []);
    const warn = me.totp_enabled ? '' : `<div class="warnbox"><b>Proteja a conta de administração</b>Esta conta vê os dados de todos. Ative a verificação em dois passos no <a href="#perfil">Perfil</a>.</div>`;
    top = warn + top;
    adminExtra = `<div class="panel" style="margin-top:16px"><h2>Cópias de segurança <a class="btn btn-dark sm" href="/api/backup" download>Descarregar cópia agora</a></h2>
      <p class="hint" style="margin-top:0">O servidor faz uma cópia automática por dia e guarda as últimas 14. Descarregue uma cópia regularmente (por ex. uma vez por semana) e guarde-a fora do servidor.</p>
      <p class="hint" style="margin:0">${backups.length ? `Última cópia automática: <b>${esc(backups[0].file.slice(8, 18))}</b> · ${backups.length} guardadas` : 'Ainda sem cópias automáticas.'}</p></div>`;
  }
  v.innerHTML = `<h1>Olá, ${esc(first)}</h1><p class="sub">${fmtDate(today())}</p>${top}${adminExtra}<div style="margin-top:16px">${announcementsPanel(ann, me.role === 'admin')}</div>`;
  v.querySelectorAll('[data-del-ann]').forEach((b) => (b.onclick = () => run(async () => { await api('/announcements/' + b.dataset.delAnn, 'DELETE'); VIEWS.common.inicio(v); })));
};

VIEWS.common.perfil = async (v) => {
  const min = me.role === 'admin' ? 12 : 10;
  v.innerHTML = `<h1>Perfil</h1><p class="sub">${esc(me.email)} · ${ROLE[me.role]}</p>
    ${me.must_change_pw ? `<div class="warnbox"><b>Defina a sua palavra-passe pessoal</b>Por segurança, a palavra-passe que recebeu é temporária. Escolha uma nova para continuar.</div>` : ''}
    <div class="grid g2">
    <form class="panel grid" id="pw"><h2>${me.must_change_pw ? 'Nova palavra-passe' : 'Alterar palavra-passe'}</h2>
      <label>Palavra-passe atual${me.must_change_pw ? ' (a temporária)' : ''}<input name="current" type="password" autocomplete="current-password" required></label>
      <label>Nova palavra-passe<input name="next" type="password" minlength="${min}" autocomplete="new-password" required></label>
      <small class="hint">Pelo menos ${min} caracteres, misturando letras, números ou símbolos. Uma frase curta é ótima, por ex. "Toco-guitarra-às-3as".</small>
      <button class="btn btn-dark sm" style="justify-self:start">Guardar palavra-passe</button></form>
    ${me.must_change_pw ? '' : `<form class="panel grid" id="pf"><h2>Os meus dados</h2><label>Nome<input name="name" value="${esc(me.name)}" required></label>
    <label>Telefone<input name="phone" value="${esc(me.phone)}" autocomplete="tel"></label><button class="btn btn-dark sm" style="justify-self:start">Guardar</button></form>
    <div class="panel" id="tfa"></div>`}</div>`;
  $('#pw').onsubmit = (e) => { e.preventDefault(); run(async () => {
    const wasTemp = me.must_change_pw;
    await api('/password', 'POST', Object.fromEntries(new FormData(e.target))); e.target.reset(); toast('Palavra-passe alterada.');
    if (wasTemp) { await refreshMe(); location.hash = 'inicio'; renderShell(); }
  }); };
  if (me.must_change_pw) return;
  $('#pf').onsubmit = (e) => { e.preventDefault(); run(async () => { await api('/me', 'PATCH', Object.fromEntries(new FormData(e.target))); await refreshMe(); toast('Dados guardados.'); }); };
  drawTfa();
};
function drawTfa() {
  const box = $('#tfa'); if (!box) return;
  if (me.totp_enabled) {
    box.innerHTML = `<h2>Verificação em dois passos <span class="pill done">Ativa</span></h2>
      <p class="hint" style="margin-top:0">Ao entrar, além da palavra-passe é pedido um código da app autenticadora.</p>
      <form class="grid" id="tfaOff"><label>Palavra-passe<input name="password" type="password" autocomplete="current-password" required></label>
      <label>Código atual da app<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
      <button class="btn btn-danger sm" style="justify-self:start">Desativar</button></form>`;
    $('#tfaOff').onsubmit = (e) => { e.preventDefault(); run(async () => { await api('/2fa/disable', 'POST', Object.fromEntries(new FormData(e.target))); await refreshMe(); toast('Verificação em dois passos desativada.'); drawTfa(); }); };
    return;
  }
  box.innerHTML = `<h2>Verificação em dois passos</h2>
    <p class="hint" style="margin-top:0">${me.role === 'admin' ? '<b>Recomendado para administradores.</b> ' : ''}Protege a conta mesmo que alguém descubra a palavra-passe. Precisa de uma app como Google Authenticator ou Microsoft Authenticator.</p>
    <button class="btn btn-dark sm" id="tfaStart">Ativar</button>`;
  $('#tfaStart').onclick = () => run(async () => {
    const r = await api('/2fa/setup', 'POST', {});
    box.innerHTML = `<h2>Ativar verificação em dois passos</h2>
      <ol class="hint steps-list"><li>Na app autenticadora, adicione uma conta lendo este código QR.</li><li>Escreva abaixo o código de 6 dígitos que aparece.</li></ol>
      <div class="qr">${r.qr}</div>
      <p class="hint">Não consegue ler o QR? Escreva esta chave na app: <code class="key">${esc(r.secret.replace(/(.{4})/g, '$1 ').trim())}</code></p>
      <form class="grid" id="tfaOn"><label>Código de 6 dígitos<input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required></label>
      <button class="btn btn-dark sm" style="justify-self:start">Confirmar e ativar</button></form>`;
    $('#tfaOn').onsubmit = (e) => { e.preventDefault(); run(async () => { await api('/2fa/enable', 'POST', Object.fromEntries(new FormData(e.target))); await refreshMe(); toast('Verificação em dois passos ativada.'); drawTfa(); }); };
  });
}

// ---------- mensagens ----------
VIEWS.common.mensagens = async (v) => {
  let threads = await api('/threads'), cur = null, timer;
  v.innerHTML = `<h1>Mensagens</h1><p class="sub">${me.role === 'student' ? 'Fale com os seus professores e com a secretaria.' : 'Conversas com alunos e com a escola.'}</p>
    <div class="chat" id="chat"><div class="threads" id="th"></div><div class="chatmain" id="cm"><div class="empty" style="margin:auto;border:0">Escolha uma conversa.</div></div></div>`;
  const drawThreads = () => {
    $('#th').innerHTML = threads.length ? threads.map((t) => `<button class="thread ${cur === t.id ? 'on' : ''}" data-id="${t.id}"><div class="avatar">${esc(initials(t.name))}</div>
      <div class="t"><b>${esc(t.name)}</b><small>${t.last ? esc(t.last.body) : t.role === 'admin' ? 'Secretaria' : ROLE[t.role]}</small></div>${t.unread ? `<span class="badge" style="background:var(--amber);border-radius:99px;padding:1px 8px;font-size:.72rem;font-weight:700">${t.unread}</span>` : ''}</button>`).join('')
      : '<div class="empty" style="margin:16px">Ainda sem conversas disponíveis.</div>';
    $('#th').querySelectorAll('.thread').forEach((b) => (b.onclick = () => open(+b.dataset.id)));
  };
  async function load(scroll) {
    const msgs = await api('/messages/' + cur);
    const box = $('#msgs'); if (!box) return;
    const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 60;
    box.innerHTML = msgs.map((m) => `<div class="bubble ${m.from_id === me.id ? 'me' : ''}">${esc(m.body)}<small>${esc(m.created_at.slice(5, 16).replace('-', '/').replace(' ', ' · '))}</small></div>`).join('') || '<div class="empty" style="border:0">Escreva a primeira mensagem.</div>';
    if (scroll || atBottom) box.scrollTop = box.scrollHeight;
  }
  async function open(id) {
    cur = id; const t = threads.find((x) => x.id === id);
    $('#chat').classList.add('open');
    $('#cm').innerHTML = `<div class="chathead"><button class="btn btn-line sm" id="bk" style="margin-right:8px">←</button>${esc(t.name)}</div><div class="msgs" id="msgs"></div>
      <form class="composer" id="cf"><input name="body" placeholder="Escreva uma mensagem…" autocomplete="off" required maxlength="2000" aria-label="Mensagem"><button class="btn btn-dark sm">Enviar</button></form>`;
    $('#bk').onclick = () => { $('#chat').classList.remove('open'); cur = null; drawThreads(); };
    $('#cf').onsubmit = (e) => { e.preventDefault(); const inp = e.target.body; const body = inp.value; inp.value = '';
      run(async () => { await api('/messages', 'POST', { to: id, body }); await load(true); threads = await api('/threads'); drawThreads(); }); };
    await load(true); await refreshMe(); threads = await api('/threads'); drawThreads();
    $('#msgs') && renderBadge();
  }
  const renderBadge = () => { const a = document.querySelector('aside nav a[href="#mensagens"] .badge'); if (a) a.remove(); if (me.unread) document.querySelector('aside nav a[href="#mensagens"]').insertAdjacentHTML('beforeend', `<span class="badge">${me.unread}</span>`); };
  drawThreads();
  timer = setInterval(async () => {
    if (!document.body.contains($('#chat'))) return clearInterval(timer);
    if (document.hidden) return;
    try { threads = await api('/threads'); if (cur) await load(false); drawThreads(); } catch {}
  }, 8000);
  const want = +(location.hash.split('/')[1] || 0); if (want && threads.some((t) => t.id === want)) open(want);
};

// ---------- aulas ----------
const lessonEditModal = (l, done) => formModal({
  title: `${l.instrument} · ${l.student_name}`, initial: l, submit: 'Guardar aula',
  fields: [
    { name: 'status', label: 'Estado', type: 'select', options: Object.entries(STATUS) },
    { name: 'date', label: 'Data', type: 'date', half: true, required: true }, { name: 'time', label: 'Hora', type: 'time', half: true, required: true },
    { name: 'cancel_reason', label: 'Motivo do cancelamento (se cancelada)', type: 'textarea' },
    { name: 'notes', label: 'Notas da aula (visíveis ao aluno)', type: 'textarea' },
    { name: 'homework', label: 'Trabalho para casa', type: 'textarea' },
  ],
  onSubmit: async (d) => { await api('/lessons/' + l.id, 'PATCH', d); toast('Aula guardada.'); done(); },
});

VIEWS.student.aulas = async (v) => {
  const rows = await api('/lessons?from=2020-01-01&to=2100-01-01');
  const t = today();
  const up = rows.filter((l) => l.date >= t && l.status === 'scheduled'), past = rows.filter((l) => !(l.date >= t && l.status === 'scheduled')).reverse();
  v.innerHTML = `<h1>As minhas aulas</h1><p class="sub">Desmarcações só com 24 h de antecedência. Faltas avisadas a tempo podem ser compensadas em 30 dias.</p>
    <div class="panel"><h2>Próximas</h2><div class="list">${up.length ? up.map((l) => lessonItem(l, { acts: l.can_cancel
      ? `<button class="btn btn-danger sm" data-cancel="${l.id}">Desmarcar</button>`
      : `<span class="locked">Menos de 24 h: já não dá para desmarcar.<br><a href="#mensagens/${l.teacher_id}">Falar com o professor</a></span>` })).join('') : '<div class="empty">Sem aulas marcadas.</div>'}</div></div>
    <div class="panel" style="margin-top:16px"><h2>Histórico</h2><div class="list">${past.length ? past.slice(0, 40).map((l) => lessonItem(l)).join('') : '<div class="empty">Ainda sem histórico.</div>'}</div></div>`;
  v.querySelectorAll('[data-cancel]').forEach((b) => (b.onclick = () => {
    const l = up.find((x) => x.id == b.dataset.cancel);
    formModal({
      title: 'Desmarcar aula', submit: 'Confirmar desmarcação',
      intro: `${l.instrument} com ${l.teacher_name} · ${fmtDate(l.date)} às ${l.time}. O professor recebe o motivo por mensagem.`,
      fields: [{ name: 'reason', label: 'Motivo da desmarcação', type: 'textarea', required: true, minlength: 3, placeholder: 'Ex.: doença, teste na escola, viagem…' }],
      onSubmit: async (d) => {
        if (d.reason.trim().length < 3) throw new Error('Escreva o motivo da desmarcação.');
        await api('/lessons/' + l.id, 'PATCH', { status: 'cancelled', reason: d.reason });
        toast('Aula desmarcada. O professor foi avisado.'); VIEWS.student.aulas(v);
      },
    });
  }));
};

async function lessonsPanel(v, who, reload, extraFilters = '') {
  const from = v.dataset.from || today(), to = v.dataset.to || new Date(Date.now() + 28 * 864e5).toISOString().slice(0, 10);
  const q = new URLSearchParams({ from, to });
  if (v.dataset.teacher) q.set('teacher', v.dataset.teacher);
  const rows = await api('/lessons?' + q);
  return { rows, html: `<div class="list">${rows.length ? rows.map((l) => lessonItem(l, { who, acts: `<button class="btn btn-line sm" data-edit="${l.id}">Editar</button>` })).join('') : '<div class="empty">Sem aulas neste período.</div>'}</div>` };
}
function bindLessonEdit(v, rows, reload) {
  v.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => lessonEditModal(rows.find((l) => l.id == b.dataset.edit), reload)));
}
VIEWS.teacher.aulas = async (v) => {
  const reload = () => VIEWS.teacher.aulas(v);
  const from = v.dataset.from || today(), to = v.dataset.to || new Date(Date.now() + 28 * 864e5).toISOString().slice(0, 10);
  const { rows, html } = await lessonsPanel(v, 'student');
  v.innerHTML = `<h1>Agenda</h1><p class="sub">Registe as aulas dadas, deixe notas e trabalho para casa.</p>
    <div class="toolbar"><label style="display:flex;gap:8px;align-items:center">De <input type="date" id="f1" value="${from}"></label><label style="display:flex;gap:8px;align-items:center">até <input type="date" id="f2" value="${to}"></label>
    <button class="btn btn-line sm" id="pastBtn">Ver últimos 30 dias</button><span class="sp"></span><button class="btn btn-dark sm" id="newL">Marcar aula extra</button></div>${html}`;
  $('#f1').onchange = (e) => { v.dataset.from = e.target.value; reload(); }; $('#f2').onchange = (e) => { v.dataset.to = e.target.value; reload(); };
  $('#pastBtn').onclick = () => { v.dataset.from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10); v.dataset.to = today(); reload(); };
  $('#newL').onclick = async () => { const st = await api('/my-students'); const uniq = [...new Map(st.map((s) => [s.id, s])).values()];
    if (!uniq.length) return toast('Ainda não tem alunos.', true);
    formModal({ title: 'Marcar aula extra', submit: 'Marcar', fields: [
      { name: 'student_id', label: 'Aluno', type: 'select', options: uniq.map((s) => [s.id, s.name]) }, { name: 'instrument', label: 'Instrumento', required: true },
      { name: 'date', label: 'Data', type: 'date', half: true, required: true, value: today() }, { name: 'time', label: 'Hora', type: 'time', half: true, required: true },
      { name: 'duration', label: 'Duração (min)', type: 'select', options: [[30, '30'], [45, '45'], [60, '60']] }],
      onSubmit: async (d) => { await api('/lessons', 'POST', d); toast('Aula marcada.'); reload(); } }); };
  bindLessonEdit(v, rows, reload);
};
VIEWS.admin.aulas = async (v) => {
  const reload = () => VIEWS.admin.aulas(v);
  const teachers = await api('/users?role=teacher');
  const from = v.dataset.from || today(), to = v.dataset.to || new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
  const { rows, html } = await lessonsPanel(v, 'student');
  v.innerHTML = `<h1>Aulas</h1><p class="sub">Todas as aulas da escola.</p>
    <div class="toolbar"><label style="display:flex;gap:8px;align-items:center">De <input type="date" id="f1" value="${from}"></label><label style="display:flex;gap:8px;align-items:center">até <input type="date" id="f2" value="${to}"></label>
    <select id="ft" aria-label="Professor"><option value="">Todos os professores</option>${teachers.map((t) => `<option value="${t.id}" ${v.dataset.teacher == t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>${html}`;
  $('#f1').onchange = (e) => { v.dataset.from = e.target.value; reload(); }; $('#f2').onchange = (e) => { v.dataset.to = e.target.value; reload(); };
  $('#ft').onchange = (e) => { v.dataset.teacher = e.target.value; reload(); };
  bindLessonEdit(v, rows, reload);
};

// ---------- materiais ----------
const materialList = (rows, canDel) => `<div class="list">${rows.length ? rows.map((m) => `<div class="item"><div class="main"><b><a href="${esc(m.url)}" target="_blank" rel="noopener noreferrer">${esc(m.title)}</a></b>
  <small>${esc(m.teacher_name)} · ${m.student_name ? 'para ' + esc(m.student_name) : 'para todos os alunos'} · ${esc(m.created_at.slice(0, 10))}</small></div>${canDel ? `<button class="btn btn-danger sm" data-delm="${m.id}">Apagar</button>` : ''}</div>`).join('') : '<div class="empty">Sem materiais partilhados.</div>'}</div>`;
VIEWS.student.materiais = async (v) => {
  v.innerHTML = `<h1>Materiais</h1><p class="sub">Partituras, vídeos e exercícios partilhados pelos seus professores.</p><div class="panel">${materialList(await api('/materials'), false)}</div>`;
};
VIEWS.teacher.materiais = async (v) => {
  const [rows, st] = await Promise.all([api('/materials'), api('/my-students')]);
  const uniq = [...new Map(st.map((s) => [s.id, s])).values()];
  v.innerHTML = `<h1>Materiais</h1><p class="sub">Partilhe links (YouTube, Drive, PDF…) com um aluno ou com todos.</p>
    <div class="toolbar"><button class="btn btn-dark sm" id="addM">Partilhar material</button></div><div class="panel">${materialList(rows, true)}</div>`;
  $('#addM').onclick = () => formModal({ title: 'Partilhar material', submit: 'Partilhar', fields: [
    { name: 'title', label: 'Título', required: true }, { name: 'url', label: 'Link (https://…)', type: 'url', required: true },
    { name: 'student_id', label: 'Para', type: 'select', options: [['', 'Todos os meus alunos'], ...uniq.map((s) => [s.id, s.name])] }],
    onSubmit: async (d) => { await api('/materials', 'POST', d); toast('Material partilhado.'); VIEWS.teacher.materiais(v); } });
  v.querySelectorAll('[data-delm]').forEach((b) => (b.onclick = () => confirmBox('Apagar este material?') && run(async () => { await api('/materials/' + b.dataset.delm, 'DELETE'); VIEWS.teacher.materiais(v); })));
};

// ---------- professor: alunos ----------
VIEWS.teacher.alunos = async (v) => {
  const rows = await api('/my-students');
  v.innerHTML = `<h1>Alunos</h1><p class="sub">${new Set(rows.map((r) => r.id)).size} alunos ativos.</p><div class="tblwrap"><table class="tbl"><thead><tr><th>Aluno</th><th>Instrumento</th><th>Horário</th><th>Contacto</th><th></th></tr></thead><tbody>
    ${rows.map((r) => `<tr><td><b>${esc(r.name)}</b></td><td>${esc(r.instrument)}</td><td>${WD[r.weekday]} ${r.time} · ${r.duration} min</td><td>${esc(r.phone || r.email)}</td><td class="acts"><a class="btn btn-line sm" href="#mensagens/${r.id}">Mensagem</a></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty" style="border:0">Sem alunos.</div></td></tr>'}</tbody></table></div>`;
};

// ---------- pagamentos ----------
VIEWS.student.pagamentos = async (v) => {
  const rows = await api('/payments');
  v.innerHTML = `<h1>Pagamentos</h1><p class="sub">A mensalidade deve ser paga até ao dia 8 de cada mês. Para pagar, fale com a secretaria.</p><div class="tblwrap"><table class="tbl"><thead><tr><th>Descrição</th><th>Vencimento</th><th>Valor</th><th>Estado</th></tr></thead><tbody>
    ${rows.map((p) => `<tr><td>${esc(p.label)}</td><td>${esc(p.due_date)}</td><td>${money(p.amount)}</td><td><span class="pill ${p.status}">${p.status === 'paid' ? 'Pago ' + esc(p.paid_at || '') : p.due_date < today() ? 'Em atraso' : 'Pendente'}</span></td></tr>`).join('') || '<tr><td colspan="4"><div class="empty" style="border:0">Sem pagamentos registados.</div></td></tr>'}</tbody></table></div>`;
};
VIEWS.admin.pagamentos = async (v) => {
  const [rows, students] = await Promise.all([api('/payments'), api('/users?role=student')]);
  const filter = v.dataset.pf || 'pending';
  const shown = rows.filter((p) => filter === 'all' || p.status === filter);
  v.innerHTML = `<h1>Pagamentos</h1><p class="sub">Registe e acompanhe as mensalidades.</p>
    <div class="toolbar"><div class="tabs" style="margin:0">${[['pending', 'Pendentes'], ['paid', 'Pagos'], ['all', 'Todos']].map(([k, l]) => `<button data-f="${k}" class="${filter === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="sp"></span><button class="btn btn-dark sm" id="np">Novo pagamento</button></div>
    <div class="tblwrap"><table class="tbl"><thead><tr><th>Aluno</th><th>Descrição</th><th>Vencimento</th><th>Valor</th><th>Estado</th><th></th></tr></thead><tbody>
    ${shown.map((p) => `<tr><td><b>${esc(p.student_name)}</b></td><td>${esc(p.label)}</td><td>${esc(p.due_date)}</td><td>${money(p.amount)}</td>
      <td><span class="pill ${p.status}">${p.status === 'paid' ? 'Pago' : p.due_date < today() ? 'Em atraso' : 'Pendente'}</span></td>
      <td class="acts"><button class="btn btn-line sm" data-pay="${p.id}" data-to="${p.status === 'paid' ? 0 : 1}">${p.status === 'paid' ? 'Marcar pendente' : 'Marcar pago'}</button> <button class="btn btn-danger sm" data-delp="${p.id}">Apagar</button></td></tr>`).join('') || '<tr><td colspan="6"><div class="empty" style="border:0">Nada para mostrar.</div></td></tr>'}</tbody></table></div>`;
  v.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { v.dataset.pf = b.dataset.f; VIEWS.admin.pagamentos(v); }));
  v.querySelectorAll('[data-pay]').forEach((b) => (b.onclick = () => run(async () => { await api('/payments/' + b.dataset.pay, 'PATCH', { paid: b.dataset.to === '1' }); VIEWS.admin.pagamentos(v); })));
  v.querySelectorAll('[data-delp]').forEach((b) => (b.onclick = () => confirmBox('Apagar este pagamento?') && run(async () => { await api('/payments/' + b.dataset.delp, 'DELETE'); VIEWS.admin.pagamentos(v); })));
  $('#np').onclick = () => formModal({ title: 'Novo pagamento', submit: 'Criar', fields: [
    { name: 'student_id', label: 'Aluno', type: 'select', options: students.map((s) => [s.id, s.name]) },
    { name: 'label', label: 'Descrição', required: true, value: 'Mensalidade ' + today().slice(0, 7) },
    { name: 'due_date', label: 'Vencimento', type: 'date', half: true, required: true, value: today().slice(0, 7) + '-08' },
    { name: 'amount', label: 'Valor (€)', type: 'number', half: true, required: true, step: '0.01', min: '0' }],
    onSubmit: async (d) => { await api('/payments', 'POST', d); toast('Pagamento criado.'); VIEWS.admin.pagamentos(v); } });
};

// ---------- admin: utilizadores ----------
VIEWS.admin.utilizadores = async (v) => {
  const tab = v.dataset.ut || 'student';
  const rows = await api('/users?role=' + tab);
  const reload = () => VIEWS.admin.utilizadores(v);
  v.innerHTML = `<h1>Utilizadores</h1><p class="sub">Ao criar uma conta é gerada uma palavra-passe temporária, que a pessoa troca no primeiro login.</p>
    <div class="toolbar"><div class="tabs" style="margin:0">${[['student', 'Alunos'], ['teacher', 'Professores'], ['admin', 'Administradores']].map(([k, l]) => `<button data-t="${k}" class="${tab === k ? 'on' : ''}">${l}</button>`).join('')}</div><span class="sp"></span><button class="btn btn-dark sm" id="nu">Novo ${tab === 'student' ? 'aluno' : tab === 'teacher' ? 'professor' : 'administrador'}</button></div>
    <div class="tblwrap"><table class="tbl"><thead><tr><th>Nome</th><th>Email</th><th>${tab === 'student' ? 'Encarregado de educação' : 'Instrumentos'}</th><th>${tab === 'student' ? 'Consentimento RGPD' : 'Telefone'}</th><th></th></tr></thead><tbody>
    ${rows.map((u) => `<tr class="${u.active ? '' : 'off'}"><td><b>${esc(u.name)}</b> ${u.active ? '' : '<span class="pill">inativo</span>'} ${u.totp_enabled ? '<span class="pill done" title="Verificação em dois passos ativa">2 passos</span>' : ''} ${u.must_change_pw ? '<span class="pill pending" title="Ainda não trocou a palavra-passe temporária">por ativar</span>' : ''}</td>
      <td>${esc(u.email)}</td>
      <td>${tab === 'student' ? esc(u.guardian_name || '—') : esc(u.instruments)}</td>
      <td>${tab === 'student' ? (u.consent_date ? esc(u.consent_date) : '<span class="pill cancelled">em falta</span>') : esc(u.phone)}</td>
      <td class="acts"><button class="btn btn-line sm" data-eu="${u.id}">Editar</button> <a class="btn btn-line sm" href="/api/users/${u.id}/export" download>Exportar dados</a> <button class="btn btn-danger sm" data-du="${u.id}">Apagar</button></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty" style="border:0">Sem utilizadores.</div></td></tr>'}</tbody></table></div>
    ${tab === 'student' ? '<p class="hint" style="margin-top:12px">Para alunos menores, registe o encarregado de educação e a data em que ele autorizou o tratamento dos dados (RGPD).</p>' : ''}`;
  v.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => { v.dataset.ut = b.dataset.t; reload(); }));
  const base = [{ name: 'name', label: 'Nome', required: true }, { name: 'email', label: 'Email', type: 'email', required: true },
    { name: 'instruments', label: 'Instrumento(s)', half: true }, { name: 'phone', label: 'Telefone', half: true }];
  const guardian = tab === 'student' ? [{ name: 'guardian_name', label: 'Encarregado de educação', half: true }, { name: 'guardian_contact', label: 'Contacto do encarregado', half: true },
    { name: 'consent_date', label: 'Data do consentimento RGPD', type: 'date' }] : [];
  $('#nu').onclick = () => formModal({ title: 'Nova conta', submit: 'Criar conta', fields: [...base, ...guardian],
    onSubmit: async (d) => { const r = await api('/users', 'POST', { ...d, role: tab }); reload(); setTimeout(() => infoModal('Conta criada', tempPwHtml(d.name, r.temp_password)), 50); } });
  v.querySelectorAll('[data-eu]').forEach((b) => (b.onclick = () => { const u = rows.find((x) => x.id == b.dataset.eu);
    formModal({ title: 'Editar ' + u.name, initial: { ...u, active: !!u.active }, submit: 'Guardar',
      fields: [...base, ...guardian, { name: 'active', label: 'Conta ativa', type: 'checkbox' },
        { name: 'reset_password', label: 'Gerar nova palavra-passe temporária (termina as sessões abertas)', type: 'checkbox' },
        ...(u.totp_enabled ? [{ name: 'reset_2fa', label: 'Desativar a verificação em dois passos (perdeu o telemóvel)', type: 'checkbox' }] : [])],
      onSubmit: async (d) => { const r = await api('/users/' + u.id, 'PATCH', d); reload();
        if (r.temp_password) setTimeout(() => infoModal('Nova palavra-passe', tempPwHtml(u.name, r.temp_password)), 50); else toast('Guardado.'); } }); }));
  v.querySelectorAll('[data-du]').forEach((b) => (b.onclick = () => { const u = rows.find((x) => x.id == b.dataset.du);
    formModal({ title: 'Apagar ' + u.name + '?', submit: 'Apagar definitivamente',
      intro: 'Apaga a conta e TODOS os dados associados: aulas, mensagens, pagamentos e materiais. Não é possível desfazer. Se precisar de manter registos (por ex. pagamentos para a contabilidade), exporte os dados primeiro ou apenas desative a conta.',
      fields: [{ name: 'confirm', label: `Para confirmar, escreva o nome: ${u.name}`, required: true, autocomplete: 'off' }],
      onSubmit: async (d) => { if (d.confirm.trim() !== u.name) throw new Error('O nome não coincide.'); await api('/users/' + u.id, 'DELETE'); toast('Conta e dados apagados.'); reload(); } }); }));
};

// ---------- admin: horários fixos ----------
VIEWS.admin.horarios = async (v) => {
  const [rows, students, teachers] = await Promise.all([api('/enrollments'), api('/users?role=student'), api('/users?role=teacher')]);
  v.innerHTML = `<h1>Horários fixos</h1><p class="sub">Cada aluno tem um horário semanal. Ao criar, as aulas das próximas semanas são geradas, saltando feriados e dias sem aulas.</p>
    <div class="toolbar"><button class="btn btn-dark sm" id="ne">Novo horário</button></div>
    <div class="tblwrap"><table class="tbl"><thead><tr><th>Dia</th><th>Hora</th><th>Aluno</th><th>Professor</th><th>Instrumento</th><th></th></tr></thead><tbody>
    ${rows.map((e) => `<tr><td>${WD[e.weekday]}</td><td>${e.time} · ${e.duration} min</td><td><b>${esc(e.student_name)}</b></td><td>${esc(e.teacher_name)}</td><td>${esc(e.instrument)}</td>
      <td class="acts"><button class="btn btn-line sm" data-gen="${e.id}">Gerar mais 12 semanas</button> <button class="btn btn-danger sm" data-dele="${e.id}">Terminar</button></td></tr>`).join('') || '<tr><td colspan="6"><div class="empty" style="border:0">Sem horários.</div></td></tr>'}</tbody></table></div>`;
  $('#ne').onclick = () => formModal({ title: 'Novo horário semanal', submit: 'Criar e gerar aulas', fields: [
    { name: 'student_id', label: 'Aluno', type: 'select', options: students.filter((s) => s.active).map((s) => [s.id, s.name]) },
    { name: 'teacher_id', label: 'Professor', type: 'select', options: teachers.filter((s) => s.active).map((s) => [s.id, s.name]) },
    { name: 'instrument', label: 'Instrumento', required: true },
    { name: 'weekday', label: 'Dia da semana', type: 'select', half: true, options: [1, 2, 3, 4, 5, 6].map((i) => [i, WD[i]]) },
    { name: 'time', label: 'Hora', type: 'time', half: true, required: true },
    { name: 'duration', label: 'Duração', type: 'select', half: true, options: [[30, '30 min'], [45, '45 min'], [60, '60 min']] },
    { name: 'weeks', label: 'Semanas a gerar', type: 'number', half: true, value: 12, min: '1' }],
    onSubmit: async (d) => { const r = await api('/enrollments', 'POST', d); toast(`Horário criado: ${r.lessons_created} aulas geradas.`); VIEWS.admin.horarios(v); } });
  v.querySelectorAll('[data-gen]').forEach((b) => (b.onclick = () => run(async () => { const r = await api(`/enrollments/${b.dataset.gen}/generate`, 'POST', { weeks: 12 }); toast(`${r.lessons_created} aulas geradas.`); })));
  v.querySelectorAll('[data-dele]').forEach((b) => (b.onclick = () => confirmBox('Terminar este horário? As aulas futuras marcadas serão removidas.') && run(async () => { await api('/enrollments/' + b.dataset.dele, 'DELETE'); VIEWS.admin.horarios(v); })));
};

// ---------- admin: avisos e calendário ----------
VIEWS.admin.avisos = async (v) => {
  const [ann, closed] = await Promise.all([api('/announcements'), api('/closed-days')]);
  v.innerHTML = `<h1>Avisos e calendário</h1><p class="sub">Os avisos aparecem a todos no portal. Os dias sem aulas aparecem no site público.</p><div class="grid g2">
    <div>${announcementsPanel(ann, true)}<button class="btn btn-dark sm" id="na" style="margin-top:12px">Novo aviso</button></div>
    <div class="panel"><h2>Dias sem aulas</h2><div class="list">${closed.slice(0, 60).map((c) => `<div class="item"><div class="main"><b>${fmtDate(c.date)}</b><small>${esc(c.reason)}</small></div><button class="btn btn-danger sm" data-delc="${c.date}">Remover</button></div>`).join('') || '<div class="empty">Sem datas.</div>'}</div>
    <button class="btn btn-dark sm" id="nc" style="margin-top:12px">Adicionar dia sem aulas</button></div></div>`;
  $('#na').onclick = () => formModal({ title: 'Novo aviso', submit: 'Publicar', fields: [{ name: 'title', label: 'Título', required: true }, { name: 'body', label: 'Texto', type: 'textarea', required: true }],
    onSubmit: async (d) => { await api('/announcements', 'POST', d); VIEWS.admin.avisos(v); } });
  $('#nc').onclick = () => formModal({ title: 'Dia sem aulas', submit: 'Adicionar', fields: [{ name: 'date', label: 'Data', type: 'date', required: true }, { name: 'reason', label: 'Motivo', required: true }],
    onSubmit: async (d) => { const r = await api('/closed-days', 'POST', d); toast(r.cancelled ? `${r.cancelled} aulas desse dia foram canceladas.` : 'Guardado.'); VIEWS.admin.avisos(v); } });
  v.querySelectorAll('[data-delc]').forEach((b) => (b.onclick = () => run(async () => { await api('/closed-days/' + b.dataset.delc, 'DELETE'); VIEWS.admin.avisos(v); })));
  v.querySelectorAll('[data-del-ann]').forEach((b) => (b.onclick = () => run(async () => { await api('/announcements/' + b.dataset.delAnn, 'DELETE'); VIEWS.admin.avisos(v); })));
};

// ---------- admin: contactos ----------
VIEWS.admin.contactos = async (v) => {
  const rows = await api('/contacts');
  v.innerHTML = `<h1>Pedidos de contacto</h1><p class="sub">Mensagens enviadas pelo formulário do site. Apague os pedidos já tratados que não deram inscrição.</p><div class="list">${rows.map((c) => `<div class="panel" style="${c.handled ? 'opacity:.6' : ''}">
    <h2><span>${esc(c.name)} · <a href="mailto:${esc(c.email)}" style="font:500 .9rem var(--sans)">${esc(c.email)}</a></span><span style="display:flex;gap:6px"><button class="btn btn-line sm" data-h="${c.id}" data-v="${c.handled ? 0 : 1}">${c.handled ? 'Reabrir' : 'Marcar como tratado'}</button><button class="btn btn-danger sm" data-dc="${c.id}">Apagar</button></span></h2>
    <p style="white-space:pre-wrap;margin:0">${esc(c.message)}</p><small style="color:var(--muted)">${esc(c.created_at)}</small></div>`).join('') || '<div class="empty">Sem pedidos.</div>'}</div>`;
  v.querySelectorAll('[data-h]').forEach((b) => (b.onclick = () => run(async () => { await api('/contacts/' + b.dataset.h, 'PATCH', { handled: b.dataset.v === '1' }); VIEWS.admin.contactos(v); })));
  v.querySelectorAll('[data-dc]').forEach((b) => (b.onclick = () => confirmBox('Apagar este pedido de contacto? (RGPD: não guarde dados mais tempo do que o necessário)') && run(async () => { await api('/contacts/' + b.dataset.dc, 'DELETE'); VIEWS.admin.contactos(v); })));
};

// ---------- arranque ----------
async function boot() {
  try { me = await api('/me'); } catch { return renderLogin(); }
  renderShell();
}
boot();
