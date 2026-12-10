# DESIGN SYSTEM ZHEUS // PORTAL INSANUS EDUCACIONAL
Mundo Visual: `noturno-neutro` (Cinema escuro de precisão, calibrado para a identidade Insanus)

## 1. Curva de Luz e Superfícies (Nunca Preto Chapado Morto)
- Fundo de Palco (Canvas): `#050507` com vinheta/atmosfera sutil (nunca cor chapada sem profundidade).
- Superfície Nível 1 (Cards, Painéis, Sidebar): `#0C0D10` com borda hairline `1px solid rgba(255, 255, 255, 0.08)`.
- Superfície Nível 2 (Elevado, Modais, Dropdowns): `#12141A` com borda `1px solid rgba(255, 255, 255, 0.12)` e `backdrop-filter: blur(16px)`.
- Superfície Nível 3 (Hover / Item Ativo): `#181B22` com borda `1px solid rgba(255, 255, 255, 0.16)`.
- Texto Primário: `#F4F4F5` (alto contraste legível).
- Texto Secundário: `#A1A1AA`.
- Metadados / Rótulos Técnicos: `#71717A`.

## 2. Regra de Contenção de Cor (Acento Raro — Zheus R28 & R63)
- 90%+ da interface deve permanecer em neutros escuros calibrados.
- A cor de acento aparece APENAS no CTA principal ou estado ativo real (nunca em vários blocos competindo):
  - **Vermelho Insanus (Ação Principal / Marca):** `#DC2626` (hover `#EF4444`, brilho interno sutil).
  - **Esmeralda Nexus (IA / Assistente / Sucesso / Concluído):** `#10B981` (hover `#059669`).
  - **Âmbar Tático (Alertas / Rascunho / Atenção):** `#F59E0B`.
- Proibido usar azul/roxo neon genérico de IA (Regra R63 e R71).

## 3. Anatomia dos Botões de Estúdio (Táteis, Nítidos, Sem Poluição)
Todo botão da plataforma deve pertencer a uma das 5 hierarquias oficiais:
- **Primário Insanus (`.z-btn-primary`):** Gradiente vertical sutil (`#E11D48` / `#DC2626` -> `#B91C1C`), borda superior interna iluminada (`inset 0 1px 0 rgba(255,255,255,0.22)`), sombra contida, `border-radius: 10px`, altura `38px–42px`, transição física de micro-elevação (`translateY(-1px)` no hover e `scale(0.98)` no clique).
- **Branco Alto Contraste (`.z-btn-hero` — ex: "Iniciar Curso"):** Fundo `#FAFAFA`, texto `#09090B`, `font-weight: 700`, brilho sutil no hover `#FFFFFF` + elevação limpa.
- **Secundário Tático (`.z-btn-secondary`):** Fundo `#12141A`, borda `1px solid rgba(255,255,255,0.12)`, texto `#E4E4E7`, hover `#1A1D26` com borda `rgba(255,255,255,0.22)`.
- **Fantasma / Toolbar (`.z-btn-ghost`):** Fundo transparente, texto `#A1A1AA`, hover `rgba(255,255,255,0.06)` + texto `#FFFFFF`.
- **Launcher Nexus (`.z-btn-nexus`):** Acabamento de vidro escuro com borda luminosa sutil (`rgba(220,38,38,0.45)` ou `rgba(16,185,129,0.45)`), ícone limpo + seta de expansão, sem animações infantis ou brilho exagerado.

## 4. Tipografia e Medidas de Produto (Zheus R47, R50 & R64)
- **Contraste Editorial:** Títulos limpos com `letter-spacing: -0.02em` contra rótulos técnicos minúsculos em caixa alta (`10px–11px`, `letter-spacing: 0.14em`, `font-family: monospace`, ex.: `01 // MÓDULOS DO CURSO`).
- **Medidas de Precisão:** Itens de menu em `13px`, altura de linha `30px`, ícones vetoriais limpos de `14px–16px` (stroke fino, nunca emojis genéricos).
- **Números Tabulares:** Sempre usar `font-variant-numeric: tabular-nums` em valores financeiros (`R$`), porcentagens (`0%`), contadores e datas.

## 5. Cartões de Vidro e Hierarquia Focal (Zheus R20 & R33)
- Máximo **1 protagonista visual por dobra/seção**.
- Cards interativos usam superfície `#0C0D10` + borda `1px` hairline + reflexo superior sutil (`inset 0 1px 0 rgba(255,255,255,0.05)`) + transição suave de borda no hover.
- **Anti-Poluição (R20):** Cortar fileiras excessivas de chips, badges redundantes e bordas duplas. Cada elemento precisa ter função real.

## 6. Regra de Ouro de Refinamento (Zheus R07 & R08)
- Refinar NÃO é destruir: ao melhorar o design de uma tela existente, faça um inventário mental de todos os botões, filtros, modais e ações já existentes e preserve 100% deles funcionando.
