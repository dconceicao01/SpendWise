# Contas entre membros de um orçamento partilhado

Num orçamento partilhado é possível indicar quem pagou cada despesa, ver quem
deve a quem e registar os pagamentos entre membros. Os valores são virtuais: os
pagamentos são feitos fora do SpendWise.

## Utilização

1. Ao registar uma despesa, escolhe **Quem pagou**. Com **Fundo comum**, a
   despesa sai do dinheiro do orçamento e ninguém fica a dever. Com uma pessoa,
   a despesa é dividida pelos membros escolhidos.
2. A divisão é em partes iguais por omissão e pode ter valores diferentes, desde
   que somem o total. O cêntimo que sobra fica com quem pagou.
3. Um orçamento começa no fundo comum. Depois da primeira despesa dividida, a
   pessoa que regista passa a ser a opção pré-selecionada.
4. Em **Mais > Acertar contas** estão os saldos, uma sugestão de pagamentos que os
   salda e o histórico. Um pagamento não pode exceder a dívida nem o crédito.
   Pode ser anulado, e fica no histórico como anulado.
5. Nas despesas já registadas, o autor ou o dono pode alterar quem pagou.

Quem tem a pagar, em euros e no telemóvel, vê também **Copiar valor e abrir MB
WAY**. Quem tem a receber vê **Copiar valor e pedir no MB WAY**. O valor fica
copiado; a pessoa escolhe a quem paga ou a quem pede e cola-o no MB WAY. Um
pedido pode demorar a ser pago: nesse caso, o pagamento regista-se mais tarde
como qualquer outro. O
SpendWise não envia nada ao MB WAY nem sabe se o pagamento foi feito, por isso
pergunta antes de o registar. Na aplicação Android o MB WAY abre diretamente; no
site e em iPhone abre a página do MB WAY na loja, que tem o botão para o abrir,
porque o MB WAY não publica uma ligação para isso.

Os saldos somam todos os períodos. Uma correção ligada à despesa altera as partes
em proporção. As despesas sincronizadas de uma viagem ficam de fora, porque são
acertadas na viagem. Quem sai do orçamento mantém o saldo até ser acertado.

As despesas recorrentes são registadas pelo fundo comum. Depois de registada,
cada uma pode passar a ter quem pagou.

## Permissões e dados pessoais

Todos os membros ativos consultam os saldos. O dono pode registar qualquer
pagamento; um contribuidor só regista aqueles em que participa; um leitor não
regista. As tabelas são privadas e só as funções RPC, que verificam identidade,
MFA e pertença ao orçamento, lhes acedem. A exportação de dados inclui apenas o
saldo, as partes e os pagamentos da própria pessoa, sem identificar as outras.
Ao eliminar a conta, o histórico partilhado mantém-se sem nome.

## Migração

A migração `20261224223000_budget_settlements.sql` só acrescenta tabelas e
funções. A API pode ser publicada antes: sem a migração, a aplicação esconde esta
funcionalidade e o registo de despesas continua igual. Depois de aplicada, a
funcionalidade aparece sem novo deploy.
