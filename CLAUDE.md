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
- Resultados do mata-mata guardam `ta/tb` (duplas do confronto); resultado cujo confronto mudou é ignorado automaticamente.
- Mudou o formato do estado? Incremente `v` e trate em `migrate()` mantendo a chave de storage `futevolei-torneio-v1` compatível.
- Não use `alert/confirm/prompt`; use `confirmBox`/`openModal` (rodam em iframe sandbox quando publicado como artefato).
- Escape de texto do usuário com `esc()` ao montar HTML.
- Ao adicionar regra nova no core, adicione teste em `tests/` (agenda: sem choque de quadra/dupla; classificação: totais e coringas).
