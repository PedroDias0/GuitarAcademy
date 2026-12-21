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

## Publicar no Render (pré-visualização)
1. render.com → **New → Blueprint** → escolha este repositório.
2. Indique `ADMIN_EMAIL` e `ADMIN_PASSWORD` quando pedido.
3. No fim fica com um endereço `https://….onrender.com`.

O plano gratuito **apaga a base de dados** a cada reinício e adormece sem visitas — serve só para ver o site. Para uso real:
plano **Starter** + um **Disk** montado em `/var/data` e `DATA_DIR=/var/data`, e **remover `SEED_DEMO`**.
