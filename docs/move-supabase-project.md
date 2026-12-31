# Mudar o staging para outro projeto Supabase

Para usar quando se perde o acesso à conta que gere o projeto Supabase. Nada aqui altera o projeto
antigo: a mudança só acontece no passo 5 e desfaz-se repondo os valores antigos na Vercel.

## O que passa e o que se perde

Cada pessoa descarrega os seus dados em **Perfil → Os meus dados**, no site. O ficheiro contém o que
essa pessoa pode ler: conta, orçamentos, movimentos, objetivos e viagens. Os IDs mantêm-se.

Não passam:

- palavras-passe e verificação em dois passos: cada pessoa define uma palavra-passe nova ou entra com Google;
- convites pendentes;
- as ligações entre viagens e orçamentos. As despesas já copiadas para o orçamento ficam, por isso
  voltar a ligar a mesma viagem ao mesmo orçamento cria-as outra vez;
- o histórico interno das viagens e as horas de criação das despesas e acertos de viagem;
- quem não descarregar os dados: deixa de ser membro e o seu histórico partilhado fica sem nome.
  O dono de cada orçamento partilhado e de cada viagem tem de descarregar os seus.

Com uma connection string do Postgres antigo, usar antes `scripts/supabase-backup/`, que copia tudo.

## Passos

1. Criar o projeto em Paris (`eu-west-3`).
2. Aplicar as migrações até à versão em que está a base antiga. A 28/12/2026 a última confirmada é
   `20261221084626_trip_groups_and_budget_sync.sql`. Alinhar as versões em `supabase_migrations.schema_migrations`.
3. Configurar o Auth (lista abaixo).
4. Descarregar os dados de cada pessoa. A partir daqui, o que for registado no staging antigo não passa. Depois:

   ```sh
   node scripts/account-copy/to-sql.mjs ana.json rui.json > accounts.sql
   ```

   Executar o SQL como `postgres`. Corre numa transação, recusa uma base com contas ou orçamentos e
   valida todas as foreign keys. Aplicar a seguir as restantes migrações, que também tratam os dados copiados.
   Os ficheiros e o SQL têm dados pessoais: nunca os guardar no Git e apagá-los no fim.
5. Trocar os valores na Vercel, nos dois projetos, e fazer redeploy de ambos.
6. Verificar `/api/runtime-config`, `scripts/staging-smoke.mjs`, entrada, orçamentos e viagens.

## O que aponta para o projeto antigo

| Onde | O que mudar |
| --- | --- |
| Vercel `spendwise-web` | `SPENDWISE_ACTIVE_SUPABASE_URL`, `SPENDWISE_ACTIVE_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| `frontend/vercel.json` | O endereço `https://<ref>.supabase.co` em `connect-src` (`Content-Security-Policy`). Publicar com a troca das variáveis: sem isto, o browser recusa a ligação ao projeto novo |
| Vercel `spendwise-api` | `SUPABASE_URL`, `SUPABASE_ISSUER_URI` (`https://<ref>.supabase.co/auth/v1`), `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` |
| Google Cloud | Acrescentar `https://<ref>.supabase.co/auth/v1/callback` ao cliente OAuth |
| GitHub, se os backups estiverem configurados | Secret `SPENDWISE_SUPABASE_DB_PASSWORD` no Environment `spendwise-backup`, e `SUPABASE_PROJECT_REF` e `SUPABASE_REGION` em `supabase-backup.yml` (em `main` e `develop`) |
| Expo | Ambiente `preview`: `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` |
| `PROJECT_HANDOFF.md` | Os dois links do projeto Supabase |

O APK lê a configuração em `/api/runtime-config` ao abrir, por isso não precisa de nova versão. Os
valores antigos ficam nele apenas como recurso para quando esse endereço não responde.

## Configuração do Auth

As migrações não incluem esta parte. O projeto não usa Storage, Realtime nem Edge Functions, e os
jobs `pg_cron` são criados pelas migrações.

- URLs: `Site URL` e redirects como em [email-auth-brevo.md](email-auth-brevo.md) e [social-auth.md](social-auth.md).
- Email: confirmação ativa e palavra-passe com pelo menos 8 caracteres.
- SMTP: sem SMTP próprio, o Supabase só envia emails a membros da organização, no máximo 2 por hora.
- Google: ID e segredo do cliente OAuth.
- TOTP ativo e notificações de MFA como em [mfa.md](mfa.md).
- Chaves de assinatura JWT assimétricas, porque a API valida os tokens pelo JWKS.
