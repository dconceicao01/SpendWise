# Arquitetura e módulos

O backend usa Java 21, Spring Boot 4.2 e springdoc-openapi 3.2. A linha Spring Boot 4 traz Jackson 3; manter as anotações específicas de databind no namespace `tools.jackson` e confirmar que os contratos JSON continuam a serializar os nomes e formatos previstos.

## Visão de contexto

```mermaid
flowchart LR
  U[Utilizador] --> APP[Expo + React Native<br/>Web, Android e iOS]
  APP -->|Login e sessão| AUTH[Supabase Auth]
  APP -->|HTTPS + access JWT| API[API Spring Boot]
  API -->|Validar iss, exp, assinatura e claims via JWKS| AUTH
  API -->|Consultas como utilizador autenticado| DB[(PostgreSQL Supabase<br/>RLS)]
  API -->|Email transacional, quando ativado| MAIL[Fornecedor de email com DPA]
  GH[GitHub Actions] -->|Build e deploy web| APP
  GH -->|Build de apps móveis| STORE[Google Play / App Store]
  GH -->|Deploy Docker| API
  GH -->|Migrações aprovadas| DB
```

### Caminho de uma chamada autenticada

1. O utilizador regista-se, inicia sessão ou recupera o acesso pelo Supabase Auth com fluxo PKCE. No iOS/Android, a sessão persistida usa Expo SecureStore, fica acessível apenas com o dispositivo desbloqueado e é dividida em blocos abaixo do limite por valor do sistema. Na web, usa `sessionStorage`: sobrevive a recargas no mesmo separador e é removida quando este termina. JavaScript da página consegue ler a sessão web, por isso CSP, prevenção de XSS e controlo de dependências continuam necessários. Palavras-passe nunca são guardadas pela aplicação.
2. O frontend envia `Authorization: Bearer <access-token>` à API Spring por HTTPS.
3. Spring Security Resource Server valida a assinatura por JWKS e os claims `iss`, `exp` e `aud=authenticated`. Tokens com `aud=anon` são recusados. O `sub` validado é a identidade do ator. Nunca aceitar um `userId` do corpo como prova de identidade.
4. A API aplica validação de domínio e a Data API do Supabase aplica a autorização por linha e papel em cada pedido. Por exemplo, só `OWNER` altera configuração e membros; `OWNER`/`CONTRIBUTOR` registam rendimentos, despesas e ajustes; `VIEWER` só lê.
5. Para acesso a dados, o Spring encaminha o JWT original do utilizador à Supabase Data API, acompanhado da publishable key do projeto. Assim Supabase valida a chamada e aplica `authenticated`, `auth.uid()` e RLS. O Spring não liga diretamente ao PostgreSQL com credencial elevada para pedidos normais. Não usar `service_role` como atalho para operações de utilizador.
6. Respostas e logs não incluem tokens, palavras-passe, convites secretos nem informação financeira que não seja necessária para diagnóstico.

JWT é identidade autenticada, não autorização suficiente: os papéis e a pertença a orçamentos são confirmados no servidor/base de dados. Nunca usar `user_metadata` editável pelo utilizador para decidir permissões; não confiar em IDs fornecidos pelo browser. O JWT deve ser validado por biblioteca de confiança e chaves rotativas via JWKS. A publishable key pode estar no frontend/servidor; nunca enviar secret/service-role keys ao browser.

O redirect de confirmação e recuperação usa `spendwise://auth/callback` em aplicações móveis e o URL HTTPS do ambiente web. O callback troca o código PKCE por uma sessão e também aceita `token_hash` de templates de email personalizados, limitando os tipos aos fluxos de email suportados. Recuperação leva ao ecrã para definir uma palavra-passe. O callback substitui a rota após a troca, retirando o código/token de uso único do URL visível/histórico. Cada URL de redirect permitido deve ser configurado explicitamente no Supabase Auth; não usar curingas para produção. Em projetos alojados, o Supabase Auth entrega mensagens por SMTP transacional Brevo; a configuração e o teste estão no [runbook de email](email-auth-brevo.md). Localmente continua a usar-se Mailpit.

### Matriz RLS e grants

| Dados/operação | Acesso |
|---|---|
| Perfil | Cada utilizador lê, cria e atualiza apenas o próprio perfil. |
| Orçamento e períodos | Membros ativos leem; OWNER altera nome/arquivo e configuração. A data de início escolhida ancora ciclos semanais, quinzenais (14 dias), mensais, bimestrais, trimestrais, semestrais ou anuais; a data final é opcional. `pg_cron` cria períodos vencidos diariamente por uma função privada indisponível à Data API. Períodos, rendimentos, despesas e ajustes históricos não transitam nem são recalculados. Arquivar não bloqueia movimentos dos membros ativos. |
| Membership | Membros ativos consultam o grupo; OWNER atualiza papel/remoção. Inserção e transferência de propriedade aguardam fluxos transacionais próprios. |
| Categorias e alocações | Membros ativos leem; OWNER cria/renomeia/arquiva categorias e gere rascunhos. O editor substitui uma categoria renomeada por uma nova identidade quando há histórico; um trigger impede renomear categorias já usadas em movimentos ou snapshots. OWNER/CONTRIBUTOR podem adicionar labels às categorias. RPCs `SECURITY INVOKER` derivam a membership de `auth.uid()` e criam/substituem itens de forma atómica. A ativação valida categorias ativas e soma de 100%, guarda `effective_from`; itens de versões ativas/retiradas são imutáveis. |
| Rendimentos, despesas e ajustes | Membros ativos leem o fundo comum; OWNER/CONTRIBUTOR registam movimentos. Despesas exigem uma label pertencente à mesma categoria e podem ter a label corrigida sem alterar montante, data ou descrição. Rendimento usa `record_income`. |
| Preferências de lembrete | Cada membro ativo lê e altera apenas a própria preferência. |
| Convites | OWNER cria e gere metadados; recebe um link de utilização única para copiar e partilhar. O segredo de 256 bits é descartável, apenas o SHA-256 é persistido e o token viaja no fragmento do URL. A RPC de aceitação valida email Auth confirmado, expiração e utilização única, e cria membership atomicamente. Aceitação: 5 tentativas/utilizador/15 min; criação: 10/orçamento/hora. Emails são removidos quando aceites/revogados e convites expirados são apagados 30 dias após a expiração. O hash do token não é legível pela Data API. |
| Auditoria | Membros ativos leem o histórico; clientes não escrevem eventos diretamente. |
| Membership removida e utilizador externo | Sem acesso aos dados do orçamento. Utilizadores anonimizados também não conseguem recuperar a associação anterior. |

As funções `private.current_budget_member_id` e `private.current_budget_member_role` usam `SECURITY DEFINER` apenas para evitar recursão da policy de `budget_members`; estão num schema não exposto, com `search_path` fixo, sem argumento `user_id` e com execução limitada a `authenticated`. As RPCs de domínio continuam `SECURITY INVOKER`, com uma exceção restrita para `public.create_budget`: a FK OWNER diferida exige criar orçamento e membership na mesma transação; a função usa `auth.uid()`, `search_path` fixo e não aceita identidade fornecida pelo cliente. Execução é concedida apenas a `authenticated`. A migration retira os grants Data API a `anon` e limita os grants de `authenticated` por tabela/coluna; outras operações com garantias transacionais específicas terão RPCs próprias.

Escritas autenticadas têm um limite partilhado de 120 transações por utilizador em janela móvel de 60 segundos. Triggers nas tabelas de domínio registam uma vez por transação Postgres, independentemente das linhas escritas. O estado mínimo vive em `private`, não está exposto pela Data API e é apagado após 24 horas; os helpers usam `auth.uid()` e execução revogada para os papéis da aplicação. Spring converte a rejeição da base de dados para HTTP 429. Supabase Auth aplica os seus próprios limites de inscrição, verificação, recuperação e refresh, que devem ser confirmados em cada projeto. Os limites de convites do MVP-16 são independentes.

## Módulos de domínio

| Módulo | Entidades principais | Regras e limites |
|---|---|---|
| Conta | `auth.users`, `profiles` | Guardar apenas dados de perfil necessários. Eliminar dados do orçamento pessoal; em orçamento partilhado, transferir primeiro a propriedade se necessário, retirar a membership ativa e remover a ligação direta ao utilizador, preservando autoria pseudonimizada, movimentos e auditoria para os restantes membros. |
| Orçamentos | `budgets`, `budget_members` | Orçamento pessoal ou partilhado, com moeda e owner obrigatórios. Todos os registos usam a moeda única do orçamento; rendimentos noutra moeda são rejeitados, sem conversão cambial no MVP. O partilhado usa um fundo comum; cada rendimento mantém a origem, mas o saldo e as categorias pertencem ao orçamento. |
| Objetivos de poupança | `savings_goals`, `savings_goal_reservations` | Objetivos partilhados com membros ativos. Reservas manuais são validadas contra o montante ainda não gasto no período; a rotina diária distribui percentagens automáticas apenas depois do fecho. Reservas não alteram despesas/saldos de categoria e as percentagens automáticas não podem exceder 100% por orçamento. |
| Períodos | `budget_periods` | A configuração do orçamento guarda frequência, início-âncora escolhido e fim opcional. O job diário materializa períodos não sobrepostos até à data corrente e recupera ciclos vencidos; o job de rendimentos recorrentes executa depois. Períodos já criados e movimentos não são alterados quando muda o fim. Nenhum saldo positivo ou negativo transita para o seguinte; estatísticas anuais agregam movimentos pela data efetiva. Constraints e triggers protegem intervalos e movimentos. |
| Convites | `budget_invitations` | Papéis por orçamento; convite com token aleatório, hash armazenado, expiração e uso único; owner só muda por transferência explícita. |
| Categorias e alocações | `budget_categories`, `budget_allocation_sets`, `budget_allocation_items` | Categorias e percentagens definidas pelo utilizador. Cada novo rascunho recebe uma versão sequencial e pode ser editado até à ativação. A ativação só aceita categorias ativas e percentagens que somam exatamente 100%; regista `effective_from` na data da ativação. Versões ativas/retiradas são imutáveis. Uma categoria usada na versão ativa só pode ser arquivada depois de ativar uma nova versão sem ela. |
| Labels de despesa | `expense_labels` | Cada label pertence a exatamente uma categoria de um orçamento. `label_id` é obrigatório na despesa; trigger e chave estrangeira impedem usar labels reservadas, de outra categoria ou orçamento. Labels personalizadas são partilhadas por membros ativos; as despesas antigas são marcadas `Por classificar` e podem ser reclassificadas. O resumo por label dentro da categoria é gratuito. |
| Rendimentos | `income_entries`, `income_allocation_snapshots`, `income_schedules` | Registos virtuais com valor positivo e período explícito; `record_income` usa a alocação ativa no momento do registo, mesmo para uma data efetiva anterior, e grava snapshots determinísticos cuja soma reconcilia exatamente o rendimento. A versão usada é imutável no rendimento. Um job diário `pg_cron` processa agendamentos através de uma função privada de acesso restrito; sem período compatível, a ocorrência permanece pendente na data original. Em recorrências mensais, o utilizador escolhe se usa o último dia ou salta o mês quando o dia âncora não existe. Se o criador perder permissões para registar, o agendamento é pausado automaticamente. Agendamentos só geram registos no SpendWise, sem movimentação real. |
| Despesas recorrentes | `expense_schedules`, `expense_entries.schedule_id`, `expense_entries.scheduled_for` | Seguem as regras dos rendimentos recorrentes, com categoria e label obrigatórias e sem exigir uma alocação ativa. Ao retomar um agendamento pausado, as datas que passaram não são registadas. Se a categoria for arquivada, a ocorrência fica pendente. As despesas criadas ficam como fatura não pedida. |
| Despesas e ajustes | `expense_entries`, `budget_adjustments` | Despesa ligada a uma categoria, label e período; correções ligadas a uma despesa usam a mesma categoria, período e data efetiva originais, preservando também a data/hora em que o ajuste foi registado. O movimento original não é apagado. |
| Dashboard | Consultas agregadas | Saldo do período = alocações de rendimento + ajustes − despesas desse período; não há saldo de abertura vindo de períodos anteriores. Estatísticas gratuitas apresentam despesas por categoria e por label dentro de cada categoria. Estatísticas anuais podem agregar os movimentos pela respetiva data efetiva dentro do ano, mesmo quando um período atravessa dois anos. Não expor views que contornem RLS. |
| Notificações | `budget_reminder_preferences` | Opt-in e preferências por finalidade; sem conteúdo de valores/categorias em notificações de lock screen. Outbox transacional fica para quando a entrega de notificações for implementada. |
| Auditoria | `budget_audit_events` | Eventos administrativos e de segurança com acesso restrito; não duplicar payloads financeiros nem guardar credenciais. Definir retenção e acesso. |

### Modelo relacional conceptual

```mermaid
erDiagram
  AUTH_USER ||--o| PROFILE : has
  AUTH_USER ||--o{ BUDGET_MEMBER : participates
  BUDGET ||--o{ BUDGET_MEMBER : includes
  BUDGET ||--o{ BUDGET_INVITATION : invites
  BUDGET ||--o{ BUDGET_CATEGORY : defines
  BUDGET_CATEGORY ||--o{ EXPENSE_LABEL : classifies
  EXPENSE_LABEL ||--o{ EXPENSE_ENTRY : tags
  BUDGET_CATEGORY ||--o{ ALLOCATION_ITEM : receives
  BUDGET ||--o{ BUDGET_PERIOD : defines
  BUDGET_PERIOD ||--o{ INCOME_ENTRY : contains
  BUDGET_MEMBER ||--o{ INCOME_ENTRY : contributes
  INCOME_ENTRY ||--|{ INCOME_ALLOCATION_SNAPSHOT : snapshots
  BUDGET_CATEGORY ||--o{ INCOME_ALLOCATION_SNAPSHOT : allocated_to
  BUDGET_PERIOD ||--o{ EXPENSE_ENTRY : contains
  BUDGET_CATEGORY ||--o{ EXPENSE_ENTRY : charged_to
  BUDGET_PERIOD ||--o{ BUDGET_ADJUSTMENT : contains
  AUTH_USER ||--o{ AUDIT_EVENT : actor
```

Valores de planeamento usam `NUMERIC`/`DECIMAL`, nunca ponto flutuante binário. Guardar moeda como código ISO 4217 e data/hora em UTC; apresentar na zona horária do utilizador. Cada valor só tem as casas decimais da sua moeda (duas no euro). Ao dividir um rendimento pelas percentagens, cada categoria recebe cêntimos inteiros e os que sobram vão para os maiores restos, com desempate pelo identificador da categoria, para a soma ser exata. As poupanças automáticas arredondam para baixo. O saldo é derivado dos snapshots de rendimento, despesas e ajustes; não se mantém um contador mutável como fonte de verdade.

## Separação de ambientes

```mermaid
flowchart TB
  PR[Pull request] --> CI[CI: qualidade + testes + segurança]
  CI --> PRE[Preview web isolado / sem dados reais]
  CI --> STG[Staging: API + projeto Supabase próprio]
  STG --> GATE{Aprovação de release}
  GATE --> PROD[Produção: API + projeto Supabase próprio]
  MIG[Migrações SQL versionadas] --> STG
  MIG -->|Após validação e aprovação| PROD
```

Cada ambiente tem projeto Supabase, chaves, URLs, contas de serviço e segredos independentes. Staging usa dados sintéticos. A região escolhida é Paris (`eu-west-3`); Supabase Free é aceite para desenvolvimento/staging e piloto inicial de baixa afluência. O plano Free pode pausar projetos inativos e não inclui backups geridos; não há compromisso de SLA e o piloto deve ser promovido/reavaliado antes de aumentar a utilização. A escolha da região não garante conformidade RGPD.

### Cópias de segurança e recuperação

O procedimento detalhado está em [Cópias de segurança e recuperação](disaster-recovery.md).

- Objetivos aprovados: RPO até 24 horas, RTO até 8 horas e retenção de 7 dias.
- Destino planeado: Cloudflare R2 com jurisdição EU, usando exclusivamente a quota gratuita (10 GB-mês na data desta decisão). Cifrar o artefacto no cliente antes do upload; guardar chaves de cifragem separadas do bucket e com acesso operacional restrito.
- Parar o envio e alertar antes de ultrapassar a quota gratuita; não ativar faturação/overage. A disponibilidade da cópia não pode depender apenas de um cron de GitHub Actions, pois os horários podem atrasar ou falhar: monitorizar frescura e alertar quando a última cópia válida exceder 24 horas.
- Para recuperação foi escolhido o guia Supabase de migração da plataforma para self-hosted. Como a CLI exclui schemas geridos por omissão, os dumps incluem explicitamente `auth,public,private`; o workflow valida os marcadores de `auth.users` e `auth.identities` e falha fechado se faltarem. A configuração do destino self-hosted ainda não está provisionada; settings de providers, URLs, SMTP, JWT secrets e chaves são recuperadas separadamente. Tokens emitidos podem deixar de ser válidos após recuperação/migração.
- Cópias incluem dados pessoais e valores virtuais: controlar acesso, cifrar antes da saída, testar a eliminação por expiração após 7 dias e documentar que pedidos de apagamento podem permanecer nas cópias até essa expiração.
- Realizar exercício de restauro trimestral. RPO/RTO são alvos aprovados, não garantias, até se demonstrar um restauro completo de dados e Auth dentro dos tempos definidos.

Lovable fica limitado a prototipagem/preview, sem Lovable Cloud/backend. A produção web via hosting Lovable não está aprovada; frontend e backend de produção continuam sem fornecedor selecionado.

## Requisitos não funcionais

- HTTPS em todos os saltos externos; TLS para conexão à base de dados, com validação de certificado.
- Segredos em gestor de segredos do ambiente de deploy; nenhum segredo em Git, imagens, browser ou logs. Rotação documentada.
- RLS habilitada em cada tabela do schema exposto, grants mínimos, políticas por operação e testes positivos/negativos por papel.
- Paginação e limites de tamanho; validação server-side; limites de pedido e rate limiting em login, recuperação, convites e escrita.
- CORS por allowlist dos domínios de cada ambiente; CSP restritiva; prevenção de XSS e dependências com lockfiles.
- Backups: decisões para piloto definidas acima; automação, verificação da inclusão de Auth, alertas de frescura e teste periódico de restauro ainda por implementar/validar. Backup não substitui exportação/eliminação aplicável.
- Métricas e logs com IDs de correlação pseudónimos. Não incluir access tokens, e-mails completos, payloads de rendimentos/despesas ou secrets.
- Objetivos de latência são metas a medir em staging/produção; o requisito antigo `<200 ms` não é garantia sem carga, região e percentil definidos.

## Decisões ainda abertas

- Fornecedor de hosting para frontend/API de produção; Lovable é prototipagem/preview, sem backend.
- Versões de Java/Spring suportadas no início da implementação e política de atualização.
- Alojamento de email, analytics, logging e gestão de segredos; cada fornecedor precisa de avaliação de dados e contrato.
- Contratos/DPA e subprocessadores dos fornecedores selecionados; processo operacional de eliminação em backups após a retenção de 7 dias.
- Se e como habilitar MFA por defeito, exigência de MFA para funções privilegiadas e duração de sessão.
- AIPD/DPIA: documentar avaliação de necessidade e conclusão antes do lançamento.
