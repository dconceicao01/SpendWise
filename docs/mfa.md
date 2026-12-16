# Verificação em dois passos

O SpendWise permite ativar TOTP em Perfil → Verificação em dois passos, na web e no mobile. O utilizador lê o QR ou introduz a chave de configuração num autenticador e confirma um código. Em sessões seguintes, o código eleva a sessão Supabase de AAL1 para AAL2. É possível adicionar um autenticador de reserva e remover fatores após confirmação.

## Segurança

A função privada `private.mfa_assurance_satisfied()` consulta apenas os fatores TOTP verificados de `auth.uid()`. Usa `SECURITY DEFINER` e `search_path=pg_catalog` para ler o estado do Auth sem expor a tabela ou os segredos. Contas sem TOTP verificado mantêm acesso normal. Para contas com TOTP, políticas RLS restritivas e as RPC privilegiadas exigem AAL2. A assinatura do JWT é validada pelo Supabase e pela API Spring.

Nunca registar códigos, QR ou chaves de configuração. Recomenda-se um segundo autenticador num dispositivo independente. Os códigos de recuperação ainda não estão disponíveis no SpendWise. A API nativa de códigos do SDK é experimental e a disponibilidade no Auth alojado precisa de ser confirmada antes de a ativar. Se todos os fatores forem perdidos, qualquer reposição exige um processo de suporte com verificação de identidade, aprovação e registo de auditoria. Esse processo operacional deve ser definido antes de disponibilizar MFA a utilizadores reais. Não remover fatores com base apenas num pedido por email.

## Publicação

1. Confirmar no Supabase Auth do ambiente que o enrollment e a verificação TOTP estão disponíveis e ativos. A configuração versionada ativa-os apenas no Supabase local.
2. Aplicar a migração após validar os testes RLS e a compatibilidade das versões em staging.
3. Publicar web e mobile e testar com contas sintéticas a ativação, um novo início de sessão, o autenticador de reserva e a remoção.
4. Confirmar o processo de recuperação e a informação de privacidade antes de produção.

A CI executa pgTAP e um teste de integração TOTP contra Supabase local. O teste cria e elimina uma conta sintética e recusa URLs remotos.


## Notificações de segurança

O Auth local tem notificações de adição e remoção de métodos de verificação ativadas. Os templates PT/EN ficam em `Database/supabase/templates/` e não incluem códigos, segredos ou dados financeiros. Em staging e produção, ativar separadamente as notificações de MFA em **Authentication → Email Templates → Security notifications** e copiar os templates e assuntos para o painel. O SMTP Brevo continua configurado no Supabase, conforme o [runbook](email-auth-brevo.md).

Validar com uma conta sintética que a adição e a remoção enviam cada notificação e que a entrega funciona. A configuração versionada só altera o Auth local. Confirmar também os limites de envio do ambiente alojado.

A CI também verifica a entrega das notificações de adição e remoção no Mailpit local, com uma conta sintética e os templates versionados. O teste não comprova a entrega pelo Brevo no staging. Depois de configurar o Auth alojado, validar separadamente a entrega nesse ambiente.
