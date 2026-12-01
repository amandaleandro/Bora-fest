# REGISTRO — Estado do projeto BoraFest

> **Este arquivo é a fonte de verdade de onde estamos e onde paramos.**
> Toda sessão de trabalho (alteração, correção ou similar) DEVE terminar com uma
> atualização deste arquivo antes do commit. Quem chega (pessoa ou Claude, em
> qualquer máquina) lê este arquivo primeiro e continua do ponto correto.
>
> Regras:
> 1. Leia `docs/projeto/MEMORIA.md` (convenções e decisões) antes de codar.
> 2. A referência das fases é `docs/arquitetura/arquitetura-borafest.md`, seção 21.
> 3. Ao terminar qualquer trabalho: atualize "Estado atual", marque a fase,
>    preencha "Onde paramos" e "Próximo passo", adicione uma linha no Diário.

---

## Estado atual

| Campo | Valor |
|---|---|
| **Fase em andamento** | Em produção e vendendo — rodada "pontas soltas" (12 e 13/10) pronta para o deploy |
| **Status da fase** | 🟢 No ar desde 30/07. Último deploy conferido: `f8e587f` (11/10). Na `main`, ainda não implantado: `e237821` (12/10) e a rodada de 12–13/10 (linha de 13/10 no diário) |
| **Última atualização** | 2026-12-01 |
| **Atualizado por** | Arthur + Claude |
| **Branch** | `main` (o EasyPanel builda o `origin/main`: commit que não foi enviado não sobe) |

### Onde estamos (2026-10-12) — foto do projeto

Reescrita em 12/10: a foto anterior parou em 30/08 e quem chegava lia um
projeto que não existe mais. O detalhe de cada entrega está no **Diário de
bordo**, no fim deste arquivo.

**No ar** (deploy `f8e587f`, conferido de fora em 12/10)

- **Site do comprador** (`apps/checkout`, borafest.com.br): vitrine com busca e
  cidade, página do evento com link curto (`borafest.com.br/<slug>`), Casas
  (`/casas`, perfil da Casa, seguir), checkout com Pix e cartão, proteção de
  reembolso (+R$ 1,50), itens extras, Minhas compras, carteira com QR,
  transferência por CPF, pedido de reembolso, fidelidade, reserva VIP com sinal
  Pix, carrinho abandonado. Ingresso grátis, lote restrito por link, evento
  privado e limite por CPF funcionam no servidor e no site, mas o painel ainda
  não tem tela para o produtor configurar.
- **Portaria** (dentro do site, `borafest.com.br/portaria`): validação por
  câmera ou busca (nome, CPF ou código), funciona sem internet (manifesto +
  sincronização), PDV da porta (só Pix e dinheiro) e "Caixa da porta".
- **Painel do produtor** (`apps/producer`, painel.borafest.com.br): eventos
  (criar, editar, publicar, pausar, cancelar com reembolso em massa, próxima
  edição), lotes, cupons, cortesias e listas, promoters (link e relatório),
  vendas e participantes, equipe da portaria, financeiro (saldo, saque,
  antecipação), Casa (perfil público, CRM, campanhas de reativação, retenção,
  VIP, fidelidade, receita e LTV), pixel e API de Conversões da Meta.
- **Backoffice** (`apps/admin`, admin.borafest.com.br): organizações (aprovar,
  taxa, modo de repasse, excluir), eventos, pedidos (estornar, reenviar),
  reembolsos, repasses (aprovar, marcar como pago), webhooks, filas, banners,
  auditoria.
- **API** (`apps/api`, api.borafest.com.br) e **worker** (`apps/worker`):
  emissão de ingressos pelo outbox, e-mails pelo Resend, push, reconciliação de
  pagamentos, expiração de reservas e pedidos, carrinho abandonado, sala de
  espera, Meta CAPI e repasse automático (desligado).

**Na `main`, à espera do deploy** (rodada de 12–13/10, detalhe na linha de
13/10 do diário): painel configura lote grátis, restrito (link, convite por
e-mail, promoter, balcão), limite por CPF, datas e virada automática (por
esgotar, encerrar ou passar da data); evento privado; código e cota do
promoter; convite por e-mail de ponta a ponta; "Não vou mais" no site;
etiquetas MEIA/GRATUITO na porta; QR e código antigos recusados depois da
transferência (também sem internet); 2FA do backoffice nas ações de dinheiro;
chave dos QR cifrada; retorno de entrega do e-mail; descadastro de campanhas;
exclusão de conta e "Baixar meus dados" completos (LGPD); recusa de reembolso
avisada ao comprador; backup cifrado e ensaio de restauração.

**Como roda**

- VPS do Arthur (Europa) com **EasyPanel**. Um serviço **Compose** sobe o
  `docker-compose.yml` da raiz com os Dockerfiles de `infra/docker/easypanel/`;
  o Traefik do EasyPanel faz o HTTPS. Serviços: postgres, redis, pg-backup,
  api, worker, site, painel, admin, prometheus e grafana.
- **Deploy manual** pelo EasyPanel, a partir do `origin/main`: API primeiro
  (migra o banco no boot), worker, site (rebuild da imagem), painel, admin.
  Passo a passo, variáveis por serviço e conferências: `docs/projeto/DEPLOY.md`.
- As variáveis de produção vivem só no Environment do EasyPanel. A lista, sem
  valores, está em `.env.production.example`.
- Dinheiro: Pix e cartão podem ir para provedores diferentes
  (`PAYMENTS_PROVIDER_PIX` e `_CARD`). Pelo registro, o Pix está no Mercado Pago
  e o cartão no Asaas. O saldo do produtor libera D+2 úteis depois do fim do
  evento e o repasse é feito à mão pelo backoffice. Fluxo completo:
  `docs/projeto/FLUXO-FINANCEIRO.md`.
- E-mail pelo Resend. WhatsApp desligado. Push: Web Push (painel) e Expo (apps).
- Backup: serviço `pg-backup`, um dump por dia, 14 dias, no próprio servidor.
  A rodada de 12/10 inclui os banners e flyers no backup e, com as variáveis
  definidas, criptografia e cópia para fora do servidor
  (`infra/scripts/README.md`).
- `banco-intacto` roda em todo boot da API e só escreve no log. Regra: toda
  sessão que toca produção termina rodando a checagem e colando o resultado
  (`MEMORIA.md`).

**Onde está cada coisa**

| O quê | Onde |
|---|---|
| Servidor (NestJS + Prisma) | `apps/api/src/<módulo>`; regras compartilhadas em `apps/api/src/common` |
| Tarefas em segundo plano | `apps/worker/src` |
| Site e portaria | `apps/checkout` (portaria em `app/portaria`, PDV em `components/PdvPorta.tsx`) |
| Painel / backoffice | `apps/producer` / `apps/admin` |
| Banco | `packages/database/prisma/schema.prisma` + `migrations/`. As 7 tabelas de fidelidade e sinal VIP foram criadas só por SQL: nunca gerar migração com `prisma migrate dev` nem `migrate diff --from-url` (o Prisma propõe apagá-las) |
| Pagamentos e livro-caixa | `packages/payments/src` (`registry.ts`, `apply-status.ts`, `apply-vip-status.ts`, `fees.ts`) e `apps/api/src/common/ledger.ts` |
| QR e assinatura | `packages/tickets` |
| E-mail, push e WhatsApp | `packages/notifications` |
| Testes | `apps/api/src/__tests__` (integração, precisa de Postgres e Redis), `packages/*/src/*.test.ts`, laboratórios em `apps/api/scripts/*-lab.ts` |
| Documentos | este arquivo, `MEMORIA.md` (regras e decisões), `DEPLOY.md`, `FLUXO-FINANCEIRO.md`, `PLANO-DE-TESTES.md`, `API-REFERENCE.md` |
| Apps nativos | `apps/mobile-checkin`, `apps/mobile-public` (congelado em 11/10), `apps/mobile-producer`: parados, fora das lojas |

**Testes**: 123 de 123 arquivos e 522 testes verdes (13/10, bateria local completa: API, worker, pacotes e
libs dos sites), builds de produção dos 4 alvos OK. As 2 falhas "de ambiente"
de 12/10 eram um defeito de fuso, corrigido. O CI do GitHub não roda desde
~25/09 por cobrança travada na conta.

**O que falta** (12/10). O levantamento completo, conferido no código, está em
https://claude.ai/artifact/4cT5oJGvqS9GdkN17u86ie. As correções de código da
rodada de 12/10 estão na linha desta data no diário. O que depende do Arthur:

1. **Deploy** da `main` (inclui `e237821` e a rodada de 12–13/10), com as
   conferências pós-deploy (`DEPLOY.md` §7, itens 7 e 8).
2. **Segurança**: deixar o repositório do GitHub privado; trocar as chaves que
   passaram pelo chat (Mercado Pago, Asaas, Resend e `SESSION_JWT_SECRET`, que
   desloga todo mundo); definir as chaves novas (`TOTP_ENCRYPTION_KEY`,
   `TICKET_KEY_ENCRYPTION_KEY`, `RESEND_WEBHOOK_SECRET`, `METRICS_TOKEN`).
3. **E-mail**: domínio `borafest.com.br` "Verified" no Resend (DKIM, um único
   SPF e DMARC) e o webhook de entrega cadastrado.
4. **Operação**: cópia do backup para fora do servidor, com a senha guardada
   fora dele; ensaio de restauração; monitor externo do `/health`; Cloudflare
   na frente dos domínios; conferir as variáveis de produção uma vez.
5. **Decisões**: o dinheiro passar pela conta da plataforma (contador e
   advogado); em qual conta fica o dinheiro dos produtores, conciliação Mercado
   Pago × Asaas e repasse automático; conferência de documentos (KYC) antes do
   primeiro repasse; acerto do dinheiro da porta; proteção de reembolso no modo
   instantâneo; comissão de atlética (`?p=`); apps nativos; WhatsApp; Termos e
   Política de Privacidade com advogado; ideias adiadas
   (`REGISTRO_N4_PENDING.md` e o levantamento).
6. **Máquina**: trabalhar só no clone em `~/Dev` e tirar a cópia da Área de
   Trabalho, que o iCloud sincroniza.

**Próximo passo**: o deploy (ordem e conferências em `docs/projeto/DEPLOY.md`)
e, em seguida, os itens 2 a 4 acima.

> As seções "Onde estamos" abaixo são fotos antigas (até 10/08), mantidas como
> histórico. Elas não descrevem o estado atual.

### Onde estamos (2026-08-10) — Merge de divergência + `.env` na raiz + dist desatualizado

Amanda rodou `git pull` num terminal com 4 commits locais não empurrados
contra 6 novos no remoto (branches divergentes) — o pull sozinho não
resolve isso (precisa merge). Interrompido no meio por um prompt do Git
para Windows (unlink de um pack `.idx` velho, sem relação com o conteúdo).
Resolvido por aqui:

- **Merge**: `git fetch` + `git stash` (havia uma correção local não
  commitada em `app.module.ts`) + `git merge origin/main --no-edit` (sem
  conflitos, 55 arquivos) + `stash pop`. Branch ficou 5 commits à frente do
  remoto (ainda não empurrado — falta `git push` quando a Amanda topar).
- **Correção mantida**: `apps/api/src/app.module.ts` agora carrega o `.env`
  tanto do cwd quanto de `../../.env` — a API roda com `apps/api` como cwd
  sob pnpm/turbo, mas o `.env` do monorepo vive na raiz do repo; sem isso,
  rodar a API direto da raiz (fora do turbo) não achava as variáveis.
- **`dist/` desatualizado pós-merge**: o merge trouxe schema/contratos
  novos (`PromoterLink`, `emailVerifiedAt` etc.) mas os pacotes
  `@borafest/contracts`, `@borafest/payments` e `@borafest/auth` tinham
  `dist/` compilado de ANTES — típeria (`tsc --noEmit`) e os testes da API
  falhavam com erros que pareciam bugs de produto (ex.: "No LedgerAccount
  found" no teste de promoter) mas eram só código velho compilado. Rebuild
  dos três (`pnpm --filter <pkg> build`) resolveu. **Lição**: depois de um
  merge que mexe em `packages/database/prisma/schema.prisma` ou em
  `packages/*/src`, rodar `prisma generate` + rebuildar os pacotes
  dependentes ANTES de confiar em erro de teste/typecheck como bug real.
- **`@borafest/auth` sem link**: o merge também adicionou
  `@borafest/auth` como dependência nova do worker, mas o `node_modules`
  local não tinha o symlink do workspace (pnpm não relinka sozinho quando
  um `package.json` ganha uma dependência workspace nova sem `pnpm
  install`). `pnpm install` pediu confirmação pra recriar `node_modules` do
  zero e na 1ª tentativa deu `EBUSY` num arquivo do `react-native` (lock
  do Windows/antivírus) deixando `node_modules` vazio pela metade — 2ª
  tentativa completou limpa (~3min).
- **Lixo de teste no Postgres local**: as reexecuções da suíte antes do
  fix de `dist/` deixaram ~30 organizações fixture (`Teste Integração
  ...`) no banco de dev; a busca `searchOrganizations` (sem `orderBy`,
  `take: 10`) ficou instável (achava/não achava a org certa dependendo da
  ordem física das linhas) até eu limpar esse lixo via SQL direto —
  **não é bug de produto**, é sujeira de teste local; o teste em si tem
  `finally` com cleanup correto.
- Migrações novas aplicadas no Postgres local (5443): `producer_type_
  promoter_v2`, `conta_no_checkout` (as demais já estavam).
API 38/38 · build 14/14 (checkout/producer/admin/api/worker). Não
empurrado ainda — 5 commits locais aguardando `git push` com aprovação
da Amanda.

### Onde estamos (2026-08-06, continuação) — Categoria, urgência e upsell

Terceira rodada de growth na mesma sessão (itens 3–5 do punch list:
descoberta/SEO, urgência de venda, upsell no checkout):

- **Categoria de evento**: retomei de vez a migração `add_event_category`
  (schema + contrato `eventCategorySchema` + `EventsService` grava no
  create/update). Filtro público `?category=` em `listPublicEvents`.
  Produtor escolhe categoria na criação e pode trocar na página do evento;
  home do checkout tem chips (Shows/Festas/Esportes/Teatro) agora
  conectados ao filtro de verdade (antes eram só visuais).
- **SEO técnico**: `/evento/[slug]` virou Server Component —
  `generateMetadata` por evento (title/description/OG/Twitter card usando
  banner do evento) + JSON-LD `schema.org/Event` (data, local, ofertas).
  A lógica client (reserva, follow, review) foi isolada em
  `EventPageClient.tsx`. `app/sitemap.ts` lista todo evento publicado,
  `app/robots.ts` novo. Validado com `next build` real (11/11 páginas),
  não só typecheck.
- **Urgência de venda**: badge "Restam N" (antes era só "Poucos" genérico)
  e "Termina em Xh"/"Xmin" quando o lote fecha em menos de 48h — usa
  `TicketLot.endsAt`, que já existia no schema mas não estava exposto no
  tipo do client.
- **Itens adicionais (upsell)**: `EventAddOn`/`OrderAddOnItem` novos —
  produtor cadastra item (nome+preço, sem controle de estoque) na página
  do evento; comprador escolhe quantidade no checkout, ativo entra no
  total do pedido **fora** da base de comissão do parceiro (parceiro só
  ganha sobre ingresso, não sobre merch). `POST /v1/orders` valida que o
  add-on pertence ao evento e está ativo.

Checkpoints commitados em separado (schema → backend → producer UI →
checkout UI → testes) para sobreviver a um `git pull` no meio do
trabalho sem perder o que já estava pronto — lição da rodada anterior.
Teste novo `category-and-addons.test.ts`.

**Fora do escopo desta rodada**: controle de estoque para itens
adicionais (hoje é só preço, sem capacidade) — se um item precisar de
limite (ex.: tamanho de camiseta esgotando), fica pra quando pedirem.

### Onde estamos (2026-08-06) — Growth: link de promoter, seguir produtor, avaliação

Resposta a "o que fazemos pra ganhar o mercado de ingressos" — 4 features de
growth que faltavam frente a Sympla/Ingresse/Eventbrite, todas com schema,
API, UI e testes:

- **Link de promoter/atlética** (`SalesPartner.slug`, migração
  `sales_partner_slug_and_order_attribution`): slug único por org gerado do
  nome no cadastro (com dedup); comprador que entra por
  `/evento/:slug?p=slug` grava o slug em localStorage (janela de 7 dias,
  last-click); `POST /v1/orders` resolve o parceiro e credita
  `partnerCommissionCents` igual ao PDV. `Order.attributionSource`
  (MANUAL/LINK) distingue a origem. Painel do produtor → Divulgue lista o
  link de cada parceiro com botão copiar. Teste
  `partner-link-attribution.test.ts`.
- **Vendas por parceiro**: descoberto no meio do caminho que já existe
  `GET /v1/events/:id/dashboard/sales-by-seller` (ranking por
  vendedor/parceiro com receita e comissão) com UI pronta na página Vendas
  — não duplicado; só o dashboard geral ganhou `reviews` (média/contagem).
- **Seguir produtor** (`OrganizationFollow`, migração
  `organization_follow_and_event_review`): `POST/DELETE/GET
  /v1/organizations/:id/follow`, sem checagem de membership (qualquer
  usuário logado). `EventsService.publish()` notifica os seguidores por
  e-mail (melhor esforço, não bloqueia a publicação). Botão "Seguir" no
  checkout, visível só com sessão ativa (`bf.token`).
- **Avaliação pós-evento** (`EventReview`, mesma migração acima): só quem
  teve pedido `PAID`/`FULFILLED` no evento pode avaliar, e só depois que o
  evento termina (`endsAt` no passado); um review por comprador (upsert,
  não duplica). `POST/GET /v1/events/:id/reviews[/mine]`,
  `GET /v1/public/events/:slug/reviews` (público). Widget de estrelas na
  carteira do comprador + nota média na página pública do evento. Teste
  `follow-and-review.test.ts`.

**Incidente real desta sessão**: a Amanda rodou `git pull` no meio do
trabalho (fast-forward `721ff8c → 9d2fc78`, trazendo o commit paralelo
"transferência de conta a conta + prova de compra múltipla"). O pull
sobrescreveu, sem aviso nem conflito, as edições locais não commitadas em
todo arquivo já rastreado que eu tinha tocado (schema.prisma,
events/orders/dashboard/catalog/organizations services e controllers,
contracts, app.module.ts, e os arquivos de checkout/producer) — só os
arquivos novos (migrações, módulo `reviews`, componentes, testes)
sobreviveram por não estarem rastreados. Reconstruí tudo a partir do
histórico da conversa e revalidei (typecheck + 25/25 testes). **Lição**:
`git pull` com working tree sujo pode descartar trabalho não commitado
silenciosamente quando o fast-forward não detecta conflito textual —
sempre `git stash` (ou commitar/WIP) antes de puxar com mudanças locais
pendentes, inclusive as feitas por uma sessão do Claude em andamento.

De passagem: apliquei a migração `add_event_category` que já estava no
repo (outra sessão, sem commit) mas pendente — só para destravar os
testes locais, sem relação com o trabalho acima.

**Fora do escopo** (decisão consciente): repasse automático da comissão
do parceiro — hoje `partnerCommissionCents` só fica registrado no pedido,
o acerto com a atlética continua manual. Fica para quando houver decisão
de produto sobre o modelo de pagamento.

### Onde estamos (2026-07-25)

Handoff v2 (`docs/design/`, com as 8 decisões de produto cravadas) implementado:

- **Backend**: quem paga a taxa (feeMode), ingresso nominal (participantes com
  CPF), consentimento LGPD versionado, solicitar saque (D+2 + KYC), portaria
  com motivo do inválido/portão do 1º uso/manifesto com nomes.
- **Checkout**: 3 passos (Identificação → Participantes → Pagamento), LGPD
  bloqueante v2026-07, Resumo do pedido sticky, layout desktop 1160px.
- **Portaria**: camada offline real (IndexedDB + Ed25519 local + sync em lote
  + jsQR para iOS) com a regra "sem manifesto, nunca aprovar".
- **Painel**: sidebar persistente, quem-paga-a-taxa com simulação, solicitar
  saque, convidar equipe.
- **PWA**: ícones reais, manifesto próprio da portaria, service worker versionado.
- **Perímetro**: CORS por allowlist, trustProxy, rate limit no PIN/checkins/
  pagamentos, fail-fast dos segredos do Pagar.me.
- **E-mail**: adapter Resend pronto — basta a chave para o ingresso e o OTP saírem.

**Validado de ponta a ponta (2026-07-25, no navegador + API)**:
compra com 2 ingressos nominais → LGPD bloqueante marcado → Pix pago →
participantes com CPF e consentimento (terms+privacy v2026-07) gravados →
login sem senha reivindica o pedido de convidado → carteira mostra os 2
ingressos com nome → PIN de portaria → manifesto com nome (sem CPF) →
check-in VALID → segunda leitura ALREADY_USED com aparelho do 1º uso.

Dois bugs achados e corrigidos nessa validação:
1. Rota de saque duplicava `:organizationId` (o modal do painel ia dar 404).
2. Pedido de convidado nunca era vinculado à conta — a carteira ficava vazia.
   Agora o verify do OTP (posse do e-mail comprovada) reivindica os pedidos.

**Rodada pós-feedback do Arthur (2026-07-25, tarde)** — 3 frentes em paralelo:
- **Portaria redesenhada**: app standalone de tela cheia (sem header/rodapé do
  site), seguindo o protótipo aprovado — PIN com teclado grande, seletor de
  evento/portão, abas Scanner / Código / Documento, resultados full-screen
  (verde/amarelo/vermelho), badge Online/Offline e pendentes de sync.
- **Validação por documento (sem QR), offline**: manifesto passou a levar o
  CPF **hasheado** (sha256 — o CPF cru nunca sai do servidor); a busca por
  nome/CPF roda na lista local do aparelho. Validado no navegador: CPF com
  pontuação → Marina Costa → Confirmar entrada → Válido → sincronizado.
- **Ingresso no WhatsApp**: botão "Receber meus ingressos no WhatsApp" na
  página do pedido → POST /v1/orders/:publicToken/whatsapp (normaliza celular
  BR p/ E.164) → 1 mensagem por ingresso com texto + PNG do QR
  (GET .../tickets/:id/qr.png). Adapter Meta Cloud API pronto: com as chaves,
  é setar WHATSAPP_PROVIDER=meta + WHATSAPP_CLOUD_TOKEN +
  WHATSAPP_PHONE_NUMBER_ID. Sem chaves, devlog loga (testado).

Build 14/14 · testes 34/34 (API 13, payments 10, notifications 8, tickets 3).

**Rodada Asaas (2026-07-28)** — decisão cravada pelo Arthur: Asaas é o
gateway primário ("melhor que o Pagar.me em todos os termos necessários").
- **Adapter Asaas completo** (`packages/payments/src/asaas.ts`): Pix
  (customer + payment + QR), cartão tokenizado (recusa 400 vira FAILED com
  motivo), estorno total/parcial, webhook por token fixo
  (`asaas-access-token`, fail closed), mapeamento de status completo.
  `PAYMENTS_PROVIDER=asaas` + `ASAAS_API_KEY` + `ASAAS_WEBHOOK_TOKEN`
  (sandbox: `ASAAS_API_URL=https://api-sandbox.asaas.com/v3`). Fail-fast no
  main.ts. Pagar.me continua vivo como plano B.
- **Modos de repasse por organização**: `settlementMode` PADRÃO (crédito de
  venda só vira sacável após `refundHoldDays` — 7 dias, CDC) ou INSTANTÂNEO
  (casas de confiança: saca tudo na hora, antecipação de 1,25% a.m. pró-rata
  sobre a parcela em janela — `ANTICIPATION_FEE_BPS_MONTHLY` — e
  responsabilidade de reembolso da casa via aditivo:
  `docs/juridico/REPASSE-INSTANTANEO-MINUTA.md`). Ledger ganhou `availableAt`
  e o tipo `ANTICIPATION_FEE` (migração `settlement_mode_availability`).
- **Repasse automático**: fila nova `auto-payouts` no worker (a cada 30 min)
  cria o Payout do saldo recém-liberado (mínimo `AUTO_PAYOUT_MIN_CENTS`,
  R$ 50); execução bancária segue no backoffice. Backoffice controla modo/
  janela/automático por organização (auditado, com confirmação do aditivo);
  painel do produtor mostra "liberam após a janela" e a antecipação estimada.

**Reembolso direcionado à casa (2026-07-28, tarde)** — pedido do Arthur:
- Solicitação do comprador agora informa quem analisa (`reviewedBy`): casa
  (INSTANTÂNEO) ou BoraFest (PADRÃO) — mostrado no app do comprador.
- Painel do produtor ganhou a página **Reembolsos**: casa INSTANTÂNEA aprova
  (executa o estorno de verdade — sai do saldo dela via ledger) ou recusa com
  justificativa; PADRÃO vê a fila em modo leitura ("quem analisa é a
  BoraFest"). Guarda de permissão ORDER_REFUND + trava por settlementMode no
  servidor. Executor de estorno unificado (backoffice e casa usam o mesmo:
  `common/execute-refund.ts`).

Build 14/14 · testes 43/43 (payments 16, API 16, notifications 8, tickets 3).

**🚀 EM PRODUÇÃO (2026-07-30, madrugada)** — deploy no VPS do Arthur
(72.62.138.230) via serviço Compose do EasyPanel (que já hospedava outros
serviços; Traefik dele faz o HTTPS). docker-compose.yml raiz + Dockerfiles
autocontidos em infra/docker/easypanel/. Build de estreia quebrou uma vez
(admin/producer sem pasta public/ — fix bc0f51c) e na segunda subiu em 1min24s.
Verificado da internet: api.borafest.com.br/health ok/db up, site, painel e
admin respondendo 200 com HTTPS válido. Asaas plugado (chave prod no env do
painel, com escape $$ contra interpolação do compose).

**Cartão real + localização (2026-07-30, sequência)**: checkout de cartão
agora é o modelo server-side oficial do Asaas (cartão + dados do titular +
IP do comprador direto ao PSP — nunca logado/persistido; mock em dev recusa
final 0000); formulário ganhou titular/CPF/CEP/número. Home do site trocou o
"São Paulo, SP" fixo por seletor de cidades REAIS (endpoint público de
cidades com evento publicado + filtro ?city=), escolha persistida no
aparelho. Resend: chave recebida do Arthur — vai no Environment do EasyPanel
(EMAIL_PROVIDER=resend + RESEND_API_KEY), não no git. Testes 44/44.

**Taxa REAL ponta a ponta (2026-08-01)** — pergunta do Arthur expôs
incoerência: a taxa do lote era DIGITADA pelo produtor (campo livre) e o
ledger calculava outra (bps sobre o total no pagamento) → mostrado ≠ cobrado
≠ contabilizado. Decisão cravada: **a taxa de serviço é da plataforma** —
calculada no servidor na criação do lote (4,99% do preço, piso R$ 2,49;
grátis = 0; overrides por org valem) e o ledger lança EXATAMENTE a taxa
cobrada nos itens do pedido, nos dois meios. Produtor líquida exatamente o
preço do ingresso. Teste taxa-real.test.ts trava o invariante (17/17 na API).
Banner de evento virou UPLOAD de imagem (multipart 5MB jpg/png/webp,
@fastify/multipart@8 + @fastify/static@7 fixados p/ Fastify 4, volume
borafest_uploads no compose, servido em /uploads). Painel: contraste dos
chips + upload no lugar de URL + taxa read-only (agente).

**Feedback da 1ª usuária real (nome omitido, 2026-08-04)**: 3 achados, todos
procediam. (1) LOCAL DO EVENTO não tinha UI nem rota — agora `venue` inline
no criar/editar evento (API cria/reaproveita o Venue por nome+cidade da org,
UF normalizada no serviço), seção no assistente + cartão Local na página do
evento; sem local o evento não entra na busca por cidade e a UI avisa.
(2) Banner sumia no F5 do painel: o dashboard não devolvia bannerUrl —
corrigido (payload agora traz bannerUrl + venue). (3) Becos sem saída de
navegação: link público da Publicação virou clicável + botão "Ver página do
evento"; Sidebar ganhou "Ver o site" e o logo abre o site do comprador.
Teste local-evento.test.ts cobre criação/reaproveitamento/dashboard.
Build 14/14 · API 18/18.

**Dia de testes de pagamento (2026-08-06)** — pedido do Arthur: tudo de
pagamento ativo + compra múltipla + transferência de ingresso entre contas.
- **Transferência conta a conta**: Ticket.ownerUserId (migração ticket_owner);
  a base da Amanda (QR reassinado + auditoria) ganhou posse real — a conta
  destino PRECISA existir (404 orienta criar conta), lote com requiresCpf
  exige CPF no cadastro destino, carteira lista por dono atual, e-mail
  'ticket_transferred' pro novo dono via fila. Contrato: toEmail apenas (nome
  vem da conta destino). UI na carteira (/perfil): botão Transferir + modal
  com confirmação de irreversibilidade. Testes 2/2.
- **Compra múltipla**: provada com teste (3 unidades no pedido → 3 códigos e
  3 QRs únicos, estoque 3 vendidos) — compra-multipla.test.ts.
- Pacotes da Amanda re-buildados (auth SALES_PERFORM, queues waiting-room,
  payments resilience) — dists estavam atrás das fontes.
API 22/22 · build 14/14.

**Pix real destravado (2026-08-07/08)** — Arthur tentou pagar e viu
"Internal server error". Diagnóstico direto contra a API do Asaas de
produção achou DOIS bloqueios reais, nenhum deles visível ao usuário:
1. **CPF do pagador é obrigatório** no Asaas ("Para criar esta cobrança é
   necessário preencher o CPF ou CNPJ do cliente") e o checkout não pedia —
   campo CPF adicionado na identificação (validado, com o porquê explicado)
   e enviado em Pix e cartão.
2. **Valor mínimo de R$ 5,00 por cobrança** — o pedido de teste era R$ 4,99
   (um centavo abaixo!). Trava nova barra antes com mensagem clara
   ("adicione mais um ingresso"), configurável por PAYMENT_MIN_CHARGE_CENTS.
   ⚠️ Impacto de negócio: nenhum pedido abaixo de R$ 5,00 é cobrável.
3. **Erro do provedor deixou de virar 500 genérico**: recusa 4xx do gateway
   agora vira 400 com a mensagem do Asaas na tela — foi isso que escondeu as
   duas causas acima.
Provado contra o Asaas real: cobrança + QR Pix gerados a R$ 5,00 com CPF.
API 22/22 · build 14/14.

**UX da jornada do comprador — Blocos B e A (2026-08-08)** — auditoria
como usuário no celular em produção, depois correção testada tela a tela
contra pilha local (API mock + evento demo com banner real):
- Bloco B (checkout blindado): resumo do pedido no TOPO do celular
  (título, data/local, qtde, total; toque expande) — antes preenchia 4
  campos às cegas; cronômetro explicado ("Reservado por 09:24"/"Pague em
  14:50"); tela de escolher ingressos com contexto (banner/data/local);
  fim dos botões de enfeite (Google/Apple "em breve" e aba Carteira
  inteira); erro antigo some quando o Pix sai.
- Bloco A (vitrine que vende): banner do evento na home (destaque com
  imagem de fundo + cards com miniatura; fallback bonito sem banner);
  PREÇO HONESTO — vitrine mostra o que se paga (preço+taxa, "com taxas",
  "Grátis" quando 0) na home E no CTA do hotsite; selo "Últimos
  ingressos" fixo (mentira) trocado por urgência REAL: "Lote atual
  termina em Xh" vindo de currentLotEndsAt (novo campo da API, fim do
  lote ativo mais próximo).
Bugs pegos no ciclo testar→corrigir: estado de hook depois de return
condicional (quebrava o checkout inteiro) e erro persistente pós-sucesso.
API 27/27 · build 14/14. Pendente de deploy pelo Arthur.

**Bloco C — identidade do evento e do produtor (2026-08-08)** —
plataforma "redonda" a pedido do Arthur:
- **Nome comercial** (Organization.displayName): campo "Perfil público" na
  página da organização do painel; o site mostra "Por Atlética XANA" em vez
  do nome civil do produtor — e o nome civil NEM TRAFEGA no payload público
  (displayName é resolvido no servidor). PATCH /v1/organizations/:id
  (permissão ORG_MANAGE_MEMBERS).
- **Campos estruturados do evento** (Event.lineup/amenities/minAge):
  wizard de criação e etapa de detalhes ganham Atrações (um por linha),
  O que está incluso (um por linha) e Idade mínima (Livre/14+/16+/18+);
  o hotsite monta as seções sozinho — chips de atrações, checklist verde
  do incluso e cartão "18+" com aviso de documento.
- Migração 20260808172047_org_display_name_event_structured_info.
Teste de integração novo (identidade.test.ts): nome comercial no público,
displayName não vaza, fallback para o nome cadastral, campos estruturados.
Verificado no navegador contra pilha local. API 28/28 · build 14/14.
⚠️ Deploy: a migração roda sozinha no boot da API (migrate deploy no CMD).

**Identidade visual oficial aplicada (2026-08-08)** — Arthur entregou a
marca final (Ativos 8/11/13: ícone B, logo horizontal p/ fundo escuro,
logo branco) e pediu o sistema inteiro nela. Gradiente magenta→rosa→
laranja (pegada Instagram) extraído por amostragem dos próprios arquivos:
- Tokens: #C913DB (magenta) · #F1126E (rosa) · #FB7032 (laranja);
  primária sólida #D9128F (contraste 4,74:1 sobre branco), hover #B30E76;
  brand-gradient linear 135° nos 3 pontos. Urgência (accent) virou
  laranja #E8590C para não sumir no rosa.
- Superfícies: site do comprador (tailwind config + varredura de roxos
  hardcoded), painel do produtor (config + Sidebar com logo horizontal),
  backoffice (preset @borafest/ui tema escuro), portaria (colors.ts),
  e-mails (render.ts) e manifests PWA (theme_color).
- Ativos versionados: public/brand/{logo-b, logo-horizontal-escuro,
  logo-horizontal-branco}.svg (extraídos dos PDFs via pdftocairo);
  favicons/app icons novos (app/icon.png + apple-icon.png + icons/ PWA)
  — os pwa-icons do handoff eram da marca ROXA antiga e foram descartados.
- Headers: logo real no site (B + wordmark) e no painel (horizontal).
Verificado no navegador (home/hotsite/seleção, mobile e desktop).
Build 14/14. ⚠️ App comprador (APK Expo) segue com tema próprio — não
rebrandado ainda; tratar quando gerar o próximo APK.

**Home viva: categorias obrigatórias + Em alta por vendas + prateleiras
(2026-08-08)** — plano aprovado pelo Arthur ("em alta = o que mais vende
naquela noite"), executado com regras de honestidade:
- **Categoria obrigatória** no cadastro de evento (contracts + wizard sem
  "Sem categoria" + validação); migração category_backfill põe FESTAS nos
  eventos antigos. Não expandir categorias sem densidade!
- **Em alta por PLACAR**: pontos = vendas 24h × 3 + vendas 7 dias × 1
  (tickets emitidos, exclui cancelado/reembolsado). A noite domina quando
  há movimento; a semana segura o ranking em noite parada. Seção SÓ
  aparece com 2+ eventos com venda real — nunca finge popularidade.
- **Prateleiras por categoria**: nascem sozinhas com 3+ eventos ativos
  (categoria rala fica em "Próximos"), ordenadas por procura, com "Ver
  todos" caindo no filtro; endpoint GET /v1/public/events/home/sections
  (cache 120s) devolve highlights+shelves+upcoming numa chamada só.
- Home (mobile e desktop): Destaque → fileira "Em alta 🔥" → prateleiras
  → Próximos; busca/chip mantém a lista plana antiga.
- **Banner v2 do produtor** (arte refinada do Arthur, mesmo webp 54 KB).
Testes novos (home-sections.test.ts): ordem do placar, honestidade do Em
alta, densidade da prateleira. API 30/30 · build 14/14 · verificado no
navegador com vendas fabricadas no banco local.

**Repasse 100% automático (2026-08-09)** — exigência do Arthur: "precisa
ser automático, senão a plataforma fica atrás das demais", com config por
casa. Última milha fechada:
- **Pix de SAÍDA pelo provedor**: AsaasGateway.transferPix (POST /transfers
  com chave Pix da conta bancária padrão da organização; tipo da chave
  detectado) + getTransferStatus para conciliação; mock idem. Interface
  opcional no PaymentGateway — o futuro adaptador de banco (Pix direto)
  encaixa aqui sem mexer no worker.
- **Worker executa sozinho**: varredura (agora a cada 5 min,
  AUTO_PAYOUTS_SWEEP_MS) cria o payout e, com AUTO_TRANSFER_ENABLED=true,
  dispara o Pix na hora; DONE→PAID, BANK_PROCESSING→concilia depois,
  FAILED→FAILED com motivo no backoffice. **Anti-duplicidade fail-closed**:
  com externalId gravado nunca se cria 2ª transferência; erro de rede sem
  resposta → FAILED pedindo conferência manual (dinheiro nunca sai dobrado
  sozinho). Trilha em audit_logs (payout.auto_transfer).
- **Mínimo POR CASA**: Organization.autoPayoutMinCents (null = padrão
  global AUTO_PAYOUT_MIN_CENTS) — POST /v1/admin/organizations/:id/
  settlement aceita autoPayoutMinCents. Casas de confiança: INSTANT +
  autoPayout + mínimo contratual = repasse na hora sem chuva de Pix.
- Migração auto_transfer (payout.external_id/fail_reason + org.auto_
  payout_min_cents). AUTO_TRANSFER_ENABLED=false por padrão — Arthur liga
  no Environment quando quiser estrear (sem chave Pix cadastrada o payout
  fica PENDING para o backoffice, sem drama).
Testes: ciclo saldo→payout→Pix→PAID com auditoria e mínimo por casa
segurando/soltando o repasse. API 30/30 · worker 3/3 · build 14/14.

**Regras de saque v2 — molde aprovado pelo Arthur (2026-08-09)** — o
produtor APERTA O BOTÃO; as regras decidem o caminho. Substitui a
varredura que criava repasse sozinha (Arthur vetou: "não quero 100%
automático, o cliente aperta um botão"):
- **Liberação (plano padrão)**: crédito de venda agora amadurece D+2
  ÚTEIS APÓS O EVENTO (padrão de mercado — o risco real é evento não
  acontecer; Sympla usa ~D+5, somos 2× mais rápidos). addBusinessDays em
  apply-status; RELEASE_BUSINESS_DAYS_AFTER_EVENT=2. Lançamentos antigos
  mantêm a data em que nasceram.
- **Clique do produtor** (requestPayout v2): mínimo por casa → 1 saque em
  andamento → 1/dia → quarentena de 48h após troca de conta/chave Pix
  (pixKeyUpdatedAt carimbado no addBankAccount) → saldo. Rotas: casa de
  CONFIANÇA (INSTANT) sob o teto contratual
  (instantMaxPerWithdrawalCents) = payout direto + fila do worker acordada
  (Pix em segundos com AUTO_TRANSFER_ENABLED); 1º saque da casa,
  ANTECIPAÇÃO e acima do teto = análise no backoffice.
- **Antecipação (padrão de mercado, receita)**: checkbox no modal de
  saque quando há saldo em janela; taxa pró-rata 1,25% a.m. simulada
  antes e lançada na aprovação; sempre passa por análise.
- **Backoffice**: fila "Saques aguardando análise" em /payouts com
  aprovar (dispara o Pix) e recusar com motivo; endpoints
  /v1/admin/payout-requests(+approve/reject).
- Worker: executeAutoTransfers vira o único papel da varredura (executa e
  concilia; NUNCA decide) — anti-duplicidade fail-closed mantida.
Testes (6): confiança saca na hora; teto roteia para análise; 1º saque com
análise; 1/dia; quarentena; antecipação com taxa no caixa. API 30/30 ·
worker 6/6 · build 14/14.

**Teto de 80% na antecipação (2026-08-10)** — decisão estratégica do
Arthur (benchmark: Sympla antecipa até 80% mediante análise; Cheers, o
concorrente direto, NÃO publica regras de dinheiro — brecha para a
BoraFest ser a plataforma de regras públicas e cravadas). Antecipação do
plano padrão libera liberado + 80% do em-janela (ANTICIPATION_MAX_BPS=
8000); os 20% retidos são colchão de reembolso até o evento. Mensagem
clara no erro e no modal ("antecipar até 80%..."). Casas de confiança
não passam por aqui. Teste do teto no repasse-automatico.test.ts.
Worker 6/6 · build 14/14.

**Tipo de produtor + Promoter v2 (2026-08-10)** — pedido do Arthur com
molde dele:
- **ProducerType obrigatório no cadastro** (CASA/ATLETICA/PRODUTORA/
  INDEPENDENTE/OUTRO) — segmenta contratos de confiança, promoters e
  relatórios; contas legadas ficam null até editar.
- **Promoter v2 = afiliado por CONTA DE PRODUTOR** (qualquer organização
  ativa, confirmado pelo Arthur): anfitriã busca por nome/nome comercial
  ou CPF/CNPJ (igualdade exata, resposta mascarada ***1234), convida com
  % sobre ingressos OU só-contabiliza (bps=0). Convite aceito no painel
  do promoter (seção Convites na lista de organizações); "Sou promoter"
  mostra link (?pr=slug), vendas e — SÓ quando há comissão — o dinheiro
  (a UI nunca diz "você não vai receber").
- **Link rastreável ?pr=** com last-click de 7 dias (mesmo mecanismo do
  ?p= de atlética); quando os dois existem, PROMOTER VENCE — nunca
  comissão dupla.
- **Split no caixa**: pagamento confirmado lança COMMISSION_DEBIT na
  anfitriã e COMMISSION_CREDIT na CARTEIRA do promoter, amadurecendo na
  MESMA regra da venda (D+2 úteis pós-evento) — saque pelas regras gerais
  já construídas, zero regra nova de dinheiro. Estorno total faz clawback
  idempotente (promoter devolve, anfitriã recebe de volta).
- Migração producer_type_promoter_v2 (enum + promoter_links + campos no
  pedido + tipos novos de lançamento).
Testes: ciclo completo (busca→convite→aceite→venda 10% = R$10→carteira→
estorno zera) e só-contabiliza (atribui sem dinheiro, payload sem campos
de comissão). API 32/32 · worker 6/6 · build 14/14.

**Conta no checkout v1 — fim do convidado (2026-08-10)** — estratégia
debatida e fechada com o Arthur ("convidado não serve, eu fico sem os
dados"), com o refinamento dele: o 1º ingresso NÃO viaja por e-mail — é o
portão que faz a conta ser verificada.
- **Checkout unificado**: sem abas convidado/código; nome, e-mail, CPF e
  celular sempre; aceite passa a incluir "criação da minha conta
  BoraFest" (LGPD).
- **Conta invisível no pedido**: e-mail sem conta → User nasce dos dados
  da compra (CPF/telefone só se livres — são únicos); e-mail com conta →
  pedido anexa. CPF da compra vira o CPF da conta (vínculo do ingresso).
- **Portão do 1º ingresso**: emissão para conta NÃO verificada gera só o
  e-mail account_claim com LINK MÁGICO (/acesso?token=JWT purpose
  email-verify, 7d) — clicar prova a posse do e-mail, verifica, loga e
  abre o pedido; a carteira do pedido devolve requiresVerification e a UI
  mostra o portão (pedir código de 6 dígitos = OTP normal, que agora
  também marca emailVerifiedAt). QR nunca sai por e-mail antes disso
  (modelo DICE — antifraude de print).
- **Corrigir e-mail digitado errado**: POST /orders/:publicToken/
  correct-email — só enquanto não verificada; posse do publicToken = a
  sessão que pagou; troca e-mail do user+pedido e reenvia o aviso.
- **2ª compra em diante**: verificado recebe ticket_delivery normal
  (e-mail/wpp/push), como o Arthur definiu.
- **WhatsApp**: botão "Receber meus ingressos no WhatsApp" (wa.me com
  texto pré-preenchido — conversa iniciada PELO cliente = resposta grátis
  na API da Meta); NEXT_PUBLIC_WHATSAPP_NUMBER no Dockerfile.checkout
  (vazio = oculto). Bot automático entra quando vierem as chaves Meta.
Testes: ciclo completo (conta nasce com CPF → aviso sem QR → carteira
trancada → link mágico verifica/loga/destrava → 2ª compra entrega
normal) e correção de e-mail com reenvio + trava pós-verificação.
API 34/34 · worker 6/6 · build 14/14.

**AUDITORIA DE SEGURANÇA + correções críticas (2026-08-10)** — depois do
incidente da Amanda ("sem permissão de edição"), varredura com 29 agentes
em 5 dimensões + verificação adversarial. 24 achados, 6 CRÍTICOS. TUDO
corrigido com teste de regressão (auditoria-seguranca.test.ts, 4 casos):
- **CRÍTICO — sequestro de conta**: informar e-mail de terceiro no
  checkout anônimo anexava o pedido À CONTA DELE; com correctEmail
  (público) o atacante trocava o e-mail da vítima e recebia link mágico =
  tomada total (inclusive de produtor com senha, que nunca tinha
  emailVerifiedAt). Correção: checkout sem sessão NÃO anexa a conta
  existente (o verifyOtp reivindica depois); correctEmail exige
  Order.accountCreatedByOrder (campo novo) e recusa conta com senha.
- **CRÍTICO — QR vazava por 4 portas**: qr.png, /status (ids), reenvio e
  WhatsApp ignoravam o portão do 1º ingresso (só a carteira travava); a
  rota de WhatsApp ainda mandava o QR para telefone arbitrário e
  sequestrava contactPhone. Portão agora é helper único
  (common/ticket-gate.ts) aplicado em todas; WhatsApp não sobrescreve
  contato existente.
- **CRÍTICO — saque duplicado**: TOCTOU (2 cliques = 2 saques) e aprovação
  dupla da mesma solicitação. Correção: criação em transação com
  re-checagem + índice único PARCIAL no banco (1 PENDING por org, em
  payout_requests e payouts) e updateMany com guarda de status.
- **CRÍTICO — estorno por partes**: 2 parciais somando o total deixavam
  ingressos VÁLIDOS e a comissão do promoter no bolso. Agora, ao alcançar
  o valor pago, vira REFUNDED de fato (ingressos cancelados + clawback).
- **CRÍTICO — escalação**: admin promovia alguém a OWNER. Só dono cria
  dono. Conta bancária (destino do dinheiro) passou a exigir gestão, não
  FINANCE_VIEW. Busca de organizações restrita a quem administra org.
- **ALTA — PII**: vendedor exportava CSV com nome/e-mail/CPF de todos.
  listOrders/participants/exports agora exigem FINANCE_VIEW.
- **ALTA — caixa**: repasse PAGO era contado como reservado E debitado
  (dupla subtração); e o repasse automático marcava PAGO sem debitar
  (dinheiro saía sem baixar saldo → risco de sacar 2×). Reservado agora é
  só PENDING e todo repasse concluído lança PAYOUT_DEBIT idempotente.
- **Funcionais**: papéis "Gestor do evento"/"Check-in" tomavam 403 ao
  listar eventos (painel inutilizável); admin tomava 403 no check-in ao
  vivo; apagar pixel não removia no servidor (checkout seguia disparando);
  "Sem categoria" era no-op; dashboard não devolvia mapsUrl.
API 42/42 · worker 6/6 · build 14/14.
⚠️ PRODUÇÃO ESTAVA EXPOSTA (rotas no ar desde f9ccb49) — deploy urgente.

**Promoter v3 + barreira de entrada (2026-08-11)** — modelo desenhado com
o Arthur ANTES de construir (Casa → Promoter → Vendedor):
- **Promoter e vendedor são PESSOAS** (conta simples de e-mail/OTP), não
  organizações: convite por e-mail cria a conta na hora. Não exige conta
  de produtor nem banco — barreira de entrada derrubada.
- **Comissão definida pela CASA**: NONE (só contabiliza — dinheiro fica
  100% com a casa, sacável normal), PERCENT (% do ingresso) ou FIXED
  (R$ por ingresso). Split cai na **carteira do PROMOTER**; o VENDEDOR
  nunca recebe pela plataforma, só contabiliza.
- **LedgerAccount agora aceita userId** (carteira de pessoa). Ao completar
  o cadastro e virar produtor, a carteira MIGRA para a organização com
  histórico e datas de maturação intactos ("a mesma conta cresce") — daí
  usa o motor de saque v2 sem regra nova.
- **Links em cascata**: ?pr= (promoter) e ?vd= (vendedor, que implica o
  promoter dele); promoter vence SalesPartner antigo (?p=), sem comissão
  dupla. Visibilidade: vendedor vê o seu, promoter vê por vendedor, casa
  vê por promoter.
- Migração promoter_hierarquia_carteira_usuario (zera vínculos antigos —
  feature nova, sem uso real) + telas do painel (casa convida/acompanha;
  promoter convida vendedores e copia link; vendedor aceita e copia link).
Testes (5): sem comissão o dinheiro fica com a casa e a contagem funciona
em cascata; FIXED × ingressos na carteira do promoter (vendedor sem
carteira); PERCENT via link direto; convite só da pessoa convidada;
migração da carteira ao virar produtor. API 45/45 · worker 6/6 · build
14/14. Revisão adversarial rodando.

**Promoter v3 + correções da revisão adversarial (2026-08-11)** —
hierarquia Casa → Promoter(pessoa) → Vendedor, conciliada com a queda da
barreira de entrada (conta simples vende; Pix só no saque):
- **PromoterLink agora aponta para PESSOA** (promoterUserId), não org.
  Convite por e-mail cria conta simples na hora. Comissão definida pela
  CASA: NONE (só contabiliza — dinheiro fica todo com a casa) / PERCENT /
  FIXED por ingresso. **PromoterSeller** (nível 3) com link próprio (?vd=);
  vendedor NUNCA recebe pela plataforma, só contabiliza.
- **Carteira de usuário** (LedgerAccount.userId): promoter comissionado
  acumula sem ser produtor; ao completar o cadastro, a carteira MIGRA para
  a organização dele e cai no motor de saque v2 (mesma conta subindo de
  nível).
- Cascata de visibilidade: vendedor vê o seu; promoter vê por vendedor;
  casa vê por promoter. Atribuição: vendedor > promoter > atlética antiga.
- **Correções da revisão adversarial (19 agentes)** — 2 CRÍTICAS + 3 ALTAS,
  todas com teste de regressão (revisao-promoter-v3.test.ts):
  · CRÍTICA: split e clawback resolviam a carteira do promoter de formas
    diferentes — depois da migração o estorno não achava a carteira e a
    casa ficava NEGATIVA no valor da comissão (e comissões novas caíam em
    carteira órfã). Agora há UMA função (resolvePromoterWallet: org do
    promoter → carteira pessoal) usada pelos dois.
  · CRÍTICA: estornos parciais não tinham teto ACUMULADO — dois de R$ 60
    num pagamento de R$ 100 mandavam R$ 120 ao comprador. assertRefundWithinCap
    soma os REFUND_DEBIT e barra em todos os caminhos (produtor, backoffice,
    casa).
  · ALTA: estorno parcial não devolvia comissão — agora volta PRO-RATA.
  · ALTA: comissão FIXA sem teto (cupom + fixo deixava a casa negativa) —
    limitada ao valor dos ingressos da venda.
  · ALTA: last-click não limpava os outros canais (slug velho de vendedor
    vencia clique novo) — capturar um canal apaga os demais.
  · ALTA: venda no PDV creditava madura, furando a janela — agora usa a
    mesma maturação D+2 úteis pós-evento.
API 49/49 · worker 6/6 · build 14/14. Pendente: telas do painel (promoter/
vendedor) e integração Mercado Pago (Pix) + testes de carga.

**Promoter v3 + Portaria por conta (2026-08-11)** — hierarquia e acesso
alinhados ao padrão de mercado, com revisão adversarial (19 agentes) que
achou 2 CRÍTICOS do próprio código novo — todos corrigidos e testados:
- **Hierarquia Casa → Promoter(pessoa) → Vendedor**: promoter deixou de ser
  organização e virou PESSOA (conta simples basta — derruba a barreira de
  entrada); PromoterSeller é o nível 3 (link próprio, só contabiliza, nunca
  recebe). Comissão definida pela casa: NONE (dinheiro fica com ela) /
  PERCENT / FIXED por ingresso. Convite por e-mail nos dois níveis, aceite
  pela própria pessoa. Atribuição em cascata: ?vd= implica o promoter;
  promoter vence atlética antiga.
- **Carteira de USUÁRIO** (LedgerAccount.userId): promoter comissionado
  recebe sem ser produtor; ao completar o cadastro, a carteira migra para a
  organização dele com o saldo.
- **CRÍTICO corrigido**: split e clawback resolviam a carteira de formas
  diferentes — depois da migração o estorno não achava a carteira e a casa
  ficava NEGATIVA no valor da comissão (e a próxima venda criava carteira
  órfã). Agora há um resolvedor único (organização do promoter → carteira
  pessoal), usado pelos dois.
- **CRÍTICO corrigido**: estornos parciais não somavam — dois de R$ 60 num
  pagamento de R$ 100 mandavam R$ 120 ao comprador. Teto ACUMULADO em todos
  os caminhos (produtor, backoffice, casa).
- **ALTAs corrigidas**: clawback proporcional no estorno parcial; comissão
  FIXA limitada ao valor dos ingressos; PDV passou a respeitar a janela
  D+2 pós-evento; last-click real entre canais (capturar um limpa os outros).
- **Portaria por CONTA** (padrão Sympla): a lista de eventos vem da
  PERMISSÃO da pessoa (antes o app listava os 50 eventos PÚBLICOS da
  plataforma inteira!); dono/admin e operador entram sem PIN, cada
  dispositivo com credencial nomeada por pessoa (histórico e revogação
  individuais); um evento só = entra direto; PIN vira plano B explícito.
  GET /v1/validator/my-events + POST /v1/validator/sessions/account.
API 51/51 · worker 6/6 · build 14/14.

**Mercado Pago + arquitetura para 1.000 compras/min (2026-08-11)** —
pedido do Arthur (dobro do pico falado) e defesa contra o incidente do
projeto antigo ("gateway recusando por volume"):
- **Adapter Mercado Pago**: Pix (QR + expiração), cartão via token,
  estorno total/parcial, getStatus e WEBHOOK com assinatura HMAC-SHA256
  (`x-signature` ts/v1 sobre o manifesto id;request-id;ts) — fail closed
  sem segredo. Idempotência nativa via X-Idempotency-Key = retry nunca
  cobra duas vezes.
- **Roteamento por MÉTODO**: PAYMENTS_PROVIDER_PIX / _CARD. Plano: Pix no
  MP (~0,99% percentual — é o que viabiliza a taxa de R$ 1 do Arthur sem
  prejuízo) e cartão no Asaas (tarifa melhor). Vazio = PAYMENTS_PROVIDER.
- **FAILOVER por método** (PAYMENTS_FALLBACK_PIX/_CARD): se o primário
  cair ou recusar no meio do pico, a venda migra sozinha para o reserva e
  o Payment registra o provedor que REALMENTE cobrou. Sem reserva
  configurado, o erro sobe (não engole falha em silêncio).
- **Diagnóstico do incidente antigo** (correção do que a Amanda relatou):
  antifraude recusa CARTÃO, não Pix. No Pix do MP o que existe é limite/
  retenção de conta nova com volume alto e rate limit (429). A defesa real
  é: (a) o navegador NUNCA fala com o gateway — o status vem do nosso banco;
  (b) 1 chamada por compra = ~17 req/s a 1.000/min, longe do limite; (c)
  failover automático; (d) Pix direto no banco como plano de margem.
- **Carga**: estoque já usa UPDATE atômico condicional (sem corrida);
  connection_limit 10→20 por instância (3 réplicas de api + worker = 80,
  dentro do max_connections 100 do Postgres); sala de espera segue como
  válvula do pico.
Testes: mapeamento de status, webhook (válido/adulterado/sem segredo),
roteamento por método e FAILOVER com provedor quebrado.
API 53/53 · payments 17/17.

**MP homologado com credenciais REAIS (2026-08-11)** — Arthur mandou as
chaves de PRODUÇÃO (`APP_USR-...`, conta da Amanda, id da conta omitido) e o
segredo do webhook. Provado ao vivo, não só em teste:
- conta ativa com Pix habilitado; cobrança real de R$ 1 criada e cancelada
  (id 173307140146);
- nosso adapter criou cobrança de verdade (externalId 172391870923) com QR
  Pix válido e `getStatus` PENDING;
- assinatura do webhook com a chave real: **aceita**; assinatura forjada:
  **recusada**.
- plumbing confirmado: `POST /v1/webhooks/payments/mercadopago` chega no
  worker e resolve pelo adapter registrado.
⚠️ **Achado ao rodar a bateria**: com o roteamento por método no `.env`
local, os TESTES passaram a criar cobrança no Mercado Pago de PRODUÇÃO
(3 falhas). Duas correções: roteamento saiu do `.env` local (vive só na
produção/EasyPanel) e o helper de teste agora força `mock` e limpa
PAYMENTS_PROVIDER_PIX/_CARD/_FALLBACK antes de qualquer teste subir —
provado com as variáveis apontando para o MP e a suíte ainda 53/53.
⚠️ Falta: variáveis do MP no Environment do EasyPanel + deploy, e o teste
de carga com k6.

**Bateria de USABILIDADE nos 4 papéis — 4 workflows simultâneos (2026-08-12)**
— pedido do Arthur (vendas abrem AMANHÃ): testar usabilidade de cliente,
produtor, promoter e super-admin, corrigir tudo. Rodei 4 workflows em paralelo
(cada um auditando+corrigindo o seu frontend, reportando patches de backend que
eu apliquei central). Achados REAIS corrigidos:
- **Super-admin**: a fila de reembolsos do comprador NÃO tinha tela (backend
  pronto) — pedidos de casas PADRÃO ficavam PENDING invisíveis. Tela /reembolsos
  criada (aprovar/recusar, total/parcial) + estorno parcial na tela de Pedidos.
  Backend: approveRefundRequest com assertAdmin-primeiro + audit log.
- **Produtor** (6): catálogo não configurava feeMode/máx-por-pedido/nominal/CPF
  (componentes existiam, nunca renderizados → todo lote nascia BUYER); rótulos
  de papel divergiam do RBAC ("finance" = "Gestor do evento"); sem UI para
  convidar equipe interna (modal existia, nunca renderizado); antecipação de
  saque inalcançável (botão travado quando disponível=0); "Sem categoria" no-op
  (mandava undefined); % de comissão sem teto de 50%. Backend: dashboard expõe
  feeMode/nominal/requiresCpf.
- **Promoter**: quem foi convidado e ainda não é produtor caía no /onboarding e
  NUNCA chegava à caixa de convites — fluxo morto para o público-alvo.
  resolveHomePath leva a /organizacoes quando há convite pendente. Atribuição e
  todo o caminho do dinheiro (comissão→split→carteira pessoal→clawback)
  confirmados corretos e idempotentes.
- **Cliente** (5): cartão aprovado sem feedback + botão reclicável → 2ª cobrança
  (agora trava + destrava se recusado depois); telefone opcional sem
  normalização travava a compra; sala de espera presa em EXPIRED; /ingressos sem
  guarda de evento encerrado; "reenviar" com erro enganoso.
Validação: `tsc --noEmit` limpo nos 3 frontends; build da API verde com os
patches. Suíte de integração continua não rodando localmente (queues/memória).
⚠️ **Gaps documentados, NÃO corrigidos (risco/escopo)**: (1) evento GRÁTIS (R$0)
é impossível de finalizar (mínimo de R$5 barra e não há caminho de pedido total
zero) — exige mudança coordenada backend+cliente não testável agora; **NÃO
publicar lote grátis até fechar** (não afeta evento pago de amanhã). (2)
preferências de notificação não persistem no servidor (PATCH /v1/me é 404, cai
em localStorage). (3) convite de promoter não dispara e-mail (o roteamento já
destrava quem loga; a casa avisa o promoter direto por ora).

**Fechamento da bateria — clusters restantes em paralelo (2026-08-12)** —
pedido do Arthur: corrigir TODAS as falhas do trajeto principal, podendo usar
mais de um workflow simultâneo. Eu peguei o cluster mais crítico (gateway/
webhook) e disparei 2 workflows em paralelo (finanças e atribuição).
- **Gateway/webhook (2 CRÍTICOS, eu)**: (a) estorno/chargeback do Mercado Pago
  nunca chegava — o webhook do MP só traz o id e virava no-op, e a
  reconciliação não reconsulta pagamento PAID; agora `resolveViaGetStatus`
  marca o evento e o worker busca o status REAL via getStatus. (b) webhook
  fora de ordem (REFUNDED antes do PAID) virava no-op e o PAID confirmava com
  o dinheiro já devolvido; agora relança para retry (o PAID processa primeiro).
  (c) idempotência passou a ser por EFEITO (só é duplicado se já PROCESSADO) —
  corrige o at-most-once que perdia evento em falha transitória.
- **Atribuição de promoter (workflow, CRÍTICO)**: os links ?pr=/?vd= caíam na
  HOME, que não capturava — e a navegação descartava a query, então a comissão
  do promoter era SEMPRE zero (o ?p= funcionava porque aponta para /evento/
  slug?p=). Fix só no front: a home passa a capturar no mount. Teste 7/7.
- **Rechecagem de saldo no saque (workflow)**: a aprovação criava o Payout com
  o valor de QUANDO foi pedido, sem rechecar o saldo de agora — se caísse na
  janela de análise (estorno), pagava a mais e a casa ficava negativa. Agora
  recomputa o disponível na aprovação (mesma fórmula do pedido) e RECUSA se não
  couber. Lógica validada contra Postgres real (getPayoutAvailability direto).
- **RBAC do saque (workflow, decisão consciente de NÃO mexer)**: `FINANCE_VIEW`
  guarda o saque (ação de dinheiro), mas o destino é sempre a conta bancária
  PRÓPRIA da org — não é roubo. Mudar o RBAC exigiria recompilar `@borafest/auth`
  (runtime usa o dist); trocar a guarda sem recompilar deixaria NINGUÉM sacando
  hoje. Fica documentado o procedimento seguro pós-evento (add FINANCE_WITHDRAW
  → recompilar auth → só então trocar a guarda).
⚠️ **Ambiente local**: build de TODOS os pacotes passa (API inclusive), o
cluster de transferência (4/4) e o de atribuição (7/7) rodaram verde, e a
lógica do saldo foi validada contra Postgres real. A suíte de INTEGRAÇÃO
completa não roda nesta máquina — o agente isolou que importar `@borafest/
queues` (Redis/BullMQ) trava o carregamento sob pressão de memória (importar
só `@borafest/database` roda em <1s). Rodar a suíte em CI/ambiente limpo antes
de fechar. Pendência real que sobra (não-bloqueante, pré-existente): antecipação
com amount==disponível não reserva a taxa, deixando o caixa levemente negativo
pelo valor da taxa — pós-evento.

**Bateria adversarial nos 3 papéis — cliente/organizador/admin (2026-08-12)**
— pedido do Arthur: rodar uma bateria caçando falhas e corrigir cada uma
retestando. Auditoria multi-agente (23 agentes, achar→verificar
adversarial) + jornada REAL rodada ao vivo (cadastro→evento→lote→publicar→
reserva→pedido→Pix mock→webhook→FULFILLED). 9 achados confirmados (0
refutados). Corrigidos por cluster de causa raiz:
- **Roubo de ingresso por transferência (CRÍTICO, IDOR)**: quem RECEBIA um
  ingresso de presente ganhava junto o `orderPublicToken` do pedido inteiro
  (a carteira devolvia o token em TODO ingresso). Com ele via os QRs dos
  demais ingressos do comprador, lia contato e transferia os outros para si;
  a rota de transferência nem tinha SessionGuard. Causa raiz: autorização
  amarrada ao segredo estático do pedido, não ao dono atual. Fix: carteira só
  entrega o token ao COMPRADOR; transferência exige sessão e valida DONO
  ATUAL; visão por token do pedido e PNG escondem ingresso já transferido.
  Testes: normal, estranho barrado, roubo bloqueado, sem clawback do
  comprador — 4/4. (Frontend perfil + pedido ajustados para mandar a sessão.)
- **Contabilidade de estorno assíncrono (CRÍTICO)**: Asaas ACEITA o estorno e
  responde "PENDING" (cartão e Pix). A chamada antiga `applyGatewayStatus
  ("PENDING")` era no-op → dinheiro saía, ledger intacto, comissão sem
  clawback, pagamento preso em REFUND_PENDING e o cap de estorno achava que
  nada tinha voltado (liberando estorno em dobro). Fix: como nós sabemos o
  valor e o gateway se comprometeu, aplica a contabilidade na hora com o valor
  exato (execute-refund.ts e orders.service.ts). Webhook posterior é
  idempotente.
- **Estorno de PDV sem teto acumulado (dinheiro)**: sem gateway não passava
  pelo refund-cap; dois parciais de R$60 num pedido de R$100 devolviam R$120.
  Fix: soma o já devolvido antes de aceitar.
- **Corrida expiração×conversão → oversell (ALTO)**: o worker de expiração de
  reserva lia o status FORA da transação e sobrescrevia CONVERTED→EXPIRED sem
  guarda, liberando estoque de pedido pago. Fix: `updateMany WHERE
  status=ACTIVE` dentro da transação e só libera se casou — espelha o padrão
  já provado do expire-orders.ts.
- **Webhook sem retry (ALTO)**: fila `payment-webhook-processing` tinha
  attempts=1; falha transitória (deadlock, blip) perdia o evento pra sempre.
  Fix: attempts=6 com backoff exponencial.
⚠️ **Ambiente de teste local degradou no fim da sessão** (RAM ~17MB livre,
node_modules com leitura corrompida sob pressão de memória) — o cluster de
transferência rodou 4/4 antes disso; os demais compilam e espelham padrões
provados. Rodar a suíte completa num ambiente limpo (CI/máquina descansada)
antes de fechar. Achados de estorno/chargeback fora de banda (MED do Pix,
painel do gateway) e rechecagem de saldo na aprovação de saque ficam como
pendências pós-lançamento (janelas estreitas, sistema tolera com
netting).

**Saque travado sem saída — PENDING_VERIFICATION (2026-08-12)** — o Arthur
entrou no backoffice novo, viu as 4 casas reais em `PENDING_VERIFICATION` e
perguntou por quê. Investigando: é o default do schema, **e nada no sistema
promovia para ACTIVE**. O único caminho era `unblockOrganization`, e na tela
esse botão só aparece para quem está `BLOCKED`. Consequência em produção:
a casa vende, o dinheiro entra e o saque fica travado **para sempre** — trava
o autoatendimento no painel dela (`finance.service.ts`) e o repasse criado
pelo backoffice (`admin.service.ts`) — sem nenhum botão que resolvesse.
Teria estourado no primeiro pedido de saque depois do evento do dia 12.
- `POST /v1/admin/organizations/:id/approve` + seção na tela da organização,
  visível exatamente no estado que antes não tinha ação nenhuma.
- Aprovar **não** passa por cima de bloqueio (BLOCKED continua exigindo
  desbloqueio explícito) e fica na auditoria como `admin.organization.approve`.
- Testes: pendente barra repasse → aprova → só esbarra em saldo; aprovar
  bloqueada é recusado; quem não é staff não aprova. API 56/56, build 14/14.

**Acesso do dono ao backoffice (2026-08-11)** — pergunta do Arthur ("como
eu dono do sistema acesso meu painel?") expôs um buraco: `platformRole`
existia só no banco. Não havia tela, endpoint nem script para conceder —
ou seja, **ninguém conseguia entrar em admin.borafest.com.br** sem rodar
SQL na mão na produção. Era a pendência "usuário ADMIN de produção" que
nunca tinha sido fechada.
- Correção: o seed do boot (já rodava, era só roles) promove a ADMIN os
  e-mails de `PLATFORM_ADMIN_EMAILS` (vírgula). Idempotente e NÃO rebaixa:
  tirar da lista não remove acesso (remoção é ato deliberado). Login segue
  por OTP no e-mail — quem não recebe o código não entra.
- Testado: conta existente promovida com dados preservados, conta nova
  criada já ADMIN, maiúscula/espaço normalizados, 2ª execução sem efeito,
  e **login completo no navegador** até Organizações com o crachá (ADMIN).
- Achado de bônus (só dev): a API subia muda e sem escutar porque o
  `UPLOADS_DIR` padrão (`/repo/uploads`, do container) não é criável fora
  do Docker. Em produção não afeta — o compose define o caminho e o volume.

**Pendências de homologação**: ativar webhook no painel Asaas → compra real
de R$ 1 → estorno de teste → usuário ADMIN de produção. Depois: chave Resend
(e-mail real) e Meta WhatsApp. Repo ainda público — Amanda vai adicionar a
deploy key do EasyPanel e privar.

### Onde estamos (2026-07-24, verificação de estado)

- **Handoff v1 (docs/design) implementado nas 4 superfícies**: Site Público
  desktop + hotsite com seleção sticky, App do Comprador (PWA com manifest e
  service worker), Painel do Produtor completo, App de Validação como PWA em
  `/portaria` (além do RN antigo em `apps/mobile-checkin`).
- **Saúde**: `pnpm build` 14/14 e `pnpm test` 24/24 verdes; API, worker e os 3
  frontends rodando em localhost (3333/3000/3001/3002).
- **2 bugs de build corrigidos nesta verificação**: (1) `NODE_ENV` vazava do
  `.env` para o `next build` via `globalPassThroughEnv` do turbo, fazendo o
  admin quebrar no prerender com runtime de dev; (2) dev server concorrendo
  pelo `.next` durante o build (limpar `.next` + parar dev antes de buildar).
- **Bloqueios de lançamento continuam externos**: conta PSP Pagar.me (chaves),
  provedor real de e-mail/WhatsApp, e VPS+domínio para subir.

### Sessão C7/C8 — Vendas (pedidos + reembolso + PDV) e Financeiro (2026-07-24, Claude)

- **Vendas** (`apps/producer/app/eventos/[eventId]/vendas/page.tsx`, nova):
  aba "Pedidos" com tabela (comprador, itens, status, total, criado/pago em)
  paginada e filtro por status, reusando `GET /v1/events/:eventId/orders`
  (já existia em `dashboard.service.ts`, só não tinha UI). Clique na linha
  abre painel lateral com detalhe (itens/lote, pagamento, ingressos) e ação
  "Reembolsar" (total ou parcial + motivo). Aba "PDV" registra venda
  presencial (lote + nome/documento/e-mail do comprador) já paga.
- **Endpoints novos no backend** (todos org-scoped via `OrgAccessService`,
  seguindo o mesmo padrão de `dashboard.controller.ts`/`finance.controller.ts`
  — nunca `platformRole=ADMIN`):
  - `GET /v1/orders/:orderId/detail` (`FINANCE_VIEW`) — detalhe completo do
    pedido para o painel.
  - `POST /v1/orders/:orderId/refund` (`ORDER_REFUND`) — equivalente
    org-scoped do `admin.refundOrder`: se o pedido tem pagamento real
    (Pix/cartão) chama o gateway como o fluxo admin; se é uma venda PDV
    (sem `Payment`222q, "pagã em dinheiro") faz o estorno manualmente no ledger
    e cancela os ingressos emitidos (reembolso total).
  - `POST /v1/events/:eventId/pdv-orders` (`EVENT_CREATE`, mesmo permission
    usado pelas cortesias) — cria a venda manual: reserva+confirma estoque
    na mesma transação, pedido já `PAID`, credita o ledger
    (`SALE_CREDIT`/`PLATFORM_FEE`, taxa calculada como Pix por não passar
    por gateway) e dispara o outbox `order.paid` — o worker emite os
    ingressos exatamente como numa compra online (mesmo caminho de
    cortesias, mas com valor real).
  - Contratos novos em `packages/contracts/src/orders.ts`
    (`pdvOrderSchema`/`PdvOrderInput`); reembolso reusa `refundOrderSchema`
    já existente em `admin.ts` (mesmo shape, sem duplicar).
- **Financeiro** (`apps/producer/app/organizacoes/[orgId]/financeiro/page.tsx`):
  restyle completo (KPIs de saldo/disponível, tabela de lançamentos com
  rótulos em PT-BR, tabela de repasses, formulário + lista de dados
  bancários). Endpoint novo `GET /v1/organizations/:id/payouts`
  (`finance.controller.ts`/`finance.service.ts`, permissão `FINANCE_VIEW`)
  — somente leitura; criação/marcação de repasse continua exclusiva do
  backoffice admin (`admin.controller.ts`), conforme decisão registrada no
  prompt (produtor não tem botão de "solicitar repasse").
- `npx tsc --noEmit -p .` limpo em `apps/api` e `apps/producer` (erros
  pré-existentes em `apps/api/src/__tests__/*.test.ts` não relacionados a
  esta mudança — assinatura antiga de um helper de teste).
- Nota: durante esta sessão outra sessão paralela também mexeu em
  `apps/producer/lib/api.ts`/`app/eventos/[eventId]/page.tsx` (C9); as
  duplicatas de `ordersApi`/`payoutsApi` que apareceram foram resolvidas
  mantendo uma única definição de cada.

### Sessão C9 — Participantes/Check-in ao vivo/Divulgue/Ajuda (2026-07-24, Claude)

- **Participantes** (`apps/producer/app/eventos/[eventId]/participantes/page.tsx`):
  restyle completo pro padrão rounded-2xl/border-line/bg-surface das outras
  telas, badges de status (`TicketStatus`: ISSUED/ACTIVE/CHECKED_IN em
  success, TRANSFERRED em muted, CANCELED/REFUNDED em danger) e busca
  client-side por nome/e-mail/código. Funcionalidade existente (listar via
  `dashboardApi.participants`, exportar CSV) preservada.
- **Check-in ao vivo standalone**
  (`apps/producer/app/eventos/[eventId]/checkin-ao-vivo/page.tsx`, nova):
  contador grande + barra de progresso + check-ins por portão, usando
  `GET /v1/events/:id/checkin-live` (que já expõe `byCheckinPoint` agrupado
  por `checkinPointId`) cruzado com `validatorConfigApi.listCheckinPoints`
  pra mostrar o nome do portão. **Gap conhecido**: a API não expõe um feed de
  check-ins individuais recentes (só contagem agregada por portão), então a
  tela não fabrica uma lista de "últimos check-ins" — ficou fora do escopo
  real do backend.
- **Divulgue** (`apps/producer/app/eventos/[eventId]/divulgue/page.tsx`,
  nova): link público do hotsite (`{CHECKOUT_URL}/evento/{slug}`, mesmo
  padrão já usado na seção Publicação da página do evento), botão copiar,
  texto pronto pra compartilhar e atalhos WhatsApp/X/Facebook. Sem QR: a
  única lib de QR do monorepo é `react-native-qrcode-svg` (só React Native,
  não roda no browser) — não valia adicionar dependência nova só pra isso,
  então ficou copiável/compartilhável apenas, como previsto no plano como
  fallback aceitável.
- **Ajuda** (`apps/producer/app/ajuda/page.tsx`, nova): FAQ estático
  (repasses, reembolso, check-in, cortesias, cupons, publicação, divulgação)
  e contato de suporte. Link "Ajuda" adicionado no `Nav.tsx` sem mais
  mudanças estruturais.
- Links adicionados na página do evento
  (`apps/producer/app/eventos/[eventId]/page.tsx`) para as duas telas novas.
- `npx tsc --noEmit -p .` limpo em `apps/producer` depois das mudanças.

### Sessão de pré-lançamento (2026-07-23, Arthur + Claude)

- **Verificação Ed25519 REAL no app de check-in** (fecha a limitação assumida
  da 1ª entrega): novo `src/qr/verifyTicketToken.ts` com `@noble/curves`
  (JS puro, roda no Hermes) — extrai a chave crua do PEM SPKI do manifesto e
  verifica a assinatura localmente; QR forjado é recusado **mesmo offline**.
  Compatibilidade cruzada provada (servidor assina com node:crypto → app
  verifica com noble; adulterado/chave errada rejeitados) e virou passo do CI.
- **Infra de produção** (`infra/docker/`): `Dockerfile.backend` (targets
  api/worker, prisma generate no build), `Dockerfile.web` (parametrizado por
  APP, Next standalone — `output: "standalone"` adicionado aos 3 apps),
  `docker-compose.prod.yml` (postgres+redis com healthcheck, serviço
  `migrate` one-shot antes de api/worker, 3 fronts, **Caddy com HTTPS
  automático** por domínio), `Caddyfile`, `.env.production.example`,
  `.dockerignore`. Compose validado com `config`.
- **CI GitHub Actions** (`.github/workflows/ci.yml`): install → prisma
  generate → build → testes unitários → typecheck do mobile → verificação
  cruzada do QR.
- **`docs/projeto/DEPLOY.md`**: passo a passo de VPS (DNS, subir, atualizar,
  seed, webhook Pagar.me, backup/restauração) + pendências conhecidas.
- **`docs/projeto/PLANO-DE-TESTES.md` (RASCUNHO para revisar com o Arthur)**:
  §22 completo mapeado em 6 blocos com status real (o que já passou em
  2026-07-23, o que é parcial, o que trava em celular/VPS/conta PSP) e ordem
  sugerida de execução.

### Bloco D — restyle do app de validação (2026-07-24, Amanda + Claude)

Implementado o Bloco D do `BACKLOG-PROTOTIPO.md` inteiro em `apps/mobile-checkin`,
restyle sobre a lógica existente (device auth, manifest sync, fila offline,
verificação Ed25519) sem tocar nela:

- **D1** — `PinLoginScreen.tsx`: PIN vira dots (preenchido/vazio) + teclado
  numérico 3×4 (`Animated` para o shake em PIN errado), mantendo o campo de
  ID do evento (a sessão do validador exige `eventId`+`pin` juntos — não dá
  para tirar sem mudar a API) e o fluxo `api.createValidatorSession` intacto.
- **D2** — `HomeScreen.tsx` restyled (tema dark/roxo, `src/theme/colors.ts`
  novo) + `CameraPrimingScreen.tsx` novo: pede permissão da câmera antes de
  abrir o scanner, com tela amigável de negada + atalho para configurações
  do aparelho (`Linking.openSettings`).
- **D3** — `ScannerScreen.tsx`: moldura com cantos + scanline animada
  (`Animated.loop`), chip de status online/offline com contagem da fila
  (deriva do retorno `offline` de cada tentativa de check-in + polling do
  sqlite local), botão de lanterna via `enableTorch` do `expo-camera`.
- **D4** — `ResultBanner.tsx` virou visão full-screen por estado (verde
  válido/âmbar já-usado com horário do check-in original/vermelho
  inválido-cancelado), com nome, tipo de ingresso e código. Isso exigiu
  estender `CheckinAttemptResult` (`attemptCheckin.ts`) com `ticketType` e
  `previousCheckinAt` vindos do `CheckinResponse` já retornado pela API —
  nenhuma mudança na verificação Ed25519.
- **D5** — `ManualSearchScreen.tsx` restyled; `SyncSummaryScreen.tsx` novo
  (pendentes na fila, hora da última sync via `meta.lastSyncAt`, lista dos
  check-ins recentes deste aparelho via `listRecentCheckins` novo em
  `database.ts`); `PrivacyScreen.tsx` novo (texto estático LGPD).
  **Gap real encontrado**: `POST /v1/checkins/:id/reverse` usa
  `SessionGuard` (login do produtor), não `ValidatorDeviceGuard` — o
  aparelho de portaria só tem token de dispositivo, então não consegue
  chamar esse endpoint. Como o controller de check-ins está fora do escopo
  desta sessão (outros agentes mexendo em `apps/producer`/`apps/api`), o
  botão "Reverter" do resumo explica isso ao usuário em vez de tentar
  reverter — reversão continua só pelo painel do produtor. D5 marcado 🟡
  no backlog por causa disso.
- `npx tsc --noEmit` em `apps/mobile-checkin` passou limpo depois das
  mudanças. **Não foi possível testar em aparelho/emulador real** nesta
  sessão — validação é só de tipos/lógica, não visual.

### Validação em navegador real (2026-07-23, Arthur + Claude)

A pendência "abrir os 3 frontends num navegador de verdade" foi executada:

- **Checkout** (`:3000`): compra completa CLICADA — página do evento (taxa
  transparente) → +2 ingressos → checkout convidado → QR Pix na tela →
  webhook mock aprovado → **a página avançou sozinha para a carteira** com os
  2 ingressos (QR, código, lote). Reenvio funcionando com rate-limit exibido
  ao usuário.
- **Painel do produtor** (`:3001`): login OTP real (código do log da API) →
  organizações → evento → catálogo (6/100 vendidos, consistente) → dashboard
  (R$ 528, 4 FULFILLED/2 EXPIRED, 1 CHECKED_IN) → participantes → portaria
  (portão, gerar PIN, aparelho BLOCKED do teste de bloqueio remoto) →
  financeiro (SALE_CREDIT R$ 176,00 + PLATFORM_FEE −R$ 8,78 = **4,99%
  aplicado ao vivo**).
- **Backoffice** (`:3002`): login OTP com `platformRole=ADMIN` → organizações
  → busca de pedidos por e-mail com ações reenviar/estornar → saúde das filas
  (contadores reais das 5 filas + outbox) → auditoria (checkin.reverse do
  teste E2E visível).
- **🐛 Bug real encontrado e corrigido nos 3 apps**: os helpers `lib/api.ts`
  mandavam `Content-Type: application/json` SEMPRE, inclusive em POST sem
  corpo (resend, estorno, bloqueio, marcar pago…) — o Fastify rejeita JSON
  declarado e vazio com 400 antes de chegar ao controller. Corrigido: o
  header só vai quando há corpo. Provado antes/depois via curl.

### Onde paramos

- **Núcleo da Fase 4 pronto e testado a nível de código** (tudo backend):
  - Schema: `payments`, `payment_events`, `webhook_deliveries`, `tickets`,
    `event_signing_keys` + janela de pagamento no pedido
    (migration `20260723054509_payments_tickets_webhooks`).
  - `packages/payments`: interface `PaymentGateway` (§11) + `MockGateway`
    (webhook HMAC) + registry + `applyGatewayStatus` (transições idempotentes,
    compartilhado por API e worker).
  - `packages/tickets`: QR Ed25519 (`BF1.<payload>.<assinatura>`) + código humano.
  - API: `POST /v1/orders/:id/payments/pix|card` (Idempotency-Key),
    `POST /v1/webhooks/payments/:provider` (assinatura verificada, payload bruto
    salvo, dedupe por evento), `GET /v1/orders/:token/tickets`, `GET /v1/me/tickets`.
  - Worker: outbox (emissão exatamente-uma-vez, estorno automático de pagamento
    órfão, revogação por estorno/chargeback), reconciliação de pagamentos,
    expiração de pedidos (libera estoque reservado).
  - **Mudança de semântica**: pedido não confirma mais venda na criação; estoque
    fica em `reserved_count` até o pagamento aprovar (webhook) — `sold_count` só
    no PAID. Janela de pagamento: 15 min.
- **Testes executados e passando** (ver §22 da arquitetura):
  fluxo Pix completo até FULFILLED com 2 tickets; webhook duplicado (no-op);
  assinatura inválida (401); cartão aprovado/recusado; replay de Idempotency-Key
  (mesma resposta, 1 pagamento só) e key reusada com payload diferente (422);
  pagamento aprovado APÓS pedido expirar → estorno automático (bug real
  encontrado e corrigido no teste); QR verificado criptograficamente e
  adulteração rejeitada; 10 compradores concorrentes em lote de 3 → exatamente
  3 reservas, zero overselling.
- **Pesquisa de gateways concluída** — ver
  [`pesquisa-gateways-2026-07.md`](pesquisa-gateways-2026-07.md).
  Recomendação: **Pagar.me primário** (split nativo com hold-até-KYC via status
  do recebedor; Pix 1,19%; crédito 4,39%) + **Asaas fallback** (Pix fixo R$1,99,
  cartão 2,99%+R$0,49; limites de onboarding no começo). Taxa BoraFest sugerida:
  **Pix 4,99% (piso R$2,49) / cartão 6,99%**, blended ~5,6% — abaixo de Sympla
  (~12%), Even3/Ingresse (10%) e challengers (7,99%).
  **⏳ Aguardando o OK do Arthur para fechar o provedor e escrever o adapter real.**

### Decisões tomadas (2026-07-23)

- ✅ **Taxa BoraFest ao produtor CONFIRMADA pelo Arthur**: Pix **4,99%**
  (piso R$2,49/ingresso), cartão **6,99%**, juros de parcelamento repassados ao
  COMPRADOR, boleto R$3,49 repassado ao comprador. Headline: "a partir de 4,99%
  no Pix, teto de 6,99%". Estrutura híbrida (%+piso fixo) também por prudência
  jurídica (entendimento Procon-SP vs. taxa percentual pura).
- ✅ **Gateway primário CONFIRMADO pelo Arthur: Pagar.me** (2026-07-23), com a
  condição de ficar **fácil de trocar** — atendida pela interface
  `PaymentGateway` + registry (`PAYMENTS_PROVIDER` escolhe o adapter; mock,
  pagarme, e futuros asaas/celcoin convivem). Alternativas descartadas na
  discussão: Mercado Pago (sem custódia própria — repasse direto ao vendedor;
  workaround de "cair na nossa conta" reprovado por risco regulatório e imposto
  sobre faturamento bruto) e Celcoin (não é mais barato em ticket baixo — Pix
  fixo R$1,50 vs 1,19% — e exige orquestrar a trava de KYC na mão).

### Fase 4 — CONCLUÍDA ✅

`PagarmeGateway` real implementado com fatos verificados na doc oficial v5
(auth Basic, `Idempotency-key` literal, QR em `last_transaction.qr_code`,
`card_token`, `DELETE /charges` p/ estorno, webhook SEM HMAC — autenticação
Basic do dashboard, fail-closed). 10 testes unitários com fetch stubado.
Troca de provedor = env `PAYMENTS_PROVIDER`.

### Fase 5 (backend) — CONCLUÍDA ✅

- `packages/notifications`: interfaces `EmailSender`/`WhatsAppSender` +
  adapters devlog + registry por env (mesmo padrão dos gateways) + templates
  puros pt-BR testados.
- Tabela `notifications` = fila persistente (PENDING→SENT/FAILED, retry com
  backoff, migration `20260723061545_notifications_contact_phone`).
- Emissão → notificações na MESMA transação do FULFILLED (entrega
  exatamente-uma-vez; e-mail sempre, WhatsApp se houver `contactPhone`).
- Link profundo `WEB_BASE_URL/pedido/:publicToken` (carteira sem conta/app).
- `POST /v1/orders/:publicToken/resend` com limite de 3 notificações/hora.
- Testado de ponta a ponta: fluxo Pix → SENT nos 2 canais no log do adapter,
  link presente, reenvio bloqueado após limite.

### Fases 6/7 (backend do check-in) — CONCLUÍDAS ✅ (lado servidor)

- Schema: `checkin_points`, `validator_credentials` (PIN hasheado),
  `validator_devices` (token hasheado + bloqueio remoto), `checkins`
  (CONFIRMED/CONFLICT/REVERSED, unique device+localSeq), `checkin_sync_batches`
  (idempotência por lote); `Ticket.updatedAt` p/ manifesto delta
  (migration `checkin_validators`).
- Produtor (RBAC): criar/listar portões, gerar credencial PIN (PIN mostrado
  uma única vez, só hash no banco), listar/bloquear dispositivos.
- App validador: `POST /v1/validator/sessions` (PIN → registra aparelho e
  devolve token de dispositivo), refresh de token, manifesto completo e delta
  (`?since=`) com a chave pública Ed25519 do evento.
- `POST /v1/checkins`: QR verificado criptograficamente no servidor, transição
  atômica "primeiro vence" (VALID/ALREADY_USED/INVALID/CANCELED + quem validou
  antes); `POST /v1/checkins/sync` idempotente por (device, batchKey) com
  CONFLICT auditável; reversão com permissão + audit_log; `checkin-live`.
- Testado de ponta a ponta (8 cenários §22): PIN errado 401, QR válido,
  duplicado com identificação do 1º aparelho, QR adulterado, sync com
  conflito, reenvio de lote idêntico sem duplicar, reversão devolvendo o
  ingresso a ACTIVE com auditoria, bloqueio remoto cortando o scan (401).

### Fase 8 — CONCLUÍDA ✅

- Schema: `User.platformRole` (`SUPPORT`/`ADMIN` — equipe interna BoraFest,
  independente das roles de organização) e overrides de taxa por organização
  (`Organization.pixFeeBps/pixFeeFloorCents/cardFeeBps`, null = padrão da
  plataforma) — migration `20260723122219_platform_role_and_org_fees`.
- **Dashboard do produtor** (`apps/api/src/dashboard`, autorizado por
  `PERMISSIONS.FINANCE_VIEW` via `OrgAccessService`, igual ao resto da API):
  `GET /v1/events/:id/dashboard` (receita, pedidos por status, ingressos por
  status, lotes com capacidade/vendido/reservado), `GET /v1/events/:id/orders`
  (paginado), `GET /v1/events/:id/participants` e
  `GET /v1/events/:id/participants/export` (CSV).
- **Backoffice mínimo** (`apps/api/src/admin`, novo `PlatformAccessService`
  em `common/` — `assertStaff`/`assertAdmin`, mesmo padrão do
  `OrgAccessService` mas sem escopo de organização): `GET/POST
  /v1/admin/organizations(/:id/fee|/block|/unblock)`, `GET /v1/admin/events`
  e `POST /v1/admin/events/:id/block`, `GET /v1/admin/orders` (busca por
  publicToken/email/evento), `POST /v1/admin/orders/:publicToken/resend`
  (reaproveita `NotificationsService.resendTickets`), `POST
  /v1/admin/orders/:publicToken/refund` (estorno controlado — reaproveita
  `getGateway().refund()` + `applyGatewayStatus`, o MESMO caminho idempotente
  do webhook, nunca muta status à parte), `GET /v1/admin/webhooks`
  (`WebhookDelivery`) e `GET /v1/admin/queues` (job counts das 5 filas BullMQ
  e contagem do `outbox_events`). Toda ação sensível grava `AuditLog`.
- Completando o §17 (revisão pós-primeira entrega): `POST
  /v1/admin/tickets/:id/block` (bloqueio de ingresso individual — status
  `CANCELED`, idempotente contra ingresso já cancelado/reembolsado) e
  `GET /v1/admin/audit-logs` (visualizar auditoria, filtro por
  entityType/entityId/organizationId).
- Testado de ponta a ponta: dashboard/participantes/CSV com pedido real
  `FULFILLED` (reserva → pedido → Pix mock → webhook assinado → ticket
  emitido); backoffice com usuário `platformRole=ADMIN`: taxa configurada,
  evento/pedido listados, reenvio, estorno controlado (pedido foi a
  `REFUNDED`, pagamento `REFUNDED` via gateway mock — e o worker já revoga o
  ingresso sozinho nesse caso, achado ao testar: `payment_reversed` cancela o
  ticket, mas não devolve estoque), webhook e filas visíveis, bloqueio de
  ingresso ativo (segunda compra completa só para este teste) e consulta de
  auditoria filtrada por `entityType=ticket`.
- Fora do escopo (nota já em MEMORIA.md): estorno/revogação ainda não devolve
  estoque ao lote para revenda — fica para a Fase 9.

### Fase 9 (núcleo) — CONCLUÍDA ✅

- Schema: `ledger_accounts` (1:1 com organização), `ledger_entries`
  (append-only, `amountCents` assinado: positivo=crédito/negativo=débito;
  tipos `SALE_CREDIT`/`PLATFORM_FEE`/`REFUND_DEBIT`/`PAYOUT_DEBIT`) e
  `payouts` (`PENDING`/`PAID`/`FAILED`) — migration
  `20260723125445_ledger_and_payouts`.
- `packages/payments/src/fees.ts`: `computePlatformFeeCents(method,
  amountCents, org)` — usa os overrides de `Organization` (Fase 8) e cai no
  padrão da plataforma (env `PLATFORM_PIX_FEE_BPS`/`_FLOOR_CENTS`/
  `PLATFORM_CARD_FEE_BPS`, default 499/249/699 = decisão de 2026-07-23).
- **Ganchos direto no `applyGatewayStatus`** (único caminho, nunca duplicado):
  `PAID` → `creditOrganizationLedger` (SALE_CREDIT bruto + PLATFORM_FEE da
  comissão, na mesma transação que confirma o estoque vendido);
  `REFUNDED`/`CHARGEBACK` → `reverseOrganizationLedgerAndStock` (REFUND_DEBIT
  que zera os dois lançamentos anteriores + `returnSaleInventory` devolve
  `sold_count` ao lote — fecha a lacuna que ficou registrada desde a Fase 4).
- API produtor: `GET /v1/organizations/:id/balance` e `/ledger`
  (`PERMISSIONS.FINANCE_VIEW`, mesmo padrão do dashboard).
- Backoffice: `GET /v1/admin/organizations/:id/ledger`, `GET
  /v1/admin/payouts`, `POST /v1/admin/organizations/:id/payouts` (cria
  repasse do saldo disponível — **bloqueado se `Organization.status !==
  'ACTIVE'`**, ou seja, sem KYC aprovado não sai repasse) e `POST
  /v1/admin/payouts/:id/mark-paid` (confirma transferência bancária manual,
  lança `PAYOUT_DEBIT`). Execução bancária real (split/recebedores Pagar.me)
  continua fora do escopo — depende de KYC comercial, por isso o repasse é
  confirmado manualmente por enquanto.
- Testado de ponta a ponta: venda nova → `SALE_CREDIT` 5500 + `PLATFORM_FEE`
  -274 (4,99% de R$55,00) → saldo R$52,26; **payout bloqueado com KYC
  pendente** (org `PENDING_VERIFICATION`); org aprovada (`ACTIVE`) → payout
  criado → marcado pago → saldo zera; estorno do mesmo pedido DEPOIS do
  payout → estoque devolvido (disponibilidade voltou a 1) e saldo foi a
  -5226 (`availableForPayoutCents` corretamente travado em 0, não negativo).

### Fase 6 (app RN de check-in) — CÓDIGO ESCRITO 🟡, não testado em aparelho

Criado `apps/mobile-checkin` (Expo + React Native + TypeScript):

- Login por PIN (`POST /v1/validator/sessions`) — registra o aparelho e
  guarda `deviceId`/`deviceToken` em `expo-secure-store`.
- Manifesto sincronizado (completo na 1ª vez, delta depois) e cacheado em
  SQLite local (`expo-sqlite`) — tabelas `tickets`, `pending_checkins`,
  `confirmed_checkins`, `meta`.
- Scanner de QR (`expo-camera`) → `POST /v1/checkins` online por padrão;
  se a rede falhar, cai para pré-check local contra o manifesto cacheado
  (`src/checkin/attemptCheckin.ts`) e enfileira o check-in.
- Busca manual por código (o manifesto não traz nome/CPF — só o caminho
  online devolve isso, então a busca offline é só por código).
- Fila offline com sincronização em lote (`POST /v1/checkins/sync`,
  `batchKey` novo por tentativa, idempotente do lado do servidor).
- Contador local (confirmados/pendentes) — **não é o contador oficial do
  produtor**: descobrimos ao mapear os contratos que
  `GET /v1/events/:id/checkin-live` e `POST /v1/checkins/:id/reverse`
  exigem `SessionGuard` (sessão de usuário do produtor), não
  `ValidatorDeviceGuard` (token de aparelho) — o app de portaria não
  consegue chamar essas duas rotas. Isso é esperado (reversão é ação do
  painel, não do celular na portaria), então o app mantém seu próprio
  contador a partir do que ele mesmo confirmou/sincronizou.
- **Simplificação assumida e documentada** (`apps/mobile-checkin/README.md`):
  o parser local do QR (`src/qr/parseTicketToken.ts`) decodifica o payload
  mas **não verifica a assinatura Ed25519** — isso exigiria uma lib de
  crypto compatível com React Native (`node:crypto` não roda lá), fora do
  escopo desta entrega. A verificação de assinatura de verdade continua
  sendo sempre do servidor, tanto no scan online quanto na sincronização do
  lote; o pré-check offline é só uma conveniência de UX/gating local.
- `pnpm --filter @borafest/mobile-checkin typecheck` limpo. **Não rodado em
  emulador/celular real** — este ambiente de trabalho não tem Android
  Studio/Xcode nem um dispositivo físico conectado. Falta validar na prática
  (Expo Go) antes de confiar no app em produção.

Criado também `docs/projeto/API-REFERENCE.md`: tabela de toda rota da API
(verbo, path, guard, schema do corpo), organizada por módulo — não existia
um lugar único para consultar isso antes (só dava pra achar lendo
controller por controller).

### Checkout web (Fase 3, frontend) — CONCLUÍDO ✅

Criado `apps/checkout` (Next.js 14 App Router + TypeScript + Tailwind),
consumindo direto a API que já existia desde a Fase 3 (backend) — nenhuma
rota nova precisou ser criada. Três páginas:

- `/evento/[slug]` — página pública (server component, busca
  `GET /v1/public/events/:slug` + `/availability`), seletor de quantidade
  por lote e botão "Continuar" que cria a reserva (`POST /v1/reservations`).
- `/checkout/[reservationId]` — formulário de contato (e-mail obrigatório,
  nome e WhatsApp opcionais, sem exigir conta) → cria o pedido
  (`POST /v1/orders`) → gera cobrança Pix (`POST /v1/orders/:id/payments/pix`)
  → mostra QR code (via `react-qr-code`) + código copia-e-cola → faz polling
  do status do pedido a cada 3s e redireciona pra carteira quando `FULFILLED`.
- `/pedido/[publicToken]` — carteira: lista os ingressos com QR (o token
  assinado, não o código curto) e botão de reenvio
  (`POST /v1/orders/:publicToken/resend`).

**Bug real encontrado testando contra a API de verdade** (não só typecheck):
`GET /v1/orders/:publicToken/tickets` NÃO devolve um array direto — devolve
`{ orderId, orderStatus, event, tickets: [...] }`. O cliente HTTP do app
(`lib/api.ts`) assumia array; corrigido antes de commitar. Isso reforça por
que testar contra a API real importa mesmo com typecheck limpo (o tipo era
só uma suposição minha até eu testar).

Testado de ponta a ponta com o event/lote de teste já usado nas fases
anteriores: página do evento renderiza preço+taxa corretos via SSR, reserva
→ pedido → Pix mock → webhook assinado → `FULFILLED` com ticket emitido,
tudo com os MESMOS contratos que o app usa (validado via curl simulando as
chamadas que o frontend faz). `next build` e `tsc --noEmit` limpos.

**Não testado visualmente num navegador** — este ambiente de trabalho não
tem ferramenta de browser/screenshot; a validação foi por contrato de API
(request/response reais) e build/typecheck, não por "clicar e ver". Antes
de confiar 100%, abrir `pnpm --filter @borafest/checkout dev` e navegar o
fluxo manualmente uma vez.

### Painel do produtor (Fase 8, frontend) — CONCLUÍDO ✅

Criado `apps/producer` (Next.js 14 + TypeScript + Tailwind). Diferente do
checkout (que não precisa de login), aqui todo mundo autentica por OTP e o
token de sessão fica em `localStorage` (`lib/auth.tsx`, `AuthProvider` +
`AuthGuard` client-side — sem middleware/servidor, é tudo SPA-like dentro
do App Router). Páginas:

- `/login` — OTP por e-mail (reaproveita `POST /v1/identity/otp/*`).
- `/organizacoes` — lista as organizações do usuário e cria novas.
- `/organizacoes/:id` — lista/cria eventos da organização; link pro financeiro.
- `/organizacoes/:id/financeiro` — saldo e extrato do ledger (Fase 9).
- `/eventos/:id` — publica o evento, cria tipo de ingresso e lote (ativa
  automaticamente), lista os lotes com vendido/disponível.
- `/eventos/:id/dashboard` — receita, pedidos/ingressos por status, lotes.
- `/eventos/:id/participantes` — lista + export CSV (via fetch+blob, não
  `<a href>` — o endpoint exige `Authorization`, um link puro não manda o
  header).
- `/eventos/:id/portaria` — cria portão, gera PIN de validador (mostrado
  uma vez), lista/bloqueia dispositivos.

**Duas lacunas reais de backend encontradas e corrigidas ao construir o
painel** (não só suposição — vieram de tentar montar a tela e faltar dado):

1. **Não existia `GET /v1/organizations`** para listar as organizações do
   usuário logado (só `POST` de criar existia). Adicionado
   `OrganizationsService.listForUser` + rota, testado retornando a org
   existente com `roleKey`.
2. **`GET /v1/events/:id/dashboard` não expunha o `ticketTypeId` de cada
   lote** (só `typeName`) — sem isso, a tela não tinha como saber em qual
   tipo de ingresso criar um lote novo sem o produtor digitar um UUID à
   mão. Adicionado `ticketTypeId` no mapeamento do dashboard.

Ambas registradas em `docs/projeto/API-REFERENCE.md`.

**Limitação assumida**: tipos de ingresso sem nenhum lote ainda não aparecem
em lugar nenhum da API (só o dashboard, que só devolve lotes) — o painel
contorna isso guardando os tipos criados na sessão atual em memória; se a
página for recarregada antes de criar o lote, o tipo "some" da tela (ele
continua existindo no banco, só não tem como listar). Documentado no
código (`knownTypes` em `eventos/[eventId]/page.tsx`).

Testado de ponta a ponta contra a API real: login por OTP → listar
organização → dashboard do evento com `ticketTypeId` novo → criar tipo de
ingresso → criar portão → gerar PIN de validador (PIN de verdade
devolvido) → exportar CSV de participantes com o header `Authorization`
correto. `next build`/`tsc --noEmit` limpos. **Não aberto num navegador de
verdade** — mesma ressalva do checkout, sem ferramenta de browser neste
ambiente.

### Backoffice web (Fase 8, frontend) — CONCLUÍDO ✅

Criado `apps/admin` (Next.js 14 + TS + Tailwind), mesmo padrão de auth do
painel do produtor (OTP + token em `localStorage`), mas o `AuthGuard`
também barra quem não tem `platformRole` (redireciona pra `/login?erro=
sem-acesso`). Páginas de admin condicionam ações sensíveis (taxa, bloqueio,
estorno, criar/marcar repasse) a `user.platformRole === 'ADMIN'` no
client — só UX, a autorização de verdade é sempre checada no backend
(`PlatformAccessService`), o frontend nunca é a única barreira.

Páginas: `/organizacoes` (lista + link de detalhe), `/organizacoes/:id`
(saldo/disponível-pra-repasse, configurar taxa Pix/cartão, bloquear/
desbloquear, criar repasse), `/eventos` (listar + bloquear), `/pedidos`
(buscar por token/e-mail, reenviar, estornar), `/payouts` (listar +
marcar pago), `/webhooks` (histórico), `/filas` (job counts das 5 filas
BullMQ + outbox), `/auditoria` (filtro por tipo de entidade).

Testado de ponta a ponta contra a API real com o usuário `platformRole=
ADMIN` já promovido nas sessões anteriores: organizações/eventos/queues/
ledger/payouts/pedidos/auditoria — todos os contratos batendo exatamente
com as interfaces TypeScript do frontend (nenhum ajuste de contrato foi
necessário desta vez, diferente do producer). `next build`/`tsc --noEmit`
limpos. **Não aberto num navegador de verdade** — mesma ressalva de
sempre, sem ferramenta de browser neste ambiente.

Com isso, as três frentes de frontend web que dependiam só da API
existente estão prontas: checkout, painel do produtor e backoffice.

### App de check-in — bug real de bundling encontrado e corrigido ✅

Sem emulador/celular neste ambiente, tentei uma validação mais forte que
`tsc` para o `apps/mobile-checkin`: `expo-doctor` (16/17 checks — só
`typescript` numa versão mais nova que o esperado pelo SDK, inofensivo) e,
principalmente, `npx expo export --platform android|ios`, que roda o
bundler Metro de verdade. **Isso pegou um bug real que o typecheck nunca
pegaria**: faltava `metro.config.js` configurado pra monorepo pnpm —
Metro tem resolução de módulos própria (não usa `require.resolve` do
Node) e quebrava de três formas em cascata sob os symlinks do pnpm:

1. Não achava `./node_modules/expo/AppEntry.js` (o `main` default do
   Expo) a partir do symlink do app.
2. Depois de apontar `nodeModulesPaths` pro workspace root, não achava
   `@babel/runtime` (dependência transitiva do `expo`, não hoisted pelo
   pnpm) — resolvido adicionando `@babel/runtime` como dependência direta
   do app.
3. O próprio `expo/AppEntry.js` faz `import App from '../../App'` — um
   caminho relativo que, seguido a partir do destino REAL do symlink
   (dentro de `node_modules/.pnpm/expo@.../`), aponta pro lugar errado.
   Resolvido trocando o entry point: `index.js` próprio na raiz do app
   (`registerRootComponent` direto, sem depender do `AppEntry.js` do
   pacote) + `"main": "index.js"` no `package.json`.

Com os três ajustes, `expo export` gerou o bundle de verdade pras duas
plataformas: **Android, 583 módulos, 1.62 MB** e **iOS, 584 módulos,
1.61 MB**, ambos sem erro. Isso é uma prova bem mais forte que "os tipos
batem" — o grafo de dependências inteiro do app resolve e o código
transpila de ponta a ponta. Ainda não prova que a UI renderiza certo ou
que a câmera/SQLite funcionam em runtime (isso só um aparelho/emulador
de verdade mostra), mas elimina uma categoria inteira de erro
("funciona no `tsc`, quebra no `expo start`") antes mesmo de alguém
tentar abrir o app.

### Testes automatizados de regressão — CRIADOS ✅

Até aqui, tudo que foi "testado de ponta a ponta" nas fases anteriores foi
validação manual (curl, scripts ad-hoc) — nunca virou proteção contra
regressão. Criado `apps/api/src/__tests__/` (Node test runner nativo via
`tsx --test`, mesmo padrão já usado em `packages/payments`/`packages/
tickets`/`packages/notifications` — não introduzi Jest):

- `inventory-concurrency.test.ts` — 10 tentativas concorrentes contra um
  lote de capacidade 3: exatamente 3 reservam, 7 recebem
  `InsufficientStockError`, disponibilidade final bate.
- `order-payment-flow.test.ts` — reserva → pedido → Pix mock →
  `applyGatewayStatus(..., "PAID")`: pedido vai a `PAID`, ledger recebe
  exatamente `SALE_CREDIT`+`PLATFORM_FEE` (2 lançamentos), estoque confirma
  venda; **webhook duplicado é no-op** (reaplica `PAID`, `paymentChanged
  === false`, ledger continua com 2 lançamentos, não 4).
- `checkin-race.test.ts` — 8 aparelhos escaneando o mesmo ingresso (por
  código, sem depender de assinatura de QR) ao mesmo tempo: exatamente 1
  `VALID`, os outros 7 `ALREADY_USED`, só 1 `Checkin` `CONFIRMED` no banco.

Cada teste cria sua própria organização/evento/lote (`__tests__/
helpers.ts`, nomes com sufixo aleatório) e limpa tudo no fim — rodam
contra o Postgres de dev sem sujar dados nem colidir entre execuções.
`pnpm --filter @borafest/api test` roda os 3.

**Dois bugs reais achados escrevendo os testes** (nenhum no app, mas
documentando porque valem a pena saber):

1. `ReservationsService`/`OrdersService` abrem uma conexão Redis/BullMQ
   persistente no construtor (correto pra uma API de vida longa) — num
   script de teste de vida curta isso mantém o processo vivo pra sempre e
   trava o test runner mesmo com todos os testes passando. Resolvido
   expondo `closeRedisConnection()` em `packages/queues` e chamando num
   hook `after()` do Node test runner.
2. No fixture do teste de check-in, gerei o código do ingresso com hex
   minúsculo (`randomBytes(...).toString('hex')`) — `resolveTicket` no
   `CheckinsService` busca por `code.toUpperCase()`, e o Postgres compara
   string por igualdade exata (sem `COLLATE NOCASE` como o SQLite do app
   RN), então nunca batia. Bug do teste, não do app; corrigido usando
   `generateTicketCode()` de `@borafest/tickets` (o gerador de verdade,
   sempre maiúsculo) em vez de inventar um formato de código no teste.

### Fase 11 (teste de carga) — primeira leva CRIADA ✅

`apps/api/scripts/load-test-reservations.ts` (`pnpm --filter @borafest/api
load-test`): dispara N reservas HTTP concorrentes de verdade (Fastify →
Nest → Postgres, não in-process como os testes de integração) contra um
lote recém-criado de capacidade C, e falha se vender mais que C. É o teste
bloqueante da arquitetura §22 ("concorrência de centenas de compras no
último ingresso"), agora rodável a qualquer momento, não só manualmente.

Rodado em duas escalas: **100 tentativas / capacidade 5** → exatamente 5
reservadas, 95 recusadas, 0 erro de rede, 133 req/s; **500 tentativas /
capacidade 20** (escala mais realista de evento-piloto) → exatamente 20
reservadas, 480 recusadas, 0 erro de rede, 139 req/s. Zero overselling nas
duas, no processo real da API (não um script isolado).

### Fase 11 (rate limit) — CRIADO ✅

`RateLimitGuard` (`apps/api/src/common/rate-limit.guard.ts`), guard global
via `APP_GUARD`, contando requisições no Redis (`INCR`+`EXPIRE`). Fallback
de 120/min/IP em toda rota sem anotação; rotas sensíveis anotadas com
`@RateLimit`: `POST /v1/identity/otp/request` (5/15min, por **destino**
— não só IP, senão dá pra spammar um e-mail alheio de vários IPs),
`POST /v1/identity/otp/verify` (10/15min por IP — defesa em profundidade;
o limite de 5 tentativas por código já existia por challenge desde a
Fase 1) e `POST /v1/reservations` (20/min por IP — trava bot de scalping
sem incomodar compra legítima).

Testado ao vivo contra a API rodando: 6ª tentativa de OTP pro mesmo
destino em 15min → `429`; destino diferente não é afetado (chave por
destino, não só IP); 21ª reserva do mesmo IP em 1min → `429`.
**Ajuste no teste de carga**: o rate limit por IP começou a interferir no
`load-test-reservations.ts` (que dispara tudo de um processo só); corrigido
mandando um `x-forwarded-for` diferente por tentativa — mais realista
também (simula compradores distintos, não um bot de um IP), e o teste
voltou a passar limpo (100 tentativas, 5 reservadas, zero interferência
do rate limit).

### Fase 12 (app público do comprador) — CÓDIGO ESCRITO 🟡

Criado `apps/mobile-public` (Expo + React Native + TypeScript), mesmo
esqueleto do `apps/mobile-checkin` (já resolvido: `metro.config.js` +
`index.js` como entry point próprio — ver Fase 6). Telas: descoberta de
eventos (home), evento + seleção de ingressos + reserva, checkout (dados
+ Pix via `react-native-qrcode-svg` + polling), carteira (ingressos com
QR + reenvio), e "meus ingressos" opcional (login por OTP,
`expo-secure-store`) — a compra em si nunca exige conta.

**Lacuna real de backend encontrada e corrigida**: não existia nenhum
endpoint de listagem de eventos publicados — só busca por slug de um
evento específico (`GET /v1/public/events/:slug`). Sem isso não tem como
existir uma tela de "descoberta". Adicionado `GET /v1/public/events`
(paginado, `fromPriceCents` calculado a partir dos lotes ativos),
registrado em `docs/projeto/API-REFERENCE.md`.

Testado contra a API real: descoberta lista o evento de teste com preço
correto; `GET /v1/me/tickets` responde `[]` corretamente pra um usuário
sem compras feitas logado (as compras de teste anteriores foram como
convidado). `pnpm typecheck`/`build` limpos em todo o monorepo (15
packages). Bundle real do Metro (`expo export`) sem erro nas duas
plataformas: **Android 834 módulos/2.35MB**, **iOS 835/2.34MB**.

**Fora do escopo desta entrega** (documentado no README do app): push
notifications, transferência de ingresso e pedido de reembolso pelo app
(rotas da arquitetura §13 que não existem no backend ainda), pagamento
por cartão (só Pix, mesma decisão do checkout web). **Não testado em
dispositivo real** — mesma limitação de sempre, sem emulador/celular
neste ambiente.

### Próximo passo

1. ~~Abrir checkout, painel e backoffice num navegador de verdade~~ ✅
   FEITO em 2026-07-23 (ver "Validação em navegador real" acima).
2. **Testar os dois apps RN em dispositivo real** (Expo Go, depois
   development build) — check-in e público, ambos com bundle validado
   mas nunca abertos numa tela de verdade.
3. **Split real com Pagar.me** (comercial + código): recebedores/KYC por
   organização, hold-até-aprovação de fato (hoje é só o gate de
   `Organization.status`), execução automática do repasse via API do
   gateway em vez de confirmação manual.
4. Comercial (não bloqueia código): conta PSP Pagar.me + Plano Customizado;
   autenticação do webhook no dashboard; provedor real de e-mail e BSP de
   WhatsApp (cada um vira adapter).
5. ~~Backup/restore testado + alerta de disponibilidade~~ ✅,
   ~~transferência de ingresso + pedido de reembolso~~ ✅ e
   ~~push notifications + pagamento por cartão no app público~~ ✅ FEITOS
   em 2026-07-23 (ver diário abaixo). Falta ainda no app: telas de
   transferência/reembolso (rota já existe no backend) e a chave PÚBLICA
   real do Pagar.me (`EXPO_PUBLIC_PAGARME_PUBLIC_KEY`, pendente da mesma
   conta comercial do item 3).
6. Fase 10: publicação dos dois apps nas lojas (só depois de testados em
   aparelho de verdade).

---

## Fases (arquitetura §21)

> Nota (2026-10-12): as 3 linhas logo abaixo (29 e 30/08) são entradas do
> Diário de bordo que foram coladas aqui por engano. Ficam onde estão, com o
> cabeçalho do diário, para não perder nada; a tabela de fases vem depois.

| Data | Quem | O que foi feito | Onde parou |
|---|---|---|---|
| 2026-08-30 | Arthur + Claude | **Proteção de reembolso (upsell +R$1,50).** No checkout, o comprador marca a proteção por R$1,50 (não reembolsável) e ganha o direito de pedir reembolso do INGRESSO mesmo após o prazo, até o INÍCIO do evento — self-service, sem aprovação do produtor. **O produtor nunca paga do bolso:** o valor do ingresso só libera pra saque D+2 depois do evento, então na hora do reembolso ele ainda está retido; o produtor devolve do que está parado e fica com o prêmio de lucro. Ledger: o prêmio vira PROTECTION_CREDIT SEPARADO (não entra no SALE_CREDIT do ingresso), então o reembolso reverte só o ingresso (crédito + taxa, líquido zero) e o prêmio sobra. O prêmio NUNCA é reembolsável (fora do teto de estorno e do isFull). O ingresso volta ao estoque e é revogado (outbox order.payment_reversed). Provado com **laboratorio proprio 18/18** (codigo real + Postgres real): prêmio separado, produtor fica só com o prêmio, nunca negativo mesmo em ingresso de R$200, janela travada no início do evento, sem-proteção não usa, segundo reembolso recusado. E provado ponta a ponta no **browser**: upsell no checkout (total R$55->R$56,50), botão no pedido, confirmação, e o ledger fechando em +150 (só o prêmio). Sem regressão no ledger normal (order-payment-flow, ganhos-lab 47/47). | Deploy: API + worker + checkout (migração protecao_reembolso roda no boot). |
| 2026-08-30 | Arthur + Claude | **Bateria de seguranca completa — ~30 falhas corrigidas em 2 commits.** Auditoria (dinamica na API real + estatica de 8 frentes com verificacao adversarial, 53 agentes) achou 43 confirmadas. Fechadas todas, provadas contra API+Postgres reais (producao intocada). CRITICOS: (1) **takeover de conta** — register so barrava quem tinha senha; toda conta sem senha (todo comprador do checkout) era sequestravel so com o e-mail; provado ao vivo, corrigido (rejeita e-mail existente). (2) **rate limit burlavel por X-Forwarded-For** — 20 logins sem 429; agora request.ip. (3) **token do webhook Asaas em claro** no banco e servido por GET /v1/admin/webhooks — worker sanitiza antes de gravar; provado 0 linhas. (4) **OTP TOCTOU** — contador fora de transacao; agora reserva atomica; provado 10 paralelas param em 5. (5) **PIN portaria** com chave [object Object]; por IP. ALTOS: metaCapiToken vazando na lista de eventos; bannerUrl -> delecao cross-tenant; detalhe do pedido devolvia Payment com CPF; reserva sem auth travava estoque (teto agregado); WhatsApp relay pago; **sessao sem revogacao** (session_version: troca de senha derruba token, e token de e-mail deixa de valer como sessao — provado); execute-refund pulava o cap; proxy aberto no next/image; boot recusa mock/devlog. MEDIOS/BAIXOS: /metrics com token, cupom com rate limit + devolucao na expiracao, login timing constante, reset invalidando tokens, inviteMember partnerId, bank account em ORG_MANAGE_MEMBERS, push com ZodBody, paginacao saneada, approveOrganization staff-first, 9 .js mortos removidos. REFUTADOS na verificacao: saque com FINANCE_VIEW (dinheiro vai pra conta da propria org), check-in offline (ja validava o ponto). Sem regressao: laboratorio 47/47, suite de seguranca 4/4, reembolso/saque/conta/portaria/cadastro OK. | Commits 1ea6a1d + e8e1eec. Deploy: API + worker + checkout (migracao session_version roda no boot). Setar METRICS_TOKEN e TRUST_PROXY=1 (ou o IP/CIDR do Caddy) no servidor. |
| 2026-08-29 | Arthur + Claude | **Ganhos reais do produtor + cancelamento de evento com reembolso em massa.** (1) **O numero do Resumo estava errado**: somava `order.totalCents` — o BRUTO pago pelo comprador, com a taxa da plataforma DENTRO, e um pedido com reembolso parcial saia de PAID e **sumia inteiro** da conta (venda de R$500 com R$50 devolvidos virava R$0). Agora o dinheiro vem do LEDGER (`getOrganizationEarnings`), que ja credita a venda, debita taxa, reembolso, comissao e saque: somar o ledger e, por definicao, o que e do produtor. A tela mostra **Seu total** e as quatro parcelas que somam ele por construcao — Ja recebido, A caminho, Disponivel, A liberar (`pendingRelease` sai por diferenca, entao a conta nunca abre, nem em INSTANT nem com saque reservado > saldo maduro). Cada evento mostra o liquido dele; o KPI do evento virou **Seu ganho**. Decisao do Arthur: **a taxa da plataforma nao aparece em lugar nenhum** — o dono ve o que e dele. No extrato, venda e estorno viram UMA linha ja liquida cada (`agruparExtrato`), e somar as linhas agrupadas da exatamente o saldo. `earnings`/`netCents` so saem para quem tem FINANCE_VIEW: vendedor recebe `null` (antes o getSummary atendia SALES_PERFORM e teria vazado o saldo da casa). (2) **Cancelar evento e devolver tudo**: existia reembolso pedido a pedido em Vendas, mas nada para o caso do evento que nao vai acontecer. Novo `POST /v1/events/:id/cancel` (exige EVENT_PUBLISH + ORDER_REFUND) tira do ar e reembolsa em lotes, com `cancel-preview` mostrando ANTES quantas pessoas recebem, quanto sai, quanto da taxa volta e como o saldo fica — inclusive o aviso de saldo negativo quando o dinheiro ja foi sacado (as pessoas recebem mesmo assim; o saque trava sozinho). A logica de reembolso foi **extraida** de `OrdersService.refundOrder` para `common/refund-order.ts` e e a MESMA nos dois caminhos. **A plataforma devolve a taxa dela** (`estornarTaxaDaPlataforma`): sem isso cada reembolso total deixava a casa negativa no valor exato da taxa — de uma festa que nao aconteceu. **Bug pego no teste**: a taxa mora no PAGAMENTO na venda online e no PEDIDO no PDV; a primeira versao so olhava 'order' e teria devolvido ZERO na maioria das vendas. (3) **EventSwitcher**: o nome do evento na lateral virou seletor e a troca MANTEM A SECAO (Vendas do evento A -> Vendas do evento B). A lateral tambem recupera a produtora do localStorage — sem isso Financeiro/Reembolsos/Equipe sumiam do menu justamente na home do painel. **REVISAO ADVERSARIAL (4 lentes, 18 agentes) PEGOU 9 PROBLEMAS QUE OS TESTES NAO PEGARAM** — todos corrigidos: (a) **a taxa era devolvida EM DOBRO no reembolso total online**: `applyReversal` ja grava o LIQUIDO (`−credito −taxa`), entao a taxa ja voltava sozinha e o estorno creditava por cima — ~R$9 por pedido saindo do caixa da PLATAFORMA, e o laboratorio nao pegou porque a fixture gravava o bruto na mao (forma que o codigo real nunca produz). Agora a conta olha o SALDO do pedido, com teto na taxa cobrada, e distingue sozinha os tres caminhos (total online devolve 0, parcial e PDV devolvem a taxa presa); o lab passou a usar o `applyGatewayStatus` DE VERDADE. (b) **`getEventNetCents` nao filtrava `ledger_account_id`** — somava TODAS as contas, entao a comissao do promoter (debito na casa, credito na carteira dele, mesmo referenceId) se anulava e o dashboard do evento anunciava um ganho maior que o Resumo dizia, na mesma sessao. (c) **as parcelas nao fechavam com saldo negativo**: o `Math.max(...,0)` engolia a divida e a tela mostrava 'Seu total R$0' com 'Ja recebido R$10.000' embaixo; agora existe **Em aberto**, com nome e explicacao. (d) **venda de PDV nunca era reembolsavel** (vira FULFILLED ao emitir o ingresso, e o codigo so aceitava PAID) — 12 vendas de porta travavam o cancelamento inteiro e os compradores online ficavam sem receber. (e) **pagamento em estado intermediario caia no ramo do PDV**: marcava o pedido REFUNDED e cancelava os ingressos SEM mandar o estorno ao gateway — o comprador nunca recebia e o pedido virava terminal, fora do alcance da reconciliacao. (f) **pedido com dois pagamentos aprovados** estornava o mais novo (o orfao) e fechava o pedido; agora recusa e pede olho humano. (g) **um lote de pedidos problematicos parava a fila inteira** (`refundedNow === 0` encerrava o laco na primeira volta); agora os que falham saem da fila via `skipOrderIds`. (h) **evento sem venda nenhuma nao tinha como ser cancelado** (botao atras de `orders > 0`). (i) **o motivo do cancelamento nunca chegava ao comprador**, apesar de a tela prometer — agora sai e-mail com o motivo e o que esperar do estorno. Provado com **laboratorio proprio: 47/47 PASS com codigo real e Postgres real** (`apps/api/scripts/ganhos-lab.ts`) cobrindo os dois caminhos reais de estorno, parcial, idempotencia, saque pago e pendente, venda presa na janela, saldo devedor, comissao de promoter, PDV FULFILLED, pagamento duplicado e o extrato agrupado; mais build real (API+worker+painel) e browser (conta fechando na tela, troca de evento, previa do cancelamento, aviso de saldo negativo e a trava do botao). | Deploy: API + painel. **O DVC e hoje (29/08) — sugerido subir os numeros hoje e o cancelamento depois da portaria.** |

| # | Fase | Status | Commit(s) |
|---|---|---|---|
| 1 | Monorepo, autenticação, organizações, RBAC, banco e observabilidade | ✅ Concluída | `1f46fa0`, `7ea634d` |
| 2 | Eventos, tipos, lotes, estoque e publicação | ✅ Concluída | `05ff2f3` |
| 3 | Checkout web, reserva e pedidos | ✅ Concluída (backend + frontend `apps/checkout`) | `277e684` (backend), `7724d55`, `9c3e02c` (frontend) |
| 4 | Gateway, webhooks, pagamentos e emissão de ingressos | ✅ Concluída | `9f362ff`, `ab18e51` |
| 5 | Carteira web, e-mail, WhatsApp e links profundos | 🟢 Backend concluído (UI fica p/ etapa de front) | `ed79eb6` |
| 6 | App React Native de check-in online | 🟡 Código escrito, não testado em aparelho real. A portaria em uso é a web, dentro do site (`borafest.com.br/portaria`, com modo offline) — atualizado em 2026-10-12 | `578a20a` |
| 7 | Manifesto, SQLite, assinatura local e sincronização offline | 🟢 Backend concluído (manifesto/delta, sync idempotente); cliente RN em `578a20a` | `59fe647`, `578a20a` |
| 8 | Painel de vendas, pedidos, participantes e backoffice mínimo | ✅ Concluída (backend + `apps/producer` + `apps/admin`) | `7288370`, `cabfb6f` |
| 9 | Ledger, taxas, estornos e repasses | 🟢 Em produção. Pagar.me não foi adotado: Pix e cartão por provedor (Mercado Pago/Asaas), saldo libera D+2 úteis após o evento, repasse manual pelo backoffice (Pix automático só no Asaas, desligado). Ver `FLUXO-FINANCEIRO.md` — atualizado em 2026-10-12 | `c3cd744` |
| 10 | Publicação do BoraFest Check-in nas lojas | ⬜ Não iniciada — apps nativos parados, sem decisão (2026-10-12) | — |
| 11 | Evento-piloto, testes de carga e hardening | 🟡 Eventos reais desde 08/2026. Carga do estoque só local (07/2026) + rate limit; backup diário no servidor desde 30/08 (cópia externa e ensaio de restauração: rodada de 12/10, dependem do Arthur); sem teste de carga no servidor real | (este commit) |
| 12 | App público BoraFest (carteira, descoberta, notificações) | ⏸️ Congelado (decisão do Arthur, 2026-10-11): o comprador usa o site; o servidor exige aceite dos termos em todo pedido | (pendente commit) |

> Decisão de produto: **backend primeiro**. O frontend já foi prototipado e será
> encaixado por cima depois que toda a base de backend estiver estruturada.

---

## Diário de bordo

Formato: `AAAA-MM-DD — quem — o que foi feito — onde parou`.
Adicionar sempre a linha nova NO TOPO.

| Data | Quem | O que foi feito | Onde parou |
|---|---|---|---|
| 2026-12-01 | Arthur + Claude | **CONTAS GÊMEAS POR MAIÚSCULA NO E-MAIL (produtora real presa no cadastro: "Já existe uma organização cadastrada com esse CPF/CNPJ").** Causa: `users.email` é unique mas diferencia caixa, e o checkout, o balcão, o código do site (verifyOtp) e os convites procuravam a conta pela grafia exata minúscula. Quem tinha conta antiga gravada com maiúscula ganhava uma 2ª conta vazia na primeira compra pelo site; login e "esqueci a senha" escolhiam uma das duas por sorte (findFirst sem ordem). A produtora ficou numa conta e o login caiu na outra. **Conserto**: `apps/api/src/common/conta-por-email.ts`: toda busca de conta por e-mail é sem diferenciar caixa, em ordem estável (minúscula exata, depois a mais antiga), e conta nova grava minúsculo; checkout, balcão, correção de e-mail do pedido, transferência, verifyOtp, convites de membro, promoter e vendedor passam por ela (contratos de convite também baixam a caixa). O login confere a senha em cada gêmea e entra na que bater. A conta com e-mail COMPROVADO herda os vínculos ativos das gêmeas (mesmo papel, sem rebaixar, sem ressuscitar REMOVIDO, auditoria `member.inherited_from_same_email`): no login, no reset de senha e no cadastro da organização (o mesmo formulário que dava erro devolve a produtora como `reused`). Conta sem e-mail comprovado recebe a mensagem para usar "Esqueci minha senha". O estranho que chuta o CPF continua com o erro genérico. Segurança: quem controla a caixa já tomaria a gêmea pelo reset, então herdar não dá acesso novo; para isso valer, a correção de e-mail do pedido agora sobe o `sessionVersion` (o link mágico enviado ao e-mail antigo comprovava o e-mail novo, furo anterior) e recusa e-mail de outra conta com outra caixa. **Verificação**: `contas-gemeas.test.ts` (9 cenários) e o novo caso em `conta-no-checkout.test.ts` falham no código antigo e passam no novo; bateria 91/91 arquivos sem falha antes do último ajuste, arquivos afetados de novo verdes depois; typecheck da API e do painel. A revisão por sub-agentes travou (3 de 3 parados), então a revisão de segurança foi feita direto. | **DEPLOY só da API** (o painel não mudou). Depois: banco-intacto; a produtora entra com a senha de sempre e, se cair na conta sem produtora, salva de novo o cadastro (ou usa "Esqueci minha senha" se o e-mail não estiver comprovado). Gêmeas que já existem não são apagadas nem fundidas (só passam a enxergar as mesmas produtoras). |
| 2026-10-13 | Arthur + Claude | **PONTAS SOLTAS — FECHAMENTO TÉCNICO (pedido do Arthur: "100% corrigido, sobrar só o que depende de mim"; regra: seguir os padrões de design e funcionalidade já usados).** Junta a rodada de 12/10 (commit local `c22a7f0`: 2FA TOTP nas ações de dinheiro do backoffice, chave dos QR cifrada, `/health` com Redis e worker, backup cifrado e ensaio de restauração, webhook de entrega do Resend, telas E-mails e Configuração, auditoria do produtor, conferência de valor pago, fuso corrigido em Casas/fidelidade/VIP) com as fases 2 a 4: **telas** — lote grátis/restrito (link copiável e "Trocar link", convite por e-mail, promoter, balcão), limite por CPF, datas, virada automática (`activateAfterLotId`, migração `20261012140000_virada_lote`), evento privado, código e cota do promoter, link e QR da portaria, "Desfazer entrada", colunas Meia/Grátis nos relatórios, convite por e-mail de ponta a ponta (migração `20261012141000_convite_email`), "Não vou mais" no site, aviso de valor diferente no Pix; **segurança e LGPD** — QR e código antigos recusados depois da transferência (manifesto da porta formato 4), exclusão de conta e exportação completas, descadastro de campanhas (migração `20261012150000_descadastro`, List-Unsubscribe), retenção de 90 dias do corpo dos webhooks, jobs de anonimização no worker. **Hoje (13/10)**: reembolso — pedido criado com o pedido travado (duas abas não criam dois), recusa e aprovação atômicas para casa e BoraFest, e-mail "Pedido de reembolso recusado" com o motivo (template `refund_request_rejected`), recusa visível em Minhas compras e no Perfil; Perfil mostra erro com "Tentar novamente" em vez de lista vazia; Vendas avisa planilha vazia e erro de exportação embaixo dos botões; Clientes mostra quem saiu das campanhas; checkout recusa e-mail sem caixa (conta apagada, porta, lista); `WEBHOOK_RAW_RETENTION_DAYS` no compose do worker. **Revisão adversarial** (5 áreas, cada uma com verificador cético; 14 achados, 13 confirmados, todos corrigidos): trava do 2FA atômica (INCR antes de conferir) e sem travar com Redis fora; aprovação de reembolso reserva antes do estorno; exclusão/exportação só ligam por e-mail o que é de e-mail PROVADO, telefone só dentro dos pedidos da pessoa, e o "esqueci a senha" passa a provar o e-mail; virada de lote também pela data "Para de vender" (job do worker a cada minuto + validação no cadastro); a transferência troca também o código curto do ingresso (antes quem passou o ingresso entrava digitando o código); criar lote com Idempotency-Key; carrinho abandonado sem e-mail sintético e com HTML escapado; VIP `paid_at` em UTC; página do pedido não mostra QR de ingresso cancelado. **2ª revisão (só dos consertos; 7 achados, todos corrigidos)**: recusa de reembolso barrada quando o dinheiro já voltou (evita e-mail "recusado" a quem foi reembolsado); worker fecha pedido de reembolso de pedido já estornado, devolve à fila a aprovação que ficou sem estorno (API caiu no meio) e não grava aprovação por cima de recusa; worker de LGPD também só liga por e-mail provado; conta não verificada: as mensagens da conta sem pedido param de sair e perdem o corpo (destinatário fica); virada pela data só em evento publicado e não encerrado; Perfil refaz só a aba que falhou. Checkout preenche nome, e-mail, CPF e celular de quem já entrou (só campo vazio, editável; o convite pessoal continua mandando no e-mail). Achado ao rodar: teste de descadastro instável (procurava "@" em bytes aleatórios, ~12% das vezes). **Verificação**: migrações aplicadas e schema = banco e = migrações (diffs vazios); typecheck dos 5 apps; bateria 123/123 arquivos, 522 testes, 0 falha; builds de produção dos 4 alvos; teste ao vivo no navegador (lote: editar, trocar link, criar lote de convite; convite por e-mail até o ingresso; "Não vou mais" devolvendo vaga e convite; Pix aprovado; pedido de reembolso → recusa no backoffice → e-mail e tela; 2FA, E-mails e Configuração; Clientes, reativação, evento privado, promoters, portaria). | **Falta só o que depende do Arthur** (deploy e pós-deploy em `DEPLOY.md` §7 itens 7 e 8; segurança, e-mail, operação e decisões em "O que falta" acima). Implantar API e worker juntos (templates novos). Decisões adotadas por padrão, que o Arthur pode mudar: toggle grátis começa desligado; "Desfazer entrada" pela conta só dono/admin; 1 convite = 1 pedido; cancelar grátis devolve o convite; selo "Cancelado" cinza; o código curto do ingresso muda na transferência. |
| 2026-10-12 | Arthur + Claude (docs) | **DOCUMENTOS DE ESTADO ATUALIZADOS + REGISTRO, COM ATRASO, DAS ENTREGAS N1–N10 (Casa, CRM, VIP, fidelidade e inteligência, 11 a 14/09, Amanda + Claude), que nunca ganharam linha neste diário.** Datas e commits pelo `git log`: **N1** perfil público permanente da Casa (agenda automática, seguidores, SEO, sitemap) `b5d7434` e **N1.1** identidade editável da Casa (bio, logo, capa, Instagram, site; migração `20260911170000_casa_public_profile`) `530f2f0` — 11/09; **N2** descoberta por Casa (`/casas`, busca e filtro por cidade, Casas seguidas, prateleiras na home, ranking paginado) `92c43c6` — 11/09; **N3** eventos recorrentes e duplicação (próxima edição) `4d6f089` — 11/09; **N4** placar de promoters por evento `c9cc4b3` — 12/09 (a meta por promoter ficou para depois em `REGISTRO_N4_PENDING.md`); **N5** CRM de clientes da Casa (segmentos, busca) `61c4b5f` — 12/09; **N6** campanhas de reativação por e-mail, só para quem aceitou receber `9a4afbb` — 13/09; **N7** inteligência de retenção `1fc5116` — 13/09; **N8** reservas VIP de mesas e camarotes (sem overbooking, acompanhamento por link; migração `20260914140500_vip_reservations`) `550b67a` e **N8.1** sinal Pix da reserva VIP (provedor com reserva, webhook, reconciliação, ledger e taxa, estorno de pagamento órfão; migração `20260914152000_vip_payments`) `ac2e26f` — 14/09; **N9** fidelidade da Casa (programa, pontos por compra paga, estorno de pontos; migração `20260914164500_loyalty_foundation`) `2fe00d4` e **N9.1** recompensas e resgate de pontos (migração `20260914174500_loyalty_rewards`) `150a191` — 14/09; **N10.1** receita unificada da Casa (ingresso + VIP + proteção) `9801c30`, **N10.2** LTV por cliente `19afb3a` e **N10.3** segmentos financeiros automáticos `7920063` — 14/09. Achados depois: o VIP quebrava por cast errado (`text = uuid`, corrigido em `d7c9e78`, 24/09); as 7 tabelas de fidelidade e sinal VIP foram criadas só por SQL, fora do `schema.prisma` (pendência registrada em 12/10). **Documentos**: topo "Estado atual" reescrito com a foto de 12/10 (no ar, como roda, onde está cada coisa, o que falta); `DEPLOY.md` passa a descrever o EasyPanel de verdade (compose da raiz, ordem do deploy, variáveis por serviço, banco-intacto, conferências pós-deploy); `FLUXO-FINANCEIRO.md` sem Pagar.me (provedor por meio de pagamento, ledger, D+2 úteis do fim do evento, antecipação, saque manual pelo backoffice, repasse automático só no Asaas e desligado por padrão, decisões abertas); `.env.production.example` e `.env.example` alinhados ao que o código lê hoje (o exemplo de produção trazia `WHATSAPP_PROVIDER=devlog`, que impede a API de subir); 3 entradas do diário que estavam dentro da tabela de Fases ganharam cabeçalho próprio; status das fases 6, 9, 10, 11 e 12 atualizados; `MEMORIA.md` com notas de atualização onde contradizia o código (produção no EasyPanel, Pagar.me não adotado, taxa 500/100/500/150); e-mail e nomes de clientes, código de pedido e id da conta do Mercado Pago tirados do diário (LGPD: o repositório está público). Achado ao conferir o código: o site oferece cartão em até 3x "sem juros" e o custo do parcelado não é repassado (a decisão de 23/07 era parcelamento no comprador) — anotado nas decisões abertas do `FLUXO-FINANCEIRO.md`. | Só documentação, nada a implantar por estas mudanças. |
| 2026-10-12 | Arthur + Claude | **PONTAS SOLTAS — levantamento + bloco 2 (erros sem decisão) corrigido.** Levantamento de 48 pendências conferidas no código (6 varreduras + consolidador): https://claude.ai/artifact/4cT5oJGvqS9GdkN17u86ie. Conferido de fora: deploy f8e587f no ar; **repositório GitHub PÚBLICO** (sem chave real no código nem nos 308 commits; o diário cita e-mail de cliente — tirar e privar); **SEO apontando para localhost:3100** em robots/sitemap/canonical. Corrigido (pedido do Arthur: "corrija o seo, pix e demais erros nesse sentido"): **SEO** (Dockerfile.checkout passa NEXT_PUBLIC_SITE_URL; `resolverSiteUrl` nunca cai em localhost em produção — build sem a variável gera robots/sitemap com https://borafest.com.br; link curto /<slug> no painel e no e-mail aos seguidores; WEB_BASE_URL com fallback de produção nos e-mails; slugs reservados numa lista única com casa/casas/fidelidade); **porta** (Pix pendente → Dinheiro não cobra duas vezes em nenhuma resposta; lote esgotado não troca sozinho; recarga não mexe na venda em andamento; sem teclado cobrindo os botões; validador único de CPF); **comprador** (aviso de WhatsApp só quando ligado; convite para entrar em Minhas compras vazia; erro da API não vira "nenhuma compra"); **painel/backoffice** (Ajuda com D+2 real, portaria no site e dinheiro da porta fora do saldo; texto honesto do saque; "Só balcão" R$ 0 recusado no form e no createLot; carteira do promoter com liberado; 401 → /login?sessao=expirada em todos os clientes, inclusive pelo atalho; telas que mostravam zero no erro agora mostram erro com "Tentar novamente"; export e bloqueio de aparelho não falham em silêncio); **acesso** (link mágico vai para o e-mail da CONTA quando ela já existia — nunca para o contato de terceiro; tela do pedido e e-mail coerentes; backoffice não reenfileira link antigo para terceiro). Revisão independente (3 lentes): só achados baixos, todos corrigidos. Suíte 59/61 (2 de ambiente), builds dos 4 alvos OK. | **DEPLOY:** API → worker → site (REBUILD da imagem, não só reiniciar) → painel → admin. Depois: robots.txt/sitemap/canonical com borafest.com.br; reenviar o sitemap no Google Search Console; conferir WEB_BASE_URL=https://borafest.com.br na API e no worker; listar account_claim já enviados a terceiro (consulta só leitura) e avaliar. Próximo: bloco 1 (Arthur: privar repo, trocar chaves, DNS e-mail, monitor) e protótipos do bloco 3. |
| 2026-10-11 | Arthur + Claude | **PAINEL "CANCELAR INGRESSO" (protótipo aprovado pelo Arthur: https://claude.ai/artifact/BVTfwFBZMhdASjbfzncrPP) — fecha o pacote anterior para o deploy.** Vendas: pedido de R$ 0 (lote grátis, cupom 100%, cortesia, lista) mostra "Ingresso grátis", itens/Total "Grátis", "Ingresso grátis: não há valor a devolver." e "Cancelar ingresso" no lugar de "Reembolsar"; confirmação no próprio lugar com nome, lote(s) que de fato recebem vaga, e-mail só quando é real (`contactEmailReal` no detalhe), aviso de parcial quando alguém já entrou, motivo opcional; mensagem de sucesso montada do que o servidor fez; status do ingresso em português (Válido/Usado na entrada/Cancelado). Cancelar evento: conta e cancela os grátis (`freeOrders`/`freeCanceledNow`), evento já cancelado com grátis valendo ganha "Cancelar os ingressos grátis", barra segue o que falta no servidor, textos certos em cada caso. Servidor: convidado/cortesia novos recusados em evento cancelado. **Testado ao vivo** (API+worker+painel+site locais): cancelar grátis (pedido/ingresso cancelados, vaga voltou, e-mail sem falar de dinheiro), parcial (pedido segue, só o não usado cai), cupom 100% (uso do cupom volta), cancelar evento com 2 grátis (2 de 2, e-mail "O evento foi cancelado"), página do comprador "Pedido cancelado / Este QR não vale mais". Revisão independente (2 lentes): só achados baixos, todos corrigidos. Suíte 57/59 (2 de ambiente), builds dos 4 alvos OK. | **DEPLOY no EasyPanel:** API → worker logo em seguida → site → painel. Depois: banco-intacto; conferir eventos cancelados antes com grátis ainda valendo e terminar pelo "Cancelar os ingressos grátis"; conferir `PAYMENT_MIN_CHARGE_CENTS`. |
| 2026-10-11 | Arthur + Claude | **ZERAR FALHAS CONHECIDAS ANTES DO DEPLOY (pedido do Arthur: "não gostaria de subir com nenhuma falha que temos consciência").** Investigação de 9 pendências (1 agente cada) → decisões do Arthur: grátis se CANCELA (não reembolsa); app nativo do comprador congelado; competição/"Por vendedor" só contam pago (regra de 15/09); cupom/meia abaixo do mínimo = avisar antes de criar o pedido. Implementado (7 frentes em paralelo + integração): **cancelar pedido grátis** (`common/cancelar-pedido-gratis.ts`, atômico; parcial quando alguém já entrou mantém o pedido; lista delega a ela; cancelamento do evento inclui grátis com e-mail próprio; worker anula ingresso emitido depois do cancelamento; POST /v1/orders/:id/cancel-free; estorno e pedido de reembolso de R$ 0 recusam) — **tela do painel aguarda o protótipo** https://claude.ai/artifact/BVTfwFBZMhdASjbfzncrPP; **mínimo do pagamento online** (`common/minimo-cobranca.ts`, fonte única: lote abaixo do mínimo recusado, pedido recusado antes de gravar, Pix da porta, VIP); **limite por CPF** com `pg_advisory_xact_lock`; corrida de criação de conta (P2002) tratada; **carrinho abandonado** leva ?vd/?pr/?p e pula lote de convite (a comissão perdida já acontecia em produção); **relatórios** sem grátis (`common/conta-como-venda.ts`); **evento privado→público** anuncia 1x (`events.followers_notified_at`, migração `20261011120000_evento_anunciado` com backfill); **vitrine** ignora lote esgotado; JSON-LD SoldOut; **site** "Grátis" (`lib/preco.ts`) e sem "reembolso"/"reenviar" em grátis/cancelado; **aceite dos termos obrigatório** em todo pedido (site de produção já manda desde 09/09); venda de porta não recebe mais "seu dinheiro está voltando" no cancelamento do evento; lote grátis nunca tem meia. Revisão final (4 lentes + verificadores): só o painel pendente. Suíte 57/59 (2 de ambiente), builds de produção dos 4 alvos OK. | **Falta antes do deploy:** tela do painel (Vendas: "Cancelar ingresso"; Cancelar evento: contar e cancelar grátis, `freeOrders`) após aprovação do protótipo. **Deploy:** API e worker juntos (templates novos `free_ticket_canceled`/`free_event_canceled`; se o worker velho pegar algum, re-enfileirar os FAILED). Pós-deploy: conferir eventos cancelados antes com grátis ainda PAID/FULFILLED e cancelá-los pela tela nova; conferir `PAYMENT_MIN_CHARGE_CENTS` e lotes ativos abaixo do mínimo. |
| 2026-10-11 | Arthur + Claude | **REVISÃO PRÉ-DEPLOY de c6de023+d23e711+bc689be (pergunta do Arthur: "td ok pro deploy?") — resposta foi NÃO até corrigir.** Builds de produção dos 5 alvos (API+worker, site, painel, admin) passaram; revisão por 5 lentes (reservas, evento privado, compatibilidade de deploy, segurança/LGPD, corretude do R$ 0) com verificador cético por achado, depois 2 revisores sobre as próprias correções. **Confirmado e corrigido:** (1) ALTO — `GET /v1/orders/:publicToken/status` (pública) devolvia `orders.contact_cpf`: agora o CPF só é gravado quando o pedido tem lote com limite por pessoa e sai de toda resposta (rota pública, detalhe/estorno do painel, estorno do backoffice); apagar conta limpa o CPF dos pedidos (inclusive os sem dono com o mesmo e-mail); (2) publicar evento privado mandava e-mail a todos os seguidores da Casa — não manda mais; agenda do promoter sem escopo não lista privado; (3) Meta CAPI e pixel do navegador não mandam Purchase/InitiateCheckout de R$ 0; (4) convite curto/errado guardado no navegador barrava reserva de lote aberto (contrato sem mínimo; site só guarda código com formato válido); Compartilhar não leva `?convite=`; (5) "Compra confirmada" em grátis no reenvio e na correção de e-mail (helper único `rotuloDoEmailGratis`); CSV com taxa/líquido negativo em pedido R$ 0; inscrição grátis do site na lista Cortesias; código do convite no detalhe do pedido para o papel finance. Testes novos em ingresso-restrito e follow-and-review; suíte 51/53 (as 2 de ambiente conhecidas). **Deploy é manual no EasyPanel:** API primeiro (migra no boot), depois worker, site, painel. CI do GitHub travado por cobrança da conta (não é código). | Pendências conhecidas (não bloqueiam): "Reembolsar" no painel dá erro em pedido grátis (vira o "Não vou mais"); evento privado que vira público depois não é anunciado; app mobile-public não manda CPF nem consentimento (precisa versão nova antes de expor limite por CPF no painel); e-mail de carrinho abandonado sem `?convite=`/`?pr=`; corrida de dois pedidos simultâneos no limite por CPF. |
| 2026-10-10 | Arthur + Claude | **BATERIA AO VIVO do R$ 0 + ingresso restrito (pedido do Arthur: "testa, funcionou? ótimo; não funcionou? corrige, testa de novo").** Sistema inteiro rodando local (API + worker + site, Postgres/Redis nativos, gateway mock) com dados de teste, percorrido no navegador embutido. **Passou:** (1) lote grátis de ponta a ponta — pedido nasce pago, worker emite, conta nasce com CPF; (2) `?convite=` mostra o lote VIP, sobrevive à navegação até /ingressos, reserva e pedido OK; mesmo CPF de novo → "Este CPF já garantiu o ingresso deste lote"; link trocado mata o antigo; código nunca sai na API pública; (3) `?pr=` mostra o lote do promoter e o pedido fica atribuído; slug falso não mostra; (4) evento privado fora da home, busca, sitemap e página da Casa, abre pelo link com `noindex`; (5) lote pago continua com Pix/Cartão/proteção e QR do Pix; (6) cupom 100% vira fluxo grátis e registra o resgate; painel (HTTP): criar lote por link/promoter, recusar duas restrições juntas, trocar link (401 sem login, 400 em lote sem link), marcar evento privado. **Achado e corrigido:** (a) seletor deixava escolher 2 num lote "1 por pessoa" e só reclamava na reserva — o "+" agora trava em estoque/máximo por pedido/limite por CPF; (b) o checkout buscava o evento SEM o código do convite/promoter — lote restrito aparecia como "1× Ingresso" e perdia nominal/CPF por participante; (c) textos de compra num ingresso grátis: dica do CPF falava de Pix, página final dizia "Pagamento aprovado!", e-mail de acesso dizia "Compra confirmada" — agora "Ingresso garantido" (variante `GRATIS` no worker + teste em `render.test.ts`); (d) pixel do produtor não recebe mais Purchase de R$ 0 (evento de Lead fica pra depois, como decidido). Suítes: ingresso-restrito 5/5, ingresso-sem-custo 4/4, conta-no-checkout, auditoria-seguranca, guest-list, compra-multipla, webhook-fora-de-ordem e render verdes; tipos de API/worker/site limpos. | Próximo: protótipo do painel (campo Disponibilidade, link copiável com "trocar link", chave de evento privado) para aprovação; depois "Grátis" no site no lugar de "a partir de R$ 0,00", "Não vou mais" e etiqueta GRATUITO na porta. |
| 2026-10-10 | Arthur + Claude | **INGRESSO RESTRITO + EVENTO PRIVADO + LIMITE POR CPF — entrega 1 (servidor + site), no formato da Sympla (decisão do Arthur).** Base: ingresso gratuito precisa poder ir só pra um grupo; a Sympla tem evento público/privado e ingresso "Restrito a convidados" (convite por e-mail, link único ou manual), conferido na central de ajuda dela. Migração aditiva `20261010170000_ingresso_restrito`: `events.is_private`, `ticket_lots.invite_mode` (NONE/LINK; EMAIL vem com o convite por e-mail), `ticket_lots.invite_token` único, `ticket_lots.limit_per_cpf`, `orders.contact_cpf` + índice. Servidor: lote tem UMA restrição (balcão, promoter ou link); lote por link nasce com código de 128 bits, some do site/vitrine e só aparece com `?convite=` do código atual; o código nunca sai na resposta pública; `POST /v1/ticket-lots/:id/invite-link/rotate` troca o link e mata o antigo; evento privado sai da lista pública, home, cidades, Casas e Google (robots noindex) mas abre pelo link; a RESERVA agora exige o link do promoter no lote exclusivo (antes só era escondido na tela e reservava sem link) e o código no lote por link; limite por CPF barra quantidade na reserva e confere no pedido somando pedidos vivos (pendente conta), CPF obrigatório nesse lote; o CPF passa a ficar no pedido; próxima edição herda tudo com link NOVO. Site: captura `?convite=` por evento, manda `pr`/`convite` ao buscar o evento e ao reservar. ACHADO: o site nunca mandava `?pr=` ao buscar o evento, então o lote exclusivo do promoter nunca aparecia pra ninguém — consertado junto. | Teste novo `ingresso-restrito` 5/5 (link + troca, promoter, uma restrição só, privado, limite por CPF com conta criada com CPF e consentimento). Suíte inteira arquivo a arquivo: só `houses` e `loyalty-rewards` falham, as duas falhas antigas de ambiente (houses confirmado falhando igual sem as mudanças). Typecheck API, site e painel limpos. Tela NÃO testada no navegador. NÃO enviado ao main. PRÓXIMO: protótipo do painel (Disponibilidade, link copiável, evento privado) pra aprovação, depois painel, "Grátis" no site, "Não vou mais", etiqueta na porta; entrega 2 = convite por e-mail. |
| 2026-10-10 | Arthur + Claude | **PEDIDO DE R$ 0 NO CHECKOUT ONLINE TRAVAVA (bug achado na análise do ingresso gratuito).** O painel aceita lote de R$ 0 e ele aparece no site, mas o pedido nascia `PAYMENT_PENDING` e o comprador batia em "O pagamento mínimo é de R$ 5,00" (`assertMinimumCharge`) sem saída; cupom de 100% caía na mesma parede. Correção em `createFromReservation`: total zero → pedido nasce `PAID` com `paidAt`, sem `expiresAt`, estoque vira vendido na hora (`confirmSaleInventory`) e outbox `order.paid` → o worker emite como na cortesia. Sem lançamento no ledger (R$ 0 não gera SALE_CREDIT/PLATFORM_FEE; comissão zera pelo teto). Proteção de reembolso só vale com ingresso pago (sozinha criava cobrança abaixo do mínimo). Checkout: etapa vira "Confirmação", abas Pix/Cartão somem, botão "Garantir meu ingresso grátis", tela final "Ingresso garantido!", upsell de proteção some com ingresso de R$ 0, resumo diz "sem taxa". | Teste novo `ingresso-sem-custo` 4/4 (R$ 0, cupom 100%, proteção ignorada, pago sem regressão) + 18 suítes que criam pedido verdes (auditoria-seguranca e conta-no-checkout precisam de `SESSION_JWT_SECRET` no ambiente). Typecheck API + checkout limpos. Tela NÃO testada no navegador. Deploy: API + worker não muda + checkout, sem migração. PRÓXIMO: estruturar o lote de resgate sem custo (limite por CPF, "não vou mais", etiqueta Gratuito na porta). Abertos: pedido entre R$ 0,01 e R$ 4,99 ainda bate no mínimo do gateway. |
| 2026-09-25 | Arthur + Claude | **CARD DA CASA sem nada por cima do banner (pedido do Arthur com print de /casas × card de evento).** O `HouseCard` (usado em /casas e na prateleira de Casas da home) desenhava logo/iniciais, nome e cidade POR CIMA da arte, com degradê preto — o banner que o produtor subiu ficava tampado, o oposto da regra fechada em 16/09 pro flyer. Refeito no molde do `GridCard`: arte limpa em cima (sem overlay; sem arte → iniciais no gradiente da marca, como o card de evento sem banner), e embaixo a identificação — avatar 36px + nome + cidade, separador, "Próximo evento", seguidores e "Ver Casa →". Tipografia igual à do card de evento (14/15 extrabold; 11.5/12 muted). | typecheck checkout limpo. Deploy: **site (checkout)**, sem migração. Conferir em /casas e na home (prateleira de Casas): banner inteiro sem texto por cima. |
| 2026-09-25 | Arthur + Claude | **ÁREA CLIENTES DO PAINEL: uma barra de abas só, no lugar de sete fileiras de links diferentes (pedido do Arthur com prints de Inteligência e Segmentos).** Sete telas da organização — Clientes, Segmentos, LTV de clientes, Retenção, Reativação, Fidelidade e Inteligência — tinham cada uma a própria fileira de links no cabeçalho: o conjunto mudava de tela pra tela, a tela atual sumia da fileira, uma delas virava botão com seta ("Inteligência →", "Financeiro →", "← Clientes") e o cabeçalho trazia **código interno de roadmap** como eyebrow (N5, N6, N7, N9.1, N10, N10.2, N10.3) — um comprador leria "N10.3 · segmentos financeiros" sem saber o que é. **Ficou:** componente novo `ClientesTabs` (mesmo visual das pílulas do evento: barra grudada no topo, rolável, aba ativa preenchida, `aria-current`), com as 7 abas em ordem de jornada — Clientes · Segmentos · LTV · Retenção · Reativação · Fidelidade · Inteligência — visível em todas as larguras (a sidebar do desktop só conhece "Clientes"). As fileiras ad hoc saíram; os eyebrows viraram o nome da seção; o único link cruzado que sobrou (Inteligência → Financeiro) virou link de texto na descrição. Barra inferior passa a marcar "Mais" nessas rotas. | typecheck producer limpo. Deploy: **producer** (sem migração). Conferir: em qualquer uma das 7 telas, a barra mostra as 7 abas com a atual marcada; nenhum "N10" na tela. |
| 2026-09-25 | Arthur + Claude | **NAVEGAÇÃO DO PAINEL NO CELULAR: de três camadas pra duas (decisão do Arthur a partir do print da tela Vendas).** Diagnóstico medido no código: no desktop só existe a sidebar; abaixo de 1024px eram três camadas — ☰ menu deslizante (a mesma sidebar: itens da organização + "evento em foco"), pílulas do evento (`EventTabs`) e barra inferior (`BottomTabs`). O ☰ era 100% redundante (organização já em "Mais", evento já nas pílulas); barra × pílulas repetiam "Vendas" e "Check-in", e esses dois itens da barra apontavam pro evento em foco (caíam em Resumo sem evento). Verificado na fonte primária antes de opinar: **Material 3** ("Use navigation for distinct pages and tabs for related content within a page"; exemplo oficial com nav bar + tabs na mesma tela) e **Apple HIG** ("tab bar lets people navigate between top-level sections"; "Don't disable or hide tab bar buttons, even when their content is unavailable"). Barra inferior + pílulas juntas é a prática recomendada, desde que sem destino repetido e sem aba que muda de destino. **Ficou:** barra inferior com 4 páginas fixas **Resumo · Eventos · Financeiro · Mais**; pílulas do evento intactas (8 seções); ☰ e menu deslizante removidos do celular (`PanelShell.tsx`, desktop intacto); "Mais" ganhou **Clientes** e o link de Perfil público passou a ir pra tela certa (`/perfil-publico`). Custo aceito: Vendas/Portaria do evento viram 2 toques (Eventos → evento → pílula). Junto, a **consolidação do cancelamento** (ver correção na linha de 24/09): bloco duplicado removido, atalho em "Link e publicação" → `editar#cancelar`. | typecheck producer limpo. Deploy: **producer** (sem migração). Conferir no celular depois do deploy: sem ☰, barra com 4 itens, pílulas no evento, "Mais" com Clientes. |
| 2026-09-24 | Arthur + Claude | **BATERIA DO PAINEL DO PRODUTOR, ao vivo em produção com a conta do Arthur (org CompExatas), pré-demo pra um possível comprador.** Percorrido no browser embutido, em viewport estreita (550px), lendo texto/DOM e console a cada tela: login → criar evento em 4 etapas (dados com local inline MG/Uberlândia; ingresso Pista/1º Lote R$ 20 + taxa R$ 1, 50 un — prévia de taxa e resumo R$ 1.000/R$ 50 corretos; **banner 1600×800 PNG de 1,27 MB injetado pelo próprio input da tela → servidor converteu pra WebP mantendo 1600×800**, prévia inteira; revisão com hotsite) → publicar → conferido por fora (API `PUBLISHED`, fuso 20:00 BRT = 23:00Z, availability 50, aparece na home, `/slug` 200 com pôster) → edição do evento, dashboard (zeros sem NaN), vendas (filtros + CSV), portaria (portões/PIN/aparelhos), lista de convidados, check-in ao vivo (0/0, "0% dos válidos") → pausar vendas (API some: 404 + fora da home; botão vira "Reabrir") → reabrir (volta "Publicado") → financeiro (saldo R$ 1.397,40 + lançamentos), meus eventos, clientes (CRM, 122), reembolsos (pendentes listados), perfil público. **Zero erro de console, zero 4xx/5xx em todas as telas.** Antes, auditoria estática do painel (sub-agentes travaram na plataforma de novo — 600 s sem progresso — feita à mão): máquina de estados publicar/pausar/reabrir fechada; slug só nasce na criação (editar título não quebra link); limites de banner iguais nos dois lados; PDV só vende de −12 h a +6 h do evento (`assertPortaAberta`) — **na demo, marcar o evento pra hoje**. **Achados:** (1) **o painel não tem "cancelar/apagar evento"** — a API tem `cancel-preview`/`cancel` (com reembolso em lotes) e nenhuma tela usa; produtor que erra fica com o evento pra sempre (pausado). Removi o evento de teste chamando a rota pela sessão do painel (0 pedidos). (2) **Evento com vendas pausadas: a API responde 404 e a página pública continua servindo "Vendas abertas" por até ~1 min** (`[slug]/page.tsx:11`, `revalidate: 30`); depois vira 404 — o comprador com o link não vê "vendas pausadas", vê "página não existe". (3) Hotsite mostrado na revisão é `/evento/slug` (308 → `/slug`); a tela de edição já mostra o canônico. (4) `createEventSchema` aceitava término ≤ início e `GET .../orders?status=XYZ` dava 500 — corrigidos no commit `6eaccaa`. (5) Publicar notifica seguidores da Casa (1 seguidor recebeu "novo evento" do teste — efeito colateral inevitável do teste real). Não testado de propósito: adicionar convidado e venda no PDV (criam histórico no evento de teste); compra real (Arthur confirmou que funciona). | **As duas lacunas foram corrigidas na sequência (pedido do Arthur: "preciso de tudo corrigido"):** (1) **cancelar evento — CORREÇÃO DO MEU ERRO (25/09):** o cancelamento com reembolso em lotes JÁ EXISTIA em `Editar evento` (`components/CancelarEvento.tsx`, 29/08, confirmação digitando CANCELAR, lista de pedidos que falharam) — na bateria eu não o achei (procurei só em `app/`, não em `components/`) e escrevi um bloco duplicado em `eventos/[eventId]`; consolidado: o bloco duplicado saiu, ficou um **atalho visível** em "Link e publicação" ("Cancelar evento e devolver o dinheiro…" → `editar#cancelar`), e o componente original ganhou a âncora. O achado real era de descoberta (escondido em Editar), não de ausência. Badge "Cancelado" corrigido (chave `CANCELED`; os mapas usavam `CANCELLED`); (2) **evento pausado**: `getPublicEventFresco` passa a aceitar `SALES_PAUSED` só no detalhe por slug (lista/home/cidades seguem `PUBLISHED`; reservar segue exigindo `PUBLISHED`), o site mostra **"Vendas pausadas"** (badge âmbar, sem botão de compra) nas 2 vistas da página e em `/ingressos`, e o `revalidate` do detalhe caiu de 30 s pra 10 s. Teste novo `evento-pausado-publico.test.ts` (detalhe responde, lista e home escondem). Pendência menor: hotsite da revisão em `/evento/slug` (308 → `/slug`). Deploy continua pendente do push + merge da branch `fix/bateria-cliente-2026-09-24` (API + checkout + producer, sem migração). |
| 2026-09-24 | Arthur + Claude | **BATERIA DA EXPERIÊNCIA DO CLIENTE contra o que está no ar (main `e30ff8f`) — achar, corrigir, reportar.** Pedido do Arthur: garantir que a plataforma está 100% funcional pro cliente da festa, corrigindo o que cair. Três frentes: (1) **produção via HTTP como cliente** (68 checks: health, home/sections, lista, cidades, filtros, busca com acento/%/_/', detalhe e disponibilidade dos 2 eventos, preço/taxa iguais em detalhe×disponibilidade×reserva, banners respondendo imagem, CORS, Cache-Control, 404 limpo, reserva de 1 ingresso no evento `teste` expirando sozinha, negativos de pedido/me/OTP, páginas do site); (2) **produção no browser embutido, mobile e desktop** (home, evento, seleção, checkout até o botão Pagar sem pagar, minhas-compras/perfil/legal/404, sem overflow horizontal, sem erro de console, pôster do flyer inteiro); (3) **suíte de integração da API no commit em produção**, em clone limpo fora do iCloud com Postgres 14 + Redis nativos (46 arquivos — exige `pnpm -r --filter ./packages/* build` antes, senão tudo falha em MODULE_NOT_FOUND). O caminho principal está sólido: home, cards, busca, evento, reserva (201 em 1,3 s, estoque cai), checkout com cronômetro e resumo batendo centavo com a API, LGPD gate antes do Pix. **Bugs reais achados e corrigidos:** (a) `GET /v1/public/events?category=XYZ` → **500** (texto cru no filtro de enum do Prisma) → 400 "Categoria inválida" via `eventCategorySchema`; (b) **VIP: `public_token` é TEXT no banco** (migration 20260914140500) mas `vip-payments.service.ts` fazia `= ${token}::uuid` → Postgres "text = uuid" — status público da reserva VIP e Pix do sinal VIP quebrados em produção; era o "N8 não é nosso" pendente desde 15/09 — cast removido, `vip-reservations` 7/7; (c) **checkout aceitava e-mail `x@` e CPF `111.111.111-11`** no passo Identificação (só `includes('@')` e "11 dígitos") e o servidor também não validava dígito verificador em `contactCpf` — o cliente aceitava a LGPD e só quebrava no gateway (Asaas exige CPF válido) → regex de e-mail + `ehCpfValido` no cliente (`lib/cpf.ts`, espelho documentado de `contracts/cpf.ts`, porque o checkout não depende do pacote e a imagem Docker não o builda) e `BadRequestException` cedo no `orders.service`; (d) **página 404 era a padrão do Next em inglês** → `app/not-found.tsx` no padrão da tela offline; (e) teste `pagarme.test.ts` desatualizado (esperava `underpaid`→PAID; o código mapeia PENDING de propósito desde 30/08). **Falhas da suíte que são ambiente/legado, não bug:** `loyalty-rewards` (3 h de fuso local×UTC), `customer-crm` (FK no cleanup do helper por ordem de arquivos), `order-whatsapp` (teste antigo: conta não verificada não recebe WhatsApp por política de 02/09), `houses` "tira evento vencido" (não reproduz em produção — investigar). **Achado de método:** sub-agentes/workflow ficaram 10 min sem a 1ª resposta e reiniciaram 3× sem progresso; a bateria foi executada direto da sessão (script + monitor) — mais rápido e sem travar a máquina. | Produção: 61/68 checks (os 7 "FAIL" eram rotas que chutei — as reais são `/perfil` (login), `/acesso` (link mágico), `/legal`) + 1 bug real (category). Suíte final na branch corrigida: **43/46 arquivos limpos** (VIP 7/7 e conta-no-checkout 2/2 voltaram a passar; as 3 que restam são ambiente/legado: loyalty TZ, customer-crm cleanup, houses vencido; order-whatsapp oscila com o estado do banco). typecheck api/checkout limpos; payments/tickets verdes. Branch `fix/bateria-cliente-2026-09-24` (clone em ~/Dev). Deploy: **API + checkout**, sem migração. Reservas de teste em produção expiraram sozinhas (banco intacto por leitura: health 200, 2 eventos). PENDENTE: `houses` vencido; unificar os 3 validadores de CPF do checkout (`perfil`, `PdvPorta`, `lib/cpf`); página `/minhas-compras` sem login poderia convidar a entrar. |
| 2026-09-23 | Arthur + Claude | **TAMANHO IDEAL DO BANNER, exposto ao produtor no upload (continuação da decisão de 16/09).** Pedido: o produtor precisa saber que tamanho de imagem é o ideal pra nossa redimensionação — hoje a legenda só dizia "vertical ou horizontal, os dois funcionam", sem número nenhum. Calculado a partir do próprio pipeline, não chutado: **horizontal 1600×800px (2:1)** — bate exato com o teto de saída do `sharp.resize({width:1600})` em `events.service.ts:331` (sobe sem perda nem reamostragem) e é a proporção que menos corta em todo slot de listagem que usa `cover` (mini-card h-28, grid-card h-32/36, destaque mobile h-[200px], destaque desktop min-h-[420px] — todos ficam entre ~1,8:1 e bem mais largo, então 2:1 é o ponto que serve a todos com o mínimo de corte). **Vertical 1080×1920px** — resolução nativa do Instagram Stories, zero retrabalho pra quem já tem a arte pronta (a maioria, pela pesquisa de 16/09); aparece inteiro no `fit="poster"` da página do evento, que aceita qualquer proporção real. **Continua sem bloquear** — guia, não trava, mesma linguagem da Ingresse/Cheers ("recomendamos", nunca "obrigatório"); "qualquer proporção é aceita" fica explícito na tela. Aplicado nos 2 pontos duplicados (`eventos/novo` e `eventos/[eventId]`): a legenda de uma linha virou duas linhas com os tamanhos + uma nota de que não é obrigatório. | typecheck do producer. Deploy: **producer**, sem migração. |
| 2026-09-16 | Arthur + Claude | **PRÉVIA DE UPLOAD DO BANNER: parava de esconder o formato vertical, herdando o mesmo viés que a decisão anterior já tinha corrigido na exibição.** Depois de fechar cards=cover / página do evento=pôster com evidência de mercado, o Arthur perguntou se devíamos até proibir upload de flyer vertical — fui ler o código (cliente só valida tipo+5MB, servidor só normaliza mantendo a proporção original, nenhum bloqueio) e a fonte primária de 3 concorrentes: **Ingresse recomenda vertical** ("pôster", 810×1080, "recomendamos" — não obrigatório), Cheers e Sympla recomendam paisagem (~1,9:1), também sem bloqueio. Mercado não converge num formato só, e nenhum trava. Vendo esse resultado, a caixa de prévia do upload (`eventos/novo` e `eventos/[eventId]`, duplicada nos dois) ainda escondia isso na prática: `aspect-video` + `object-cover` cortava a prévia pra 16:9 antes mesmo de publicar, e a legenda dizia só "ideal 1600×900" — um produtor que sobe arte vertical via o próprio flyer cortado na hora de conferir, e nenhuma pista de que o outro formato existe. **Corrigido nos 2 pontos:** prévia virou `object-contain` centralizado (mostra a imagem inteira, como o produtor mandou, sem viés de proporção); legenda passou a nomear os dois formatos e explicar o porquê ("vertical... ou horizontal — os dois funcionam: a página do evento mostra o flyer inteiro, as listagens recortam pra caber no card"); a descrição do bloco em `eventos/[eventId]` seguiu o mesmo ajuste. **Registrado como regra de trabalho** (`arthur-verificar-antes-de-opinar` na memória): decisão visual/UX passa por medir CSS renderizado + ler fonte primária ANTES da 1ª tentativa, não depois de errar — foi o que a 1ª versão do banner (contain com fundo claro) não fez, e por isso foi reprovada. | typecheck do producer rodado (ver commit). Deploy: **producer**. |
| 2026-09-16 | Arthur + Claude | **FLYER DO EVENTO: cards cortam, a página do evento mostra inteiro (decisão do Arthur, com o CSS da concorrência na mão).** Pedido inicial: "independente da imagem que o cara subir, ela tem que aparecer por completo no card, comum ou principal" — o `object-fit: cover` cortava pedaço de flyer vertical/panorâmico sem o produtor escolher isso. 1ª versão (manhã): `contain` + fundo borrado CLARO em todo card. **Reprovada** ("achei bem ruim"): o borrão colorido brigava com a arte e o `contain` esticado até a borda criava tarjas que pareciam defeito, pior nos cards pequenos. Em vez de opinar por print, medi o CSS renderizado: **Sympla usa `object-fit: cover` em TODO card de listagem** (284×160, flyers de proporção variada), Ingresse e Cheers idem nos prints do Arthur — miniatura corta, é padrão de mercado. Na página do evento a Sympla faz duas camadas da mesma arte (fundo a 120% + pôster em card, título fora do banner — que o BoraFest já fazia desde 17/08). **Ficou:** `cover` nos 4 pontos de card (MiniCard, GridCard, destaque mobile/desktop da home) e `fit="poster"` só nos 2 banners da página do evento — fundo ampliado 10%, `blur(40px) brightness(.4) saturate(.85)`, flyer inteiro como pôster com margem, `rounded-2xl`, sombra e largura pela proporção real da arte (medida no `onLoad`). Nenhum pixel cortado nem esticado onde o flyer é o conteúdo; crop limpo onde é miniatura. Logo/avatar/miniatura 56px seguem `cover`. **Achado de dev registrado:** após edits, o `layout.css` do dev server ficou minutos sendo servido SEM Tailwind (11,7 KB, 23 regras) — página inteira sem classe, `fill` enchendo a viewport; parecia bug do componente e não era. Diagnóstico: `styleSheets[0].cssRules.length` + `grep -- --tw-` no CSS; remédio: `touch app/globals.css` (voltou em 6s). | Conferido rodando, desktop e mobile, com flyer 500×900 (asset de teste same-origin, removido depois; `banner_url` do evento de teste voltou a NULL). typecheck do checkout limpo. Artifact v3 com antes/depois: https://claude.ai/artifact/VbWZUwqfye21yvzAsubJgb. Deploy: **checkout**. |
| 2026-09-15 | Arthur + Claude | **VALIDAÇÃO NA PORTA reestruturada em 4 partes + revisão adversarial.** Decisões do Arthur: Validar vira UMA tela (câmera primeiro; Código/Documento deixam de ser abas e viram uma busca só que detecta nome, CPF ou código); "Ingressos" (tem ingresso em mãos, prova pela posse) nunca se mistura com as listas (só o nome cadastrado, prova pelo CPF); CPF **obrigatório** ao cadastrar na lista e conferido só de quem veio de lista; "liberar mesmo assim" existe (CPF pode estar digitado errado) e vai para o auditLog; lista geral não perde controle porque a atribuição vive em `promoterLinkId` no pedido, não na tela. Benchmark (Cheers/Sympla/Shotgun/Ingresse + GuestlistOnline/Guest Manager/Bar&Club Stats): nenhuma BR documenta "cadastrou vs entrou" por promoter — vira diferencial. **Parte 1** `contracts/cpf.ts` (fonte única; orders.service usa) + `guestDocument` obrigatório/normalizado + lista cria `OrderAttendee` (o CPF morria em guest_list_entries e o ingresso saía com attendeeCpf null — mesmo defeito do balcão de 09/08). **Parte 2** manifesto leva `lista:{id,nome}` (chips offline) e `tipo` passa a vir de `origem-gratis.ts` — a cópia no manifesto já tinha divergido (promoter saía CONVIDADO offline e CORTESIA online). **Parte 3** relatório de promoter ganha cadastrou/entrou/no-show/taxa; lista deixa de contar como venda; promoter só-de-lista deixa de sumir. **Parte 4** tela: busca unificada, abas, ponte "está em: Lista do João" (separar não pode virar beco sem saída), conferência de CPF por hash, override auditado (`checkin.sem_conferir_cpf`). **Revisão adversarial** (workflow: 6 lentes + cético, 32 agentes): 26 achados, 23 confirmados, 3 refutados — todos os 23 corrigidos em 2 commits. Os graves eram meus e tinham UMA raiz: validei online e o offline ficou para trás, na tela feita para rodar offline — o rastro do override não existia no sync; o delta do manifesto nunca levava `lista` a aparelho já sincronizado (CPF desligado em silêncio; `MANIFEST_SCHEMA` versionado força full); faltava backfill do CPF dos convidados antigos (script pronto). Mais: câmera lendo atrás da folha de busca; câmera negada prendendo na busca; ficha furando o bloqueio; reversão reabrindo no sync (dois relógios); re-convite apagando histórico; Idempotency-Key compartilhada Pix/Dinheiro (cliente pagava sem ingresso — escopo composto no servidor); onboarding gravando conta bancária por cima; e-mail sintético gerando bounce em massa (`contracts/email-sintetico.ts`). | Ao vivo: CPF chegou ao ingresso; manifesto com `lista` e `cpfHash`; override auditado nos DOIS caminhos (`origem=OFFLINE_SYNC`); idempotência separada por escopo. Labs: busca 16/16, cortesia-promoter 21/21 (8 novas), balcao 57/57, protecao 49/49, ganhos 49/49, promoter-performance 4/4; suíte 114/115 (VIP pré-existente). typecheck limpo nos 4 apps. Deploy: **API + worker + checkout + producer** (sem migração). **DEPOIS do deploy: `cd apps/api && npx tsx scripts/backfill-cpf-convidados.ts --aplicar`** (dry-run sem a flag). Aparelhos baixam o manifesto inteiro uma vez (esquema 2). PENDENTE: `PortariaVenda.tsx`-style limpeza não há; relatório de 30 dias da meia-entrada; falha VIP `text = uuid` (N8, não é nosso). Próxima frente: a aba Vender já está; validação fechada. |
| 2026-09-15 | Arthur + Claude | **PDV DA PORTA reconstruído (`PdvPorta.tsx` substitui `PortariaVenda.tsx`) — decisão do Arthur: "é só um pix escaneado na porta, uma sessão de pdv com pix e dinheiro".** Escopo fechado: só venda NA PORTA (a pessoa paga e entra na hora), Pix + dinheiro, sem cartão, sem venda antecipada, sem cortesia. Layout: preço na cara em tiles de um toque, +/− para quantidade, DINHEIRO e PIX do mesmo tamanho e sem SVG nenhum nos botões de pagamento. **Nome do comprador virou opcional** (padrão de PDV: na fila, digitar nome é atrito e não valida nada) — o servidor rotula `Porta · HH:MM` quando ausente; **CPF deixou de ser exigido no Pix por regra universal** e passou a ser exigência do GATEWAY (`pixRequiresPayerDocument`: Asaas/pagarme true, Mercado Pago/mock false). Regras novas no servidor: `assertPortaAberta` (só evento PUBLISHED, janela −12h/+6h — PDV não vende fora do dia), **taxa ZERO no dinheiro** (decisão do Arthur; reter taxa sobre valor que a plataforma nunca viu vira disputa com o produtor — mesmo caminho do Eventbrite; Pix da porta segue pagando taxa normal), **venda de porta não tem reembolso** (entrou, consumiu), cancelamento de Pix pendente devolve a vaga, reversão de check-in trancada ao próprio aparelho com janela de 10 min e autor gravado no auditLog, rate limit por SESSÃO (não pelo IP da porta inteira), idempotência por `Idempotency-Key` (retry não duplica venda) e fechamento com **controle completo por login** (todas as vendas, uma a uma — não "últimas 20"). **Meia-entrada** (pedido do Arthur): aparece só se o lote liberar (`halfPriceEnabled`, opt-in do produtor que já existia), como uma tile irmã na mesma grade — sem checkbox, sem mecanismo à parte; preço = metade + taxa cheia, espelhando o checkout online; não fica marcada entre vendas. Junto, a exigência do **Decreto 8.537/2015 art. 11 §ún.**: a tela do ponto de venda agora mostra total de ingressos vendidos e quantos são meia. **Bug real achado no caminho:** `payload()` mandava `buyerName: ""` quando vazio — string vazia FALHA o `.min(2)` do Zod mesmo o campo sendo `.optional()` (optional só pula `undefined`), ou seja a venda sem nome pela TELA quebrava; agora omite o campo. | Provado AO VIVO contra API+banco+worker reais: dinheiro sem nome → FULFILLED, contact_name `Porta · 02:18`, 2 ingressos emitidos, **zero lançamentos no ledger** (taxa zero), check-in VALID/CHECKED_IN nos dois; idempotência (mesma chave → mesmo pedido); Pix sem CPF → QR gerado, webhook HMAC assinado processado pelo worker em segundos, ledger SALE_CREDIT R$22,49 + PLATFORM_FEE −R$2,49, check-in VALID; cancelamento de Pix pendente devolveu as 3 vagas; meia gravou price_cents=1000 exato + fee cheio + flag, e meia em lote sem a flag → 400. balcao 57/57, ganhos 49/49, venda-antecipada 10/10, typecheck limpo. Deploy: **API + checkout**. PENDENTE: relatório de 30 dias da meia-entrada (o dado já fica em `OrderItem.halfPrice`, falta a exportação); decisões em aberto do Arthur: renomear "Caixa da porta" → "Acerto da porta" e a marcação de "acertado" (tabela `PdvSettlement`). Próxima frente combinada: **aba de validação**. |
| 2026-09-15 | Arthur + Claude | **LAÇO ENTRAR↔CADASTRO: produtora estabelecida não conseguia entrar no painel (conta real relatada pelo Arthur).** Sintoma: clica em Entrar, o painel pede cadastro; preenche o cadastro, responde que já existe. Preso. NÃO era senha e NÃO era caixa de e-mail — `loginWithPassword`/`registerWithPassword` já eram case-insensitive desde as auditorias de 28 e 30/08, e o login FUNCIONAVA. O erro estava no DESTINO pós-login: `resolveHomePath` (apps/producer/lib/eventContext.tsx) fazia `organizationsApi.list(token).catch(() => [])` — qualquer tropeço (500, queda de rede, token recusado) virava "zero organizações" EM SILÊNCIO, e zero organizações manda para `/onboarding`, que pede tipo de produtor, nome, CPF/CNPJ, banco, agência, conta e Pix: do lado de quem usa, isso É "cadastro de novo". Ao preencher com o próprio CPF, `organizations.create` bate no unique de `document` (P2002) e responde "Já existe uma organização cadastrada com esse CPF/CNPJ. Use a que já existe ou fale com o suporte" — laço fechado. **E esse erro PROVA que a organização dela existe, ou seja, o `.catch` mentiu.** Três correções: (1) **eventContext.tsx** — try/catch explícito; falha ao listar ≠ "sem organização"; na dúvida vai para `/organizacoes` (mostra convites, degrada sem exigir documento), NUNCA para o formulário de cadastro; os 4 `.catch(() => [])` das consultas de convite saíram pelo mesmo motivo. (2) **onboarding/page.tsx** — quebra-laço: a tela confere se já existe organização antes de aparecer e sai da frente sozinha (`/resumo`); mesmo que outra coisa mande alguém para lá por engano, ninguém mais fica preso. (3) **organizations.service.ts (`create`)** — se o documento já é de organização onde a pessoa é membro ATIVO, devolve essa organização em vez do beco sem saída; só para membro ATIVO, porque devolver a organização de outra pessoa a quem chutou um CPF seria entregar acesso de graça. Junto: destravado o build da API (`invitePromoter` usava um tipo escrito à mão que não acompanhou `guestQuota`/`code` do contrato e a API parou de compilar) — agora usa `InvitePromoterInput`. **Padrão a caçar no resto do código:** `.catch(() => [])` em chamada cujo resultado VAZIO decide para onde a pessoa vai — "não consegui saber" não pode virar "não tem". | Laço reproduzido localmente antes e depois: dona reenvia o próprio CPF → ENTRA, mesma organização, sem duplicata; estranho chuta o mesmo CPF → RECUSADO. Typecheck limpo em api e producer; protecao 49/49, promoter-link 12/12, cortesia-promoter 13/13. Deploy: **API + producer** (sem migração). PENDENTE: confirmar no console de produção o estado real da conta dela — o banco de produção não é alcançável da máquina do Arthur (o DATABASE_URL de produção aponta para o host interno `postgres`, que só existe dentro da rede Docker do servidor). |
| 2026-09-08 | Arthur + Claude | **COTA DE CORTESIA POR PROMOTER — o gap que o benchmark apontou (Shotgun e Fatsoma tem teto por promoter; nos nao tinhamos).** Achado no caminho: `invitePromoter` NAO cria membership, entao o promoter puro nao tem sales:perform e **nao alcancava a lista de convidados de jeito nenhum** — a "cortesia do promoter" nao funcionava para quem so e promoter. Implementado: (1) `PromoterLink.guestQuota` (migracao `20260908120000_cota_cortesia_promoter`, default 0 = ninguem ganha sem a casa conceder) e o campo no convite; (2) a lista de convidados passa a aceitar DOIS perfis — PRODUCAO (membro com SALES_PERFORM, sem teto proprio, limite e a capacidade do lote) e PROMOTER (PromoterLink ACTIVE, sem membership, limitado a cota); cancelar convite devolve a vaga; (3) o pedido guarda `promoterLinkId`, e a derivacao de origem (fonte unica em `common/origem-gratis.ts`) passou a ler promoter -> **CORTESIA com o NOME de quem convidou**, produção -> CONVIDADO; a etiqueta do portao e a carteira leem a mesma regra. **Bug de ORDEM achado pelo proprio lab:** a cota era checada ANTES da tranca de horario, entao quem estourou a cota recebia "sua cota acabou" mesmo com a festa ja rolando — mensagem errada para o motivo real. Ordem corrigida: pode cadastrar? -> a lista ainda esta aberta? -> tem cota? Cada recusa diz primeiro a verdade que importa. | Novo `cortesia-promoter-lab` **13/13** (estranho barrado, sem cota barrado, teto de 2 respeitado com a mensagem dizendo "2 de 2", cancelamento devolve vaga, producao sem teto, etiqueta CORTESIA com nome vs CONVIDADO da producao, lista fechada vence a cota). Suite 64/64, balcao 53/53, protecao 49/49, ganhos 47/47, email 19/19, venda-antecipada 10/10. Deploy: API + producer + checkout (migracao roda no boot). PENDENTE: a TELA do promoter (rota /promoter com QR do link) — o backend ja devolve tudo que ela precisa; e o lote exclusivo do link do promoter (rep-only tickets), outro gap do benchmark. |
| 2026-09-08 | Arthur + Claude | **Tres correcoes que estavam vazando dinheiro, na ordem do benchmark.** (1) **ROTA LEGADA ZERAVA COMISSAO**: `/evento/{slug}` fazia permanentRedirect descartando a query — o `?pr=` morria e a venda saia SEM comissao, em silencio; quem divulgou por esse endereco vendeu de graca. Agora a query inteira vai junto (inclui `?p=`, `?vd=` e UTM). (2) **LINK DO PROMOTER IA PRA HOME**: `listMyPromoterEngagements` nao devolvia o evento, entao o link so podia ser `/?pr=slug` e o comprador caia na loja pra cacar a festa — atrito em cima do funil que o Arthur mediu +400%. O endpoint passou a devolver `event` (escopo do vinculo), `events` (agenda publicada da casa quando o vinculo vale pra todos) e `soldCents`; o painel monta `/{eventSlug}?pr={slug}` e mostra pra qual evento o link aponta. (3) **ROMBO DO DINHEIRO**: venda em DINHEIRO no balcao gravava `SALE_CREDIT` com availableAt D+2 **sem existir Payment** — a plataforma creditava saldo sacavel de dinheiro que nunca recebeu, e o produtor era pago DUAS vezes (caixa dele + repasse). Removido o SALE_CREDIT desse caminho; a PLATFORM_FEE continua (a taxa e devida de qualquer forma, descontada do saldo das vendas online) e o valor do ingresso vira acerto offline. **Benchmark que embasou** (9 plataformas, 242 buscas, citacao literal): nenhuma ticketeira BR paga o promoter automaticamente — Sympla "sem intermediacao da Sympla" + boleto Buzzlead, Shotgun "does not automatically split revenue", Cheers "vai direto para a receita do seu evento". Nosso split automatico + carteira do promoter + clawback pro-rata e **diferencial de categoria no Brasil** (nao no mundo: Fatsoma e Skiddle ja pagam, e a Fatsoma saca melhor). **Correcao de premissa minha:** eu havia afirmado que "ninguem da caixa pro comissario" — FALSO: Cheers, Shotgun e IngressoLive dao dinheiro/PDV ao promoter. Elas dao justamente porque NAO pagam comissao automatica (o dinheiro na mao e o mecanismo de acerto delas). | Suite 64/64, balcao 53/53 (3 cenarios novos do dinheiro), protecao 49/49, ganhos 47/47, email 19/19, venda-antecipada 10/10. Deploy: API + checkout + producer. PENDENTE: cota de cortesia por promoter e lote exclusivo do link (os dois existem em Shotgun/Fatsoma/Cheers e nao existem aqui). |
| 2026-09-08 | Arthur + Claude | **QR DE RETIRADA: o comprador resolve a identidade no proprio celular — o promoter para de digitar.** O Arthur recusou (com razao) as opcoes que empurravam CPF/e-mail para o promoter digitar: "precisamos de algo mais funcional e pratico". O denominador comum ja existia pronto: a pagina `/pedido/{publicToken}` no celular do comprador ja faz tudo (mostra o pedido, "este pedido e meu", pede codigo por e-mail, entrega o ingresso na conta). Entao a tela de resultado da venda passou a exibir um **QR do link do pedido**: o comprador escaneia com o APARELHO DELE, entra na conta e o ingresso fica salvo la. Consequencias: (1) o promoter nao digita e-mail nem CPF — some a classe de bug "digitou errado" (a mesma que gerou a conta-fantasma de 05/09 e a queixa de 02/09); (2) quem digita os proprios dados e o dono deles, entao a posse e comprovada de verdade, sem reabrir o sequestro de conta de 10/08; (3) **e-mail deixou de ser obrigatorio na venda antecipada** — o QR virou o canal de entrega (continua aceito para quem preferir e-mail tambem). Codigo morto do `emailFaltando` removido junto. **Correcao de premissa registrada:** CPF NAO valida conta — digitar o CPF de alguem nao prova posse, e como ancora de identidade e pior que e-mail (a pessoa nao troca de CPF); foi exatamente o vetor da "grilagem" de 01/09. Validar conta = provar controle de um canal. **Buraco achado no caminho (ainda ABERTO):** o CPF digitado no balcao morre no `auditLog` (orders.service.ts:707) e NAO chega ao ingresso — `issue-tickets.ts:90` le `attendee?.cpf ?? order.user?.cpf`, e a conta do balcao nasce sem CPF, entao ingresso de venda presencial sai com `attendeeCpf: null`. Ingresso nominal nao vale para venda na porta hoje. | Suite 64/64, balcao 51/51, venda-antecipada 10/10, build do checkout ok. Deploy: checkout. PENDENTE: decidir o destino do CPF no ingresso (attendeeCpf) — o QR de retirada ja resolve identidade, entao talvez o CPF deva vir do proprio comprador no celular dele, e nao do promoter. |
| 2026-09-07 | Arthur + Claude | **Pergunta do Arthur: "venda na porta, se o cara nao entra agora, devia ser o mesmo processo de compra".** Em vez de responder de cabeca, criei `apps/api/scripts/venda-antecipada-lab.ts`, que roda os DOIS caminhos (checkout online x venda antecipada no balcao) no mesmo cenario e compara o retrato do comprador. Resultado **10/10: os caminhos ja sao identicos**. (a) SEM conta: os dois criam a conta, marcam `accountCreatedByOrder`, deixam nao-verificada e mandam o MESMO e-mail (`account_claim`, link magico). (b) COM conta existente: os dois deixam o pedido SEM dono (anti-sequestro do incidente 2026-08-10) e mandam o MESMO e-mail (`ticket_delivery`, com QR) para o endereco do comprador. Motivo tecnico: `createManualSale` grava o mesmo outbox `order.paid` do checkout, entao cai na mesma emissao (`issueTicketsForOrder`) e no mesmo disparo de notificacao — nao ha caminho paralelo. **Unica divergencia em relacao a expectativa do Arthur:** "se tiver conta manda pra conta" NAO acontece em nenhum dos dois — o pedido de e-mail ja existente nasce sem dono de proposito, porque anexar por e-mail digitado (sem prova de posse) era sequestro de conta; o comprador recebe o ingresso por e-mail e reivindica o pedido no OTP. Lab guardado como regressao: se um dia os caminhos divergirem, ele acusa. | Suite 64/64, balcao 51/51, protecao 49/49, ganhos 47/47, email 19/19, venda-antecipada 10/10. Pendente: decisao do Arthur sobre anexar automaticamente a conta existente (seria regressao de seguranca) ou manter reivindicacao por OTP. |
| 2026-09-07 | Arthur + Claude | **Os 3 desvios de padrao apontados pelo Arthur, corrigidos — e a suite fica 100% VERDE pela 1a vez (64/64).** (1) REGRA DUPLICADA: a derivacao CORTESIA/CONVIDADO estava copiada na carteira e na etiqueta do portao e ja tinha comecado a divergir; virou `common/origem-gratis.ts`, um dono e dois consumidores. (2) REGRA NO CLIENTE: o filtro de lote esgotado so existia na tela (servidor mandava available 0 e a UI escondia) — mesma doenca que fez o Pix "deixar vender" o que o servidor recusava; agora `listPdvLots` devolve so o vendavel (sem gratuito, sem esgotado) e a tela virou defesa em profundidade. (3) AS 3 FALHAS ANTIGAS: investigadas por workflow (3 agentes + 3 refutando). Veredito unanime e confirmado: **as tres eram TESTE DESATUALIZADO, nenhum bug de dinheiro** — (a) o teto de estorno FUNCIONA; a regex do teste casava a mensagem do caminho PDV (`refund-order.ts`) enquanto o teste exercita o caminho GATEWAY (`refund-cap.ts`) — o teste NASCEU vermelho em 2026-08-12 e nunca foi verde; regex agora nomeia as 3 recusas-por-teto reais e foi validada por MUTACAO (quebrar o teto deixa vermelho de novo); (b,c) `taxa-real` congelou a tabela de taxa de 2026-07-23 (4,99% / piso R$2,49) que o REGISTRO 2026-08-12 substituiu por **5% com piso R$1,00** — conferi na fonte (`fees.ts` 500bps/100) e na aritmetica: R$4,00 -> 100, R$2,50 -> 350. R$1,00 e preco deliberado, nao receita perdida. Em vez de so trocar numeros, os testes passaram a derivar de `computePlatformFeeCents` (travam a REGRA, nao o numero) — e achei que trocar 249->100 tornaria o teste inutil, porque o produtor digitava 100 e a taxa virou 100: ele agora digita valor absurdo, entao a assercao volta a provar que o servidor ignora o produtor. **Erro meu registrado:** rodei `git add -A` enquanto os agentes escreviam no mesmo diretorio e um arquivo de evidencia temporario (`zz-evidencia-cap.test.ts`) entrou no commit af45d08 que ja foi empurrado — removido no commit seguinte. | Suite 64/64 verde em 3 rodadas seguidas (sem flakiness), balcao 51/51, protecao 49/49, ganhos 47/47, email 19/19. Vermelho voltou a significar alguma coisa. Deploy: API + checkout. |
| 2026-09-07 | Arthur + Claude | **Cortesia sai da PORTA (decisao do Arthur no pos-mortem): "nao pode gerar cortesia na porta, acarreta liberacao de gente demais por amizade".** Achado: o balcao NAO tinha trava nenhuma para R$0 — qualquer um com sales:perform cunhava entrada gratis ate esgotar o lote. Fechado em 3 camadas: (1) listPdvLots nao lista mais lote gratuito; (2) createManualSale RECUSA total 0 ("Cortesia nao sai na porta. Cadastre o convidado na lista de convidados antes do evento") — defesa no servidor, nao adianta ter o token; (3) a tela recusa em vez de emitir se um lote R$0 chegar ali, e o botao explica. **Escopo respeitado:** a restricao e de VENDA/GERACAO. A VALIDACAO nao foi tocada — cortesia, convidado e pago validam igual (o check-in le totalCents/origem so para a ETIQUETA do portao, nunca para barrar). Consequencia resolvida: a etiqueta CORTESIA nascia justamente da venda R$0 do promoter no balcao (unico caminho); agora AMBAS nascem da lista de convidados e o que as separa e QUEM cadastrou — parceiro/atletica = CORTESIA, producao = CONVIDADO (derivacao alinhada nos DOIS lugares: carteira e etiqueta do portao, que estavam duplicando a regra). **Lista de convidados TRANCA quando o evento comeca** (escolha do Arthur): convite se cadastra antes; com a festa rolando ninguem mais entra na lista. Provas: balcao-lab **47/47** reescrito para a regra nova (cortesia na porta recusada, nem em lote; vaga nao consumida; cortesia do parceiro nasce da lista e leva o nome da atletica; intransferivel; validacao segue), suite 61 verde (3 falhas de taxa pre-existentes), protecao 49/49, ganhos 47/47, email 19/19. | Deploy: API + checkout. Prototipo da tela nova (pagamento primeiro, campos sob demanda, motivo do bloqueio explicito) em artifact para o Arthur testar no celular. Pendente: decidir se cota por promoter na lista e necessaria, e se o CPF no Pix merece entrada alternativa. |
| 2026-09-07 | Arthur + Claude | **Pos-mortem do 1o evento (Hello World): 2 defeitos reais achados e corrigidos.** (1) **Pix da porta nunca gerava QR** — causa raiz: o botao Vender liberava so com NOME (CPF era "opcional"), mas o gateway exige CPF do pagador e na venda de balcao a conta invisivel nasce SEM CPF (efeito do fix de "grilagem" de 02/09) e pedido de e-mail ja existente nem gruda em conta — logo o unico CPF possivel era o digitado, e na fila ninguem digitava. Resultado: gateway recusava e a tela so dizia "nao foi possivel gerar". Fix (escolha do Arthur: exigir CPF): CPF obrigatorio no modo Pix com validacao de digito no front, campo rotulado "obrigatorio no Pix", e guard no servidor em createManualPixSale com mensagem clara ANTES de reservar estoque (posicionado DEPOIS da checagem de lote gratuito, senao roubava aquela mensagem). (2) **Papel admin incoerente**: tinha SALES_PERFORM mas nao CHECKIN_PERFORM — vendia na porta, o check-in automatico levava 403 e o erro era engolido, entao o cliente pagava e NAO era liberado. Fix: admin ganhou CHECKIN_PERFORM. Tambem: a tela agora DIZ por que o botao esta travado (queixa "pouco intuitivo" — antes so ficava cinza). Provas: suite 61 verde (so as 3 falhas de taxa pre-existentes), balcao-lab **44/44** (3 cenarios novos: Pix sem CPF recusado, CPF invalido recusado, CPF valido vende), protecao 49/49, ganhos 47/47, email-lab 19/19, build+typecheck limpos. **Ambiente:** projeto MOVIDO da Mesa (iCloud, que despejava arquivos na nuvem e travava git/instalacao) para **~/Dev/bora-fest** via clone limpo do GitHub; pnpm install passou a levar 8s. Banco de teste recriado em ~/Dev/.borafest-testdb (porta 5434; a 5433 esta com Docker). | Deploy: API + checkout. A copia antiga na Mesa foi PRESERVADA (tem alteracoes nao commitadas do Arthur, 79 commits atras) — revisar e apagar. Pendente: reformulacao do fluxo do PDV (UX da fila) discutida com o Arthur. |
| 2026-09-02 | Arthur + Claude | **INCIDENTE de um comprador (nome omitido): typo de e-mail no checkout roubou o ingresso pago (evento abrindo as 17h).** Ele digitou "@gmail.comm" (dois m), pagou R$11, e o ingresso foi para uma CONTA-FANTASMA desse endereco inexistente: o e-mail de acesso quicou e a carteira da conta real (@gmail.com, onde ele estava logado) ficou VAZIA. Tres falhas somadas: (1) `z.string().email()` aceita ".comm" numa boa — nao havia guarda-typo; (2) o `contactEmail` do checkout NAO era normalizado (ao contrario do identity.ts), entao maiuscula/espaco criavam conta diferente; (3) DEADLOCK sem saida: `correctEmail` recusa quando o e-mail certo ja tem conta, e a reivindicacao por OTP so pega pedido SEM dono (o dele tinha dono: o fantasma). Correcoes: **guarda-typo** (`packages/contracts/src/email-typo.ts`) que recusa TLD inexistente (.comm/.con/.cmo) e provedor errado (gmial.com, hotmail.co) com a correcao na mensagem, ligado em `contactEmail` E `buyerEmail` (PDV, onde o promoter digita pelo cliente); **normalizacao** trim+lowercase ANTES do .email() (teclado de celular manda espaco no fim — validar antes de limpar recusava e-mail bom); **fim do deadlock**: novo `claimOrder` + `POST /v1/orders/:publicToken/claim` ("este pedido e meu"), que exige SESSAO + posse do publicToken **e** que o e-mail da conta CASE com o do pedido (igual, correcao obvia do typo, ou mesmo nome antes do @) — a 1a versao aceitava qualquer pedido orfao e o proprio laboratorio pegou o furo; **ferramenta de resgate** `packages/database/src/resgatar-pedido.ts` (dry-run por padrao, `--aplicar` para valer) que move pedido preso em conta-fantasma, com as mesmas invariantes do correctEmail (nunca toca conta verificada ou com senha). Provas: `typo-email-lab` **20/20** (typo barrado nos 4 formatos, sem falso positivo em ufu.br/com.br, carteira vazia reproduzida, claim resolve, e 2 casos provando que nao vira roubo de pedido alheio); suite 61 verde (3 falhas de taxa pre-existentes), email 19/19, balcao 41/41, protecao 49/49, ganhos 47/47, carrinho 12/12. | FALTA: botao "este pedido e meu" na tela do pedido (endpoint pronto). URGENTE p/ Arthur: resgatar o pedido desse comprador com `npx tsx src/resgatar-pedido.ts <código do pedido> <email-certo> --aplicar` (ou o SQL equivalente antes do deploy). |
| 2026-09-02 | Arthur + Claude | **Endurecimento do caminho de e-mail de compra (ultracode: workflow de 15 agentes, 5 lentes + sintese + verificacao adversarial).** Corrigido o DEADLOCK de recuperacao: comprador com conta nao verificada (caso da queixa de 02/09) cujo aviso nao chegou nao conseguia pedir reenvio (resendTickets recusava). Agora resendTickets, para conta nao verificada, REENVIA o link magico (account_claim) para o MESMO contactEmail do pedido — nunca o QR — com rate-limit por pedido/hora e retornando `mode:'account_claim'`. Institucionais (@ufu.br) fazem greylisting; a 2a tentativa costuma passar. Alem disso: (1) guardrail de boot — EMAIL_PROVIDER=resend sem RESEND_API_KEY/EMAIL_FROM agora FALHA no boot (mesma classe do incidente WHATSAPP_PROVIDER; antes subia verde e so falhava no 1o envio); (2) backoffice: AdminService.listStuckNotifications (FAILED/presas, read-only, NUNCA expoe payload) + requeueNotification (volta a PENDING/availableAt=now/attempts=0) COM guard inegociavel do portao (nunca reenfileira ticket_delivery de pedido nao verificado — reusa isOrderLockedByVerification), rotas GET /admin/notifications e POST /admin/notifications/:id/requeue; getQueuesHealth agora tambem le a tabela notifications (antes so BullMQ — dashboard podia mostrar 'fila saudavel' com e-mails presos); (3) copia: account_claim e TICKET_GATE_MESSAGE lideram por 'compra confirmada' (mantendo a substring 'Confirme seu e-mail' dos testes). Provas: teste do portao reescrito e ENDURECIDO (recipient===contactEmail; QR nunca vaza por reenvio; teto de reenvio no ramo do link) + novo teste 'PORTAO NO BACKOFFICE' (requeue de QR nao verificado barrado, account_claim liberado, QR liberado apos verificar); suite 61 verde (so 3 falhas de taxa pre-existentes), balcao 41/41, protecao 49/49, ganhos 47/47, carrinho 12/12, email-lab 19/19, builds ok. A CAUSA-RAIZ do 'nao chegou' e OPS (nao codigo): verificar dominio no Resend + DNS. Diferido (follow-up): escopar account_claim a accountCreatedByOrder (nao mandar link a e-mail de terceiro de conta logada nao verificada — pre-existente, baixa severidade); webhook do Resend p/ delivered/bounced (SENT hoje nunca vira entregue). | Deploy: API + worker + checkout (sem migracao nova alem da ja pendente indice_guest_order). FALTA (Arthur): rodar auditoria-emails no pedido da cliente (e-mail omitido); CHECKLIST OPS de entregabilidade no painel Resend (dominio Verified, DKIM CNAMEs, 1 SPF, DMARC, EMAIL_FROM no dominio verificado) — causa-raiz provavel. Rotacionar RESEND_API_KEY (vazou no chat). |
| 2026-09-02 | Arthur + Claude | **Queixa de uma cliente (e-mail omitido, "nao recebi o e-mail"): teste da maquina de e-mail + ferramenta de auditoria.** Provado de ponta a ponta com banco+worker reais (`apps/api/scripts/email-lab.ts`, **19/19**): pedido pago -> emissao cria a linha certa em `notifications` -> o worker de entrega REALMENTE chama o sender e marca SENT; conta NAO verificada recebe `account_claim` (link magico, nao o QR), conta verificada recebe `ticket_delivery` com QR; e recusa do provedor (Resend 4xx, ex. "dominio nao verificado") NAO some: vira retry com backoff e no teto de 5 tentativas vira FAILED com o motivo gravado. A tabela `notifications` e a fonte da verdade do que o sistema tentou. Criada a auditoria `packages/database/src/auditoria-emails.ts` (script `auditoria-emails`, padrao do banco-intacto): resumo geral (SENT/FAILED/PENDING por template, motivos dos FAILED, presos >15min) e drill-down por comprador mostrando pedido, se a conta e verificada, ingressos e cada notificacao com status/erro/sentAt. O drill-down reproduziu EXATAMENTE o print da cliente (FULFILLED, R$11, ticket ACTIVE, conta nao verificada -> account_claim). Descobertas: (a) `SENT` = Resend ACEITOU, nao = caiu na caixa (bounce/spam de dominio institucional @ufu.br so aparece no painel do Resend); (b) a `RESEND_API_KEY` e send-only (nao le logs/dominios - 401 restricted_api_key); (c) GAP: `resendTickets` recusa (Forbidden) conta nao verificada, entao comprador com o account_claim nao-entregue fica sem self-service - recuperacao real e login por OTP. Producao viva no teste (health 200, db up). | Diagnostico entregue + ferramenta commitada. FALTA (Arthur, console EasyPanel): `cd packages/database && npx tsx src/auditoria-emails.ts` (geral) e `... src/auditoria-emails.ts <e-mail da cliente>` (cliente (e-mail omitido)), + conferir no painel do Resend se o e-mail dela deu delivered/bounced. Rotacionar a RESEND_API_KEY (vazou no chat). |
| 2026-09-01 | Arthur + Claude | **Caça adversarial RODADA 2 (lente de perf + verificações que faltavam): +8 achados, todos tratados.** Os graves que os fixtures visuais mascaravam: **(9/10 ALTO — check-in da porta quebrado de verdade)**: com a conta invisível anexada (não-verificada), a rota pública de tickets aplicava o portão do 1º ingresso e devolvia LISTA VAZIA pro fluxo da venda — o check-in automático nunca rodava; e mesmo sem portão havia CORRIDA com a emissão assíncrona do worker (outbox ~3s) porque a leitura era única e imediata. Fix: novo endpoint do VENDEDOR `GET /pdv-orders/:orderId/tickets` (SALES_PERFORM, sem portão do comprador — quem vendeu vê o que vendeu) + o fluxo da venda espera a emissão com tentativas (1,5s × 12, teto ~18s) e mostra mensagem honesta se estourar. **(11 ALTO)**: pedido do balcão com conta nova não gravava `accountCreatedByOrder` — o corrigir-e-mail do PDV recusava sempre e um typo entregava ingresso pago a estranho; flag agora setada nos dois fluxos. **(2 ALTO — "grilagem de CPF")**: o CPF digitado pelo promoter (de terceiro, sem validação) era gravado na conta nova e permitia interceptar transferência por CPF; agora conta de balcão NASCE SEM CPF (documento fica no auditLog) e a transferência por CPF passou a exigir DESTINO com e-mail verificado. **(4)** purga one-shot gravava a flag ANTES de rodar — interrupção perdia os 2,4M pra sempre; agora lock com TTL + flag de concluída só no fim. **(5)** availability tinha ficado 5s velha pelo micro-cache — voltou a ser tempo-real (mantendo o anti-N+1). **(6)** índice novo `guest_list_entries(order_id)` (4 caminhos quentes faziam seq scan). **(7)** sharp com `limitInputPixels` 30MP (PNG-bomba de 5MB → 268MP/~1GB de RAM). **(8)** micro-cache memoiza a promise (mata o dogpile na expiração). Provas: balcao-lab **41/41** (6 cenários novos: endpoint do vendedor com portão intacto na rota pública e 403 pra não-vendedor, flag nos dois casos, conta sem CPF), suite 60✔/3 pré-existentes, protecao 49/49, ganhos 47/47, carrinho 12/12, builds ✔. | Deploy: API + worker + checkout (migração `indice_guest_order` roda no boot). Caça encerrada: 18 achados nas 2 rodadas, 17 corrigidos + 1 aceito registrado. |
| 2026-09-01 | Arthur + Claude | **Bateria completa do acumulado + caça adversarial: 10 defeitos confirmados, 10 corrigidos (pedido do Arthur: "teste tudo e corrija").** Bateria dinâmica ANTES: 3 builds de produção dos frontends ✔, 5 laboratórios 152/152 ✔, suite 60✔, boot smoke API (health/401 no pdv-lots sem token/brotli) e worker (9 workers + purga) ✔. A revisão adversarial (5 lentes, parcialmente re-rodada após limite de sessão) confirmou e foram corrigidos: **[ALTO]** (1) `stoppedRef` nunca resetava — a partir da 2ª venda em DINHEIRO a tela travava em "Liberando a entrada..." com o dinheiro recebido e o cliente já dentro (reset no início de venderDinheiro/venderPix); (2) trocar de aba na portaria DESMONTAVA o PortariaVenda no meio de um Pix pendente — venda/QR/check-in perdidos (componente agora fica montado e só esconde). **[MÉDIO]** (3) queda de rede escondia a tela de RESULTADO e o QR (early-return de offline agora só na fase form); (4) falha ao gerar Pix deixava pedido pendente órfão e o retry criava OUTRO, comendo as últimas vagas (retry reaproveita o pedido; mudar o formulário descarta-o); (6) e-mail com caixa mista gravava contactEmail cru e a reivindicação por OTP NUNCA achava o pedido do balcão (normalização única usada na conta e no contactEmail dos dois fluxos); (7) conta invisível criada FORA da transação deixava conta órfã de terceiro quando a venda falhava (agora dentro da tx — rollback junto); (9) a carteira logada dizia `transferable: true` pra cortesia e a API recusava (flag agora exige totalCents>0). **[BAIXO]** (5) novaVenda não resetava o seletor de entrega (volta ao padrão do dia); (10) rate-limit com Redis fora falhava aberto em silêncio — agora é decisão EXPLÍCITA e logada (fail-open deliberado: melhor sem limite por instantes do que site 500). **Aceito sem correção**: (8) venda PDV como oráculo de existência de conta — mesmo semântica do checkout online, risco baixo, registrado. Provas pós-fix: balcao-lab **35/35** (3 cenários novos: normalização+reivindicação, rollback da conta órfã, flag transferable), protecao 49/49, ganhos 47/47, suite 60✔/3 pré-existentes, typecheck/builds ✔. | Deploy: API + worker + checkout (sem migração). Lente de perf-regressão re-rodando em background — achados novos entram em commit seguinte. |
| 2026-08-31 | Arthur + Claude | **Identidade do ingresso grátis: CONVIDADO (dourado) vs CORTESIA (sóbrio) + intransferibilidade — desenho alinhado com o Arthur e aprovado ("vai").** Derivação SEM migração (relações existentes): pedido R$0 com `guestListEntry` = **CONVIDADO** ("da produção"); R$0 com `soldByUserId` = **CORTESIA** (nome da atlética/parceiro). **(1) Intransferível**: `transferTicket` recusa qualquer ingresso de pedido R$0 — transferível, cortesia vira moeda (emitir em nome fantasma e vender por fora "lavando" pelo transfer); pagos seguem transferindo. **(2) Carteira**: CONVIDADO ganha o charme (gradiente dourado, chip "★ CONVIDADO", "Convidado da produção ✨"); CORTESIA fica sóbria (chip discreto, "Convidado por [Atlética]"); nos dois, os botões de transferência dão lugar a "🔒 Intransferível — vale só para [nome]". **(3) Portaria**: manifesto e check-in online carregam `tipo`; o VÁLIDO mostra "Entrada: ★ Convidado da produção" ou "Cortesia (não pagou)" — o staff sabe na hora. **(4) E-mails**: assunto/abertura variam ("Você é convidado ✨" / "Sua cortesia" / normal) no claim e na entrega. QR/assinatura idênticos aos pagos. Provado: **balcao-lab 28/28** (rótulos com nome da atlética, CONVIDADO da lista, pago sem rótulo, transferência de cortesia recusada com a mensagem certa) + suite 60/60 relativa (4 testes de transferência/roubo ✔) + **prova visual no navegador**: os dois cards renderizados na carteira real (screenshot do CORTESIA sóbrio e do CONVIDADO dourado). | Deploy: API + worker + checkout (sem migração). |
| 2026-08-31 | Arthur + Claude | **Conta invisível também na venda de balcão (pedido do Arthur: o comprador da rua precisa acessar o ingresso no celular).** A venda PDV (dinheiro/cortesia E pix) agora aplica a MESMA regra do checkout online: e-mail NOVO cria a conta na hora e o pedido nasce com dono (a pessoa recebe o e-mail do ingresso e, ao confirmar o e-mail, já está com a carteira no celular); e-mail JÁ EXISTENTE deixa o pedido SEM dono — reivindicado no login por OTP (anti-sequestro do incidente 2026-08-10). Sem `termsAcceptedAt` no balcão (ninguém clicou nos termos — consentimento não se fabrica). O e-mail do ingresso já saía pelo mesmo outbox `order.paid` do online. Provado no balcao-lab (agora **22/22**): conta criada e conectada pro e-mail novo, nasce NÃO-verificada (portão do 1º ingresso vale), e-mail existente não anexa; regressão conta-no-checkout ✔. | Deploy: API (junto com o pacote acumulado). |
| 2026-08-31 | Arthur + Claude | **Venda de RUA (antecipada) na portaria — pegada do Arthur em revisão de operação.** O fluxo de venda fazia check-in automático SEMPRE — perfeito na porta, mas o promoter vendendo na faculdade dias antes QUEIMARIA o ingresso na hora (comprador chegaria à festa com QR já usado; o check-in não valida janela de data). E o e-mail era opcional — na venda antecipada ele é o único canal de entrega. Novo seletor **Entrega** no formulário: **"Entra agora"** (check-in na hora — comportamento de porta) vs **"Enviar por e-mail"** (ingresso emitido e enviado; a pessoa entra no dia pelo QR). Default automático pela data: dentro da janela do evento (−12h a +6h) nasce "Entra agora"; fora dela nasce "Enviar por e-mail" e, se o promoter forçar "Entra agora" antecipado, um ⚠ avisa que o ingresso é queimado no ato. Na venda antecipada o **e-mail vira obrigatório** (aviso claro no form). Tela de resultado distingue: "Pago · Enviado ✉️" com instrução de entrada no dia vs "Pago · Pode entrar ✅". Cortesia combina com os dois modos (cortesia antecipada por e-mail funciona). Só frontend — API intacta; typecheck limpo. | Deploy: só o checkout (junto com o pacote anterior se ainda não implantado). |
| 2026-08-31 | Arthur + Claude | **Venda presencial pela portaria NO AR + lote CORTESIA "só balcão" pros promoters (pedido do Arthur: novatos não pagam, promoter emite pessoalmente).** Descoberta: a UI de venda na porta (`PortariaVenda.tsx` + abas por permissão) existia só NÃO-COMMITADA na máquina do Arthur desde 2026-08-12 — a API (`canValidate`/`canSell` na sessão por conta, PdvController) já estava em produção, mas nenhum promoter conseguia vender porque o front nunca subiu. **Portado pro main** (patch aplicou limpo): aba "Vender" na portaria (dinheiro OU Pix com QR na tela + check-in automático ao pagar; vendedor puro cai direto na venda, sem manifesto). **Feature nova — lote só-balcão (`pdvOnly`)**: checkbox na criação do lote no painel ("Só balcão — não aparece no site"); o lote fica invisível no hotsite/vitrine/availability pública e a reserva pública é RECUSADA mesmo com o id do lote; só o balcão (novo `GET /pdv-orders/lots`, exige SALES_PERFORM) enxerga e vende. Com preço R$0 vira **cortesia controlada por capacidade**: a UI esconde o pagamento e o botão vira "Emitir cortesia · grátis" (força dinheiro; Pix de R$0 é recusado com mensagem clara). **Bugs de dinheiro fechados junto**: (a) taxa da plataforma tinha PISO — cada cortesia debitaria R$1,00 do produtor no ledger (`computePlatformFeeCents(0)` agora retorna 0); (b) closure velho no resultado da venda. Placar: cortesia conta no `soldByUserId` do promoter + atlética. Provado com **balcao-lab 18/18** (invisível no site, reserva recusada, promoter emite R$0 com produtor líquido ZERO, capacidade 3 esgota na 4ª, Pix R$0 recusado, lote pago segue vendável) + suite 59/60 (3 pré-existentes de taxa + 1 flaky de interferência entre testes que passa isolado com e sem as mudanças) + protecao 49/49 + ganhos 47/47. Migração `lote_so_balcao` aditiva. **Operação combinada**: promoters entram como Vendedor vinculados a uma atlética/parceiro (Equipe e promoters), abrem borafest.com.br/portaria no celular, aba Vender. | Deploy: API + checkout + painel (migração roda no boot). |
| 2026-08-31 | Arthur + Claude | **Pacote de performance (auditoria de 6 lentes + medições reais em produção; pedido do Arthur: "mais acelerado amanhã").** Diagnóstico: servidor responde em 66-92ms com conexão aberta, mas (a) VPS na EUROPA pro público brasileiro (handshake 0,5-2s por conexão nova; banner de 1,27MB levou 49s), e (b) **Redis com 2,4M chaves/3GB — 8 das 9 filas BullMQ sem removeOnComplete**, ~95,6k jobs/dia virando chaves eternas há ~26 dias, empurrando o VPS pro swap. Entregue neste pacote: **[filas]** LIMPEZA_PADRAO nas 8 fábricas + opts no template dos 8 schedulers + sala de espera 2s→10s (rodava vazia; 45% do vazamento) + **purga one-shot automática no boot do worker** (queue.clean por fila, trava NX `bf:filas:purga-2026-08-30`, nunca obliterate/FLUSHDB — preserva delayed de reservas e schedulers); **[API]** @fastify/compress (br/gzip, threshold 1KB), availability sem N+1 (era 1 findUnique POR LOTE sobre dados já buscados — agora conta capacity−sold−reserved dos lotes do getPublicEvent), micro-cache em memória (home/sections 60s; lista pública e evento 5s — MESMO frescor que o Cache-Control já prometia; bypass em NODE_ENV=test, cache derrubava asserções de frescor), rate-limit em UM round-trip atômico (multi INCR+EXPIRE NX — também conserta chave sem TTL que bloqueava IP pra sempre se o processo caísse entre os dois comandos); **[upload]** sharp no banner: rotate EXIF + resize ≤1600px + WebP q80 (1,27MB→~100-200KB; acervo antigo é servido otimizado pelo next/image, que já estava em uso — a lente de frontend da auditoria errou nisso, home SSR/EventImage/initialEvent já existiam desde 17/08); **[checkout]** polling do pedido (3s) e do Pix (2,5s) pausam com aba escondida e recarregam na volta (o Pix confirma justamente enquanto a pessoa está no app do banco); **[banco]** 5 índices novos (orders.contact_email; orders.user_id+created_at; tickets.event_id+issued_at; orders.promoter_link_id; orders.promoter_seller_id — migração `indices_rotas_quentes`). Provas: compressão `content-encoding: br` ao vivo; availability exata (65/0) na conta nova; cache 5,4ms→1,1ms; rate-limit 5 passam/6ª=429 com TTL 900s; purga rodou no boot (flag+lotes+DBSIZE estável com schedulers ativos); suite 60/60 (3 falhas pré-existentes de taxa antiga); protecao 49/49, ganhos 47/47, carrinho 12/12. **Fica pro Arthur (30min, sem código): Cloudflare grátis na frente dos domínios** — TLS na borda BR + banner cacheado no Brasil + HTTP/3; e no médio prazo avaliar VPS no Brasil. Pendências menores da auditoria (polling do painel, paginação de participantes, cache do session-resolver, debounce do ranking) ficam pra próxima rodada. | Deploy: API + worker + checkout (migração `indices_rotas_quentes` roda no boot; purga roda sozinha uma vez). |
| 2026-08-30 | Arthur + Claude | **Recuperação de carrinho abandonado — funil de 2 toques no ar (decisões do Arthur: os dois toques, sem 24h, janela 30min).** O lembrete existente NUNCA disparou em produção: exigia pedido com 20min de idade AINDA dentro de uma janela de 15 — conjunto matematicamente vazio. Consertado e ampliado: **(a) janela de pagamento 15→30min** (`ORDER_PAYMENT_WINDOW_MINUTES`; o QR do Pix herda automaticamente — payments.service deriva de `order.expiresAt`); **(b) Toque 1** aos 15min de pedido parado: e-mail "Seu Pix expira em breve" com link do pedido (Pix ainda vivo, um clique da conversão); **(c) Toque 2 (novo)**: 1h após expirar, "Ainda dá tempo" com link pro HOTSITE do evento (pedido morto+estoque devolvido → recomeça o checkout; coluna nova `rescue_reminder_sent_at`, migração `resgate_carrinho`). Proteções anti-spam/vexame: um e-mail por pedido por toque; **teto de 6h de idade** segura o backlog no primeiro deploy (sem ele, todo o histórico de expirados receberia e-mail de uma vez); quem **já comprou o evento por outro pedido não recebe resgate** (e é marcado pra não reavaliar); evento que já começou ou fora do ar (não-PUBLISHED) não recebe. Sem cupom de desconto (decisão: não ensinar o público a abandonar). Canal: e-mail/Resend (WhatsApp segue off). Remarketing Meta já coberto pelo InitiateCheckout server-side de 26/08. Provado com **laboratório próprio 12/12** (código real do worker + Postgres real + sender de captura): dispara uma vez, não repete, respeita cedo-demais/backlog/já-comprou/evento-passado/fora-do-ar. | Deploy: API + worker (migração `resgate_carrinho` roda no boot). Medir taxa de recuperação em ~2 semanas e aí decidir o toque de 24h. |
| 2026-08-30 | Arthur + Claude | **(1) Troca de produtora consertada (4 bugs dos prints do Arthur) + (2) banco blindado sem ação manual.** (1) Trocar de produtora mantinha o EVENTO EM FOCO da anterior (OrgSwitcher limpava `bf.activeEvent` mas esquecia `bf.activeEventInfo`); o nome no topo não atualizava se já estava no /resumo (`useProdutoraEmFoco` não escutava `bf.orgchange`); o dropdown de eventos ficava com a lista da produtora anterior (cache por `eventos.length` nunca refazia a busca); e "não dava pra voltar". Corrigido: as DUAS chaves limpas na troca, `useProdutoraEmFoco` e `useEventoEmFoco` escutam `bf.orgchange`, e o EventSwitcher busca a lista a cada abertura/troca de produtora. **Provado no navegador** com fixture de 1 usuário e 2 produtoras: A→B (nome certo, bloco do evento some, lista certa), entrar no evento de B (dropdown só com eventos de B), e B→A limpo. (2) Regra "banco intacto" automatizada: a checagem roda **em todo boot da API** (CMD do Dockerfile.api, informativa — nunca bloqueia) e aparece no log de cada deploy; novo serviço **`pg-backup`** no compose: dump gzip **imediato ao subir + diário**, volume `borafest_pg_backups`, retenção 14 dias — antes NÃO existia backup nenhum do banco de produção. Instruções de restauração no MEMORIA.md (seção "Backup e restauração"). | Deploy: painel + api (rebuild do Dockerfile) + o serviço pg-backup novo sobe sozinho no mesmo deploy. Zero ação manual do Arthur além do clique em Implantar. |
| 2026-08-30 | Arthur + Claude | **INCIDENTE: produção fora do ar ~8h (site "sem eventos", login falhando) — causa raiz: default do compose, dado intacto.** A trava `assertProductionProviders` (auditoria, correta) passou a recusar `WHATSAPP_PROVIDER=devlog` em produção, MAS o `docker-compose.yml` (raiz, usado pelo EasyPanel) tinha `${WHATSAPP_PROVIDER:-devlog}` — remover a variável do env fazia o compose recolocar `devlog` sozinho, e não existia valor válido sem as chaves da Meta: API e worker em **crash-loop sem saída pelo env**. Frontends de pé + API morta = telas vazias que PARECIAM banco zerado. **Dados nunca foram tocados** (provas: Postgres "Skipping initialization" em todo restart, Redis com 2.493.571 chaves, webhooks MP batendo nos pagamentos antigos). Fix `90f075c`: provider **`off`** real (OffWhatsAppSender — envio descartado, zero PII no log) + default do compose `:-off` (raiz e prod, api e worker). Deploy validado ao vivo: health 200, evento "Hello Word: Caos Calculado" servido da API, site/painel/admin 200. Env de produção ganhou `TRUST_PROXY=1` e `METRICS_TOKEN` (pendências da auditoria). **Este deploy também colocou NO AR a proteção de reembolso** (c13d4f8+843b527+5a5f2fd; migração aditiva aplicou limpa). **Lições de protocolo:** (1) commit que adiciona trava de boot DEVE listar no "Onde parou" toda env que produção precisa ajustar ANTES do deploy; (2) default de compose nunca pode ser um valor proibido em produção; (3) diagnóstico de "sumiu tudo" começa por separar API-morta de dado-perdido (health + count no banco). **Pós-incidente pendente:** rotacionar chaves coladas no chat (MP, Asaas, Resend, JWT) e contratar WhatsApp real (Meta Cloud) se o canal for desejado. | Produção no ar e atualizada com a proteção de reembolso. |
| 2026-08-30 | Arthur + Claude | **Proteção de reembolso — 2ª rodada de revisão adversarial (4 lentes + verificação, 13 agentes): 1 falha de SEGURANÇA e 3 de dinheiro fechadas.** (1) **SEGURANÇA (alta): reembolso destrutivo autorizado só pela posse do link.** `POST /orders/:publicToken/protection-refund` não tinha SessionGuard nem checagem de dono — qualquer um com o link do pedido (que o comprador compartilha/print/referer) cancelava o ingresso alheio e disparava o estorno. Agora **exige sessão do comprador** (`@UseGuards(SessionGuard)`) e confirma `order.userId === titular`; o front pede um **código OTP inline** no card de reembolso quando não há sessão local (mesma trava da carteira/transferência). Provado por HTTP de verdade contra a API rodando: sem token→401, token de terceiro→403, dono→201 (ingresso 5500 devolvido, prêmio 150 mantido, produtor +150). (2) **Prêmio-fantasma no CHARGEBACK após self-service:** o comprador reembolsa o ingresso (prêmio fica) e DEPOIS abre chargeback — o banco reverte tudo, mas o fluxo normal não rodava (pagamento já terminal) e o PROTECTION_CREDIT ficava pendurado (sacável sem caixa). Agora o chargeback reverte o prêmio à parte (`reverseProtectionPremiumOnly`, idempotente). (3) **Estorno do prêmio PROPORCIONAL:** um reembolso (via gateway) entre o ingresso e o total revertia os 150 inteiros e realocava o resíduo pra plataforma; agora reverte só a parte que de fato voltou ao comprador. (4) **Pagamento preso em PAID:** quando parciais somavam o ingresso, o pedido virava REFUNDED mas o pagamento seguia PAID — um segundo estorno ainda via saldo "reembolsável" (o prêmio). Agora o pagamento também vira REFUNDED, o que **bloqueia o clawback do prêmio** (o 2º estorno não acha pagamento PAID). **Decisão de produto mantida (não mudei sozinho):** no cancelamento de evento / estorno total do produtor o comprador recebe TUDO de volta, inclusive o prêmio (prêmio revertido); o prêmio só fica com o produtor quando o COMPRADOR usa o self-service. Provado: **protecao-lab 49/49** (com cenários novos de segurança, proporcional, chargeback-pós-self-service, clawback bloqueado e estorno-total-via-parciais=zero), **ganhos-lab 47/47**, **refund-state 16/16**, sem regressão. **A REVISAR com o Arthur (2 pontos):** (a) casas em modo **INSTANTÂNEO** podem sacar o dinheiro do ingresso ANTES do evento (com antecipação) — aí o self-service do comprador leva o produtor a saldo negativo (a trava de saque existente segura, mas a garantia "nunca do bolso" só vale 100% no modo PADRÃO); (b) comprador que usou o self-service e depois o evento é cancelado NÃO recebe o prêmio de volta (por ora tratado como "prêmio já foi usado"). | Commits 843b527 + este. Deploy: API + worker + checkout (sem migração nova). |
| 2026-08-30 | Arthur + Claude | **Proteção de reembolso — endurecimento pós-revisão adversarial (2 bugs de dinheiro corrigidos).** Sobre a feature de proteção entregue em `c13d4f8`, uma revisão adversarial multi-lente pegou dois furos que o laboratório inicial não cobria, ambos com o produtor/plataforma saindo no negativo: (1) **crédito-fantasma do prêmio**: cancelamento de evento, reembolso integral do produtor e chargeback devolvem o TOTAL (prêmio incluso) ao comprador, mas o `PROTECTION_CREDIT` continuava no ledger — a plataforma pagaria o prêmio duas vezes. Corrigido no `reverseOrganizationLedgerAndStock` (payments/apply-status): o prêmio só sobra no self-service (comprador recebe só o ingresso); quando o comprador recebe o prêmio de volta (devolvido > ingresso, ou reversão total), o crédito é revertido. (2) **taxa não estornada em reembolso 100% por PARCIAIS**: quando somas de reembolsos parciais fechavam o ingresso inteiro, o `applyPartialRefund` revogava o ingresso mas não estornava a taxa da plataforma (só o `applyReversal` fazia) — o produtor terminava devendo a taxa (ex.: −R$3,50 em vez de +R$1,50). Isso afetava pedido protegido E comum. Corrigido: o ramo "ingresso 100% devolvido via parciais" agora estorna a taxa (idempotente). Também removido código morto no `refund-order.ts` (edits que haviam falhado silenciosamente) e o self-service agora desconta parciais já feitos antes de calcular o restante. Provado com **laboratório próprio 33/33** (código real + Postgres real) cobrindo os 12 cenários incl. cancelamento/produtor/chargeback com produtor líquido ZERO, self-service mantendo só o prêmio (+150), e parciais que somam o ingresso. Sem regressão: ganhos-lab 47/47, refund-state-lab 16/16. | Deploy: API + worker (mesma migração `protecao_reembolso` de `c13d4f8`, sem migração nova). |
| 2026-08-28 | Arthur + Claude | **Hierarquia do painel corrigida** (dois seletores de produtora + menu que encolhia): (1) Financeiro e Reembolsos sao da PRODUTORA mas estavam no menu do EVENTO — ao clicar, o produtor caia numa tela de outro nivel e o bloco do evento sumia da lateral, parecendo que "voltou pro inicio". Sidebar agora tem dois blocos fixos: **a produtora** (Resumo, Meus eventos, Financeiro, Reembolsos, Equipe) e **EVENTO EM FOCO** (Geral, Ingressos, Editar, Divulgue, Vendas, Participantes, Check-in). O bloco do evento persiste via `bf.activeEventInfo` mesmo nas telas da produtora — nada encolhe. (2) A tela /organizacoes era um SEGUNDO seletor, redundante com o trocador da lateral que eu criei em 19/08; virou "Minhas produtoras", so gestao (criar, ver status), com o texto mandando trocar pelo seletor. Testado no browser: dentro do evento -> clicar em Financeiro -> DVC continua na lateral com o menu completo. | Deploy: so o painel. |
| 2026-08-26 | Arthur + Claude | **Tela de gerenciar evento reorganizada** ("pouco intuitiva e over-engineer"): a secao "Publicacao" era um deposito — banner, sala de espera, pixels, categoria e upsell estavam ENFIADOS dentro dela, sem relacao entre si. Separados em secoes proprias e convertidos em blocos recolhiveis (`Bloco.tsx`) com titulo que explica a funcao e subtitulo que diz pra que serve. O que o produtor usa sempre nasce aberto (ingressos, local, link/publicacao, arte); o que e raro nasce fechado (sala de espera, rastreamento, categoria, itens extras, cupons, cortesias). Rotulos reescritos: "Pixels de conversao" -> "Rastreamento e anuncios", "Banner do evento" -> "Arte do evento", "Itens adicionais (upsell)" -> "Itens extras". Auditoria previa nao achou botao morto, link quebrado nem erro engolido no painel — o "botao que nao funciona" era o erro generico do ZodBody, ja corrigido. Validado com build real + browser: 9 blocos, abre/fecha e revela o conteudo certo. | Deploy: so o painel. |
| 2026-08-26 | Arthur + Claude | **Funil completo no Meta/GA/TikTok**: alem do Purchase, agora dispara **ViewContent** (pagina do evento, com preco minimo) e **InitiateCheckout** (pedido criado) — este ultimo tambem **server-side** via CAPI (novo outbox `order.created`), que e o evento que viabiliza remarketing de carrinho abandonado; no momento da criacao do pedido ja temos e-mail e telefone, entao a correspondencia fica alta. Dedupe por tipo: Purchase mantem `event_id = orderId` (nao mexer, ja esta em producao) e InitiateCheckout usa `ic-<orderId>` — provado que navegador e servidor pareiam e que os dois tipos nao colidem entre si. Decisao registrada: **nada de reenvio retroativo** — a dedupe so entrou em 26/08 15:24 e as vendas anteriores foram enviadas pelo navegador sem identificador, entao reenviar contaria em dobro. | Deploy: API + worker + checkout. |
| 2026-08-20 | Arthur + Claude | **Causa real do erro ao salvar o pixel: autofill do navegador**. A mensagem melhorada (commit anterior) revelou — o navegador tinha preenchido o campo **TikTok Pixel ID** com o e-mail do Arthur, e `@`/`.` nao passam no regex de ID. O token do CAPI (207 chars) nunca foi o problema; minha hipotese de limite estava errada (o aumento pra 2000 fica como folga). Correcoes: `autoComplete=off` + `spellCheck=false` nos 3 campos de pixel e `new-password` no token (impede o autofill de voltar); validacao no CLIENTE antes de chamar a API, apontando o campo e o valor recusado; e o erro da API passa a usar o caminho completo (`pixelSettings.tiktokPixelId`) em vez de so `pixelSettings`. Reproduzido com o token real do print: com o campo do TikTok sujo falha apontando o campo, limpo salva. | Deploy: API + painel. |
| 2026-08-20 | Arthur + Claude | **"Erro ao falar com a API" ao salvar o token do CAPI**: causa dupla. (1) `ZodBody` lancava `BadRequestException(error.flatten())` — objeto SEM campo `message`, entao o painel caia no texto generico e escondia o motivo real em QUALQUER formulario; agora monta frase legivel ("pixelSettings: Use apenas letras...") e mantem o detalhe por campo. (2) limite do token era `max(500)`, apertado: token de system user com escopos extras (Dataset Quality API) passa disso — subiu pra 2000 com trim. Provado com o schema real: token de 620 chars falhava e agora salva. Junto: **botao "Salvar alteracoes"** no bloco de pixels (era auto-save no blur, sem retorno visual — reclamacao do Arthur), com "Salvo ✓", e o campo do token some apos salvar (ele nunca volta do servidor). Client do painel passou a tipar metaCapiToken. | Deploy: API + painel. |
| 2026-08-20 | Arthur + Claude | **API de Conversões da Meta (server-side)**: o pixel do navegador perde evento por bloqueador/iOS/Safari. Agora a compra tambem sai do NOSSO servidor no `order.paid` (worker `meta-capi.ts`), com e-mail/telefone/nome em SHA-256 e telefone normalizado com DDI 55. **Dedupe**: navegador e servidor mandam o mesmo `event_id` (id do pedido) — sem isso a Meta contaria a venda 2x. Token guardado em campo PROPRIO (`events.meta_capi_token`), fora do `pixelSettings`: auditoria mostrou que a rota publica usa `include` e devolveria TODOS os campos — o token teria vazado na pagina do evento; agora e removido explicitamente e o painel so recebe `metaCapiConfigured: boolean`. Campo novo no painel (Ingressos → Pixels de conversao). Falha de marketing nunca derruba emissao de ingresso (erros engolidos). Validado: payload conferido contra o formato da Meta (8 checagens) + build real. | Deploy: API + worker + painel + checkout (migracao roda no boot). |
| 2026-08-19 | Arthur + Claude | **Troca de produtora nao atualizava a tela + Resumo lento**: (1) o trocador gravava a org e chamava router.push(/resumo) — mas estando JA no /resumo o Next nao remonta, entao os numeros e eventos continuavam os da produtora ANTERIOR ate um F5 (o Arthur leu como lentidao; reproduzido no browser). Agora a troca emite  e o Resumo escuta e recarrega na hora. (2) O Resumo fazia **1 + N requisicoes** (lista de eventos + 1 dashboard COMPLETO por evento, ate 8) em 3 rodadas encadeadas. Novo endpoint  devolve receita, ingressos e eventos em 3 queries agregadas paralelas — **1 requisicao**. Mesma regra de permissao do dashboard do evento. (3) Ao trocar, os KPIs sao limpos e resposta atrasada nao sobrescreve a nova. Testado com 2 produtoras e atraso proposital de 900ms. | Deploy: API + painel. |
| 2026-08-19 | Arthur + Claude | **Troca de produtora** (Arthur ficava preso numa conta): o redesenho gravava a organização ativa e TODOS os caminhos de volta (sidebar "Meus eventos", aba Eventos do rodapé, Resumo) apontavam pra ela — a lista geral /organizacoes existia mas ficou órfã, sem nenhum botão levando até ela; no desktop não havia troca nenhuma. Novo : o nome da produtora vira botão no topo da sidebar (desktop) e no Resumo (mobile), abre a lista e troca num clique, caindo no Resumo da nova casa. Ao trocar, limpa o evento ativo (senão as abas Vendas/Portaria levariam pra evento de outra produtora). Sidebar ganhou "Minhas produtoras". Testado com 2 organizações: troca dentro de um evento da casa A leva pro Resumo da casa B com os números e eventos dela. | Deploy: só o painel. |
| 2026-08-19 | Arthur + Claude | **Link curto do evento**: a página de compra saiu de /evento/nome-5z3vx para **borafest.com.br/nome-do-evento**. Rota movida para a raiz; /evento/... continua existindo e devolve 308 permanente (cartaz, story e link já mandado no WhatsApp seguem valendo, e o 301/308 preserva o Google). Slug novo nasce limpo (sem sufixo aleatório), numerando só em colisão real e barrando nomes reservados (explorar, perfil, checkout, pedido, portaria…) para nenhum evento sequestrar página do site. Slug inexistente agora é 404 de verdade (era 200). Links atualizados no site, no sitemap e no painel (Divulgue/Ver no site). Testado com build real: curto 200, antigo 308, /explorar 200, inexistente 404. | Deploy: API + checkout + painel. Eventos ANTIGOS mantêm o slug atual (link não muda); o formato curto vale para os próximos. |
| 2026-08-19 | Arthur + Claude | **Saldo de saque incongruente — taxa misturada com o líquido do produtor**: taxa da plataforma (PLATFORM_FEE) e comissão de promoter (COMMISSION_DEBIT) nasciam MADURAS (available_at = agora) enquanto o SALE_CREDIT da mesma venda só libera D+N úteis após o evento. Dois efeitos: (a) o painel mostrava o valor BRUTO em "a liberar" (R$21 em vez de R$20); (b) cada venda futura DERRUBAVA o saldo sacável de hoje — com 10 vendas + R$500 antigos, o produtor só podia sacar R$490. Corrigido nos 3 pontos de origem (venda online, PDV, comissão) +  passa a descontar o LÍQUIDO em janela (antes só créditos positivos). Migração SQL idempotente alinha os lançamentos já gravados. Provado com 5 cenários: líquido correto, saldo antigo intacto, e sem regressão em evento passado nem em reembolso (dívida segue debitando na hora). | Deploy: API + worker (migração roda no boot). |
| 2026-08-19 | Arthur + Claude | **Performance v3 — waterfall real (A/90%, LCP 1,6s)**: medi as requisições da home em produção. Maior arquivo da página era o **banner de divulgação, 54,6 KB em <img> cru** (único fora do otimizador), e ele ainda buscava as URLs na API DEPOIS do load. Corrigido: PromoBanner virou server-side (URLs vêm do mesmo SSR da home, −1 request) e passa pelo next/image → **9,4 KB no celular (−83%)** e 21 KB no desktop. Duas outras tentativas (lazy-load do banner, optimizePackageImports) foram medidas, **não deram ganho e foram revertidas**. Diagnóstico do que resta: ~790ms do LCP de Seattle é latência geográfica pura (TLS 1.3 e HTTP/2 já OK, handshake ~120ms, TTFB 191ms com cache HIT) — os 10% finais dependem de CDN, não de código. | Deploy: só o checkout. Pendente Arthur: Cloudflare (pós-evento) e subir arte mobile do banner. |
| 2026-08-17 | Arthur + Claude | **Performance v2 — diagnóstico do GTmetrix (B/81%, LCP 2.6s)**: medi produção e achei 2 causas reais. (1) **sharp ausente** no checkout → o /_next/image devolvia o ORIGINAL sem otimizar (153KB JPEG passthrough, comprovado por header). (2) **Home 100% client-side** → HTML saía vazio (13,6KB, "Carregando eventos") e o navegador só descobria o banner após JS+hidratação+API: 4 idas e voltas em série antes do LCP. Correções: sharp nas deps; home virou Server Component ( server + , revalidate 60) com guarda contra refetch duplo; página do evento passa o evento já buscado no servidor pro cliente (antes buscava 2×). **Provas locais**: HTML da home 13,6KB vazio → 38KB com eventos+srcset e zero "Carregando"; PNG 8MB → **19KB WebP** (w=640) e 41KB (w=1080); página do evento com banner+título+lotes no HTML. Sem erro de hidratação. Nota: teste do GTmetrix rodou de Seattle/EUA (~200ms por ida-e-volta até o BR). | Deploy: só o checkout. |
| 2026-08-17 | Arthur + Claude | **Banner de divulgação trocável pelo admin** (pedido: banner mobile pequeno/feio + poder trocar sempre): nova página **Banners do site** no admin — anexa/troca/remove UMA arte pro desktop (faixa larga, rec. 1600×420) e OUTRA pro mobile (formato post, rec. 1080×1080/1350, MAIOR e legível). API: `GET /v1/public/banners` + `POST/DELETE /v1/admin/banners/:slot` (assertAdmin, magic bytes, arquivo versionado no volume de uploads + banners.json — sem tabela nova, cache imutável preservado). Site: `PromoBanner` troca por breakpoint; sem arte → fallback no banner padrão da marca. **Validado no browser**: upload no admin → preview + "no ar" → home mobile mostrando a arte nova; Remover volta ao padrão. | Deploy: API + admin + checkout. Arthur: subir arte mobile 1080×1080 pra ficar grande/legível. |
| 2026-08-17 | Arthur + Claude | **Título do evento fora do banner** (print do Arthur: nome escrito por cima do flyer, que já traz o nome na arte): desktop e mobile agora mostram a arte LIMPA (só os botões flutuantes no mobile) e o título + selo Vendas abertas/encerradas descem pro corpo da página, em ink sobre fundo claro. Gradiente escuro de baixo do hero mobile removido (não há mais texto lá). Validado no browser nos dois layouts. | Deploy: só o checkout. |
| 2026-08-17 | Arthur + Claude | **Performance de imagens** (leitura completa do carregamento): banner subia CRU (3–8MB) e o site baixava o original até em card de 240px, sem cache imutável. Correções: otimizador do Next ligado (`images` no next.config, WebP no tamanho do slot, cache 30d) com `EventImage` em todos os banners (cards, destaque, heros, thumb), `/uploads` da API com cache imutável de 1 ano (nome único por upload) e preconnect à API no layout. **Prova com PNG real de 8.06MB**: card 384px caiu pra 127KB (**−98,4%**), hero 1200px −87% — e em produção sai WebP (menor ainda). Zero mudança visual (screenshot). | Deploy: checkout + API. Próximo nível possível: compressão no upload (sharp) e instalar sharp no container do checkout. |
| 2026-08-17 | Arthur + Claude | **Nome editável na conta + WhatsApp fora da UI** (print do Arthur: conta criada por código fica "Sem nome" pra sempre): campo Nome completo do perfil virou editável (PATCH /v1/me já aceitava name — era só a tela), botão Salvar aparece quando muda, "Nome salvo ✓". WhatsApp: toggle "Avisos por WhatsApp" removido das Notificações, label do checkout vira só "Celular"; entrega por wpp no /pedido já estava atrás da flag NEXT_PUBLIC_WA_DELIVERY (desligada). **Validado no browser**: PATCH {name} chegou no mock, confirmação na tela, toggle ausente. | Deploy: só o checkout. |
| 2026-08-17 | Arthur + Claude | **Hero desktop sem cobrir a arte** (print do Arthur: texto centralizado em cima do flyer do DVC): bloco de texto ancorado na BASE do banner com escurecimento só embaixo (gradiente de baixo pra cima), título truncado em 36px — centro do flyer livre. Validado no browser em 1280px com arte de teste com marca central. | Deploy: só o checkout. |
| 2026-08-17 | Arthur + Claude | **Bateria de estresse do responsivo + logo visível**: variação com pior caso real (título de atlética gigante, local enorme, e-mail comprido, preço 5 dígitos) em 320/430px — 17 telas site+painel, estados interativos (dropdown, QR revelado, modal transferir): **zero estouro em tudo**, truncamentos com reticências, Quero ir intacto. Fix junto: o header da home usava `logo-horizontal-escuro.svg` que tem letras BRANCAS (sumia no fundo claro — aviso do Arthur com o material gráfico); agora é B gradiente + BoraFest em ink, igual ao header desktop. | Deploy: só o checkout. |
| 2026-08-17 | Arthur + Claude | **Polimento do redesenho do comprador**: selo "Em alta agora" pisca no canto superior ESQUERDO do destaque (arte livre; coração na direita), logo oficial (`logo-horizontal-escuro.svg`) no lugar do wordmark de texto, e trava `overflow-x: hidden` no body dos 3 apps — nenhum elemento perdido vira arrasto lateral (carrosséis internos seguem rolando). Investigação do "arrasta pro lado": código novo mede 375/375 em todas as telas; o sintoma em produção é o zoom do iOS da versão ANTIGA (correção já no f24c51a, aguardando deploy). | Deploy libera tudo junto. |
| 2026-08-17 | Arthur + Claude | **Redesenho mobile do COMPRADOR — Fase 1** (mockups do Arthur): abas fixas no rodapé (`BuyerTabs`: Início·Explorar·Favoritos·Ingressos, só em telas de morar — nunca no funil/evento/portaria), header com a marca + "Seu próximo rolê começa aqui", cartão-destaque "O que vai rolar?" (faixa escura com hora/preço + "Quero ir →" + coração), "Perto de você" em grade 2 col com contagem, corações em todos os cards (favorita sem navegar, prateleira atualiza ao vivo), páginas novas /explorar (busca+categorias+cidade) e /favoritos. Cards unificados em `EventCards.tsx`. Validado no browser em 375px: home, abas, explorar, favoritos, evento sem abas, console limpo. | Deploy: só o checkout. Fase 2 possível: sino de notificações (depende de backend). |
| 2026-08-17 | Arthur + Claude | **Fim do zoom que quebrava o mobile** (print do login estourado): iOS dá zoom em campo com fonte < 16px — 99 campos assim nos 3 frontends. Regra global no globals.css dos 3 apps: campo ≥ 16px abaixo de 1024px; códigos OTP continuam grandes; desktop intacto. Validado no browser (matriz 6 casos, 375px e 1280px). | Deploy: os 3 frontends. |
| 2026-08-17 | Arthur + Claude | **Coração de favoritar funcionando** (print do Arthur: botão morto no hero do evento): favoritos guardados no aparelho (`bf.favs` em localStorage, sem exigir login), coração preenche em magenta ao tocar, e a home ganha prateleira **"Seus favoritos ♥"** (mobile e desktop) logo após o Em alta. **Validado no browser**: toque → preenche → F5 persiste → prateleira na home. | Deploy: só o checkout. Próximo passo possível: sync dos favoritos com a conta (multi-aparelho) via backend. |
| 2026-08-17 | Arthur + Claude | **Edição visível onde o produtor procura** (print do Arthur: tela do evento sem entrada de edição + chips duplicando a sidebar): CTA magenta "✎ Editar dados do evento" no topo de Ingressos & lotes, chips enxutos (7→3, ficam só Check-in ao vivo e Lista de convidados, que não existiam em outro lugar), item "Editar evento" (lápis) na sidebar. Validado no browser desktop: CTA e sidebar levam à tela de edição pré-preenchida. | Deploy: só o painel. |
| 2026-08-17 | Arthur + Claude | **Editar dados do evento** (caso do DJ novo sem onde entrar na line-up): o PATCH /v1/events/:id sempre existiu mas nenhuma tela editava título/descrição/line-up/datas. Nova tela `/eventos/:id/editar` (pré-preenchida; título, categoria, idade mínima, início/fim em datetime-local, line-up, descrição, incluso), atalho "Editar dados ✎" no hub Geral, pill Geral ativa. EventSummary tipado com lineup/amenities/minAge (a API já mandava). **Validado no browser**: PATCH real com DJ adicionado + datas convertidas pra UTC + "Salvo!". | Deploy: só o painel. |
| 2026-08-17 | Arthur + Claude | **Feedback de cliente dev (4 pontos)**: (1) "Usar meus dados" agora leva o CPF junto do nome pro participante; (2) celular do checkout com máscara BR + teclado numérico + trava de incompleto (antes letras passavam e o número era descartado em silêncio); (3) QR do ingresso protegido — `RevealQr` tap-to-reveal em /pedido e /perfil (check-in é primeiro-scan-ganha; print vazado entregava a entrada); (4) e-mail no spam = infra: checklist DKIM/SPF/DMARC do Resend entregue pro Arthur aplicar no DNS. Tudo **validado no browser** (dev + API mock, funil completo ident→participantes). | Deploy: só o checkout. Pendente Arthur: registros DNS no Resend. |
| 2026-08-17 | Arthur + Claude | **Redesenho mobile — Fase 2 (gerenciar evento)**: pills horizontais fixas no topo de TODAS as telas do evento (`EventTabs`: Geral·Ingressos·Vendas·Divulgue·Participantes·Check-in, só <lg), hub **Geral** repaginado (cartão de identidade do evento com data no gradiente + chip de status + Ver no site, KPI receita no gradiente compacto, enums de pedido/ingresso traduzidos pra PT). Entrar num evento (Resumo, página da org, sidebar) agora cai no Geral. Fix: aba Vendas do rodapé não acende mais no hub. **Validado no browser** (dev no clone + API mock, viewport 375px e desktop). | Deploy: só o painel. Fase 3 (metas/gamificação visual) aguarda sinal. |
| 2026-08-17 | Arthur + Claude | **Redesenho mobile do painel — Fase 1**: abas fixas no rodapé (`BottomTabs`: Resumo·Eventos·Vendas·Portaria·Mais, só <lg; desktop segue com sidebar), nova home `/resumo` (KPIs receita/vendidos com gradiente da marca, atalhos, seus eventos) e hub `/mais` (saldo p/ saque + financeiro/reembolsos/equipe/sair). Pós-login agora cai no Resumo. Contexto ativo em localStorage (`bf.activeOrg`/`bf.activeEvent`), gravado ao visitar org/evento — alimenta as abas Vendas/Portaria. | Fase 2 (telas Vendas/Portaria consolidadas + KPIs por evento) aguarda sinal do Arthur. Deploy: só o painel. |
| 2026-08-15 | Arthur + Claude | **Banner de divulgação v2 (feedback: crop de 150px 'cagou a imagem')**: mobile voltou à proporção NATURAL (arte completa, zero corte, zero perda) e o "um pouco maior" vem de **full-bleed** (`-mx-5` sangra o padding lateral; cantos retos no mobile, arredondados de sm pra cima) — ~12% maior que antes, inteira como no PC. Miniatura do placar "Em alta" ganhou lazy+async (faltava). | Deploy **checkout**. |
| 2026-08-15 | Arthur + Claude | **Banners: carregamento otimizado + divulgação maior no celular** (última da sessão): heróis "Em alta" (home mobile+desktop) e banner do evento com `fetchPriority=high`+`decoding=async` (baixam primeiro); cards de prateleira/lista com `loading=lazy` (só baixam ao rolar). **Banner de divulgação dos produtores** no celular deixou de ser tirinha ilegível: altura fixa 150px (190px em sm), recorte pela ESQUERDA (onde está o texto "Do bora ao ingresso vendido"), desktop intacto (`lg:h-auto lg:object-contain`). | Deploy **checkout**. **RESUMO DE DEPLOYS PENDENTES da sessão**: API + worker + painel + checkout (um redeploy geral pega: promoter por evento+revogar+convite visível/e-mail/ponte de senha, CPF verificado+transferência por CPF, description da marca, MP mudo, WhatsApp atrás de flag, notificação Kiwify, exclusão de contas, e todos os fixes de mobile/UX). Repo oficial: GitHub + `~/Projetos/bora-fest`; Desktop/iCloud doente. |
| 2026-08-15 | Arthur + Claude | **Entrega por WhatsApp desligada por padrão (flag)**: o envio real já era inerte (`WHATSAPP_PROVIDER=devlog` só loga), mas a UI PROMETIA o canal ("enviamos pelo WhatsApp", botão "Receber no WhatsApp") e nada chegava. Agora toda a UI de WhatsApp do comprador (CTA grande, botão por ingresso, textos "e pelo WhatsApp", wa.me) só aparece com **`NEXT_PUBLIC_WA_DELIVERY=on`** no checkout — liga/desliga por env + rebuild, sem código. Toggle no painel de admin: adiado de propósito (custo alto pré-lançamento; a env resolve). Para ativar de verdade um dia: `NEXT_PUBLIC_WA_DELIVERY=on` + `WHATSAPP_PROVIDER=meta` + credenciais Cloud API. | Deploy **checkout** (sem a env, o WhatsApp some da UI). |
| 2026-08-15 | Arthur + Claude | **Gateway não fala mais com o comprador**: reclamação do Arthur — o MP mandava e-mail de cobrança/comprovante ao cliente. Asaas **já estava mudo** (`notificationDisabled: true` no customer, decisão antiga). MP não tem flag equivalente → o pagador agora vai com **e-mail mascarado** `comprador+{paymentId}@borafest.com.br` (Pix e cartão): sem e-mail real, o MP não tem para quem mandar. Comunicação com o comprador é 100% BoraFest (fila própria: ingresso, OTP, transferência, CPF). Sem impacto de antifraude relevante (Pix não usa; cartão roda no Asaas). | Deploy **API**. |
| 2026-08-15 | Arthur + Claude | **Description dinâmica na cobrança**: Pix e cartão (MP e Asaas) saíam com "Ingressos BoraFest" fixo; agora o comprovante mostra **"Ingresso {título do evento} · BoraFest"** (`description` opcional no CreatePixChargeInput/CreateCardPaymentInput; fallback = texto antigo, então os 17 testes do pacote seguem válidos por construção). Nota: o NOME do recebedor no Pix continua sendo o titular da conta MP — description complementa, não substitui (conta PJ resolve o nome). | Deploy **API**. |
| 2026-08-15 | Arthur + Claude | **Ponte convite→painel estruturada (conta única)**: o convidado que só usa o site agora tem caminho completo — o banner do convite na conta olha `hasPassword` (novo no `GET /v1/me`): **tem senha** → vai direto ao login do painel; **primeiro acesso** → vai a `/recuperar?email=…&novo=1`, que virou tela **"Crie sua senha"** (e-mail pré-preenchido, mesmo fluxo seguro do link por e-mail, textos de 1º acesso) → define a senha → cai no painel → aceita o convite. Zero senha em texto, zero conta duplicada — a conta é a mesma. | Deploy **API + painel + checkout**. |
| 2026-08-15 | Arthur + Claude | **Promoter: revogar acesso + aviso na conta do site**: (1) novo `POST /v1/organizations/promoter-links/:id/revoke` — a casa remove o promoter e o link (e os vendedores dele) **param de contar na hora** (guards já filtram status ACTIVE); botão vermelho "Remover" no card com confirm; vendas passadas ficam registradas. (2) Comprador convidado que só usa o site (caso relatado em 15/08, nome omitido): banner "Você foi convidada(o) para ser promoter! 🎉" na conta (borafest.com.br/perfil) apontando pro PAINEL — o aceite é lá (`myPromoterInvites` novo no client). Nota do caso: um dos convites da tela tinha e-mail com typo (`castro266…`) — foi para uma conta-casca inexistente; o convite correto aparece no painel após deploy. | Deploy **API + painel + checkout**. |
| 2026-08-15 | Arthur + Claude | **Convite de promoter invisível (caso Amanda) — corrigido em 2 frentes**: causa: a caixa de convites só renderizava na LISTA `/organizacoes`, e quem TEM organização cai direto na página da própria org — nunca via o convite; e nenhum e-mail era enviado. (1) **Banner "Você tem N convites aguardando 🔔"** na página da organização (`ConvitesPendentesBanner` — some quando não há convites), levando à caixa completa; (2) **e-mail de convite** (template `promoter_invited` no worker): "{Casa} te convidou para ser promoter [do evento X]" + botão pro painel, enfileirado no `invitePromoter` (best-effort). **Decisão de produto (pergunta do Arthur "atrelar convite ao CPF?")**: convite continua por E-MAIL — e-mail é contato+login e permite criar a conta na hora; CPF é identidade (transferência/saque), não canal: convite por CPF não alcançaria a pessoa nem criaria conta. | Deploy **API + worker + painel**. Amanda: após deploy, e-mail novo sai ao reconvidar; o convite atual dela aparece no banner assim que ela abrir o painel. |
| 2026-08-15 | Arthur + Claude | **Verificação de CPF v2 — visível, à prova de typo e com trilha por e-mail**: (1) **dígitos verificadores** validados em 3 camadas (client no perfil, `PATCH /v1/me` e transferência) via novo `isValidCpf` em `@borafest/auth` — typo é recusado NA HORA ("CPF inválido — confira os números"); decisão: melhor que e-mail de confirmação, que confirmaria o número errado sem perceber. Algoritmo testado 6/6 (CPFs válidos/ inválidos/repetidos/mascarado). (2) **E-mail de aviso pós-definição** (template `cpf_defined` no worker): "CPF ***-XX definido como identidade da conta — se não foi você, fale com o suporte" — trilha anti-fraude sem fricção. (3) **Notificações visuais**: bolinha âmbar "!" no item Dados pessoais do menu + banner na carteira ("Verifique sua conta… toque aqui") levando direto à seção, ambos só para quem não tem CPF. CPF de outra pessoa de propósito: barrado se já estiver em outra conta; no resto, a conferência de documento na portaria é o backstop (bureau externo = fase futura). | Deploy **API + worker + checkout**. |
| 2026-08-15 | Arthur + Claude | **Conta verificada + ingresso nominal por padrão + transferência POR CPF** (furos achados pelo Arthur: quem nunca comprou não tinha como ter CPF na conta → presente/transferência nominal impossível): **(A)** novo `PATCH /v1/me` (`updateMeSchema`) — CPF definido UMA vez (único; trocar = suporte), nome e preferências; `GET /v1/me` devolve `cpf` + `verified`; no perfil, seção Dados pessoais ganhou campo **CPF + badge "Conta verificada ✓"** e banner âmbar "Verifique sua conta" para quem não tem. **(B)** todo ingresso nasce **nominal**: na emissão, sem participante digitado o titular vira **quem pagou** (nome + CPF da conta do comprador) — `issue-tickets.ts`. **(C)** transferência **por CPF** (`toCpf` no contrato; e-mail vira legado): acha a conta verificada pelo documento e **re-nomina SEMPRE** (attendeeName/Cpf = recebedor; QR antigo morre); recusa transferir pra si mesmo; UI do perfil trocada pra CPF com máscara e textos novos. Commit via clone de recuperação (Desktop/iCloud segue doente). | Deploy **API + worker + checkout**. Fluxo do presente agora fecha: pessoa cria conta (grátis, sem compra) → informa CPF no perfil → recebe o ingresso no nome dela. |
| 2026-08-15 | Arthur + Claude | **Promoter com escopo POR EVENTO** (decisão do Arthur: "vai que em outro evento não quero ele"): `PromoterLink.eventId` novo (null = todos os eventos — links existentes intactos; preenchido = SÓ aquele evento), migração `20260815100000`. **Atribuição blindada no pedido**: `?pr=` e `?vd=` de link com escopo em OUTRO evento são ignorados (sem comissão) — guard nos dois caminhos do orders.service. Convite ganhou **seletor de evento** ("Todos os eventos" / "Só: X") e o card do promoter mostra o escopo. Validação do convite: evento tem que ser da própria casa (400 senão). v1: uma pessoa = um vínculo por casa (re-convidar troca escopo/comissão); pessoa em N eventos com comissões diferentes = fase 2. **Visão de produto (equipe/parceiros)**: vínculo mora na ORGANIZAÇÃO, escopo por EVENTO onde faz sentido — promoter ✅ (feito); check-in já é por evento na prática (PIN/portões); admin/financeiro são da casa por definição (dinheiro/saque é da casa); atléticas = parceria contínua da casa, escopo por evento se precisar depois (mesmo padrão de guard). Commit via clone de recuperação (Desktop com iCloud dataless). | Deploy **API (roda a migração) + painel**. |
| 2026-08-15 | Arthur + Claude | **Notificação de venda v3 (modelo Kiwify)**: título "Venda aprovada! 💰" e cada destinatário vê o que GANHOU, nunca o total com taxa — casa recebe o LÍQUIDO (total − taxa − comissões) com método e #BFcódigo; **promoter recebe a comissão DELE** (payload por destinatário). Ex.: venda R$ 11 → "Você ganhou R$ 10,00 no Pix". **INCIDENTE DE MÁQUINA no meio**: disco 98% cheio (limpo → 4,3 GB via caches npm + .next) e depois `.git/HEAD` ficou **dataless pelo iCloud** (Desktop com "Otimizar armazenamento") com download travado — git local inoperante; commit feito por clone de recuperação. **Arthur: desligar Otimizar Armazenamento/tirar o projeto do Desktop sincronizado, ou o repo local vai quebrar de novo.** | Deploy do **worker** (notificação). Repo local do Desktop precisa de atenção (iCloud). |
| 2026-08-15 | Arthur + Claude | **Varredura de CONGRUÊNCIA no worker (fim dos dados divergentes)**: o reconciliador ganhou `reconcileDriftedRefunds` — a cada 60s cruza pagamentos "PAID" **cujo pedido tem reembolso solicitado** com o gateway; se lá já consta estornado (drift do crash antigo), aplica a baixa completa E **fecha o request sozinho** (APPROVED, resolvedBy null = automático, audit `system.refund_request.auto_reconciled`). Conjunto minúsculo (só requests abertos) → custo ~zero. Lab atualizado com S7: **16/16 PASS**. Com o worker novo no ar, o caso do reembolso de 14/08 (pedido 18:44) se resolve SOZINHO em ~1 min: pedido→REFUNDED, ingressos cancelados, request some de Pendentes — zero clique. O request das 23:12 permanece (decisão comercial — essa compra NÃO foi estornada no MP, confirmado no extrato). | Deploy **worker** (+ checkout p/ aba compras do perfil, `bfac083`). |
| 2026-08-15 | Arthur + Claude | **Máquina de estados do reembolso VALIDADA em laboratório (13/13)**: novo `apps/api/scripts/refund-state-lab.ts` roda o CÓDIGO REAL (`executeOrderRefund` + `reconcilePendingPayments`) contra um Postgres descartável (brew postgresql@15, porta 5544) com gateway instrumentado que CONTA estornos. Cenários provados: estorno normal (1 chamada, ledger debita líquido, estoque volta, outbox cancela tickets), caso de 14/08 (local pago + gateway estornado → ZERO re-estorno), preso no meio, já-reembolsado, clique duplo (zero estorno extra) e **auto-cura do worker sem clique**. **DESCOBERTA DE AMBIENTE**: o que travava os testes da API nesta máquina é o **import de `@nestjs/common` sob tsx** (não o queues!) — contornado com `scripts/nest-shim.ts` + `tsconfig.lab.json` (paths), destravando testes futuros da API. Como rodar: subir pg local + `DATABASE_URL=... tsx --tsconfig scripts/tsconfig.lab.json scripts/refund-state-lab.ts`. | Estrutura validada — seguro deployar API (`8655396`). Pós-deploy: clicar Aprovar no pedido das 18:44 (reembolso de 14/08). |
| 2026-08-15 | Arthur + Claude | **Correção estruturada dos 4 bugs do reembolso (teste de uma usuária, nome omitido)**: (1) **auto-cura** — o reconciliador do worker agora cobre `REFUND_PENDING`: estorno executado no gateway cuja baixa local falhou se conserta SOZINHO em ~2min, sem depender de clique; e `executeOrderRefund` ganhou curto-circuito "já estornado de ponta a ponta" (pedido REFUNDED → aprovar só baixa o request, sem novo estorno) — clicar "Aprovar e estornar" funciona a partir de QUALQUER estado. (2) **Carteira**: badge do ingresso deixou de ser binário — CANCELED/REFUNDED viram "Cancelado"/"Reembolsado" (vermelho), QR esmaecido, ações escondidas e aviso "não vale na portaria". (3) **Minhas compras**: `/v1/me/orders` expõe `refundRequested` (request PENDING); card mostra badge âmbar **"Reembolso em análise"**, botão Reembolso some (na hora do pedido também, sem recarregar). Dedupe de request já existia no backend. (4) Portaria já recusava cancelado — passa a valer assim que a reconciliação aplicar. Typecheck checkout+worker limpo. | Redeploy **API + worker + checkout**. O pedido do reembolso de 14/08 se auto-cura ~2min após o worker novo subir (ou 1 clique em Aprovar). |
| 2026-08-14 | Arthur + Claude | **Exclusão de conta (organização) no backoffice com código por e-mail**: seção "Zona de perigo" no detalhe da org. Fluxo em 2 etapas: `POST /v1/admin/organizations/:id/delete-code` gera código de 6 dígitos (reusa `OtpChallenge` com destination composto `org-delete:{orgId}:{email}` — isola do OTP de login) e envia ao **e-mail do admin logado** pela fila de notificações (template `otp_code`); `DELETE /v1/admin/organizations/:id` confere o código (TTL 10min, máx 5 tentativas, consumido no uso) e exclui. **TRAVA DURA**: org com venda paga, payout ou lançamento no ledger NUNCA é excluída (400 orientando bloquear) — rastro fiscal fica; FK de payouts sem cascade é 2ª linha de defesa. Auditoria em ambas etapas (delete loga nome/CPF nos metadados antes de apagar). Sem migração (reuso total). Typecheck contracts+admin limpo. **Correção pós-teste do Arthur**: o delete dava 500 em org com pedidos de TESTE não-pagos — FKs sem cascade (`Order.reservation`, `RefundRequest.order`, `PushToken.order`); **2ª rodada (teste específico a pedido do Arthur)**: novo teste estático `apps/api/scripts/fk-delete-org-test.py` parseia o schema.prisma inteiro e prova quais FKs travam o delete — achou o 500 remanescente (**Payment→Order é RESTRICT**, pedidos de teste têm cobranças EXPIRED/PENDING) + 4 minas intra-cascade (ReservationItem/OrderItem/GuestListEntry→TicketLot, OrderAddOnItem→EventAddOn). Ordem final da limpeza transacional: refundRequest → pushToken → **payment** → ticket (cinto) → order → reservationItem → reservation → guestListEntry → org.delete. Teste re-rodado: **OK, zero FK descoberto**. Payout/Checkin garantidos vazios pela trava financeira. | Pendente redeploy **API + admin**. Serve pra limpar as orgs-lixo da bateria e testes. |
| 2026-08-14 | Arthur + Claude | **Notificação de venda no padrão Hotmart/Kiwify**: o push estava feio (ícone com fundo branco chapado, texto truncado). Agora: `notification-b.png` = **B oficial (gradiente) num quadrado escuro arredondado** (gerado via PIL a partir do `icon-512.png`, confirmado visualmente contra o logo que o Arthur mandou); `badge-b.png` virou silhueta branca em fundo transparente (Android usa o alfa como máscara — antes aparecia um quadrado branco); texto estruturado: título "Venda realizada no Pix/Cartão 💸" e corpo "R$ X · evento · #BFcódigo" (código = 6 primeiros chars do publicToken). `sw.js` v3 pra trocar o ícone em cache. Obs.: a pasta `design_handoff_borafest 3/pwa-icons` tem um B placeholder ROXO antigo — não usar. | Pendente redeploy do **worker** (texto) + **painel** (ícones/sw). |
| 2026-08-14 | Arthur + Claude | **Incidente do reembolso de uma usuária (nome omitido) + Pix que não avança**: (1) aprovar reembolso no backoffice deu 500 DEPOIS do estorno real no gateway (ela recebeu; pedido `4a1d765f…` seguiu FULFILLED e o request PENDING — pagamento preso em REFUND_PENDING). **Correção**: `executeOrderRefund` ganhou RECUPERAÇÃO — se há pagamento REFUND_PENDING, consulta o gateway; se o estorno consta lá, **aplica a contabilidade sem estornar de novo** (clicar "Aprovar e estornar" de novo reconcilia, zero risco de dobro); e a falha pós-gateway agora loga o passo exato e devolve mensagem clara em vez de 500 cru. (2) Tela do Pix não avançava sozinha: o polling só lia o BANCO (dependia do webhook) e o comprador sai pro app do banco. **Correção**: novo `POST /v1/orders/:id/payments/sync` (checagem ATIVA no gateway, idempotente vs webhook, rate-limited) + checkout chama no "Já fiz o pagamento", ao VOLTAR pra aba (visibilitychange) e a cada ~15s. Obs.: commit inclui `apps/checkout/lib/api.ts` com helpers inertes do PDV que estavam no working tree (só métodos de client; a UI da venda-na-porta segue pausada). | **Pós-deploy (API+checkout): clicar "Aprovar e estornar" de novo no request de 14/08 — vai reconciliar.** Mistério menor: painel mostrava lote 0/20 com venda FULFILLED — conferir soldCount após reconciliar. |
| 2026-08-14 | Arthur + Claude | **Bateria produtor→cliente CONTRA PRODUÇÃO (17/20 PASS)**: script `bateria.py` (conta nova → org → 409 de CPF duplicado ✓ → evento → tipo+lote → meia OFF por padrão ✓ → meia recusada sem flag ✓ → ativar ✓ → apagar lote sem venda ✓ → publicar ✓ → página pública ✓ → reserva ✓ → pedido ✓ → **Pix gerado ✓** → status ✓ → despublicar ✓). **As 3 falhas têm UMA causa: env do EasyPanel com `PLATFORM_PIX_FEE_FLOOR_CENTS=250`** (taxa sai R$ 2,50 em vez de R$ 1 — env sobrepõe o código; SÓ o Arthur corrige no painel do EasyPanel: 500/100/500/150). Descobertas: (1) Pix de produção está saindo pelo **Asaas** (mensagem de erro dele), que **exige CPF** — o checkout web sempre envia (`payerDocument`), mas o backend foi **blindado**: agora cai no CPF da conta do comprador se `payerDocument` faltar (`payments.service.ts`, evita 400 na venda-na-porta futura e em qualquer cliente que não mande); (2) POST sem corpo com Content-Type: application/json toma 400 do Fastify (pegadinha conhecida, era bug do script da bateria). | **AÇÃO DO ARTHUR**: corrigir as envs `PLATFORM_*` no EasyPanel e redeployar API+painel; depois recriar o lote do DVC. |
| 2026-08-13 | Arthur + Claude | **Criação de ingresso unificada (padrão de mercado)**: o fluxo em 2 etapas ("+ Tipo de ingresso" e depois "+ Lote" com select) confundia — agora é **um botão "Criar ingresso"** com um form só (nome do ingresso + lote + preço + capacidade + taxa/nominal/meia) que encadeia criar tipo → criar lote → ativar; a lista virou **card por ingresso com os lotes dentro** e botão "+ Novo lote" no card (pré-preenche "2º lote"). "Failed to fetch" cru virou mensagem amigável de conexão; botão de salvar mostra "Criando…" e tem Cancelar. Sobre o "Failed to fetch" do print do Arthur: **API estava saudável ao verificar** (evento público 200, CORS ok) — foi o container reiniciando durante o próprio redeploy. Build de produção do painel verde. | Pendente redeploy do painel. |
| 2026-08-13 | Arthur + Claude | **"Taxa foda" definida e aplicada** (análise de custo real dos gateways atuais — Pix via MP 0,99%, cartão via Asaas 2,99%+R$0,49): **5% em tudo; piso Pix R$ 1; piso cartão R$ 1,50** (`PLATFORM_CARD_FEE_FLOOR_CENTS` 100→150 em fees.ts + compose). Motivo: com piso R$1, cartão de R$16–26 dava PREJUÍZO (ex.: R$20 → taxa R$1,00 vs custo R$1,12); piso R$1,50 fica positivo em toda faixa. Pix segue margem ~80% da taxa (é a arma de marketing: "a partir de R$1"; mercado cobra ~8–10%). Também corrigido o **espelho da taxa no frontend** do painel, que ainda mostrava 4,99%/R$2,49 hardcoded no preview do lote (era o "R$2,49" que o Arthur viu ao criar lote). Payments: tsc limpo + **17/17 testes**. ⚠️ Checar no EasyPanel se `PLATFORM_*` estão setadas como env com valores velhos (sobrepõem o default). | Pendente redeploy API + painel. Lotes antigos têm taxa congelada — apagar e recriar (botão novo). Com volume: renegociar Asaas/enterprise (PESQUISA-GATEWAYS-RODADA2). |
| 2026-08-13 | Arthur + Claude | **Lote: encerrar/apagar + meia-entrada opcional + voltar do link compartilhado**: (1) **Meia-entrada virou OPT-IN por lote** (antes o checkout oferecia 50% em TODO lote): campo `halfPriceEnabled` (migração `20260813210000`, default false — lotes existentes param de oferecer meia), checkbox "Oferecer meia-entrada" no form de criar lote, checkout só mostra a opção quando o lote permite, e a API **rejeita** reserva de meia em lote sem a flag. (2) **Encerrar/Apagar lote**: `POST /v1/ticket-lots/:id/close` (status CLOSED, some do site, definitivo) e `DELETE /v1/ticket-lots/:id` (só sem venda/reserva/histórico; senão 400 orientando encerrar) + botões na aba Ingressos com confirmação. (3) **Voltar não expulsa mais do site**: na página do evento o botão voltar ia de `router.back()` (quem chegava por link do WhatsApp saía do site) para a home `/`; na tela de ingressos volta para a página do evento. Typecheck producer+checkout+contracts limpo (tsc da API não roda local — limitação conhecida). | Pendente redeploy **API (roda a migração) + painel + checkout**. |
| 2026-08-13 | Arthur + Claude | **Reestruturação da tela da organização (mobile intuitivo)**: a tela `/organizacoes/[orgId]` era uma pilha interminável (push + eventos + perfil + equipe + promoters + atléticas). Agora: **eventos no topo sempre visíveis** e as 4 seções secundárias viraram **cards recolhíveis** (`<details>` nativo, componente `Fold` — zero JS/estado novo) com título+subtítulo+chevron. Descrição da Equipe atualizada com o papel vendedor (vende na porta e valida). Junto com o menu ☰ (commit anterior), fecha a reestruturação mobile do painel. Typecheck limpo. | Pendente redeploy do painel. |
| 2026-08-13 | Arthur + Claude | **Sidebar de verdade no mobile do painel** (o mobile estava "pouco intuitivo"): antes o mobile usava `SidebarStrip` — uma **faixa horizontal rolável** de itens no topo, que obrigava arrastar de lado pra achar as funções. Reescrito o `PanelShell`: botão **hambúrguer (☰)** na topbar abre a **MESMA sidebar do desktop** deslizando por cima do conteúdo, com backdrop escurecido, fechando ao tocar fora ou ao navegar (efeito no `pathname`). `SidebarStrip` ficou sem uso (mantido no `Sidebar.tsx`). Typecheck producer limpo. | Pendente redeploy do painel. |
| 2026-08-13 | Arthur + Claude | **PUSH que faltava (causa-raiz do "nada muda") + banners**: descoberto que os 5 commits anteriores estavam **só locais** — `origin/main` (o que o EasyPanel builda) estava parado em `9a8cb49`, então TODOS os redeploys do Arthur buildavam código velho. **Push feito** (`origin/main` → `a2e6131`). Banners: (1) hero "Em alta" do desktop voltou pra `object-cover` (arte preenchendo, igual ao card do mobile) com hero mais alto (`min-h-[420px]`) pra não espremer numa faixa fina; (2) banner de propaganda dos produtores deixou de ser `hidden lg:block` e passa a aparecer **também no mobile** (redimensionado, `w-full`). Typecheck checkout limpo. | Pendente redeploy do checkout. **Preço**: eventos JÁ criados têm a taxa antiga (R$2,49) congelada no lote (a correção pra R$1 não estava no ar); novos eventos saem com Pix R$1. Pros existentes: recriar o lote ou recalcular os `feeCents`. |
| 2026-08-13 | Arthur + Claude | **Taxa confirmada + banner do desktop + wizard na casca**: (1) **Taxa** — alinhado que o modelo correto (Pix `max(R$1,5%)`; cartão 5% com piso R$1) **já é o que o código faz**; nenhuma mudança. O R$12,50 de um evento-teste era `R$11,50 + R$1` (o piso do Pix funcionando; a tela só não mostrava o detalhe). Recomendado **manter o piso de R$1 no cartão** (o gateway de cartão tem custo fixo ~R$0,49 + %, então 5% puro não cobre ingresso barato; se quiser mais margem, subir o % do cartão, nunca tirar o piso). (2) **Banner** — o hero "Em alta" do desktop usava `object-cover` num box largo e cortava a arte (flyer retrato esticado); agora usa **fundo desfocado da própria imagem** (`object-cover blur`) + a **arte inteira à direita** (`object-contain`), um upload só, sem corte no PC nem no celular (mobile inalterado). `apps/checkout/app/page.tsx`. (3) **Wizard** — `/eventos/novo` estava fora da moldura (um `<main>` solto, sem sidebar), o que deixava a tela "confusa"; embrulhado no `PanelShell` (sidebar + header responsivos; título no header; form em `max-w-2xl`). Typecheck producer+checkout limpo. | Pendente **redeploy do painel + checkout** — inclusive as correções de mobile anteriores, que ainda não foram subidas. |
| 2026-08-13 | Arthur + Claude | **Papel "Vendedor" = da porta (vende + check-in)**: venda no PDV é presencial na porta, então quem vende também precisa liberar quem chega (e a venda na porta já faz check-in automático). Adicionado `CHECKIN_PERFORM` ao papel `seller` no `rbac.ts` (antes só `SALES_PERFORM`); card do convite virou "Vendedor (porta) — Vende no PDV e valida a entrada (check-in) na porta". `operator` segue como check-in puro (staff de portão que só valida). Verificado: enforcement usa `roleHasPermission` (fonte única no código, sem tabela no banco), typecheck auth+painel limpo, e um teste de matriz (compilando o rbac.ts) confirmou seller=venda+check-in **sem** ganhar financeiro/reembolso/equipe/criar-evento; os asserts de segurança existentes (seller não exporta CSV / não lista pedidos / não adiciona banco) seguem válidos. | Pendente redeploy da **API + painel**. |
| 2026-08-13 | Arthur + Claude | **Mobile definitivo (produtor + cliente)** — 2ª varredura de responsividade (5 auditores, typecheck producer+checkout EXIT 0): eliminado overflow horizontal em 8 telas. Destaque: `Nav.tsx` — o e-mail longo do usuário empurrava a página inteira e gerava rolagem lateral em TODA tela do painel (agora `min-w-0`+`truncate`+`shrink-0`). Wizard `/eventos/novo`: Stepper vira "Etapa X de 4 · Nome" no celular (antes os 4 passos "Dados/Ingressos/Detalhes finais/Publicar" estouravam), Início/Término empilha (`grid-cols-1 sm:grid-cols-2`), UF+Cidade com `minmax(0,1fr)` (cidade parou de cortar). Abas de `/eventos/[id]/vendas` com `flex-wrap`. No cliente: nomes de lote, e-mails e mensagens ganharam `break-words`/`min-w-0`/`truncate` (`TicketSelector`, `/pedido/[token]`, `/perfil`, página do evento). Sem mudança de comportamento nem de desktop (tudo com prefixo `sm:`/`min-w-0`, que só age quando falta espaço). | Pendente redeploy do **painel + checkout**. Portaria/venda-na-porta segue pausada e sem commit. |
| 2026-08-12 | Arthur + Claude | **Varredura de telas quebradas / botões invisíveis** (workflow: 5 auditores + fix por arquivo, typecheck producer+admin EXIT 0): achado bug **sistêmico de contraste** — botões desabilitados ficavam com `text-white` sobre `disabled:bg-[#ecd6e4]` (rosa clarinho, ~1.3:1) → **rótulo invisível**; e vários CTAs nascem desabilitados ("Criar conta", "Continuar", "Solicitar saque", "Confirmar saque", "Salvar dados"), então o texto sumia já no load. Corrigido com `disabled:text-muted` (e `disabled:bg-line` nos CTAs de fundo) em `AuthShell`, `Modal`, `onboarding`, `eventos/novo`, `financeiro`. No **backoffice**, `<input>`s sem estilo apareciam como **caixas brancas com texto invisível** no tema escuro (taxa Pix/cartão, motivo de bloqueio, busca de pedido, estorno, payouts, auditoria, reembolsos) → adicionado fundo escuro + texto claro + borda; os campos de taxa passam a **empilhar no mobile**. Stepper do wizard ganhou `overflow-x-auto` (parou de empurrar a página no celular). | Pendente redeploy do **painel + admin**. Prova visual não rodada (economia de sessão) — validado por typecheck + revisão de diff. |
| 2026-08-12 | Arthur + Claude | **Correções pré-abertura de vendas**: (1) criar organização devolvia **500 "Internal server error"** quando o CPF/CNPJ já tinha organização (colisão do `document @unique`, que o Nest vazava como 500) — agora vira **409 com mensagem clara** ("Já existe uma organização com esse CPF/CNPJ…") e o documento é normalizado (só dígitos) antes de gravar (`organizations.service.ts`). (2) Card "Notificações de venda" quebrava no celular (texto uma-letra-por-linha, botão sobrepondo o texto) — o layout agora **empilha no mobile** e o botão vira largura total (`SalesPushButton.tsx`, `flex-col sm:flex-row`). (3) **Taxa padrão da plataforma → 5% com piso de R$ 1** para Pix E cartão (fica R$ 1 até o ingresso passar de ~R$ 20, aí 5%): `PLATFORM_PIX_FEE_BPS` 499→500 e piso 249→100, `PLATFORM_CARD_FEE_BPS` 699→500 + novo `PLATFORM_CARD_FEE_FLOOR_CENTS=100` (`fees.ts` + `docker-compose.yml`). Confirmado por leitura que o produtor NÃO trava em conta bancária: quem já tem org cai em `/organizacoes/{id}` (com "Criar novo evento"); banco só é pedido no financeiro/saque, exatamente como alinhado (registrar só é exigido para SACAR). | Pendente: **redeploy da API + painel** para o Arthur pegar as correções. A aba "Vender na porta" da portaria (`apps/checkout`) ficou pronta mas **pausada e sem commit** a pedido do Arthur ("deixar como está por enquanto"). |
| 2026-08-04 | Amanda + Claude | **Escalabilidade sob pico de compradores simultâneos** (motivado por um evento real onde outra plataforma não aguentou): (1) webhook de pagamento deixou de processar dentro da requisição do gateway — `webhooks.service.ts` só valida o provedor e enfileira (`payment-webhook-processing`, concorrência 10); a verificação de assinatura + aplicação de status foi pro worker (`process-payment-webhook.ts`), mesmo padrão outbox já usado pra ingresso/notificação. (2) `Cache-Control` de 5-60s nas rotas públicas de leitura (listagem, hotsite, cidades) — a disponibilidade de estoque ficou de fora de propósito, precisa ser sempre real. (3) `connection_limit=10` no `DATABASE_URL` da api/worker (documentado o cálculo N réplicas × limite vs. `max_connections` do Postgres) + nota de como escalar réplicas da api pelo EasyPanel (stateless, sem sticky session). (4) Timeout de 8s + circuit breaker (`packages/payments/src/resilience.ts`) em toda chamada ao Pagar.me/Asaas — depois de 5 falhas seguidas o circuito abre por 30s e devolve 503 na hora em vez de empilhar chamadas penduradas. (5) **Sala de espera virtual**: `Event.waitingRoomEnabled/waitingRoomConcurrency` (migração nova), lógica pura em `packages/queues/src/waiting-room.ts` (fila FIFO + admitidos com TTL de 12min no Redis), worker `waiting-room-sweep` (a cada 2s, promove fila→admitido só nos eventos com fila pendente), gate em `POST /v1/reservations` (403 sem ticket admitido), toggle no painel do produtor (seção Publicação) e `TicketSelector` do checkout entra na fila sozinho e faz polling — o produtor decide quando ativar, não é automático. Testado: suíte completa da API 20/20 (3 testes novos de sala de espera), testes do pacote de pagamentos 17/17. Também corrigidas duas lacunas achadas no caminho: cadastro de evento ganhou upload de banner real (era só URL) e clareza da meia-entrada calculada automaticamente (50% do valor cheio, Lei 12.933/2013) no formulário do produtor. | Pendente: testar a sala de espera com tráfego real (só validado com testes de integração, não com pico de verdade); item 2 (réplicas da api) é decisão de infra/custo do Arthur, não só código. |
| 2026-07-25 | Arthur + Claude | **Handoff v2 concluído**: backend (feeMode, nominal, consent, saque, portaria) + telas novas nos 4 frontends + PWA real + perímetro + adapter Resend. Os 4 agentes paralelos de frontend caíram por limite de sessão, mas entregaram antes; recuperei o estado, corrigi 3 erros (tipo do banner, construtor no teste, rótulo de taxa com carrinho vazio) e revalidei: build 14/14, testes 27/27, fluxo v2 clicado no navegador com participantes e consentimento gravados. | Falta só o externo: Pagar.me, Resend e VPS. |
| 2026-07-24 | Arthur + Claude | **AUDITORIA v1 (2ª rodada, 8 agentes/405 verificações)** — `AUDITORIA-V1-2026-07-24.md`. Veredito: ~63% do caminho até um piloto que vende de verdade. Núcleo transacional sólido, MAS achados graves: portaria offline aprova QUALQUER leitura em verde sem rede (inclusive 401 de aparelho bloqueado), cartão com token FABRICADO no navegador (coletamos PAN/CVV sem tokenização), textos de 'ambiente de teste' visíveis ao comprador, 6 telas sem layout desktop, links localhost hardcoded no painel, CORS aberto e rate limit burlável por header, CI travado por billing do GitHub. BACKLOG estava marcando ✅ itens que o código não faz (E1/E3/A1/A2/D5). | Próximo: PR de perímetro+deploy, matar teatro de pagamento, reescrever caminho offline da portaria. |
| 2026-07-24 | Arthur + Claude | **Verificação de estado + 2 fixes de build**: auditoria do código real contra o handoff v1; `pnpm build` estava 11/14 — causa 1: `NODE_ENV=development` do `.env` vazava para o `next build` pelo `globalPassThroughEnv` do turbo (admin quebrava no prerender com runtime dev); causa 2: dev server concorrendo pelo `.next`. Corrigido (NODE_ENV fora do passthrough) → build 14/14 e testes 24/24 verdes. REGISTRO de 'Estado atual' reescrito (estava sem o Bloco E). | Handoff v1 nas 4 superfícies; bloqueios de lançamento seguem externos (PSP, e-mail, VPS). |
| 2026-07-24 | Arthur + Claude | **HANDOFF v1 (Bloco E) EXECUTADO — Site Público + estratégia PWA**: handoff novo versionado em docs/design; Site Público desktop responsivo no próprio apps/checkout (header Entrar/Produza, hero, grade de eventos, faixa Produza, footer LGPD; hotsite 2 colunas com SELEÇÃO LATERAL STICKY via TicketSelector compartilhado); PWA do comprador (manifest + service worker com fallback offline — SW só em produção após bug de cache em dev achado e corrigido no teste); **PWA de Validação em /portaria** (PIN dark com dots+teclado, portões, scanner com BarcodeDetector + busca manual, resultados full-screen, resumo com reverter, fila offline). Testado clicando: home/hotsite desktop, PIN real → check-in VÁLIDO verde → duplicado JÁ UTILIZADO âmbar com 1º uso/aparelho. | Handoff v1 completo nas 4 superfícies. Pendências de publicação seguem: conta Pagar.me, e-mail real, VPS. |
| 2026-07-24 | Arthur + Claude | **🏁 BACKLOG DO PROTÓTIPO 100% CONCLUÍDO** — fechado o último item (D5): rota POST /v1/validator/checkins/:id/reverse com ValidatorDeviceGuard (reverter check-in direto do aparelho da portaria, escopo do evento, audit com deviceName; testado E2E: VALID→reverte→audit→401 sem token). Com o commit da Amanda (C3/C7-C9/D1-D5) as 3 superfícies do handoff estão implementadas: A(6/6) B(10/10) C(9/9) D(5/5). Suite completa verde. | Software alinhado ao protótipo. Pendências para público seguem as externas: conta Pagar.me, e-mail real, VPS, app em celular físico. |
| 2026-07-24 | Arthur + Claude | **Correções do teste do Arthur em navegador próprio**: (1) BUG do 'tempo esgotado' instantâneo — contador nascia em 0 antes da reserva carregar e checkout reusado (reserva CONVERTED) caía na tela errada; agora contador nasce infinito, expirado exige reserva ATIVA com tempo real zerado, e checkout concluído REDIRECIONA para o pedido (token guardado na sessão; caso sem token → tela 'checkout já concluído'). (2) Pix ganhou o botão 'Já fiz o pagamento' do protótipo + faixa explícita 'Ambiente de TESTE: banco simulado aprova em ~20s' (a 'aprovação falsa' era o simulador local — em produção só aprova com dinheiro real). Revalidado E2E no navegador: timer 09:53 correto, aprovação → confirmação, voltar → cai no pedido. | Testes do Arthur seguem; próximo do backlog: C7/C3/C8/C9/D. |
| 2026-07-24 | Amanda + Claude | **C7 (Vendas: pedidos + detalhe + reembolso + PDV) e C8 (Financeiro: saldo/repasses/dados bancários) — Bloco C fechado (C1–C9)**. Backend novo, org-scoped (permissão `FINANCE_VIEW`/`ORDER_REFUND`/`EVENT_CREATE` via `OrgAccessService`, mesmo padrão do dashboard — não passa por `platformRole=ADMIN`): `GET /v1/events/:eventId/orders` (lista paginada, reaproveita `DashboardService.listOrders` já existente), `GET /v1/orders/:orderId/detail` (itens/lote/tipo, pagamentos, ingressos), `POST /v1/orders/:orderId/refund` (`refundOrderSchema` reaproveitado do admin — dispara `getGateway().refund`+`applyGatewayStatus` quando há pagamento real, ou debita o ledger direto quando é venda do PDV sem gateway), `POST /v1/events/:eventId/pdv-orders` (`pdvOrderSchema` novo em `@borafest/contracts`: lote+qtd+comprador — reserva+confirma estoque na mesma transação, pedido nasce `PAID`, credita `SALE_CREDIT`/`PLATFORM_FEE` no ledger com a taxa Pix e reusa o outbox `order.paid` pro worker emitir o ingresso, igual cortesia mas com valor real) e `GET /v1/organizations/:organizationId/payouts` (somente leitura — criação/marcação de pago continuam exclusivas do backoffice ADMIN, confirmado no `arquitetura-borafest.md` §4.5 "admin-web controla saldos/repasses"). Frontend: `apps/producer/app/eventos/[eventId]/vendas` (abas Pedidos/PDV, filtro por status, painel lateral de detalhe, modal de estorno total/parcial com motivo) e `apps/organizacoes/[orgId]/financeiro` restylizado (KPIs saldo/disponível, tabela de lançamentos, tabela de repasses, formulário+lista de contas bancárias) — `tsc --noEmit` limpo em `apps/api` e `apps/producer`. Achados corrigidos nesta sessão: 5 testes de integração quebrados por `OrdersService` ter ganhado um 2º parâmetro (`OrgAccessService`) no construtor — corrigido nos `__tests__`; link duplicado de "Vendas" na página do evento; faltavam anotações de tipo de retorno (`Promise<any>`) em `getOrderDetailForProducer`/`refundOrder` (erro TS2742 de tipo do Prisma não portável, mesmo padrão já usado em `admin.service.ts`). | Bloco C completo (C1–C9). Falta: Bloco D (restyle do app de validação, D1–D5) e revisão de C3 (tabela de "Meus eventos" ainda não restylizada). |
| 2026-07-24 | Arthur + Claude | **C5 — Dashboard Geral restylizado**: 4 KPIs com tiles coloridos (valor vendido, emitidos, aprovadas com delta verde, pedidos), vendas por lote com barras de progresso, **Check-in ao vivo** (dot pulsante, X/Y presentes, barra, +N/min — polling 10s no checkin-live) com estado vazio, e quebras por status. Validado no navegador com dados reais da sessão (R$604,80; 1/11 presentes). | Restam: C7 (vendas/PDV), C8/C9 e Bloco D. |
| 2026-07-24 | Arthur + Claude | **C4 — Wizard de criação de evento em 3 etapas** (Dados → Ingressos → Publicar): stepper visual, dados+banner, ingressos com preço final calculado em verde, revisão com hotsite e aviso 'venda começa imediatamente', Publicar/Salvar rascunho — tudo em cima das APIs já testadas; botão 'Criar novo evento' da organização leva ao wizard. Renderização validada no navegador. | Restam do protótipo: C5 (KPIs/gráfico dashboard), C7 (vendas/PDV), C8/C9 (financeiro restyle, divulgue) e Bloco D (telas do app validação). Backlog atualizado. |
| 2026-07-24 | Arthur + Claude | **C2 — Onboarding do organizador**: banner-diferencial 'vendas NÃO ficam bloqueadas' + chip de verificação pendente, card PF/PJ (toggle troca labels Nome/CPF↔Razão social/CNPJ) e card de dados bancários (banco/agência/conta/tipo/Pix). Backend novo: POST/GET /v1/organizations/:id/bank-accounts (nova conta vira padrão de repasse) — testado E2E (register→org→conta bancária→listagem). Cadastro agora desemboca no /onboarding. | Restam: C4 wizard, C5 dashboard restyle, C7 vendas/PDV, C8/C9, e Bloco D (app validação). Tudo mapeado no BACKLOG-PROTOTIPO.md. |
| 2026-07-24 | Arthur + Claude | **C6 + edição/publicação do evento no painel** (fecha 4 lacunas da auditoria): seção Publicação (link público copiável, Pausar/Reabrir vendas, banner por URL via PATCH), seção Cupons (criar %/fixo com limite, listar usos, desativar) e Cortesias (emitir por lote com nome/e-mail, lista com status). Testado logado no navegador com dados reais (BF20/ATLETICA10 com contagem de uso; cortesia FULFILLED). Conta demo do produtor ganhou senha (demo-senha-8). | Bloco C parcial: faltam C2 (onboarding PF/PJ), C4 (wizard 3 etapas), C5 (dashboard KPI restyle), C7 (vendas/PDV), C8/C9. Bloco D (app validação restyle) não iniciado. |
| 2026-07-24 | Arthur + Claude | **C1 + rotas de evento**: auth split-screen do painel (login por senha, cadastro com aceite LGPD, recuperar com link 30min, redefinir) com tokens/fonte do protótipo — login por senha TESTADO no navegador. Backend: POST /v1/events/:id/unpublish (PUBLISHED→SALES_PAUSED, página pública some) e /republish — testados via curl (404 público durante pausa). | Seguindo Bloco C: cupons/cortesias UI e edição do evento (lacunas da auditoria). |
| 2026-07-24 | Arthur + Claude | **B10 + BLOCO B COMPLETO**: perfil (login OTP inline, toggles de consentimento, Baixar meus dados, Excluir conta com bottom-sheet LGPD/Apple), Minhas compras (pedidos logado/convidado, reenvio, Solicitar reembolso CDC art.49), Privacidade & Termos (abas com LGPD/CDC/meia-entrada/DPO) e Sem conexão. Backend novo: módulo /v1/me (perfil, orders, data-export, DELETE anonimizado) — testado E2E via curl (export com todas as chaves; conta anonimizada no banco). App do Comprador 100% alinhado ao protótipo. | Próximo: Bloco C (painel do produtor). |
| 2026-07-24 | Arthur + Claude | **BLOCO B (B1–B9) — App do Comprador reconstruído com o protótipo hi-fi** e testado CLICANDO no navegador: tokens/Plus Jakarta Sans/moldura mobile; Início (busca, chips, destaque gradiente); página do evento (hero, glass, CTA sticky, estado encerrado); seleção (stepper, meia-entrada a R$40+taxa cheia, Poucos/Esgotado, resumo sticky); checkout 3 etapas com timer regressivo real, convidado×OTP, LGPD, cupom com preview (BF20 −20% → total R$76,80), Pix com QR + copiar + polling que AVANÇA SOZINHO no webhook, cartão com parcelas e recusa simulada, carteira em-breve; confirmação animada; carteira com recorte de ticket, QR Ed25519, WhatsApp e transferência. 1 bug real achado no teste (listagem paginada de eventos) e corrigido. | Falta B10 (perfil/compras/legal/offline) e blocos C (painel) e D (validação). |
| 2026-07-24 | Arthur + Claude | **BLOCO A COMPLETO (backend do protótipo)**: A3 auth por senha do produtor (register/login/recover/reset, scrypt, sem enumeração, testado 8/8), A4 cupons (PERCENT/FIXED, resgate atômico, preview público, testado), A5 cortesias (pedido R$0 PAID reusando emissão+entrega, estoque consumido, auditado, testado), A6 meia-entrada (preço/2 taxa cheia, testado). Regressão da API verde em todos. | Iniciando Bloco B: rebuild do App do Comprador (apps/checkout) com os tokens do protótipo. |
| 2026-07-24 | Arthur + Claude | **Protótipo hi-fi recebido e versionado** (`docs/design/`, 3 superfícies/34 telas + tokens) — backlog de implementação em `BACKLOG-PROTOTIPO.md`. **A1 ✅**: OTP agora é ENVIADO de verdade (template `otp_code` na fila de notificações; testado: notification SENT com código). **A2 ✅**: bug do estorno parcial corrigido (parcial debita só o valor, pedido PARTIALLY_REFUNDED, ingressos intactos; total posterior completa a reversão a líquido zero — testado E2E; 1 falha achada no reteste e corrigida: PARTIALLY_REFUNDED faltava na guarda do applyReversal). Regressão 8/8 verde. | Próximo: A3 (auth por senha do produtor) e Bloco B (App do Comprador). |
| 2026-07-24 | Arthur + Claude | **AUDITORIA código real vs arquitetura** (10 agentes, evidência por arquivo:linha) — resultado completo em `AUDITORIA-2026-07.md`. Núcleo transacional sólido (~80% da superfície MVP), MAS: OTP nunca é enviado de verdade (login quebra em produção), e-mail/WhatsApp são stubs, sem UI de cartão, sem consentimento LGPD, sem recuperação de ingresso, painel sem editar/despublicar/banner/link, BUG real de estorno parcial tratado como total, segurança/observabilidade fracas (sem MFA/Sentry, CORS aberto, restore nunca testado). | Top 10 do piloto listado na auditoria — atacar na ordem. |
| 2026-07-23 | Amanda + Claude | **Push notifications + pagamento por cartão no app público**: `PushToken` (model novo, escopo é o PEDIDO não o usuário — compra nunca exige conta) + `POST /v1/orders/:publicToken/push-token` (upsert por token). Canal `PUSH` novo em `Notification`, entregue via `ExpoPushSender` (`packages/notifications`) — DEFAULT de push é o Expo real (grátis, sem conta), não `devlog` como e-mail/WhatsApp; testado ao vivo contra a API real do Expo (token fake → erro `DeviceNotRegistered` genuíno, prova que fala com o servidor deles). `apps/worker/issue-tickets.ts` e o resend enfileiram PUSH junto com EMAIL/WHATSAPP quando há token registrado. App (`expo-notifications`+`expo-device`): pede permissão e registra o token assim que cria o pedido, best-effort (não trava a compra se recusar/não suportar). Cartão: `apps/mobile-public/src/payments/tokenizeCard.ts` tokeniza SEM passar o PAN pelo backend, chamando direto o endpoint público de tokenização do Pagar.me (REST, sem SDK) — sem `EXPO_PUBLIC_PAGARME_PUBLIC_KEY` (gateway real pendente de conta comercial), usa token mock reconhecido só pelo `MockGateway`. Tela nova de escolha Pix/cartão + formulário de cartão no `CheckoutScreen`; backend (`POST /v1/orders/:orderId/payments/card`) já existia, só faltava cliente. **Testado ao vivo** contra a API real: push token registrado com sucesso, cartão aprovado vira `PAID` na hora e cartão de teste `_fail` vira `FAILED` com motivo. Bundle Android/iOS revalidado via `expo export` (972/971 módulos, ambos limpos) e typecheck OK. | Push e cartão prontos e testados via API real; falta teste em aparelho físico (push em particular só se confirma de ponta a ponta num device de verdade) e a chave pública real do Pagar.me. Próximo: telas de transferência/reembolso no app, dispositivo real, split real com Pagar.me, Fase 10. |
| 2026-07-23 | Amanda + Claude | **Transferência de ingresso + pedido de reembolso (§13) e hardening (backup/restore + alerta, §15)**: `POST /v1/tickets/:id/transfer` (self-service, sem conta — prova posse via `orderPublicToken` no corpo; atualiza titular e reassina o QR com nonce novo, invalidando o QR antigo; audita em `AuditLog`). Novo model `RefundRequest` (migration `refund_requests`) + `POST /v1/orders/:publicToken/refund-requests` (cria PENDING, bloqueia duplicata, exige pedido PAID/FULFILLED) + admin `GET/POST /v1/admin/refund-requests` (listar, aprovar — reusa `AdminService.refundOrder`, mesmo gateway — e rejeitar com justificativa). 7 testes de integração novos (`tsx --test`), todos passando junto com os já existentes. Hardening: `infra/scripts/backup.sh` (pg_dump+gzip com retenção) e `restore.sh` (dropdb/createdb + restore, com confirmação) — **restore drill testado de verdade** contra o Postgres de dev (dump → drop/create → restore, contagem de linhas de `events`/`orders` idêntica antes/depois); `infra/scripts/healthcheck-alert.sh` (polling de `/health`, alerta só na mudança de estado, webhook estilo Slack/Discord) — **testado ao vivo** subindo a API, derrubando (porta trocada) e religando, confirmado que só alerta nas transições e fica em silêncio quando o estado não muda. `docs/projeto/DEPLOY.md` e `API-REFERENCE.md` atualizados com os crons sugeridos e as novas rotas. | Transferência/reembolso e hardening de backup/alerta prontos e testados. Falta: push notifications e pagamento por cartão no app público (Fase 12), teste em aparelho real dos 2 apps RN, split real com Pagar.me, Fase 10 (lojas). |
| 2026-07-23 | Amanda + Claude | **Fase 12 (app público do comprador)**: novo `apps/mobile-public` (Expo/RN), reaproveitando o fix de bundling pnpm+Metro do `mobile-checkin` (metro.config.js + index.js como entry point próprio) — bundlou limpo nas 2 plataformas de primeira (Android 834 módulos/2.35MB, iOS 835/2.34MB). Telas: descoberta de eventos (home), evento + reserva, checkout (Pix + QR + polling), carteira (ingressos + reenvio), "meus ingressos" opcional via login OTP (`expo-secure-store`) — compra nunca exige conta. Gap real encontrado construindo a home: não existia endpoint de listagem de eventos públicos, só busca por slug — criado `GET /v1/public/events` (`CatalogService.listPublicEvents` + `PublicCatalogController`), testado ao vivo sem colisão de rota com `:slug`. Fora do escopo (documentado no README do app): push notifications, transferência de ingresso e pedido de reembolso (rotas não existem no backend ainda), pagamento por cartão (só Pix), teste em aparelho real (sem emulador/celular neste ambiente). | Fase 12: código escrito e validado via `expo export`, não testado em aparelho real. Próximo: testar as 2 apps RN (check-in + público) em dispositivo de verdade; split real com Pagar.me; itens comerciais; Fase 10 (lojas) e resto do hardening da Fase 11. |
| 2026-07-23 | Amanda + Claude | **Fase 11 (rate limit)**: `RateLimitGuard` global (Redis `INCR`+`EXPIRE`, fallback 120/min/IP) com `@RateLimit` em `otp/request` (5/15min por destino), `otp/verify` (10/15min por IP) e `POST /v1/reservations` (20/min por IP) — item do §15 que não existia. Testado ao vivo: 429 na 6ª tentativa de OTP pro mesmo destino, destino diferente não afetado, 429 na 21ª reserva do mesmo IP. Ajustei o `load-test-reservations.ts` pra mandar `x-forwarded-for` diferente por tentativa (senão o próprio rate limit atrapalhava o teste de estoque) — ficou mais realista de quebra (simula compradores distintos). | Rate limit no ar em OTP e checkout. Próximo: resto do hardening (backup/restore, alertas) ou Fase 12 (app público). |
| 2026-07-23 | Amanda + Claude | **Fase 11 (teste de carga)**: `apps/api/scripts/load-test-reservations.ts` (`pnpm --filter @borafest/api load-test`) dispara N reservas HTTP concorrentes de verdade contra um lote recém-criado — o teste bloqueante da arquitetura §22, agora repetível a qualquer momento em vez de manual. Rodado em 2 escalas contra a API real: 100 tentativas/capacidade 5 (133 req/s) e 500 tentativas/capacidade 20 (139 req/s, escala de evento-piloto) — zero overselling e zero erro de rede nas duas. | Teste de carga do estoque pronto. Falta o resto do checklist de hardening (backup/restore, rate limit, alertas) antes de fechar a Fase 11 de vez. Próximo: Fase 12 (app público) ou completar o hardening. |
| 2026-07-23 | Amanda + Claude | **Testes automatizados de regressão** (`apps/api/src/__tests__`, Node test runner via `tsx --test`): concorrência de estoque (10 tentativas vs. capacidade 3 → exatamente 3), fluxo pedido→pagamento→ledger com webhook duplicado (no-op, sem duplicar lançamento) e corrida de check-in (8 aparelhos, 1 `VALID`). 2 bugs achados NOS TESTES (não no app): conexão Redis/BullMQ pendurada travando o test runner (resolvido com `closeRedisConnection()` novo em `packages/queues`) e um fixture de teste gerando código de ingresso em minúsculo que nunca batia com a busca `toUpperCase()` do `CheckinsService` (corrigido usando o gerador de código de verdade). `pnpm --filter @borafest/api test` roda os 3, todos passando, dados de teste limpos automaticamente. | Primeira leva de testes de regressão pronta. Próximo: Fase 11 (evento-piloto/hardening) ou Fase 12 (app público) — as frentes que dão pra avançar sem device físico nem decisão comercial. |
| 2026-07-23 | Arthur + Claude | **Pré-lançamento (construção sem dependências)**: verificação Ed25519 real no app de check-in (@noble/curves, compatibilidade cruzada com o servidor provada e no CI); infra de produção completa (Dockerfiles api/worker/web standalone, compose com migrate one-shot + Caddy HTTPS, .env.production.example, DEPLOY.md); CI GitHub Actions; rascunho do PLANO-DE-TESTES.md com o §22 mapeado por status e donos. | Falta revisar o plano de testes junto, testar app no celular, subir homolog num VPS e conta Pagar.me p/ split real. |
| 2026-07-23 | Arthur + Claude | **Validação em navegador real dos 3 frontends**: compra completa clicada no checkout (Pix mock → carteira avançando sozinha), painel do produtor via OTP (dashboard, participantes, portaria, financeiro com a taxa 4,99% ao vivo) e backoffice ADMIN (pedidos, filas, auditoria). Bug real corrigido nos 3 `lib/api.ts`: Content-Type em POST sem corpo causava 400 do Fastify em toda ação sem payload (reenvio/estorno/bloqueio/marcar-pago). | Frontends web aprovados. Falta: app RN em aparelho físico (Expo Go) e split real Pagar.me. |
| 2026-07-23 | Amanda + Claude | **Validação extra do app de check-in** sem aparelho físico: `expo-doctor` (16/17 ok) e, principalmente, `expo export --platform android/ios` rodando o bundler Metro de verdade — achou 3 erros reais em cascata por falta de `metro.config.js` configurado pra pnpm (resolução de symlink, `@babel/runtime` não hoisted, e o próprio `AppEntry.js` do pacote `expo` fazendo um import relativo que quebra sob symlink). Corrigido com `metro.config.js` + `@babel/runtime` como dependência direta + `index.js` próprio como entry point (mais robusto que depender do `AppEntry.js` do pacote). Bundle final: Android 583 módulos/1.62MB, iOS 584/1.61MB, ambos sem erro — prova bem mais forte que typecheck de que o app resolve de ponta a ponta. | Bundle valida limpo nas duas plataformas. Ainda falta abrir de verdade num aparelho/Expo Go pra validar UI, câmera e fluxo offline na prática. |
| 2026-07-23 | Amanda + Claude | **Backoffice web** (`apps/admin`, Next.js/TS/Tailwind, mesmo padrão de OTP+localStorage do painel, mas o `AuthGuard` também barra quem não tem `platformRole`): organizações (taxa, bloqueio, repasse), eventos (bloqueio), pedidos (busca/reenvio/estorno), payouts (marcar pago), webhooks, filas (job counts das 5 filas + outbox) e auditoria. Todos os contratos bateram exatamente com as interfaces TS do frontend sem precisar de ajuste no backend desta vez. `next build`/`tsc` limpos, validado via curl com o mesmo token/contratos do frontend. **Não aberto num navegador de verdade** (mesma ressalva de sempre). Com isso as 3 frentes de frontend web que só dependiam da API existente (checkout, painel do produtor, backoffice) estão prontas. | Backoffice web pronto. Próximo: alguém abrir os 3 frontends num navegador de verdade, testar o app RN em aparelho, ou avançar pro split real com Pagar.me. |
| 2026-07-23 | Amanda + Claude | **Painel do produtor** (`apps/producer`, Next.js/TS/Tailwind, login por OTP com token em localStorage): organizações, eventos (criar/publicar), catálogo (tipo+lote com ativação), dashboard, participantes+export CSV (via fetch+blob por causa do header Authorization), financeiro (saldo/ledger) e portaria (portões, PIN de validador, dispositivos). Achadas e corrigidas 2 lacunas reais no backend testando de verdade: faltava `GET /v1/organizations` (listar orgs do usuário) e o dashboard não expunha `ticketTypeId` por lote (impossível criar lote sem digitar UUID à mão). `next build`/`tsc` limpos, fluxo validado via curl com os mesmos contratos do frontend. **Não aberto num navegador de verdade** (mesma ressalva do checkout). | Painel do produtor pronto. Próximo: backoffice web (`apps/admin`), depois testar tudo (checkout+painel+app RN) numa sessão com navegador/aparelho de verdade. |
| 2026-07-23 | Amanda + Claude | **Checkout web** (`apps/checkout`, Next.js/TS/Tailwind): página do evento, checkout com Pix (QR via `react-qr-code`) e carteira com os ingressos, tudo consumindo a API que já existia. Achado um bug real testando contra a API de verdade (não só typecheck): `GET /v1/orders/:publicToken/tickets` devolve um objeto `{event, tickets}`, não um array — o cliente HTTP assumia array errado, corrigido antes de commitar. `next build`/`tsc` limpos; fluxo validado via curl simulando as chamadas do frontend (reserva → pedido → Pix mock → webhook → `FULFILLED`), mas **não aberto num navegador de verdade** (sem ferramenta de browser neste ambiente). | Checkout web pronto, falta alguém abrir no navegador uma vez. Próximo: painel do produtor/backoffice web (mesma ideia, consumir API existente) ou testar o app de check-in em aparelho. |
| 2026-07-23 | Amanda + Claude | **Fase 6 (app RN de check-in)** + **doc de referência da API**: `apps/mobile-checkin` (Expo/RN/TS) com login por PIN, manifesto em SQLite local, scanner de QR com fallback offline (fila + sync em lote), busca manual por código e contador local. Mapeamos os contratos exatos de validator/checkins antes de codar e achamos duas pegadinhas: `checkin-live`/`reverse` exigem sessão de usuário (não token de aparelho — o app não pode chamá-las), e `syncCheckinsSchema` só aceita `ticketId` (não `qrToken`), então o parser local do QR (sem verificar assinatura Ed25519 — isso ficou documentado como limitação assumida) é obrigatório para o caminho offline. `pnpm typecheck` limpo em tudo, mas **não testado em aparelho real** (sem emulador/celular neste ambiente). Criado também `docs/projeto/API-REFERENCE.md` com todas as rotas da API por módulo — lacuna que não existia antes. | Fase 6 com código pronto, falta testar em Expo Go antes de qualquer publicação em loja (Fase 10). |
| 2026-07-23 | Amanda + Claude | **Fase 9 (núcleo)**: ledger append-only (`ledger_accounts`/`ledger_entries`) e `payouts`, cálculo de comissão configurável por organização (`computePlatformFeeCents`), tudo pendurado direto no `applyGatewayStatus` (PAID credita venda+comissão e confirma estoque; estorno/chargeback reverte o ledger a zero E devolve o estoque vendido — fechando a lacuna aberta desde a Fase 4). API de saldo/ledger para o produtor e backoffice de repasse (bloqueado sem KYC aprovado, confirmação manual da transferência até o split real do Pagar.me). Testado de ponta a ponta: venda → saldo líquido correto → payout bloqueado sem KYC → aprovado → payout pago → saldo zera → estorno pós-payout devolve estoque e deixa saldo negativo (repasse futuro descontado), disponível-para-repasse travado em zero. | Fase 9 (núcleo) concluída. Split real com Pagar.me (recebedores/KYC) fica para quando o comercial fechar a conta PSP. |
| 2026-07-23 | Amanda + Claude | **Fase 8**: dashboard do produtor (receita, pedidos, participantes, export CSV) e backoffice mínimo (organizações, taxa configurável por org, eventos, busca de pedidos, reenvio, estorno controlado via gateway, webhooks, saúde das filas), com `PlatformRole` (SUPPORT/ADMIN) novo no schema e auditoria em toda ação sensível. Testado de ponta a ponta com um pedido real pago via mock gateway até `FULFILLED` e depois estornado pelo backoffice. | Fase 8 concluída. Próximo: Fase 9 (ledger, taxas, estornos com devolução de estoque e repasses). |
| 2026-07-23 | Arthur + Claude | **Fases 6/7 (backend do check-in)**: portões e PIN pelo produtor, sessão do validador por PIN + registro/refresh/bloqueio de dispositivo, manifesto completo/delta com chave pública Ed25519, check-in atômico "primeiro vence" com verificação criptográfica do QR, sync offline idempotente por lote com trilha de conflito, reversão auditada e painel ao vivo. 8 cenários E2E passando. | Backend do check-in pronto. Próximo: Fase 8 (dashboard produtor + backoffice mínimo). |
| 2026-07-23 | Arthur + Claude | **Fase 5 (backend)**: package notifications (e-mail/WhatsApp por adapter + templates pt-BR), fila persistente `notifications` com retry, entrega disparada na mesma transação do FULFILLED, link profundo da carteira, endpoint de reenvio com limite. Testado de ponta a ponta (SENT nos 2 canais, link ok, limite ok). | Backend da F5 pronto. Próximo: backend do check-in (Fases 6/7 — sessões de validador, manifesto, checkins/sync). |
| 2026-07-23 | Arthur | **Decisões**: taxa BoraFest confirmada (Pix 4,99% piso R$2,49 / cartão 6,99%, parcelamento no comprador) e **Pagar.me confirmado como gateway primário** (fácil de trocar via adapter/env). MP descartado (sem custódia própria) e Celcoin (não é mais barato em ticket baixo + escrow manual). | — |
| 2026-07-23 | Arthur + Claude | **Fase 4 (fechamento)**: `PagarmeGateway` real com fatos verificados na doc oficial v5 (webhook v5 sem HMAC → Basic; header `Idempotency-key`; customer completo p/ Pix) + 13 testes unitários. | Fase 4 concluída. |
| 2026-07-23 | Arthur + Claude | **Fase 4 (núcleo)**: pagamentos Pix/cartão atrás da interface `PaymentGateway` (mock por ora), webhooks idempotentes com payload bruto e assinatura, outbox → emissão exatamente-uma-vez com QR Ed25519, estorno automático de pagamento órfão, expiração de pedidos, reconciliação. Testes §22 executados (concorrência, duplicado, atrasado, adulteração) — 1 bug real achado e corrigido (PAID pós-expiração não estornava). Pesquisa de 13 gateways concluída e salva em `pesquisa-gateways-2026-07.md`. | Falta: Arthur confirmar Pagar.me+Asaas e taxa; escrever adapter real; depois Fase 5. |
| 2026-07-23 | Arthur + Claude | Criada estrutura de docs (`docs/projeto` com memória/registro, `docs/arquitetura`), scripts de conveniência na raiz, README corrigido. Pesquisa de gateways disparada. | Aguardando definição do gateway para iniciar o código da Fase 4. |
| 2026-07-23 | Amanda + Claude | Fase 3: reservas com TTL, checkout mínimo e worker de expiração (`277e684`). | Fase 3 concluída. |
| 2026-07-23 | Amanda + Claude | Fase 2: eventos, catálogo e estoque atômico (`05ff2f3`). | Fase 2 concluída. |
| 2026-07-23 | Amanda + Claude | Fase 1: fundação do monorepo (auth, organizações/RBAC, banco) + fix de build/portas (`1f46fa0`, `7ea634d`). | Fase 1 concluída. |
