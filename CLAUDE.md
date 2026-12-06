# Gestor de Torneio de Futevôlei

Site estático em JS puro (sem build). Interface em **português do Brasil**, mobile-first.

## Comandos
- `npm test` — testes da lógica em Node (rode sempre após mexer em `src/core.js`).
- `npm start` — servidor local; ou abra `index.html` direto.
- `python3 tests/ui_smoke.py` — fumaça da UI (precisa de Playwright; opcional).

## Arquitetura
- `src/core.js`: **lógica pura, sem DOM**. Exporta via `module.exports` (Node) e vira globais no navegador. Contém `newState/migrate`, `drawGroups`, `groupMatches`, `standings`, `crossRank/qualPlan/qualView/qualified`, `createBracket`, `koMatches`, `schedule`, `derive`.
- `src/app.js`: renderização por template strings (`render()` refaz a aba atual), delegação de eventos (`data-act`, `data-change`, `data-tab`, `data-m`) e persistência em `localStorage`.
- Estado (`S`): `cfg` global (quadras, início, intervalo, descanso), `cats[]` (cada categoria tem teams, groups, results, bracket, groupCourts, koCourts, qualMode/target…), `overrides` (horários forçados por jogo, chave `catId/matchId`).

## Convenções importantes
- A agenda e os jogos são **derivados** do estado (`derive(S)`); não guardar horários calculados no estado, só `overrides`.
- A agenda guarda **intervalos ocupados por quadra** (`busy`), não só "quadra livre a partir de": jogos de categorias posteriores entram em buracos deixados por quadras que o mata-mata anterior não usa.
- O mata-mata **previsto** (`provBracket`/`koAll` em `core.js`) já ocupa a agenda desde o sorteio, com o formato dado por `qualPlan` (ids iguais aos da chave real, `prov:true`, `known:false`); assim a categoria seguinte espera o mata-mata terminar e a agenda não muda quando a chave real é gerada (coberto em `tests/schedule.test.js`, caso 8).
- Categoria com `ko:false` ("Terá mata-mata" desmarcado) é só fase de grupos: `provBracket`/`koAll` devolvem vazio (não reserva quadras), a UI esconde critérios/chaveamento. Estados antigos sem o campo contam como `ko:true`.
- W.O. é um resultado `{a:18,b:0,wo:true}` (ou invertido); conta como placar normal na classificação.
- Torneios: cada um é um estado `S` com `id`, `owner` (uid da conta; `''` = só deste aparelho) e `at` (última alteração). Armazenamento: `futevolei-t-<id>` por torneio + índice `futevolei-idx`; o torneio da chave antiga `futevolei-torneio-v1` é migrado na 1ª execução. Cada usuário só vê `owner===''` ou o próprio uid (`visible`). Alterações passam por `commit()`→`save()`→`schedulePush()` (nuvem, com debounce).
- Nuvem: `src/sync.js` (Auth por e-mail/senha + Realtime Database via REST). Grava de uma vez só (PATCH multi-caminho) `/usuarios/<uid>/torneios/<id>`, `/usuarios/<uid>/indice/<id>` e, com link ao vivo, `/torneios/<id>` (com `owner`). O estado vai como **texto JSON** (Firebase não aceita `.`/`/` em chaves). `ver.html`+`src/viewer.js` só leem. Sem `FIREBASE` configurado tudo segue offline. Não guardar senha; só tokens. Regras do banco no README; `tests/fake-firebase.js` as emula.
- Menu lateral (`drawerHTML`/`openDrawer`, `#drawer`): conta (alterar senha, redefinir, sair, excluir conta) e atalhos. `Sync.changePassword`/`deleteAccount` reautenticam com a senha atual (o Firebase exige login recente). Excluir conta apaga `/usuarios/<uid>` e os `/torneios/<id>` do dono e depois o usuário; as cópias locais viram `owner:''`. O botão "Salvar" (`#savebtn` no cabeçalho, ação `saveNow`, também em Ajustes e no menu) aplica o campo em edição, grava e espera a nuvem; `renderSub()` pinta o ponto de estado (`pend` enquanto há envio agendado, `err` se a nuvem falhou).
- Quadras do mata-mata: `C.koCourts` (padrão geral) e, opcionalmente, `C.koRoundCourts[fase]` por fase, onde fase = distância até a final (`'0'` final, `'1'` semi, `'2'` quartas…) ou `'T'` (3º lugar). `koCourtsFor/koCourtsByKey` resolvem a lista efetiva; `koPhases(C)` lista as fases (inclusive previstas). `check()` nos testes só conhece a escolha geral: com ajustes por fase confira as quadras à mão (caso 11).
- Design ("areia e linha de quadra", `src/styles.css`): tokens `--bg` areia, `--card` giz, `--ink` rede, `--accent` azul (só ação/foco), `--sunf`/`--sun` âmbar (só atenção/W.O./campeão), `--ok` verde (só concluído). Fonte **Archivo** variável (Google Fonts, com fallback de sistema): largura condensada (`font-stretch:72–80%`) em horários, placares e títulos; largura normal no texto. Regras: sem caixa-alta em rótulos, sem degradês/sombras decorativas, sem setas nem "·" em textos de interface (use frases ou chips). O cartão de jogo é `.match > .rail (horário + quadra) + .mbody`; os controles de horário/quadra ficam atrás do botão "Horário" (`ui.adj`), e o cartão de quadras do mata-mata recolhe quando a chave existe (`ui.kopen`). Abas mostram selos de andamento (`.bd`). `ver.html?demo` lê o torneio aberto via `futevolei-idx`.
- Ordem manual: `S.pins[gid]={c?,t?}` (quadra e/ou horário fixo; o fixo reserva a quadra antes dos demais e pode ser mais cedo que o automático), além de `S.overrides` (atraso). `conflicts(D)` lista choques de atleta (por nome, entre categorias), quadra e dependência do mata-mata.
- Dupla retirada: `team.out=true` + `autoWO(C)` (core) lança W.O. nos jogos pendentes; `commit()` repete só a parte do mata-mata. `retireTeam` (app) confirma se a chave precisar ser refeita.
- Ao gerar scripts de edição em Node a partir do shell, barras invertidas de regex se perdem: escreva o script em arquivo (ou use String.raw) e verifique as regex depois.
- Placares são sempre editáveis. Toda alteração (digitar, W.O., limpar) passa por `setResult()` em `app.js`: se o jogo é de grupo e o mata-mata já existe, compara `bracketSlots(C)` com a chave atual e, se mudar, pede confirmação e refaz a chave (apagando os resultados do mata-mata); se o vencedor de um jogo do mata-mata muda, os jogos seguintes dependentes são desconsiderados automaticamente.
- Importação de planilha: `src/import.js` (puro, testado no Node) lê `.xlsx` via `DecompressionStream` (sem biblioteca) e `.csv` (detecta `;`/`,`/tab e Windows-1252); `app.js` mostra prévia e só então grava (`applyImport`). Não declare helpers globais com o mesmo nome em `import.js` e `app.js` (escopo compartilhado no navegador).
- `npm test` roda: schedule, qualification, cloud (com Firebase falso), import e manual.
- Resultados do mata-mata guardam `ta/tb` (duplas do confronto); resultado cujo confronto mudou é ignorado automaticamente.
- Mudou o formato do estado? Incremente `v` e trate em `migrate()` mantendo a chave de storage `futevolei-torneio-v1` compatível.
- Não use `alert/confirm/prompt`; use `confirmBox`/`openModal` (rodam em iframe sandbox quando publicado como artefato).
- Escape de texto do usuário com `esc()` ao montar HTML.
- Ao adicionar regra nova no core, adicione teste em `tests/` (agenda: sem choque de quadra/dupla; classificação: totais e coringas).
