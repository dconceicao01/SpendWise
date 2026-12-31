# Ligação a contas bancárias

A pessoa liga a sua conta e confirma, um a um ou em conjunto, os movimentos que o
banco comunica. A ligação é só de leitura: não há nenhuma operação que mova dinheiro.
É feita através da [Enable Banking](https://enablebanking.com/docs/).

## Utilização

1. **Perfil > Contas bancárias > Ligar o meu banco** abre a página da Enable
   Banking e a do banco. Os códigos do banco nunca são escritos no SpendWise.
2. A pessoa escolhe as contas e, para cada uma, o orçamento habitual e quem costuma
   pagar. Começa no próprio dia, ou 30 dias antes se o pedir.
3. Os movimentos aparecem em **Por confirmar**, aberto no início. **Nada conta até
   ser confirmado**, e só a própria pessoa vê a lista.
4. Os que têm destino certo ficam em **Prontos** e podem ser confirmados juntos. Os
   outros ficam em **Precisam de ti**, com uma pergunta: categoria, despesa já
   adicionada, pagamento já registado por outro membro, devolução, dívida, acerto de
   contas, levantamento ou transferência entre contas próprias.
5. Desligar um banco apaga o que está por confirmar. O que foi confirmado fica.

A autorização do banco dura até 180 dias. A app avisa 7 dias antes de terminar.

## Atualizações e avisos

- O servidor atualiza cerca das 8:00, 13:00, 18:00 e 22:00 de Lisboa, e quando a
  pessoa abre a app (no máximo de 10 em 10 minutos por ligação).
- `pg_cron` chama `private.run_bank_schedule()` de hora a hora. Nas horas certas, cria
  um token de uso único e pede a atualização a `POST /api/v1/bank/scheduled-update`.
- As notificações são escritas pelo próprio telemóvel, que pergunta à API de tempos a
  tempos se há novidades. Os valores não passam por nenhum serviço de notificações. O
  Android decide quando corre a tarefa, por isso o aviso pode chegar mais tarde. O
  website não tem notificações.
- Enquanto houver movimentos por confirmar, mesmo já vistos, há um lembrete no máximo
  uma vez por dia. Não há lembrete nos dias que já tiveram um aviso.

## Quem pode usar

Só as contas em `private.bank_access`. No modo gratuito e restrito, a Enable Banking só
devolve contas previamente ligadas pelo dono da aplicação no respetivo portal, por
isso serve apenas para as contas de quem opera o projeto. Abrir a outras pessoas exige
contrato, revisão jurídica e avaliação de impacto (RGPD).

## Configuração

| Onde | O quê |
|---|---|
| Enable Banking | Aplicação com o redirect `https://<domínio-web>/bank/callback` e as contas do dono ligadas |
| Vercel, projeto da API | `ENABLE_BANKING_APPLICATION_ID`, `ENABLE_BANKING_PRIVATE_KEY` (PEM PKCS#8; as mudanças de linha podem ser `\n`), `SUPABASE_SECRET_KEY` |
| Base de dados | Migrações `20261230120000_bank_connections.sql` e `20261231100000_bank_reminders.sql` |
| `private.bank_settings.sync_url` | `https://<domínio-api>/api/v1/bank/scheduled-update` |
| `private.bank_access` | O `user_id` de quem pode ligar bancos |

O endereço de regresso vem de `SPENDWISE_INVITATION_BASE_URL`. `ENABLE_BANKING_API_URL`
só é usado em testes. Sem as chaves, a API responde `{"available": false}` e a app não
mostra nada sobre bancos. A chave privada fica só no ambiente do servidor: nunca no
repositório, na app, em logs ou em mensagens. Se for trocada, as contas têm de ser
ligadas de novo.

## Dados pessoais

- Guardam-se: nome do banco, nome da conta, os últimos quatro algarismos, e de cada
  movimento o valor, a data, o comerciante ou a pessoa e o tipo. O IBAN não é guardado,
  só uma impressão HMAC que não permite recuperá-lo. O nome do titular é descartado.
- As tabelas estão no schema `private`, sem acesso direto. As operações da pessoa usam
  o seu JWT e verificam identidade e MFA. O `service_role` só é usado para guardar uma
  ligação autorizada e os movimentos que o banco comunica.
- Os movimentos respondidos são apagados ao fim de 90 dias.
- Tudo faz parte da exportação de dados. Pedir a eliminação da conta apaga estes dados
  e fecha as autorizações na Enable Banking.
