# Guitar Academy — site e portal

Site público + portal com 3 perfis (aluno, professor, administração). Node 22+, Express, SQLite (embutido no Node), sem build.

## Arrancar
```bash
npm install
ADMIN_EMAIL=you@escola.pt ADMIN_PASSWORD='uma-palavra-passe-forte' npm start   # http://localhost:3000
npm run seed:demo   # opcional, só no seu computador: dados fictícios (contas com palavra-passe demo1234)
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

## Publicar no Render (produção)
1. render.com → **New → Blueprint** → escolha este repositório. O `render.yaml` cria um serviço **Starter** (pago) na região de Frankfurt, com disco persistente para a base de dados.
2. Indique `ADMIN_EMAIL` e `ADMIN_PASSWORD` (mín. 12 caracteres) quando pedido.
3. Entre no portal como admin e **ative a verificação em dois passos** (Perfil).
4. Ligue o domínio em *Settings → Custom Domains* (o certificado HTTPS é automático).
5. Crie um alerta gratuito (por ex. UptimeRobot) para `https://SEU-DOMINIO/healthz`.

Os dados de demonstração (`SEED_DEMO`, `npm run seed:demo`) são **recusados em produção**.

## Segurança e RGPD
- Palavras-passe cifradas (scrypt); mínimo 10 caracteres (12 para administradores); contas novas recebem uma palavra-passe temporária que tem de ser trocada no 1.º login.
- Verificação em dois passos (app autenticadora) para qualquer conta; recomendada para administradores.
- Limite de tentativas de login por conta e por IP; a resposta não revela que emails têm conta.
- Cabeçalhos de segurança (CSP, HSTS, etc.), sessões expiradas limpas automaticamente.
- Letras alojadas no próprio site (sem pedidos ao Google).
- Formulário de contacto com consentimento; página `/privacidade` (**modelo: preencher e validar os campos [A PREENCHER] antes do lançamento**).
- Admin: exportar todos os dados de uma pessoa (acesso/portabilidade) e apagar uma conta com todos os dados (apagamento); registo do encarregado de educação e da data do consentimento.

## Cópias de segurança
- Automáticas: ao arrancar e uma vez por dia, em `DATA_DIR/backups`, guardando as últimas 14.
- Estas cópias estão no mesmo disco do servidor: descarregue também uma cópia regularmente (Portal → Início → *Descarregar cópia agora*) e guarde-a noutro sítio.
- Para restaurar: pare o serviço, substitua `academy.db` pela cópia e volte a arrancar.
