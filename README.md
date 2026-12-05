# Gestor de Torneio de Futevôlei

Sistema web (HTML + CSS + JavaScript puro, sem build e sem dependências) para organizar torneios de futevôlei, pensado para uso no celular.

## O que faz

- **Categorias** independentes (duplas, grupos, regras e mata-mata próprios) dividindo as mesmas quadras.
- **Duplas**: cadastro individual ou em lote (uma por linha, `João / Pedro`).
- **Grupos**: define duplas por grupo, sorteia com tamanhos balanceados e permite trocar duplas manualmente antes dos jogos.
- **Classificação**: vitórias, pontos pró, pontos contra e saldo. Desempate: vitórias › saldo › pontos pró › confronto direto.
- **Critérios de classificação** por categoria:
  - *Por grupo*: N primeiros de cada grupo.
  - *Por grupo + melhores*: N diretos por grupo + melhores colocados seguintes (ex.: melhores 3º) até completar o total.
  - *Ranking geral*: os N melhores de todos os grupos.
  - Entre grupos, a comparação usa aproveitamento (vitórias ÷ jogos); com grupos de tamanhos diferentes, descartam-se os confrontos contra as últimas colocadas dos grupos maiores.
- **Mata-mata**: chave com folgas para os melhores quando o total não é potência de 2, evita confronto de dupla do mesmo grupo na 1ª fase, disputa de 3º lugar opcional, avanço automático.
- **Agenda por quadras**: escolha em quais quadras cada grupo (e o mata-mata) joga. Cada jogo vai para a quadra permitida que o deixa começar mais cedo; a categoria seguinte entra quando a quadra libera. Atrasou? Ajuste o horário de um jogo (ou `+5 min`) e o que depende dele se desloca sozinho.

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

## Estrutura

```
index.html        casca da página
src/core.js       lógica pura (sem DOM): sorteio, classificação, chave, agenda
src/app.js        interface, eventos e persistência
src/styles.css    estilos (claro/escuro automático)
tests/            testes de lógica (Node) e fumaça de UI (Playwright, opcional)
```

## Próximos passos possíveis

- Sincronização entre aparelhos (Supabase, Firebase ou similar) para vários árbitros lançarem placares ao mesmo tempo.
- Placar por sets (hoje é um placar final por jogo).
- Evitar choque quando o mesmo atleta joga em duas categorias.
- Impressão/PDF da tabela de jogos e visão pública só de leitura.
