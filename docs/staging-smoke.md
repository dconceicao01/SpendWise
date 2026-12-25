# Verificar staging

## Âmbito

O staging SpendWise está publicado para testes pessoais, separado de produção e destinado a dados sintéticos. O piloto usa projetos Vercel separados para web e API, com um projeto Supabase próprio em Paris. Este workflow não publica, não migra dados e não escreve na base de dados; executa verificações HTTP depois do deploy.

O endereço canónico do web staging é `https://spendwise-web-staging.vercel.app`. Usar este domínio nos testes manuais; aliases automáticos de Preview por branch não fazem parte da allowlist CORS da API.

Quando presentes na branch selecionada, usar os ficheiros `frontend/vercel.json` e `backend/vercel.json` para a configuração versionada. Nunca apontar previews, staging ou testes para o projeto Supabase de produção.

## Configuração e operação

1. Manter os projetos Vercel web e API ligados ao repositório, com as raízes `frontend/` e `backend/`. O web publica `dist/`; a API usa `backend/Dockerfile.vercel` e `PORT=8080`.
2. Manter o projeto Supabase de staging independente em Paris (`eu-west-3`), com as migrações aprovadas e apenas contas/dados sintéticos.
3. Rever as variáveis próprias de cada ambiente nos projetos Vercel. O projeto API usa `SUPABASE_ISSUER_URI`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SPENDWISE_CORS_ALLOWED_ORIGINS` com a origem HTTPS exata do web staging e `SPENDWISE_INVITATION_BASE_URL` no domínio web.
4. Manter `SUPABASE_SECRET_KEY` (`sb_secret_...`) apenas como variável secreta server-side da API, se o fluxo Auth Admin de eliminação a exigir. Nunca a definir no projeto web, em variáveis `EXPO_PUBLIC_*` ou com valores de produção nos previews. O backend envia-a apenas em `apikey`, sem `Authorization: Bearer`.
5. No GitHub Environment `staging`, definir `STAGING_WEB_URL=https://spendwise-web-staging.vercel.app` e `STAGING_API_URL` com a origem HTTPS canónica da API. Não incluir caminho, credenciais, query string ou fragmento. Na variável de Actions do repositório, definir `STAGING_SMOKE_ENABLED=true` para ativar a verificação diária; ausente ou diferente de `true`, a agenda fica inerte. A agenda corre na branch por omissão (`main`).
6. Manter SMTP Brevo, remetente verificado, callbacks e templates no projeto Supabase de staging conforme o [runbook de email Auth](email-auth-brevo.md). Usar apenas destinatários de teste e não reutilizar credenciais de produção.

As variáveis e credenciais dos fornecedores são geridas nos respetivos dashboards. Não ativar faturação nem exceder quotas do plano gratuito aprovado.

## Executar o smoke check

O workflow também pode ser executado manualmente em **GitHub → Actions → Staging smoke checks → Run workflow**. A verificação agendada corre diariamente quando ativada, na branch por omissão. O relatório de falha fica no GitHub Actions; não há alerta externo configurado.

O job não recebe tokens de utilizador nem chaves Supabase. Verifica:

- a aplicação web responde com HTML;
- os links diretos `/auth/callback`, `/auth/reset-password`, `/invitations/accept` e `/trips/accept` respondem com HTML, sem enviar códigos nem tokens;
- `/.well-known/assetlinks.json` responde com JSON e identifica a aplicação Android;
- `GET /api/v1/health` retorna JSON com estado `UP`;
- o preflight CORS permite a origem web staging e os headers usados pela aplicação;
- `GET /api/v1/budgets` sem token retorna `401` e inclui a origem CORS esperada.

O workflow termina com erro se as URLs não estiverem configuradas, não forem origens HTTPS públicas, se um endpoint falhar, se CORS não corresponder ou se uma rota protegida aceitar pedidos anónimos. Os logs só registam o resultado de cada verificação, sem imprimir respostas ou valores de configuração.

Este smoke check não substitui a aceitação autenticada em staging. Antes do piloto, executar manualmente fluxos com utilizadores sintéticos para registo/login, orçamento partilhado, convite, registo de movimentos, exportação e eliminação; confirmar também políticas Auth, RLS e callbacks no projeto isolado. A validação de backups/restauro tem runbook e gate próprios.


## Disponibilidade da API

O piloto pode reduzir a zero as instâncias da API. A verificação de saúde permite até 30 segundos por tentativa e repete uma vez perante falha de ligação ou respostas 502, 503 e 504. As restantes verificações mantêm os limites originais. Uma falha persistente termina o workflow com erro. Investigar também o tempo de resposta e os logs do fornecedor quando houver repetições frequentes.