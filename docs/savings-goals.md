# Objetivos de poupança

Os objetivos representam reservas virtuais de um orçamento. Não movimentam dinheiro nem alteram as despesas ou as alocações das categorias.

## Funcionamento

- O nome e a percentagem são obrigatórios. O valor-alvo e a data-alvo são opcionais. Sem valor-alvo, o objetivo pode continuar a acumular reservas.
- Uma reserva manual usa o valor ainda disponível no período, depois das reservas existentes. A reserva automática é calculada após o fecho do período, sobre o saldo positivo depois das reservas manuais.
- As percentagens automáticas ativas não podem ultrapassar 100% do valor disponível. Quando existe um alvo, a reserva automática fica limitada ao valor que falta.
- Um objetivo novo só participa em períodos que terminem na data da sua criação ou depois. Alterações à percentagem, ao alvo e ao arquivo entram em vigor após o período atual. O nome e a data-alvo são apresentados de imediato.
- Arquivar preserva as reservas históricas. Restaurar volta a incluir o objetivo nos períodos seguintes. O histórico paginado está nos detalhes do objetivo.

## Operação e migração

A migração preserva reservas existentes. Se uma versão anterior tiver criado reservas automáticas para períodos anteriores à criação do objetivo, essas linhas requerem revisão separada. A migração evita apagá-las silenciosamente. O job diário continua a reconciliar períodos fechados e correções de movimentos no período original.

Validar a migração e os testes pgTAP em staging antes de produção. Verificar os casos de objetivo sem alvo, alteração de percentagem, arquivo/restauro e reservas em períodos anteriores à criação.
