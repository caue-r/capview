# ARCHITECTURE — capview

Snapshot do estado atual. Mudança estrutural atualiza este arquivo e o `ADR.md`.
**Atualizado:** 2026-12-03 (vigia de vídeo travado)

## Fluxo

```
placa (UVC)
 ├─ vídeo ─ getUserMedia (modo nativo, sem escala) ─► <video muted> ─► tela
 └─ áudio ─ getUserMedia (filtros de voz off) ─► MediaStreamSource ─► GainNode (0–2.0) ─► saída
```

Vídeo e áudio são streams separados, abertos pelo `deviceId` de cada um. Nenhum frame passa
por JS, canvas ou encoder.

## Módulos (`src/`)

| Módulo | Tipo | Responsabilidade |
|---|---|---|
| `captureMode.ts` | puro | candidatos de modo (1080p60 → maior FPS → maior resolução), constraints de vídeo, texto do modo |
| `volume.ts` | puro | nível 0–200, passo 5, mudo, ganho |
| `sourceRules.ts` | puro | pareamento áudio↔vídeo (`groupId`, depois nome) e constraints de áudio bruto |
| `source.ts` | I/O | listar dispositivos (pede permissão se necessário), abrir streams, mensagens de erro |
| `audio.ts` | I/O | `AudioContext` + `GainNode` |
| `shortcuts.ts` | puro | tecla → ação (`↑`/`↓`/`M`/`F`; ignora modificadores e repetição de M/F) |
| `autoHide.ts` | DOM | `data-idle` em `#app` após 2,5 s sem mover o mouse; fade via CSS; mantém visível com ponteiro na barra ou seletor em foco |
| `toast.ts` | DOM | aviso rápido de 1 s em `#toast` |
| `stall.ts` | puro | regra de vídeo travado: sem frame novo por 2 s (`mozPaintedFrames` no Firefox, `totalVideoFrames` no Chromium; `currentTime` como reserva) |
| `watchdog.ts` | DOM | amostra o `<video>` a cada 500 ms e avisa travamento ou trilha encerrada; ignora aba oculta |
| `browser.ts` | puro | `isChromium(userAgent)` para o aviso de qualidade |
| `prefs.ts` | I/O | `localStorage` com prefixo `capview.`, tolerante a falha |
| `controls.ts` | DOM | barra de controles; expõe `data-gain` e `data-audio` em `#volume-value` |
| `main.ts` | composição | estado da sessão, troca de dispositivos (descarta aberturas obsoletas), recuperação de vídeo travado (reabre o mesmo `deviceId`, nova tentativa a cada 3 s), tela cheia, despacho de atalhos (ignorados com seletor em foco) |

Dependências: `main` → todos; `source` → `captureMode`, `sourceRules`; `controls` → tipos de
`sourceRules`/`volume`. Módulos puros não importam nada de I/O.

## Comportamentos da plataforma observados

- **Chrome no Windows recebe MJPEG** da CM630 mesmo com YUY2 disponível; Firefox recebe o
  formato sem compressão. Página mostra `#browser-hint` no Chromium (dispensável, lembrado).

- Chrome libera o `AudioContext` sem gesto enquanto a página captura câmera/microfone. O
  botão "Clique para ativar o som" fica como rede de segurança (outros navegadores/políticas).
- **Firefox com câmera/placa:** `totalVideoFrames` fica em 0 e `currentTime` avança mesmo com a
  imagem congelada; só `mozPaintedFrames` para. O vigia usa esse contador no Firefox.
- Abrir o vídeo tenta cada modo com `resizeMode: 'none'`; `OverconstrainedError` passa ao
  próximo. Sem nenhum aceito, usa constraints `ideal` (o navegador escolhe o mais próximo).

## Visual

- Tokens de cor, raio e easing em `:root` de `src/style.css` (fonte canônica; sem `DESIGN.md`).
- Paleta monocromática: preto puro no vídeo, `--bone` (#e7e6e5, do favicon) como único destaque.
- Doca flutuante centralizada; seletores de fonte e sinal num `popover` nativo.
- Fonte Instrument Sans via Google Fonts (única requisição externa além do Pages; cai para
  `system-ui` offline). Favicon em `public/favicon.svg`, reusado nas telas de estado.

## Testes

- `tests/unit/` — regras puras (Vitest).
- `tests/e2e/player.spec.ts` — vídeo toca, som sem clique, volume/mudo alteram o ganho real,
  tela cheia.
- `tests/e2e/controls.spec.ts` — auto-ocultar, atalhos, aviso rápido.
- `tests/e2e/stall.spec.ts` — trilha que para de entregar frames é reaberta sozinha.
- `tests/e2e/browserHint.spec.ts` — aviso no Chromium, ausente no Firefox.
- Projetos: `chromium` sempre; `firefox` na CI ou com `PW_FIREFOX=1`. Chromium com mídia falsa e `--autoplay-policy=user-gesture-required`.

## Fitness functions

Ver `ADR.md`. Todas checadas pelo agente na revisão de fase; nenhuma automatizada em CI ainda
(além de "testes antes do deploy").
