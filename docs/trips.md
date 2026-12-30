# Viagens

As viagens são grupos independentes dos orçamentos. Os valores são virtuais e
os acertos registam pagamentos feitos fora do SpendWise.

## Utilização

A aplicação tem dois modos, **Orçamento** (verde) e **Viagens** (azul), num
seletor no topo dos ecrãs principais. Abre no modo usado da última vez neste
dispositivo e, em Viagens, na última viagem aberta. O seletor não aparece nos
formulários, para não se perder o que foi escrito. O formulário de despesa diz
sempre a que orçamento ou viagem ela vai ser adicionada.

1. No topo, muda para **Viagens** e cria um grupo com nome e moeda.
2. O dono cria um link de uso único, válido durante sete dias, e partilha-o
   com cada participante. O destinatário inicia sessão e abre o link.
3. Regista a despesa, a pessoa que pagou e as quotas. A soma das quotas deve
   corresponder ao valor total. **Dividir em partes iguais** preenche as quotas
   de todos os participantes ativos e acompanha o valor até alguém alterar uma
   quota. Se sobrar um cêntimo, fica primeiro para quem pagou. O autor e o dono podem corrigir a despesa.
4. Consulta os saldos, regista acertos e consulta as estatísticas: a tua parte
   ou o grupo, média por dia, dia a dia, categorias, maiores despesas, parte de
   cada pessoa e comparação com outras viagens na mesma moeda.
   Nos saldos, quem tem a pagar ou a receber pode copiar o valor e abrir o MB WAY (ver
   [contas de um orçamento partilhado](shared-balances.md)).
5. Cada participante pode ligar um orçamento pessoal, ou pode ser ligado um
   orçamento partilhado. A moeda tem de coincidir. É necessário selecionar uma
   categoria e um tipo de despesa existente. O pessoal recebe a quota do
   participante e o partilhado recebe o total uma única vez.

As datas da viagem são opcionais e qualquer participante pode alterá-las nas
estatísticas. Com elas, o que foi pago antes ou depois fica fora da média por
dia. Sem elas, conta-se da primeira à última despesa. Numa viagem a decorrer, a
média conta só os dias até hoje.

A ligação autoriza a sincronização automática das despesas. Se não existir
um período correspondente à data, o registo fica pendente e pode ser tentado
novamente na ligação. Desligar impede novas sincronizações e preserva o
histórico já registado. Correções de valores criam ajustes no período original
sem duplicar a despesa. A data de uma despesa já sincronizada não pode ser
alterada.

## Apagar, arquivar e sair

- **Apagar viagem**: só o dono, e só quando mais ninguém, incluindo quem já saiu,
  tem despesas, quotas acima de zero ou acertos nela. É definitivo.
- **Arquivar viagem**: o dono arquiva-a para todos e pode restaurá-la. Arquivada,
  não aceita despesas, convites, datas nem sincronizações, mas ainda permite
  acertar contas, sair e transferir.
- **Sair da viagem**: qualquer membro com o saldo a zero. O dono transfere-a
  primeiro. Depois disso, as despesas que incluem quem saiu não podem ser
  alteradas nem apagadas, para não mudar contas que essa pessoa já não vê.
- **Apagar despesa**: o autor ou o dono.

O que já foi copiado para um orçamento fica lá, tanto ao apagar a viagem como ao
apagar uma despesa. Sem a migração `20261230160000`, a aplicação esconde estas
opções.

## Segurança e operação

Quem ainda não guardou as definições da conta não tem linha em `profiles`. Se a
migração `20261224103900` ainda não estiver aplicada, a API cria essa linha com
o JWT do próprio utilizador, o nome do token e as mesmas regras RLS. A
primeira operação de viagens cria-a a partir do nome já fornecido ao Auth, com
a moeda predefinida e sem telefone, só depois de validar a identidade, a
garantia MFA e a ausência de um pedido de eliminação. Um perfil existente nunca
é alterado. Sem nome no Auth, a operação continua a ser recusada; o ecrã
inicial da aplicação pede o nome em falta.

As tabelas de viagens são privadas. A RPC valida a identidade, a garantia MFA
e a pertença ao grupo. Apenas o dono gere convites e membros. Os convites
guardam o hash do token, têm limite de dez por viagem e hora e são consumidos
atomicamente. A ligação a um orçamento exige permissões de escrita nesse
orçamento. Os dados privados do orçamento não são apresentados aos restantes
membros da viagem. A comparação entre viagens mostra a cada pessoa apenas a
sua própria parte e as viagens a que pertence.

Antes do deploy, aplica a migração Supabase e configura
`SPENDWISE_INVITATION_BASE_URL` com o endereço HTTPS público da aplicação,
por exemplo `https://app.example/invitations/accept`. A API deriva desse
endereço a rota `/trips/accept`. A eliminação da conta do único dono de uma
viagem com outros membros exige primeiro a transferência da propriedade.
Os testes pgTAP verificam acesso, convites, quotas e correções sem duplicação.
