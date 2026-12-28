# Cópias de segurança e recuperação

Este runbook define o processo de recuperação do piloto SpendWise. Os objetivos aprovados são **RPO ≤24 horas**, **RTO ≤8 horas** e **retenção de 7 dias**. São metas por demonstrar: só um exercício completo e cronometrado comprova que são alcançáveis.

## Âmbito e limites

- Incluir schema, dados, policies, funções, triggers, grants e utilizadores/dados Auth do projeto Supabase.
- Foi escolhido o guia Supabase de migração da plataforma para self-hosted como procedimento de restauro. O Supabase gere as definições de `auth` e `storage`, que já existem no destino: o backup inclui os dados de Auth (`auth.users`, `auth.identities` e tabelas relacionadas), mas não recria essas tabelas. O workflow falha fechado se faltarem dados Auth ou tabelas do domínio, ou se o schema tentar redefinir `auth`.
- Se o projeto tiver personalizações em schemas geridos (`auth` ou `storage`), como triggers ou policies próprias, verificar e versionar essas alterações separadamente; o guia CLI trata-as como personalizações que podem exigir exportação/diff próprio. Objetos Storage não são ficheiros incluídos no dump.
- Configuração de Auth — providers, URLs de redirect, SMTP, templates, JWT secrets e chaves — não é recuperada como configuração SQL. Guardar apenas a configuração não secreta no inventário operacional; segredos ficam num gestor de segredos próprio, separados do backup.
- Não incluir artefactos de build, logs, tokens de sessão ou credenciais. Dumps contêm dados pessoais e valores virtuais, pelo que devem ter acesso restrito e cifragem antes de saírem do runner.
- Cloudflare R2 deve usar a jurisdição EU e apenas a quota gratuita disponível. A automação tem de impedir uploads que ultrapassem o limite definido e alertar; não ativar billing/overage. Reconfirmar quotas e condições antes de ativar.

## Processo de backup

1. O workflow `.github/workflows/supabase-backup.yml` executa diariamente às 03:17 UTC quando `SPENDWISE_BACKUP_ENABLED=true`; também suporta execução manual após confirmação. GitHub Actions é best effort; verificar falhas e frescura, e alertar se a última cópia válida passar 24 horas.
2. O CLI Supabase fica fixado pela dependência `Database/package.json` (3.6.0 ou posterior, como pede o guia de restauro); `age` fica fixado em 1.2.1. `scripts/supabase-backup/dump.sh` usa a connection string explícita e exporta: roles; schema da aplicação e extensões, sem filtro `--schema`; dados de `auth`, `public` e `private`; jobs `pg_cron`; e um inventário de objetos e permissões, sem dados pessoais.
3. Os ficheiros ficam numa pasta temporária privada do runner. `verify-dump.mjs` recusa o envio se o par schema/dados não puder ser restaurado.
4. `package.sh` junta o manifesto e os checksums e cifra com a chave pública age. A chave privada de recuperação deve ser guardada offline num gestor de segredos; nunca no repositório, GitHub Actions, runner ou bucket. Dumps em claro não são publicados como artefactos GitHub.
5. O script de upload lista o bucket, remove backups SpendWise com mais de 7 dias, bloqueia upload se o armazenamento projetado ultrapassar 9 GB e valida tamanho/checksum após upload. O bucket deve também ter uma regra lifecycle de 7 dias, para apagar cópias se o workflow deixar de correr. A limpeza do provider é eventual (normalmente até 24h após a expiração) e o exercício deve verificar objetos e versões residuais.
6. R2 usa o endpoint EU. A quota gratuita indicada atualmente é 10 GB-mês; o limite interno de 9 GB deixa margem. Reconfirmar quotas e preço antes da configuração, pois podem mudar.
7. Registar apenas resultado, tamanho cifrado e checksum do artefacto cifrado. Não registar URL de conexão, conteúdo SQL, dados pessoais ou material de chave.

### Configuração antes de ativar

Criar o GitHub Environment `spendwise-backup`, limitado à branch `main` e sem revisor obrigatório (bloquearia a execução noturna). Guardar cinco secrets nesse Environment:

| Secret | Valor |
| --- | --- |
| `SPENDWISE_SUPABASE_DB_PASSWORD` | Password da base de dados do projeto Supabase |
| `SPENDWISE_AGE_RECIPIENT` | Chave pública age (`age1...`) |
| `SPENDWISE_R2_ACCOUNT_ID` | ID da conta Cloudflare, com 32 caracteres |
| `SPENDWISE_R2_ACCESS_KEY_ID` e `SPENDWISE_R2_SECRET_ACCESS_KEY` | Token R2 *Object Read & Write*, restrito ao bucket |

O projeto Supabase, a região, o bucket (`spendwise-backups`, jurisdição EU, sem acesso público) e o prefixo estão no próprio workflow. `connection-url.sh` constrói o endereço do *session pooler*, porque a ligação direta é IPv6 por omissão. Configurar no bucket uma regra lifecycle de 7 dias e confirmar no painel que a conta Cloudflare não tem uso R2 alheio ao SpendWise: o workflow não verifica nenhuma das duas. A chave privada age fica offline.

`SPENDWISE_BACKUP_ENABLED` é uma variable do **repositório**, não do Environment, porque é lida antes de o job começar. Com o valor `true`, liga a cópia noturna e a verificação de idade. Deixá-la ausente até uma execução manual bem-sucedida e fazer o exercício de restauro logo a seguir.

O agendamento do GitHub só funciona na branch por omissão (`main` neste repositório); os ficheiros do backup já estão em `main`, sem a aplicação. Alterações ao backup feitas em `develop` só têm efeito depois de chegarem também a `main`. Os `vercel.json` de `main` desligam as publicações da Vercel; numa release completa, usar os de `develop`. `SPENDWISE_BACKUP_ENABLED` é a variável global de interrupção. Falhas aparecem no estado do workflow; alertas externos de falha/frescura ainda precisam de configuração própria.

## Recuperação

1. Declarar incidente e selecionar a última cópia cifrada válida. A cópia deve ter no máximo 24 horas para cumprir o RPO.
2. Preparar um destino Supabase self-hosted novo e isolado conforme o guia escolhido, sem apontar clientes de produção para ele. Repor primeiro a configuração operacional e secrets a partir do gestor de segredos; confirmar extensões e compatibilidade da versão de Postgres/Auth.
3. Descarregar o artefacto cifrado para um ambiente controlado com Node.js 24, `psql`, `tar` e `age`.
4. Definir a connection string do destino em `RESTORE_DB_URL` no terminal privado; não a copiar para logs ou tickets. Executar:

   ```sh
   node scripts/supabase-backup/restore.mjs <backup.tar.gz.age> --identity <chave-age.txt>
   ```

   O script desencripta para uma pasta temporária, que apaga no fim, e confirma os ficheiros e os checksums. Recusa um destino que já tenha utilizadores ou tabelas da aplicação. Restaura tudo numa única transação: limpa os privilégios por omissão de `public`, aplica roles, schema e dados com triggers desativados e recria os jobs. Depois compara as contagens de linhas, objetos, permissões e jobs com o backup e falha se houver diferenças.

   Os jobs `pg_cron` ficam inativos. Numa recuperação real, usar `--activate-jobs` para manter o estado guardado. Se a versão da plataforma for mais recente do que o alvo e o restauro falhar, não editar a cópia original nem prosseguir para produção: resolver a compatibilidade num ambiente de teste e registar as transformações.
5. Rever o resultado da comparação. O histórico de migrações da CLI não faz parte da cópia: antes de aplicar novas migrações no destino, alinhá-lo com `supabase migration repair`. Os settings de Auth (JWT, providers, redirects e SMTP) são configurados separadamente; com novas chaves JWT, os tokens anteriores exigem novo login.
6. Validar login/reauth, leitura e escrita por OWNER/CONTRIBUTOR/VIEWER, negação a utilizador removido e pedidos não autenticados.
7. Cronometrar desde a declaração até à validação. Só considerar cumprido o RTO se terminar em até 8 horas; registar lacunas e corrigir antes de depender do procedimento.

## Retenção e RGPD

Aplicar expiração aos sete dias e verificar a remoção efetiva de objetos antigos. Um pedido de apagamento pode continuar presente numa cópia até esta expirar; o aviso de privacidade e o registo de atividades devem refletir esse prazo. O restauro operacional não deve reintroduzir dados já apagados sem reaplicar os pedidos de apagamento registados após a data da cópia. Rever DPA, subprocessadores, localização e termos de ambos os fornecedores antes de usar dados pessoais reais.

## Verificação periódica

- Todos os dias: verificar sucesso e frescura; alertar antes de o RPO ultrapassar 24 horas.
- Após alterar schema ou configuração Auth: confirmar a cobertura do backup e atualizar o procedimento de restauro.
- Trimestralmente: executar restauro completo isolado, medir RTO, validar integridade e registar evidência sem dados pessoais.
- Antes de aumentar o piloto ou sair do plano gratuito: rever capacidade, custos, localização, contrato, retenção e objetivos de recuperação.

## Estado da validação

A CI executa `scripts/supabase-backup/rehearse.sh`: cópia, cifragem, restauro numa base vazia, comparação e login, só com dados inventados e bases locais. Isto valida os scripts, mas não a base remota, o R2 nem um destino self-hosted completo. Não há evidência de uma execução de backup bem-sucedida nem de um restauro completo. A automação depende da configuração do GitHub Environment, URL de base de dados, bucket EU, ciclo de vida e chaves; o interruptor permanece desligado até essa configuração e a revisão do primeiro artefacto. Também falta provisionar um destino self-hosted isolado para a recuperação. Portanto, frescura/RPO, retenção efetiva e RTO não estão validados, e o projeto não deve ser considerado recuperável com base apenas neste runbook.

O exercício real é bloqueado até existirem esses recursos e credenciais e até o runner conseguir executar o procedimento. Não usar a base ativa de staging ou produção como destino de restauro. Após provisionar o destino isolado, executar primeiro backup manual cifrado, restaurar dados e Auth, reconciliar contagens e fluxos, e guardar apenas tempos, checksums e resultados sem dados pessoais.

O workflow mostra falhas em GitHub Actions; não existe alerta externo configurado para falhas ou idade de backup. Configurar notificação operacional antes de depender da meta RPO de 24 horas.

## Referências do fornecedor

- [Supabase: Restore a Platform Project to Self-Hosted](https://supabase.com/docs/guides/self-hosting/restore-from-platform) — procedimento escolhido; afirma que `auth.users` e dados relacionados estão incluídos e descreve configuração separada de JWT, providers e SMTP.
- [Supabase CLI: `db dump`](https://supabase.com/docs/reference/cli/supabase-db-dump) — documenta filtragem de schemas geridos; o validador no workflow impede o upload se faltar Auth.
- [Supabase CLI v3](https://supabase.com/changelog/supabase-cli-v3) — alteração de comportamento para operações locais por defeito e confirmações de alterações remotas.
- [Cloudflare R2: jurisdição e endpoint EU](https://developers.cloudflare.com/r2/reference/data-location/) — o endpoint S3 inclui `.eu` para recursos na jurisdição europeia.
- [Cloudflare R2: preço e quota gratuita](https://developers.cloudflare.com/r2/pricing/) — quota de armazenamento indicada atualmente como 10 GB-mês.
- [Cloudflare R2: lifecycle](https://developers.cloudflare.com/r2/buckets/object-lifecycles/) — regras de expiração e atraso eventual de remoção.

## Monitorização da idade

O workflow `backup-freshness.yml` consulta o histórico de Actions na branch `main` e exige sucesso do passo de upload cifrado. Um workflow sem upload, incluindo um job ignorado, não conta como cópia. Aos 20 h emite um aviso e acima de 24 h falha. A verificação corre a cada seis horas quando `SPENDWISE_BACKUP_ENABLED=true` e pode ser executada manualmente. Os agendamentos GitHub são best effort.

O estado confirma o sucesso registado pelo workflow, incluindo a verificação de upload. Não confirma que o objeto ainda existe ou que pode ser desencriptado. O exercício de restauro continua obrigatório. Configurar notificações de falha do GitHub para o responsável e verificar a sua receção. A ativação na branch por omissão exige configurar primeiro o backup e validar uma execução manual.
