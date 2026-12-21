# Guitar Academy — site e portal

Site público + portal com 3 perfis (aluno, professor, administração). Node 22+, Express, SQLite (embutido no Node), sem build.

## Arrancar
```bash
npm install
ADMIN_EMAIL=you@escola.pt ADMIN_PASSWORD='uma-palavra-passe-forte' npm start   # http://localhost:3000
npm run seed:demo   # opcional: dados fictícios (todas as contas: demo1234) — NÃO usar em produção
```
Sem `ADMIN_PASSWORD`, é gerada uma palavra-passe aleatória e escrita na consola no primeiro arranque.

## O que tem
- **Site público**: sobre, equipa, serviços, preços, horários, calendário letivo (vem da base de dados), normas, testemunhos, formulário de contacto.
- **Aluno**: próximas aulas, histórico com notas e trabalho de casa, desmarcar (só com 24 h), materiais, mensagens, pagamentos.
- **Professor**: agenda, registar aula (estado/notas/TPC), alunos, partilhar materiais, mensagens.
- **Admin**: contas, horários fixos (gera aulas e salta feriados), aulas, pagamentos, avisos, dias sem aulas, pedidos de contacto.

## Produção
- `NODE_ENV=production` (cookies `Secure`), atrás de HTTPS (Render, Railway, Fly.io, VPS…). `DATA_DIR` aponta para um disco persistente.
- Faça cópias de segurança de `data/academy.db`.
