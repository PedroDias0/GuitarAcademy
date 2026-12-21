document.getElementById('yr').textContent = new Date().getFullYear();
const nav = document.getElementById('nav'), mb = document.getElementById('menuBtn');
mb.onclick = () => { const o = nav.classList.toggle('open'); mb.setAttribute('aria-expanded', o); };
nav.querySelectorAll('a').forEach(a => a.addEventListener('click', () => { nav.classList.remove('open'); mb.setAttribute('aria-expanded', false); }));

// dias sem aulas (vindos da base de dados — o admin pode editar)
fetch('/api/closed-days').then(r => r.json()).then(rows => {
  const ul = document.getElementById('closedList');
  // agrupa dias consecutivos com o mesmo motivo
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    const d = new Date(r.date + 'T00:00:00Z');
    if (last && last.reason === r.reason && (d - last.end) / 864e5 <= 4) last.end = d;
    else groups.push({ start: d, end: d, reason: r.reason });
  }
  const f = d => d.toLocaleDateString('pt-PT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  ul.innerHTML = groups.slice(0, 8).map(g =>
    `<li><time>${f(g.start)}${+g.end !== +g.start ? ' – ' + f(g.end) : ''}</time><span></span></li>`).join('') || '<li><span>Sem datas registadas.</span></li>';
  ul.querySelectorAll('span').forEach((s, i) => s.textContent = groups[i]?.reason || s.textContent);
}).catch(() => {});

document.getElementById('contactForm').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, out = document.getElementById('contactMsg');
  const body = Object.fromEntries(new FormData(f));
  body.consent = f.consent.checked;
  if (!body.consent) { const o = document.getElementById('contactMsg'); o.className = 'msg err'; o.textContent = 'Aceite a política de privacidade para enviar.'; return; }
  out.className = 'msg'; out.textContent = 'A enviar…';
  try {
    const r = await fetch('/api/contact', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error);
    out.className = 'msg ok'; out.textContent = 'Obrigado pela sua mensagem! Entraremos em contacto em breve.'; f.reset();
  } catch (err) { out.className = 'msg err'; out.textContent = err.message || 'Não foi possível enviar.'; }
});
