# Builds móveis

## Android: ARM64

Os builds Android usados pelo SpendWise são limitados a `arm64-v8a`. Esta escolha reduz o tamanho do APK e do pacote Android, mas não instala em dispositivos que só suportem ARM de 32 bits (`armeabi-v7a`) nem em emuladores x86. O aparelho de teste tem de suportar Android ARM64.

Os perfis EAS mantêm esta escolha nos builds normais:

| Perfil              | Artefacto Android                                      | Arquitetura                                 |
| ------------------- | ------------------------------------------------------ | ------------------------------------------- |
| `preview`           | APK para instalação direta                             | ARM64 (`arm64-v8a`)                         |
| `production`        | Android App Bundle para publicação                     | ARM64 (`arm64-v8a`)                         |
| `preview-arm64`     | Alias do perfil `preview`                              | ARM64 (`arm64-v8a`)                         |
| `preview-universal` | APK com as arquiteturas Android padrão do React Native | Compatibilidade mais ampla; artefacto maior |

Comandos:

```sh
cd frontend
eas build --platform android --profile preview
eas build --platform android --profile production
```

Usar `preview-universal` apenas para diagnóstico ou quando for necessário suportar dispositivos Android antigos sem ARM64. A alternativa universal deve continuar disponível para testes de compatibilidade; não é o perfil padrão para distribuir o MVP.

O argumento Gradle `-PreactNativeArchitectures=arm64-v8a` controla os ABIs incluídos. O perfil de produção gera um AAB; a Google Play pode entregar os recursos otimizados por dispositivo, mas o conteúdo nativo do SpendWise continua sem ABI de 32 bits.

## Câmara e fotos

A leitura do código QR das faturas acrescenta módulos nativos (`expo-camera`, `expo-image-picker` e `expo-file-system`). Só funciona em builds Android/iOS criados depois desta alteração; as APK anteriores têm de ser substituídas. No Android é pedida a permissão de câmara.

Dizer uma despesa acrescenta o módulo nativo `expo-speech-recognition` e as permissões de microfone (Android e iOS) e de reconhecimento de voz (iOS). Também precisa de builds novos. No Android depende de um serviço de reconhecimento de voz instalado, normalmente o da Google; um emulador sem serviços Google pode não o ter.

## Widget Android

O widget está em `frontend/modules/spendwise-widget`, um módulo Expo local em Kotlin que o `expo prebuild` inclui sozinho, sem configuração em `app.json`. Só existe em builds Android criados depois desta alteração.

- **Tamanhos:** pequeno (2×2), com o que ainda se pode gastar, e largo (4×2), com mais três categorias, as mais perto do limite.
- **Conteúdo:** a app escreve os textos já prontos (`frontend/src/features/widget/widget-content.ts`) quando mostra o período atual; o código nativo só escolhe o que mostrar. O widget não contacta a API, por isso uma despesa registada por outra pessoa só aparece depois de abrir a app.
- **Mudança de dia:** a app escreve uma linha para cada dia até ao fim do período. Um alarme que não acorda o telemóvel muda a linha à meia-noite, e quando o período acaba o widget pede para abrir a app.
- **Botão +:** abre `spendwise://widget/add`, que `frontend/src/app/+native-intent.ts` transforma num pedido para abrir "Adicionar", sem perder o ecrã onde a app estava.

## Widget iPhone

Mostra o mesmo que o widget Android, com os mesmos textos e cores, nos tamanhos pequeno e médio. Precisa de iOS 17; em versões anteriores a app funciona, sem widget.

- **Onde está:** o widget é uma extensão em SwiftUI, em `frontend/targets/widget`. O plugin `@bacons/apple-targets` junta-a ao projeto Xcode no `expo prebuild`. A parte da app que lhe entrega o conteúdo está em `frontend/modules/spendwise-widget/ios`.
- **Identificadores:** a extensão é `com.dconceicao01.spendwise.widget`, e a app e a extensão partilham o grupo `group.com.dconceicao01.spendwise`. A assinatura tem de incluir os dois identificadores e o grupo; sem o grupo, a app funciona na mesma e o widget pede sempre para abrir a app. Ao instalar com um Apple ID gratuito o grupo pode mudar de nome: `AppGroup.swift`, que existe igual na app e na extensão, lê o nome em uso no perfil de assinatura e, se não houver perfil, usa `group.` seguido do identificador da app.
- **Mudança de dia:** o widget entrega ao iOS uma versão para cada dia, e o iOS troca-a à meia-noite.
- **Botão +:** no tamanho pequeno o iOS não deixa um botão abrir um endereço. O botão corre `AddExpenseIntent` dentro da app, que avisa o JavaScript (`watchWidgetAdd`), e daí segue o mesmo caminho do Android.
- **Sem fundo:** nos ecrãs iniciais com cor ou transparentes e no modo StandBy, o iOS retira o fundo e o widget passa a texto claro.

## Links de convite

No Android, os links `https://spendwise-web-staging.vercel.app/invitations/accept` e `/trips/accept` abrem a aplicação quando está instalada; sem ela, abrem o site. Os restantes endereços abrem sempre o site. Quem não tiver sessão iniciada volta ao convite depois de entrar. O convite fica apenas em memória: se a aplicação for fechada entretanto, é preciso abrir o link outra vez.

O botão **Mostrar código QR**, nos convites de orçamentos e de viagens, mostra esse mesmo link para ser lido com a câmara do telemóvel. O código é desenhado no dispositivo, sem enviar o convite a nenhum serviço, e só aparece quando é pedido, porque uma fotografia do código equivale ao link. O link em si não aparece no ecrã: usa-se **Partilhar** na aplicação ou **Copiar link** no site, e só é mostrado se essa ação falhar.

Isto depende de duas partes que têm de coincidir:

- o `intentFilters` com `autoVerify` em `frontend/app.json`, que só entra num build nativo novo;
- `frontend/public/.well-known/assetlinks.json`, com a impressão digital SHA-256 do certificado que assinou a APK. É um valor público; a chave e a palavra-passe nunca entram no repositório.

O ficheiro contém o certificado de teste usado nas APK de staging criadas fora do EAS. Uma APK assinada com outra chave, como a do EAS, continua a abrir os convites no site até a sua impressão digital ser acrescentada à lista `sha256_cert_fingerprints` (`eas credentials`, ou Google Play Console → Integridade da app para a chave da Play). Em produção, usar o domínio próprio no `intentFilters` e publicar nesse domínio apenas os certificados de produção.

O Android verifica o domínio ao instalar a APK, por isso o ficheiro tem de estar publicado antes. Para confirmar num dispositivo ligado por USB:

```sh
adb shell pm get-app-links com.dconceicao01.spendwise
```

O domínio deve aparecer como `verified`. Se não aparecer, `adb shell pm verify-app-links --re-verify com.dconceicao01.spendwise` repete a verificação.

No iOS os convites abrem o site. Para abrirem a aplicação falta uma conta Apple Developer: o Team ID entra em `associatedDomains` e no ficheiro `apple-app-site-association`.

## iOS

O identificador é `com.dconceicao01.spendwise` e a versão mínima é a predefinida do Expo (iOS 16.4).

O workflow `.github/workflows/ios-build.yml` compila a app num Mac do GitHub, sem assinatura e sem segredos, quando um pull request muda a configuração nativa. Abre-a num iPhone simulado, guarda uma imagem do ecrã e guarda também um `.ipa` por assinar, ligado a staging. Esse `.ipa` prova que a app compila para iPhone, mas não se instala sem ser assinado.

Sem conta paga, esse `.ipa` pode ser assinado com um Apple ID gratuito no Sideloadly (Windows ou Mac). A app deixa de abrir ao fim de 7 dias e tem de ser instalada outra vez.

Para outra pessoa instalar a app sem um computador é preciso uma conta paga do Apple Developer Program. O caminho recomendado é o TestFlight, com o perfil `testflight`, que usa staging:

```sh
cd frontend
eas build --platform ios --profile testflight --auto-submit
```

O perfil `preview` também serve iPhones, mas só os que forem registados antes do build (`eas device:create`).

## Staging web e CORS

O endereço de staging para testes manuais é `https://spendwise-web-staging.vercel.app`. A API permite pedidos desse domínio exato. Aliases de Preview associados a branches, como `spendwise-web-git-develop-…vercel.app`, podem servir os ficheiros da aplicação e ainda assim falhar ao pedir dados à API, porque não estão na allowlist CORS. Usar o domínio canónico; se o domínio mudar, atualizar `SPENDWISE_CORS_ALLOWED_ORIGINS` para a origem HTTPS exata e redeployar a API. Nunca usar uma origem wildcard.
