# Proposta de MFA para utilizadores

A implementação de MFA foi adiada. A política e a recuperação de conta precisam de aprovação antes de alterar o acesso dos utilizadores.

## Recomendação

Disponibilizar TOTP opcional através de uma aplicação autenticadora. Depois de confirmar um fator, exigir uma sessão `aal2` para aceder aos dados protegidos. Contas sem fator confirmado continuam com o login atual. Avaliar separadamente a política obrigatória para operadores administrativos.

## Fluxo proposto

1. No perfil, iniciar a inscrição através do Supabase Auth e apresentar QR e chave manual apenas durante a configuração.
2. Verificar o código TOTP antes de considerar o fator ativo. Nunca registar o segredo, o QR ou o código.
3. Após o login, consultar o nível de garantia e pedir o código quando for necessário elevar a sessão.
4. Permitir gerir fatores com reautenticação adequada. Definir e testar a recuperação quando a pessoa perder o autenticador antes de disponibilizar a funcionalidade.
5. Aplicar a política na API e nas políticas RLS, incluindo acessos diretos à Data API. Cobrir contas com e sem fator, sessões antigas, códigos inválidos e remoção de fatores.

## Decisão pendente

Aprovar o MFA opcional por TOTP e o procedimento de recuperação. Recomenda-se permitir um segundo fator de reserva e definir um processo de suporte com verificação de identidade para perda de todos os fatores. A equipa deve validar se esse processo é suportado pelo fornecedor e se evita acesso indevido.

Referência [Supabase MFA](https://supabase.com/docs/guides/auth/auth-mfa).
