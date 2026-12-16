# Preparação de produção

A produção ainda não está provisionada. A promoção exige uma decisão de hosting e aprovação humana. Este guia reúne a evidência necessária para uma decisão de lançamento.

## Evidência por release

- Identificar commit, artefactos web/API e versão das migrações. Confirmar CI, revisão independente e aceitação em staging.
- Registar os resultados do smoke check e dos fluxos autenticados com contas sintéticas. Confirmar isolamento de Auth, RLS e CORS.
- Confirmar backup cifrado recente, retenção de sete dias e exercício de restauro de dados e Auth em destino isolado. Registar duração e integridade. As metas são RPO até 24 horas e RTO até 8 horas.
- Rever a compatibilidade das migrações. Preparar a sequência de publicação e identificar o artefacto anterior compatível para rollback. Se o esquema não permitir rollback da aplicação, definir recuperação progressiva.
- Confirmar monitorização, responsáveis de escalação e exercício de incidentes. Ver [resposta a incidentes](incident-response.md).
- Registar aprovação de segurança, privacidade, operação e produto. Guardar evidência em local com acesso restrito.

## Infraestrutura e privacidade

- Selecionar e aprovar hosting de web/API, região, custos, limites e contratos. Separar produção de staging, com projetos Supabase, chaves, URLs e segredos próprios.
- Configurar aprovação no ambiente protegido de produção e acesso mínimo aos segredos. Validar cabeçalhos, callbacks, SMTP, TLS e políticas de acesso.
- Rever com o responsável pelo tratamento as finalidades e bases legais, avisos, retenção, direitos, subprocessadores, transferências e contratos. Registar a avaliação de necessidade de AIPD e DPO.
- Confirmar exportação, retificação e apagamento em ambiente isolado, incluindo o tratamento de cópias e histórico partilhado.

## Sequência proposta

1. Confirmar os critérios acima e obter aprovação da pessoa responsável.
2. Aplicar migrações compatíveis após backup verificado.
3. Publicar os artefactos aprovados, executar smoke checks e observar erros.
4. Se houver falha, interromper a promoção e reverter para artefactos compatíveis. Avaliar dados e migrações antes de qualquer recuperação.

Os passos de publicação específicos dependem do fornecedor aprovado. Não ativar faturação nem aceitar dados reais antes da revisão operacional e jurídica.
