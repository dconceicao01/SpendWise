# Dívidas pessoais

O ecrã **Dívidas**, aberto em **Mais > Dívidas pessoais**, regista dinheiro que a pessoa
emprestou ou pediu emprestado. Os valores são virtuais: os pagamentos são feitos
fora do SpendWise.

## Utilização

1. O ecrã mostra a lista de **pessoas** com o saldo de cada uma. Uma pessoa é
   adicionada na lista ou ao registar uma dívida. Não há dois nomes iguais,
   mesmo com maiúsculas diferentes.
2. Cada dívida tem uma direção (**Devem-me** ou **Eu devo**), uma pessoa, valor,
   moeda e data. A nota e a data limite são opcionais.
3. A página de cada pessoa mostra o saldo, as dívidas e os pagamentos. O saldo
   desconta o que as duas pessoas devem uma à outra, por moeda e sem conversão.
   Os totais do ecrã somam estes saldos. O início soma-os ao que falta acertar
   no orçamento partilhado aberto.
4. **Registar pagamento** numa dívida aceita pagamentos parciais, até ao valor em
   falta. **Acertar contas** regista um só pagamento do saldo, que cobre as
   dívidas mais antigas primeiro. Pagar o saldo todo fecha também as dívidas no sentido contrário. Quando os dois
   lados já são iguais, **Dar como acertado** fecha tudo sem pagamento.
   Em euros e no telemóvel, é possível copiar o valor e abrir o MB WAY, para
   pagar o que se deve ou pedir o que devem: o
   saldo todo na página da pessoa, ou o valor escrito ao registar um pagamento.
   O pagamento só fica registado depois de a pessoa confirmar que pagou ou recebeu (ver
   [contas de um orçamento partilhado](shared-balances.md)).
5. Uma dívida paga passa para **Pagas**. Uma dívida por pagar depois da data
   limite aparece em atraso.
6. Uma dívida pode ser corrigida ou eliminada. O valor não pode ficar abaixo do
   que já foi pago.
7. Um pagamento de várias dívidas é removido como um todo. Enquanto existir, as
   dívidas que cobre não podem ser eliminadas nem mudar de pessoa, moeda ou
   direção.
8. Eliminar uma pessoa elimina as suas dívidas e pagamentos.

As dívidas não entram em orçamentos, despesas nem estatísticas. Os saldos das
viagens e dos orçamentos partilhados não aparecem neste ecrã.

## Permissões e dados pessoais

Só a própria pessoa vê e altera a sua lista. As outras pessoas são apenas nomes
escritos por quem regista: não são associadas a uma conta nem avisadas. As tabelas
são privadas e só as funções RPC, que verificam identidade e MFA, lhes acedem. A
lista de pessoas e as dívidas fazem parte da exportação de dados e são eliminadas assim que é pedida
a eliminação da conta. O limite é de 1000 pessoas e 1000 dívidas, com 200
pagamentos em cada dívida.

## Migrações

`20261224234500_personal_debts.sql` cria as dívidas e
`20261228200000_debt_people.sql` agrupa-as por pessoa: junta as dívidas que já
existem pelo nome escrito, sem distinguir maiúsculas, e substitui esse nome pela
ligação à pessoa.

A segunda migração deve ser aplicada antes de publicar a API, que continua a
funcionar entretanto. Se a API for publicada primeiro, as dívidas ficam
escondidas até a migração ser aplicada e o resto da aplicação continua igual.
