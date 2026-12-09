# CryptoBridge

Personal, independent, multi-exchange crypto portfolio connector for ChatGPT. **Early-development repository. Not an investment execution tool.**

## Current state

- Mercado Bitcoin public ticker lookup via its documented `/api/v4/tickers` endpoint.
- Local MCP server over stdio, with deliberately unavailable private account/portfolio/order tools until per-user authorization and secure storage are implemented.
- Domain interfaces for exchange adapters and portfolio analytics operating on explicitly provided data.
- **No trade, transfer, withdraw, cancel or order-submission tool exists.** No real credentials should be supplied. Analysis and execution are separate operating levels; trade execution requires its own future security specification.
- No Supabase dependency. See [architecture decision](docs/ARCHITECTURE.md): the provider is the financial source of truth; optional databases are not required to retrieve data.

## Run locally

Install Node.js 22+, then:

```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev
```

The server uses **stdio**, suitable for local MCP clients. Do not expose it over HTTP or deploy as a shared public service: authentication, consent and multi-tenant isolation have not been implemented. Live prices require external network access. Private tools report `NOT_CONFIGURED` and never return mock balances as if real.

## MCP tools

- `list_exchanges`: available adapter capabilities
- `get_ticker`: public Mercado Bitcoin price data for one `BASE-BRL` pair
- `connection_status`: reports that personal account access is not configured
- `get_balances`, `get_portfolio`, `get_orders`: explicitly blocked pending per-user authenticated integration
- `preview_limit_order`: hypothetical local calculations, **never** sends orders
- `trade_status`: execution permanently disabled in this release

See [SPEC 00](docs/SPEC-00.md), [security policy](docs/SECURITY.md) and [implementation plan](docs/ROADMAP.md).


## Simulação diária no Windows

Somente simulação local BTC/BRL, sem conta ou credenciais. Node.js 22+.

1. Encerre o agente anterior com Ctrl+C e feche a janela do painel. Na pasta do projeto, execute:
   ```powershell
   git checkout develop
   git pull origin develop
   npm install --no-audit --no-fund
   ```
2. Abra `Iniciar-Simulador.cmd` e mantenha sua janela aberta.
3. Abra `Abrir-Painel.cmd` (http://127.0.0.1:4783/). Painel somente leitura, atualizado a cada 3 s; agente com intervalo de 30 s, independente do navegador.
4. As duas carteiras comparativas começam com R$ 1.000 fictícios cada. Aquecimento: 34 observações distintas válidas; primeira execução possível na 35ª, condicionada ao sinal e às travas. Cotações descartadas não avançam a barra; veja a razão e o último ciclo.
5. Para encerrar normalmente, pressione Ctrl+C na janela do agente. Na próxima sessão, use o mesmo atalho. O diário fica em `%USERPROFILE%\\.cryptobridge-paper-v03\\journal.json`. Não apague o diário nem a trava. Trava residual é recuperada somente se o proprietário estiver comprovadamente encerrado; em caso de dúvida, feche as outras janelas do agente e tente novamente, ou reinicie o Windows sem apagar os arquivos. `npm run paper:stop` é parada persistente, não pausa habitual.

### Registro da sessão pública prolongada (09/12/2026)

Execução [48363465644](https://github.com/CMOURASIGA/CryptoBridge-/actions/runs/48363465644), [job 148515998373](https://github.com/CMOURASIGA/CryptoBridge-/actions/runs/48363465644/job/148515998373), SHA `e79517325fe0f19d53543918b889f4c9e3b4c523`. Fonte: ticker público Mercado Bitcoin BTC/BRL; diário descartável independente. Intervalo de 30 s; duração 2.700 s; 90 ciclos, 90 observações aceitas, 0 descartes, sem erro. Primeira compra na 35ª observação, às 14:52:47 de Brasília (17:52:47 UTC).

| Estratégia | Operações fictícias | Primeira compra | Taxa inicial | Spread + deslizamento estimado inicial | Taxas totais |
|---|---:|---:|---:|---:|---:|
| EMA 12/26 | 2 | R$ 99,00 | R$ 0,99 | R$ 0,36 | R$ 1,98 |
| Comprar e manter | 1 | R$ 99,00 | R$ 0,99 | R$ 0,36 | R$ 0,99 |

Premissas: taxa simulada de 1%, bid/ask público, deslizamento de 0,05%, limites do diário (R$ 100 por operação, R$ 200 por dia, incluindo taxas). EMA por observação, não candle diário. O log não contém patrimônio final nem rentabilidade; não inferir retorno ou superioridade de uma estratégia. O workflow temporário foi retirado da develop após a coleta; o commit histórico e a execução permanecem como evidência. Nenhuma nova sessão deve ser disparada automaticamente por esse workflow.

## Processo contínuo offline no Windows (somente cotações fictícias)

Fluxo independente da simulação diária com ticker público descrita acima e da consulta privada somente leitura descrita abaixo. Não acessa a corretora, não usa credenciais e não envia ordens reais. Requer Node.js 22+ e as dependências já instaladas.

Na pasta do projeto, atualize a develop:

```powershell
git checkout develop
git pull --ff-only origin develop
```

Inicie o processo em primeiro plano (mantenha a janela aberta e o computador ativo):

```powershell
node --import tsx scripts/offline-continuous.ts start --fixtures-only
```

Em outro terminal, na mesma pasta, consulte o status ou solicite a pausa:

```powershell
node --import tsx scripts/offline-continuous.ts status --fixtures-only
node --import tsx scripts/offline-continuous.ts stop --fixtures-only
```

O processo utiliza intervalos de 30 segundos e preserva o histórico EMA, os limites e a referência diária no diretório separado `%USERPROFILE%\.cryptobridge-offline-continuous\`, com `offline-intents.json` e `offline-fixture.json`. Não confundir com o diário `.cryptobridge-paper-v03` do simulador de cotações públicas. Não apague arquivos ou travas. Após encerramento abrupto, a recuperação da trava exige que o proprietário anterior esteja comprovadamente encerrado.

- Pausa normal: status `process: "PAUSED"`, `stopped: false`, sem intenção não resolvida; retome com o mesmo comando start.
- Bloqueio: `stopped: true` indica parada persistente (risco ou execução não confirmada); estados `PENDING`, `UNCERTAIN` ou `PARTIAL` exigem conciliação, não reenvio. Se retornar `EXISTING_SESSION_REQUIRES_REVIEW`, mantenha o diário intacto e não tente contornar a trava. `DEAD` ou `UNKNOWN` no status não equivalem a uma pausa normal.

Referência da entrega validada: SHA `27507e357b4109991b650dcc8ab3dc313e448d5b`, [Windows: 13 testes](https://github.com/CMOURASIGA/CryptoBridge-/actions/runs/48410813328) e [CI geral: 65 testes e build](https://github.com/CMOURASIGA/CryptoBridge-/actions/runs/48410813439).

## Consulta privada somente leitura (separada dos simuladores)

O teste manual local de saldo e histórico está descrito em [MB-READ-ONLY.md](docs/MB-READ-ONLY.md), com instruções de permissões e revogação. Não integra os motores de simulação, não habilita negociação nem usa o diário destes. A demonstração `npm run account:demo -- --demo` permanece exclusivamente fictícia; não compartilhe credenciais no chat.

**Modo real permanece bloqueado:** depende de confirmação do Mercado Bitcoin sobre permissões sem saque ou transferência e isolamento efetivo da conta, seguida de aprovação dos limites de risco e autorização expressa de Christian.

## Release policy

Work in `develop`. `main` is not updated without explicit owner authorization. Public distribution and production deployment require security review.
