# Dívidas pessoais

O ecrã **Dívidas**, aberto a partir do início, regista dinheiro que a pessoa
emprestou ou pediu emprestado. Os valores são virtuais: os pagamentos são feitos
fora do SpendWise.

## Utilização

1. Cada dívida tem uma direção (**Devem-me** ou **Eu devo**), o nome da outra
   pessoa, valor, moeda e data. A nota e a data limite são opcionais.
2. **Registar pagamento** aceita pagamentos parciais, até ao valor em falta. Um
   pagamento pode ser removido.
3. Uma dívida paga passa para **Pagas**. Uma dívida por pagar depois da data
   limite aparece em atraso.
4. Os totais são apresentados por moeda e não são convertidos.
5. Uma dívida pode ser corrigida ou eliminada. O valor não pode ficar abaixo do
   que já foi pago.

As dívidas não entram em orçamentos, despesas nem estatísticas. Os saldos das
viagens e dos orçamentos partilhados não aparecem neste ecrã.

## Permissões e dados pessoais

Só a própria pessoa vê e altera as suas dívidas. A outra pessoa é apenas um nome
escrito por quem regista: não é associada a uma conta nem avisada. As tabelas são
privadas e só as funções RPC, que verificam identidade e MFA, lhes acedem. As
dívidas fazem parte da exportação de dados e são eliminadas assim que é pedida a
eliminação da conta. Cada pessoa pode ter até 1000 dívidas, com 200 pagamentos
em cada uma.

## Migração

A migração `20261224234500_personal_debts.sql` só acrescenta tabelas, funções e
um trigger para a eliminação da conta. A API pode ser publicada antes: sem a
migração, o início esconde as dívidas e o resto da aplicação continua igual.
Depois de aplicada, o ecrã aparece sem novo deploy.
