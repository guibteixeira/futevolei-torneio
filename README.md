# Gestor de Torneio de Futevôlei

Sistema web (HTML + CSS + JavaScript puro, sem build e sem dependências) para organizar torneios de futevôlei, pensado para uso no celular.

## O que faz

- **Categorias** independentes (cada uma pode ter ou não mata-mata: em *Editar categoria*, desmarque “Terá mata-mata” para categorias só de grupos) (duplas, grupos, regras e mata-mata próprios) dividindo as mesmas quadras.
- **Duplas**: cadastro individual, em lote (uma por linha, `João / Pedro`) ou **importação de planilha** `.xlsx`/`.csv` (colunas `Categoria` opcional + `Jogador 1`/`Jogador 2`, ou `Dupla`; cria categorias novas, ignora repetidas e mostra uma prévia antes de confirmar). Há um modelo CSV para baixar na própria tela.
- **Grupos**: define duplas por grupo, sorteia com tamanhos balanceados e permite trocar duplas manualmente antes dos jogos.
- **Classificação**: vitórias, pontos pró, pontos contra e saldo. Desempate: vitórias › saldo › confronto direto › pontos pró.
- **Critérios de classificação** por categoria:
  - *Por grupo*: N primeiros de cada grupo.
  - *Por grupo + melhores*: N diretos por grupo + melhores colocados seguintes (ex.: melhores 3º) até completar o total.
  - *Ranking geral*: os N melhores de todos os grupos.
  - Entre grupos, a comparação usa aproveitamento (vitórias ÷ jogos); com grupos de tamanhos diferentes, descartam-se os confrontos contra as últimas colocadas dos grupos maiores.
- **Mata-mata**: chave com folgas para os melhores quando o total não é potência de 2, evita confronto de dupla do mesmo grupo na 1ª fase, disputa de 3º lugar opcional, avanço automático. Na aba Mata-mata você escolhe **quantas e quais quadras** o mata-mata usa (e vê o horário previsto de início e fim): mais quadras antecipam os jogos, e as que ficam de fora liberam espaço para outras categorias. Dá para ajustar também **por fase** (ex.: quartas em 4 quadras, semifinal em 2, final em 1 e 3º lugar em outra): cada fase segue o padrão até você mexer nela. Vale já antes de a chave ser gerada.
- **Correção de placares**: qualquer placar pode ser corrigido a qualquer momento (alterando os números, usando **W.O.** ou **limpar**). Se a correção mudar quem se classifica ou o cruzamento do mata-mata, o sistema avisa e refaz a chave; no mata-mata, jogos seguintes que dependiam de um vencedor alterado são desconsiderados.
- **Ordem manual dos jogos**: altere o horário (mais tarde *ou mais cedo*), a quadra, ou **troque dois jogos de lugar**. Um aviso lista conflitos (mesmo atleta em dois jogos ao mesmo tempo — também entre categorias —, mesma quadra ou fase do mata-mata fora de ordem).
- **Retirar dupla** (desistência/lesão): os jogos que faltam viram W.O. (18×0) automaticamente, inclusive nas fases seguintes do mata-mata; o jogo já disputado vale.
- **Agenda por quadras**: escolha em quais quadras cada grupo (e o mata-mata) joga. Cada jogo vai para a quadra permitida que o deixa começar mais cedo; a categoria seguinte entra quando a quadra libera. O mata-mata já é reservado na agenda desde o sorteio (ex.: 8 classificados = 4 quartas + 2 semis + final + 3º lugar, marcados como “previsto”), então a categoria seguinte só ocupa as quadras que realmente sobram. Atrasou? Ajuste o horário de um jogo (ou `+5 min`) e o que depende dele se desloca sozinho.

## Rodar localmente

Abra `index.html` no navegador, ou:

```bash
npm start      # serve a pasta em http://localhost:3000
npm test       # testes da lógica (Node 18+)
```

## Publicar para acessar de qualquer lugar

É um site estático. Qualquer uma das opções serve:

1. **GitHub Pages** (já configurado): suba o projeto para um repositório no GitHub com branch `main`, vá em *Settings → Pages → Source: GitHub Actions*. O workflow `.github/workflows/pages.yml` roda os testes e publica a cada push.
2. **Netlify Drop**: arraste a pasta (ou `index.html` + `src/`) em app.netlify.com/drop.
3. **Vercel / Cloudflare Pages**: importe o repositório, sem comando de build, diretório de saída `.`.

> **Dados**: ficam no `localStorage` do navegador de cada aparelho (chave `futevolei-torneio-v1`). Abrir o site em outro celular começa um torneio vazio. Para levar o torneio, use **Ajustes → Gerar backup** e depois **Restaurar** no outro aparelho. Para sincronizar em tempo real entre aparelhos seria preciso um backend (ver "Próximos passos").

## Conta, vários torneios e nuvem

Sem configurar nada, o sistema funciona **offline** e guarda tudo neste aparelho — já com **vários torneios** (botão **Torneios** no topo: abrir, criar, duplicar e excluir). Para não perder dados e acessar de qualquer aparelho, ative a nuvem:

- **Conta própria**: cadastro (e-mail e senha), **login com o Google**, **confirmação de e-mail**, “esqueci a senha” e troca de senha dentro do app. O cadastro envia um e-mail com um link de confirmação; **enquanto o e-mail não for confirmado, os torneios ficam só neste aparelho** (as regras do banco só aceitam gravações de e-mail confirmado). Contas do Google já vêm confirmadas. Cada usuário vê e cria apenas os **seus** torneios, salvos na nuvem **a cada alteração**.
- **Menu lateral** (botão ☰ no topo): e-mail da conta, **alterar senha** (pede a senha atual), e-mail de redefinição, **sair da conta**, meus torneios, atalhos de salvar e cópia de segurança e **excluir minha conta** (apaga a conta e tudo o que está na nuvem, inclusive os links dos atletas; as cópias deste aparelho continuam, sem conta).
- **Salvar alterações**: o botão **Salvar** fica fixo no cabeçalho, em **todas as abas** (Duplas, Grupos, Jogos, Mata-mata, Ajustes…). Ele grava na hora, neste aparelho e na nuvem, aplica o campo que ainda está sendo editado e avisa o resultado. Um ponto âmbar indica que a nuvem ainda está recebendo a alteração e um ponto vermelho que ela não conseguiu sincronizar; passando o mouse (ou tocando e segurando) aparece a hora da última gravação. Fora isso, tudo é salvo sozinho a cada mudança.
- **Torneios deste aparelho** (sem conta) podem ser enviados à nuvem depois, com “Salvar na nuvem”. Ao entrar em outro aparelho, os torneios da conta aparecem como “só na nuvem” e podem ser baixados. Se outro aparelho editou o torneio depois, o app avisa e pergunta qual versão usar.
- **Link ao vivo para os atletas** (somente leitura): em **Ajustes → Link ao vivo**. A página `ver.html?t=<código>` mostra jogos (com horário e quadra), grupos e mata-mata e se atualiza sozinha. O código é aleatório e a lista de torneios não é pública.
- **Compartilhar o link**: no mesmo cartão há o **QR code** do link, **Copiar link**, **Enviar no WhatsApp** (já com a mensagem pronta), **Compartilhar** (menu nativo do celular, quando existe) e **Imprimir cartaz com QR** (uma folha com o nome do torneio e o QR, para colar no ginásio). Quem abre o link **não precisa de conta nem de login**.
- **Cópia em arquivo**: Ajustes → Cópia de segurança → *Baixar arquivo (.json)* / *Restaurar de arquivo*.

Funciona com o **Firebase** (plano gratuito basta). Configuração única, feita por quem instala o sistema:

1. Em [console.firebase.google.com](https://console.firebase.google.com) crie um projeto (pode desativar o Analytics).
2. **Build → Realtime Database → Criar banco de dados** (modo bloqueado). Copie a URL do banco (`https://…firebasedatabase.app` ou `…firebaseio.com`).
3. **Build → Authentication → Começar → Método de login → E-mail/senha → Ativar**. Não precisa criar usuários: o cadastro é feito pelo próprio app. Para o **login com o Google**, ative também **Google** (escolha o e-mail de suporte do projeto) e, em **Configurações → Domínios autorizados**, adicione o endereço onde o site fica publicado (ex.: `seu-usuario.github.io`; `localhost` já vem autorizado). Em **Modelos**, vale trocar o idioma dos e-mails de confirmação e de redefinição de senha para Português (Brasil).
4. **Realtime Database → Regras**, cole e **Publicar**. Cada pessoa só lê/escreve a própria área; o link público é leitura para todos e escrita só do dono:

```json
{
  "rules": {
    ".read": false,
    ".write": false,
    "usuarios": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.token.email_verified === true && auth.uid === $uid",
        ".validate": "newData.hasChildren(['torneios','indice']) || !newData.exists() || newData.hasChild('torneios') || newData.hasChild('indice')",
        "torneios": {
          "$id": {
            ".validate": "$id.matches(/^[a-z0-9]{6,40}$/) && newData.hasChildren(['at','name','data']) && newData.child('at').isNumber() && newData.child('name').isString() && newData.child('name').val().length <= 120 && newData.child('data').isString() && newData.child('data').val().length < 1000000",
            "$other": {
              ".validate": false
            },
            "at": {
              ".validate": true
            },
            "name": {
              ".validate": true
            },
            "data": {
              ".validate": true
            }
          }
        },
        "indice": {
          "$id": {
            ".validate": "$id.matches(/^[a-z0-9]{6,40}$/) && newData.hasChildren(['at','name']) && newData.child('at').isNumber() && newData.child('name').isString() && newData.child('name').val().length <= 120",
            "$other": {
              ".validate": false
            },
            "at": {
              ".validate": true
            },
            "name": {
              ".validate": true
            }
          }
        },
        "$other": {
          ".validate": false
        }
      }
    },
    "torneios": {
      "$id": {
        ".read": true,
        ".write": "auth != null && auth.token.email_verified === true && ((newData.exists() && newData.child('owner').val() === auth.uid && (!data.exists() || data.child('owner').val() === auth.uid)) || (!newData.exists() && (!data.exists() || data.child('owner').val() === auth.uid)))",
        ".validate": "$id.matches(/^[a-z0-9]{6,40}$/) && newData.hasChildren(['owner','at','name','data']) && newData.child('at').isNumber() && newData.child('name').isString() && newData.child('name').val().length <= 120 && newData.child('data').isString() && newData.child('data').val().length < 1000000",
        "$other": {
          ".validate": false
        },
        "owner": {
          ".validate": true
        },
        "at": {
          ".validate": true
        },
        "name": {
          ".validate": true
        },
        "data": {
          ".validate": true
        }
      }
    }
  }
}
```
```

5. **Configurações do projeto (engrenagem) → Geral → Seus apps → `</>` Web**: registre um app e copie a `apiKey`. Preencha `src/config.js` com `apiKey` e `databaseURL`. (São identificadores públicos, não segredos.)
6. Publique o site (GitHub Pages abaixo). No app: **Torneios → Criar conta**.

Notas: as regras exigem `auth.token.email_verified === true` em toda gravação, então uma conta só grava na nuvem depois de confirmar o e-mail (o app mostra o aviso e o botão “Já confirmei”); a senha não fica salva (só o token da sessão); qualquer pessoa com o endereço do site pode criar uma conta (para restringir, desative novos cadastros em *Authentication → Configurações → Ações do usuário*); ao **Pausar** o link ele continua mostrando a última versão publicada; excluir um torneio apaga também a cópia na nuvem e o link; `ver.html?demo` mostra a pré-visualização do torneio aberto no próprio navegador, sem Firebase. Para testar sem conta real há um Firebase falso em `tests/fake-firebase.js`.

## Visual

Identidade “areia e linha de quadra”: fundo de areia, superfícies cor de giz, um azul de ação, âmbar para atenção e verde para o que está concluído, com modo escuro automático. O jogo é mostrado como um **placar**: horário grande e quadra à esquerda, duplas e pontos à direita. As abas mostram **selos de andamento** (duplas cadastradas, jogos pendentes, passos concluídos). A fonte (Archivo) vem do Google Fonts; sem internet o sistema usa a fonte do aparelho e continua funcionando.

## Estrutura

```
index.html        casca da página (organizador)
ver.html          página pública somente leitura (atletas)
src/core.js       lógica pura (sem DOM): sorteio, classificação, chave, agenda
src/app.js        interface, eventos e persistência
src/sync.js       conta (cadastro/login) e nuvem (Firebase, via REST)
src/viewer.js     renderização da página pública
src/import.js     leitura de planilhas (.xlsx sem biblioteca, .csv) e conversão em duplas
src/config.js     chaves públicas do Firebase (vazio = só neste aparelho)
src/styles.css    estilos (claro/escuro automático)
tests/            testes de lógica (Node) e fumaça de UI (Playwright, opcional)
```

## Próximos passos possíveis

- Sincronização entre aparelhos (Supabase, Firebase ou similar) para vários árbitros lançarem placares ao mesmo tempo.
- Placar por sets (hoje é um placar final por jogo).
- Evitar choque quando o mesmo atleta joga em duas categorias.
- Impressão/PDF da tabela de jogos e visão pública só de leitura.


## Segurança

- Todo estado que entra no sistema (aparelho, backup, nuvem, link público) passa por `sanitizeState` em `src/core.js` (lista de campos permitidos, ids `[A-Za-z0-9_.-]`, números limitados, horários `HH:MM`, textos sem caracteres de controle e com tamanho máximo). Testado em `tests/security.test.js`.
- CSP nas duas páginas (`<meta http-equiv>`), SRI no SDK do Firebase, script anti-iframe (`src/guard.js`), sem `on*` inline.
- Chave de API do Firebase restrita por site (Google Cloud → Credenciais) a `guibteixeira.github.io`, `*.firebaseapp.com`, `*.web.app` e `localhost:3000`. Troque pelos seus endereços.
- Senha com no mínimo 10 caracteres (Authentication → Configurações → Política de senha). Ative verificação em duas etapas nas contas do GitHub e do Google.
- Importação limitada: 8 MB, 5000 linhas, 30 MB descompactados.
