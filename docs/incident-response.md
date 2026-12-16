# Resposta a incidentes

## Preparação

Manter responsáveis e contactos de operação, privacidade e fornecedores num local restrito. Confirmar quem recebe as falhas dos workflows e quem assume a decisão de comunicar um incidente. Registar o exercício e a data da última revisão.

## Procedimento

1. Registar a hora de deteção e de conhecimento, o serviço afetado e o identificador do incidente. Guardar evidência mínima em local restrito.
2. Conter o incidente com a medida reversível adequada. Suspender uma promoção ou acesso comprometido, preservar os registos e informar o responsável de operação.
3. Avaliar categorias de dados, pessoas afetadas, consequências e medidas tomadas. Não colocar tokens, conteúdo de orçamentos ou dados pessoais no ticket público.
4. Escalar ao responsável pelo tratamento e à pessoa responsável pela privacidade. Avaliar a obrigação de notificar a autoridade competente e os titulares. Quando aplicável, a notificação à autoridade deve ocorrer sem demora injustificada e, quando viável, até 72 horas após conhecimento. Registar também a decisão de não notificar.
5. Recuperar segundo o [runbook de recuperação](disaster-recovery.md). Se houver restauro, reaplicar pedidos de apagamento posteriores à cópia antes de reabrir o serviço.
6. Verificar saúde, autorização e integridade, documentar a cronologia e atribuir ações de melhoria com responsáveis.

## Registo restrito

Guardar identificador, horários, responsável, descrição mínima, impacto, decisão de comunicação e respetiva fundamentação, medidas e data de encerramento. Definir retenção e acesso com o responsável pelo tratamento.

Realizar um exercício de mesa antes do lançamento e após alterações relevantes. Confirmar os prazos e contactos durante o exercício.

Referência [EDPB, Orientações 9/2022](https://www.edpb.europa.eu/documents/guidelines/guidelines-92022-on-personal-data-breach-notification-under-gdpr_en).
