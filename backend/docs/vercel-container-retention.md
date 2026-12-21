# Manutenção do registo de containers na Vercel

O projeto spendwise-api publica imagens no repositório dockerfile do Container Registry. O plano Hobby tem um limite de imagens por repositório. Quando o limite é atingido, o envio da imagem falha com `repository has reached the maximum allowed number of images`.

## Prevenção

- Em Settings > Build and Deployment, manter ativa a opção de ignorar deployments sem alterações ao diretório raiz e às suas dependências. A raiz da API é `backend`. Verificar se alterações em dependências externas também são consideradas.
- Consultar regularmente Images > dockerfile no projeto e acompanhar a utilização. Fazer uma revisão antes de atingir o limite.
- Antes de remover imagens antigas, identificar os deployments que as utilizam. Preservar a imagem de produção, as necessárias para rollback e as de previews ativos. Se não for possível confirmar que uma imagem deixou de ser necessária, não a apagar.
- A remoção de imagens pode impedir a execução ou recuperação de deployments antigos. Registar o que foi removido e validar um novo preview após a limpeza.

A limpeza do registo deve ser revista separadamente da política de retenção de deployments. A opção de ignorar builds reduz o consumo e não elimina imagens existentes. Avaliar uma rotina de inventário e limpeza apenas depois de validar a identificação das referências e as permissões necessárias.

## Referências

- [Limites do Container Registry](https://vercel.com/docs/container-registry/limits-and-pricing)
- [Monorepos na Vercel](https://vercel.com/docs/monorepos)
