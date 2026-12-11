# PayTrack

Vue 3/Vite + Node.js + PostgreSQL em produção, SQLite em desenvolvimento e testes.

Consulte [o guia de operação e deploy](docs/DEPLOY.md), [a análise inicial](docs/INFRASTRUCTURE.md), [a API](backend/README.md) e [a política de segurança](backend/SECURITY.md).

```sh
# Terminal 1
cd backend
npm ci
cp .env.example .env
npm run migrate
npm run auth:create-master
npm run dev
```

```sh
# Terminal 2, a partir da raiz do repositório
cd frontend
npm ci
cp .env.example .env
npm run dev
```

Abra http://localhost:5173. Em PowerShell, use `Copy-Item` no lugar de `cp` se preferir.
O administrador é criado interativamente, sem credenciais padrão. O seed é opcional e exclusivo de desenvolvimento.

Testes: `npm test` e `npm run lint` em cada pacote; `npm run build` no frontend.
Produção: copie `.env.example` da raiz, configure as credenciais, domínio e TLS conforme [DEPLOY.md](docs/DEPLOY.md).

## Avisos da última parcela e bloqueio temporário

De 10 a 13 de dezembro de 2026, o PayTrack apresenta o aviso apenas a administradores.
De 14 a 16 de dezembro, apresenta mensagens por perfil a todos os usuários autenticados.
O sistema funciona normalmente durante os dois períodos. As viradas ocorrem à meia-noite
em America/Sao_Paulo.

Mantenha `SERVICE_LOCK_ENABLED=false` até verificar a autorização contratual. Com
`SERVICE_LOCK_ENABLED=true` e o pagamento ainda pendente, a suspensão começa automaticamente
em 17/12/2026 à 00h00. O bloqueio restringe a aplicação. Operadores autorizados continuam
podendo usar os [procedimentos de backup, exportação e restauração](docs/DEPLOY.md#backup-e-restauração)
pelo acesso de infraestrutura.

Depois de confirmar o pagamento, defina `PAYMENT_CONFIRMED=true` no ambiente do backend.
Assim que a configuração estiver ativa, a API para de emitir avisos e restabelece o acesso.
As sessões abertas acompanham a mudança na próxima navegação, ao voltar à aba ou na próxima
consulta de status, a cada 30 segundos em abas ativas. Sessões ainda válidas retomam suas
permissões habituais.

Em desenvolvimento, atualize `backend/.env` e reinicie a API. No Compose, atualize o
`.env` usado pela implantação e execute `docker compose up -d --no-deps backend`
com o mesmo arquivo de ambiente da implantação. Em outras hospedagens, reaplique a
configuração em todas as instâncias da API.
