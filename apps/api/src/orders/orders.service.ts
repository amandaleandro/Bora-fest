import { createSessionToken, roleHasPermission } from "@borafest/auth";
import { addBusinessDays } from "@borafest/payments";
import { executarReembolso } from "../common/refund-order";
import { rotuloDoEmailGratis } from "../common/origem-gratis";
import { acharContaPorEmail } from "../common/conta-por-email";
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import {
  confirmSaleInventory,
  releaseInventory,
  reserveInventory,
  returnSaleInventory,
  InsufficientStockError,
  ehEmailAnonimo,
  prisma,
  Prisma,
} from "@borafest/database";
import { createReservationExpirationQueue } from "@borafest/queues";
import { applyGatewayStatus, computePlatformFeeCents, getGateway, getGatewayForMethod } from "@borafest/payments";
import { PERMISSIONS } from "@borafest/auth";
import type { CreateOrderInput, PdvOrderInput, RefundOrderInput } from "@borafest/contracts";
import { ehCpfValido, emailSinteticoPdv, PROTECTION_FEE_CENTS, sugerirCorrecaoEmail } from "@borafest/contracts";
import { CouponsService } from "../coupons/coupons.service";
import { OrgAccessService } from "../common/org-access.service";
import { IdempotencyService } from "../common/idempotency.service";
import { semEmailReal } from "@borafest/contracts";
import { loteNaJanela, motivoForaDaJanela } from "../common/janela-do-lote";
import { abaixoDoMinimoOnline, emReais, minimoDaCobrancaCents } from "../common/minimo-cobranca";
import { convitesParaOPedido, marcarConvitesComoUsados } from "../convites-email/convite-regras";
import { pagouValorDiferente } from "../payments/valor-diferente";

/**
 * Janela para pagar depois de criar o pedido. O estoque permanece em
 * `reserved_count` até o pagamento aprovar (aí vira `sold_count`) ou a janela
 * expirar (aí é liberado pelo worker de expiração de pedidos).
 */
// 30 min (decisão do Arthur 2026-08-30): mais gente termina o Pix sem precisar
// de lembrete; o QR herda esta janela (payments.service deriva de expiresAt).
const ORDER_PAYMENT_WINDOW_MINUTES = 30;

/** CPF válido (11 dígitos + dígitos verificadores) — pré-requisito do Pix no balcão. */


/**
 * A PORTA SÓ VENDE NO DIA (decisão do Arthur, 2026-09-11): o PDV existe para quem
 * entra AGORA — o ingresso é queimado no ato da venda. Fora da janela do evento
 * isso destruiria o ingresso de quem comprou antecipado, e em evento CANCELED /
 * DRAFT / SALES_CLOSED / COMPLETED não existe entrada nenhuma. Até aqui a tela só
 * pintava um aviso e o servidor não checava nada (o online exige PUBLISHED em
 * reservations.service.ts:21; a porta, não). Aviso não é controle — esta é a
 * segunda linha de defesa, a que vale.
 */
function assertPortaAberta(event: { status: string; startsAt: Date; endsAt: Date | null }) {
  if (event.status !== "PUBLISHED") {
    throw new BadRequestException("Este evento não está com vendas abertas — a porta não vende.");
  }
  const agora = Date.now();
  const ini = event.startsAt.getTime() - 12 * 3600_000;
  const fim = (event.endsAt ?? event.startsAt).getTime() + 6 * 3600_000;
  if (agora < ini || agora > fim) {
    throw new BadRequestException("Hoje não tem porta: o PDV só vende no dia do evento.");
  }
}

/** rótulo do pedido sem nome — rastreável no recibo e no fechamento */
function rotuloDaPorta(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `Porta · ${hh}:${mm}`;
}

/**
 * Quantos ingressos do lote este CPF já tem em pedidos vivos. Pendente conta
 * também, pra ninguém abrir dois checkouts em paralelo. Recebe o cliente de
 * fora (checagem rápida) ou o `tx` (checagem que vale, depois da trava).
 */
async function ingressosDoCpfNoLote(
  db: Pick<typeof prisma, "orderItem">,
  ticketLotId: string,
  cpf: string,
): Promise<number> {
  const jaTem = await db.orderItem.aggregate({
    _sum: { quantity: true },
    where: {
      ticketLotId,
      order: {
        contactCpf: cpf,
        status: { in: ["CREATED", "PAYMENT_PENDING", "PAID", "FULFILLED", "PARTIALLY_REFUNDED"] },
      },
    },
  });
  return jaTem._sum.quantity ?? 0;
}

function mensagemDoLimitePorCpf(limite: number): string {
  return limite === 1
    ? "Este CPF já garantiu o ingresso deste lote"
    : `Este CPF já chegou ao limite de ${limite} ingressos deste lote`;
}

@Injectable()
export class OrdersService {
  private readonly expirationQueue = createReservationExpirationQueue();

  constructor(
    private readonly coupons: CouponsService,
    private readonly orgAccess: OrgAccessService,
    // DEFAULT de propósito (2026-09-13): 26 labs/testes constroem este serviço à
    // mão, sem DI. O Nest injeta o seu; fora dele entra a classe real (sem deps)
    // — a idempotência fica LIGADA em todo lugar, nunca silenciosamente ausente.
    private readonly idempotency: IdempotencyService = new IdempotencyService(),
  ) {}

  /**
   * `origem`: IP e navegador de quem clicou em "aceito os termos" (LGPD,
   * 2026-10-12) — o controller passa; testes e labs podem omitir.
   */
  async createFromReservation(
    userId: string | undefined,
    input: CreateOrderInput,
    origem: { ip?: string; userAgent?: string } = {},
  ) {
    // e-mail de conta apagada ou sintético (porta, lista) não tem caixa: o
    // ingresso nunca chegaria e o pedido se misturaria aos da porta (2026-10-13)
    if (input.contactEmail && (ehEmailAnonimo(input.contactEmail) || semEmailReal(input.contactEmail))) {
      throw new BadRequestException("Use um e-mail válido");
    }

    const reservation = await prisma.reservation.findUnique({
      where: { id: input.reservationId },
      include: { items: true },
    });

    if (!reservation) throw new NotFoundException("Reserva não encontrada");
    // dono da reserva (auditoria 2026-08-30): se a reserva foi criada por um
    // usuario logado, so ele a converte. Reserva anonima (userId null) segue
    // sendo do portador do reservationId — checkout de convidado.
    if (reservation.userId && userId && reservation.userId !== userId) {
      throw new ForbiddenException("Esta reserva pertence a outra conta");
    }
    if (reservation.status !== "ACTIVE") {
      throw new BadRequestException("Reserva não está mais ativa");
    }
    if (reservation.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestException("Reserva expirada");
    }

    // quem paga a taxa (handoff v2 §3): BUYER soma a taxa ao comprador;
    // PRODUCER absorve — o comprador paga só o preço e o repasse é descontado.
    const lots = await prisma.ticketLot.findMany({
      where: { id: { in: reservation.items.map((i) => i.ticketLotId) } },
      select: { id: true, feeMode: true, nominal: true, requiresCpf: true, limitPerCpf: true },
    });
    const lotById = new Map(lots.map((l) => [l.id, l]));

    const itemsTotalCents = reservation.items.reduce((sum, item) => {
      const producerAbsorbs = lotById.get(item.ticketLotId)?.feeMode === "PRODUCER";
      const unit = item.priceCents + (producerAbsorbs ? 0 : item.feeCents);
      return sum + unit * item.quantity;
    }, 0);

    // ingressos nominais exigem um participante por unidade
    const nominalItems = reservation.items.filter((i) => lotById.get(i.ticketLotId)?.nominal);
    if (nominalItems.length > 0) {
      for (const item of nominalItems) {
        const provided = (input.attendees ?? []).filter((a) => a.ticketLotId === item.ticketLotId);
        if (provided.length < item.quantity) {
          throw new BadRequestException(
            "Informe o nome de cada participante dos ingressos nominais",
          );
        }
        if (lotById.get(item.ticketLotId)?.requiresCpf && provided.some((a) => !a.cpf)) {
          throw new BadRequestException("CPF obrigatório para os ingressos deste setor");
        }
      }
    }

    const coupon = input.couponCode
      ? await this.coupons.findUsable(reservation.eventId, input.couponCode)
      : null;
    const discountCents = coupon ? CouponsService.discountFor(coupon, itemsTotalCents) : 0;
    const ticketTotalCents = itemsTotalCents - discountCents;

    // itens adicionais (upsell) — não entram na base de comissão do parceiro, só na venda
    const addOnSelections = input.addOns ?? [];
    let addOns: { id: string; priceCents: number }[] = [];
    if (addOnSelections.length > 0) {
      addOns = await prisma.eventAddOn.findMany({
        where: { id: { in: addOnSelections.map((a) => a.addOnId) }, eventId: reservation.eventId, active: true },
        select: { id: true, priceCents: true },
      });
      if (addOns.length !== new Set(addOnSelections.map((a) => a.addOnId)).size) {
        throw new BadRequestException("Item adicional inválido para este evento");
      }
    }
    const addOnById = new Map(addOns.map((a) => [a.id, a]));
    const addOnsTotalCents = addOnSelections.reduce(
      (sum, sel) => sum + (addOnById.get(sel.addOnId)?.priceCents ?? 0) * sel.quantity,
      0,
    );

    // proteção de reembolso (upsell): prêmio fixo somado ao que o comprador paga.
    // Ingresso de R$ 0 não tem o que reembolsar, e o prêmio sozinho virava uma
    // cobrança abaixo do mínimo do gateway — o pedido travava no "pagar".
    const protectionFeeCents = input.purchaseProtection && ticketTotalCents > 0 ? PROTECTION_FEE_CENTS : 0;
    const totalCents = ticketTotalCents + addOnsTotalCents + protectionFeeCents;
    // SEM CUSTO (lote de R$ 0 ou cupom de 100%): nada a cobrar. O pedido nasce
    // pago e segue a mesma emissão da cortesia; antes ia para PAYMENT_PENDING e
    // o comprador batia em "pagamento mínimo de R$ 5,00" sem saída.
    const semCusto = totalCents === 0;
    // MÍNIMO DO PAGAMENTO ONLINE (2026-10-11): entre R$ 0,01 e o mínimo o
    // pedido nascia PAYMENT_PENDING e só batia na trava no "Gerar Pix", sem
    // saída — estoque e cupom presos 30 min, CPF travado no limite e e-mail de
    // "seu Pix expira" de um Pix que nunca existiu. Recusa aqui, antes de gravar
    // qualquer coisa (conta, cupom, pedido). Meia e cupom são o caso comum.
    if (abaixoDoMinimoOnline(totalCents)) {
      throw new BadRequestException(
        ticketTotalCents === 0
          ? // ingresso grátis + item pago barato: mais ingresso grátis não resolve
            `Itens adicionais pagos começam em ${emReais(minimoDaCobrancaCents())}. Tire o item ou adicione mais unidades dele.`
          : `O pagamento online começa em ${emReais(minimoDaCobrancaCents())}. Volte e aumente a quantidade de ingressos.`,
      );
    }

    // atribuição de PROMOTER/VENDEDOR (Promoter v3). Link de vendedor (?vd=)
    // implica o promoter dele; link de promoter (?pr=) atribui só o promoter.
    // A comissão (NONE/PERCENT/FIXED) vem do promoter e vai para a carteira
    // DELE — o vendedor nunca recebe pela plataforma, só contabiliza. Promoter
    // vence a atlética antiga (?p=): nunca comissão dupla.
    let promoterLinkId: string | undefined;
    let promoterSellerId: string | undefined;
    let promoterCommissionCents = 0;
    const eventOrg = await prisma.event.findUnique({
      where: { id: reservation.eventId },
      select: { organizationId: true },
    });
    let promoterLink:
      | { id: string; commissionType: string; commissionBps: number; commissionFixedCents: number }
      | null = null;
    if (input.sellerSlug && eventOrg) {
      const seller = await prisma.promoterSeller.findFirst({
        where: {
          slug: input.sellerSlug,
          status: "ACTIVE",
          promoterLink: {
            organizationId: eventOrg.organizationId,
            status: "ACTIVE",
            // escopo por evento: link de outro evento NÃO atribui aqui
            OR: [{ eventId: null }, { eventId: reservation.eventId }],
          },
        },
        select: {
          id: true,
          promoterLink: {
            select: { id: true, commissionType: true, commissionBps: true, commissionFixedCents: true },
          },
        },
      });
      if (seller) {
        promoterSellerId = seller.id;
        promoterLink = seller.promoterLink;
      }
    }
    if (!promoterLink && input.promoterSlug && eventOrg) {
      promoterLink = await prisma.promoterLink.findFirst({
        where: {
          organizationId: eventOrg.organizationId,
          slug: input.promoterSlug,
          status: "ACTIVE",
          // escopo por evento: ?pr= de outro evento é ignorado (sem comissão)
          OR: [{ eventId: null }, { eventId: reservation.eventId }],
        },
        select: { id: true, commissionType: true, commissionBps: true, commissionFixedCents: true },
      });
    }
    // CÓDIGO PESSOAL (2026-09-08): salvaguarda quando o cookie some — trocou de
    // aparelho, abriu no navegador do Instagram, limpou o histórico. O comprador
    // digita "BIA10" no checkout e a comissão vai pro dono do mesmo jeito.
    // Vem DEPOIS do slug: o link (last-click) continua tendo prioridade.
    if (!promoterLink && input.promoterCode && eventOrg) {
      promoterLink = await prisma.promoterLink.findFirst({
        where: {
          organizationId: eventOrg.organizationId,
          code: input.promoterCode.trim().toUpperCase(),
          status: "ACTIVE",
          OR: [{ eventId: null }, { eventId: reservation.eventId }],
        },
        select: { id: true, commissionType: true, commissionBps: true, commissionFixedCents: true },
      });
    }
    if (promoterLink) {
      promoterLinkId = promoterLink.id;
      const totalTickets = reservation.items.reduce((sum, it) => sum + it.quantity, 0);
      if (promoterLink.commissionType === "PERCENT") {
        promoterCommissionCents = Math.floor((ticketTotalCents * promoterLink.commissionBps) / 10_000);
      } else if (promoterLink.commissionType === "FIXED") {
        promoterCommissionCents = promoterLink.commissionFixedCents * totalTickets;
      }
      // teto: comissão NUNCA passa do que a casa recebeu pelos ingressos
      // (cupom agressivo + comissão fixa deixavam a casa no negativo —
      // revisão adversarial 2026-08-11)
      promoterCommissionCents = Math.max(0, Math.min(promoterCommissionCents, ticketTotalCents));
    }

    // atribuição por link público (?p=slug no hotsite) — comissão calculada igual ao PDV, só sobre ingressos
    let salesPartnerId: string | undefined;
    let partnerCommissionCents = 0;
    if (!promoterLinkId && input.partnerSlug) {
      const event = await prisma.event.findUnique({ where: { id: reservation.eventId }, select: { organizationId: true } });
      const partner = event
        ? await prisma.salesPartner.findFirst({
            where: { organizationId: event.organizationId, slug: input.partnerSlug, active: true },
            select: { id: true, commissionBps: true },
          })
        : null;
      if (partner) {
        salesPartnerId = partner.id;
        partnerCommissionCents = Math.floor((ticketTotalCents * partner.commissionBps) / 10_000);
      }
    }

    // Conta no checkout (decisão 2026-08-10): convidado foi extinto. Sem
    // sessão, a conta nasce INVISÍVEL dos próprios dados da compra (e-mail
    // existente = pedido anexa à conta). CPF/telefone só entram se ainda
    // livres (são únicos); e-mail verificado é o portão do 1º ingresso.
    // CPF inválido só era barrado no PDV; no site chegava até o gateway Pix
    // (Asaas recusa) depois do aceite LGPD — falha cedo, com mensagem (bateria 2026-09-24)
    if (input.contactCpf && !ehCpfValido(input.contactCpf)) {
      throw new BadRequestException("CPF inválido — confira os dígitos");
    }
    // LIMITE POR CPF (2026-10-10): soma o que este CPF já tem do lote em pedidos
    // vivos. Pendente conta também, pra ninguém abrir dois checkouts em paralelo.
    const cpfDoPedido = input.contactCpf?.replace(/\D/g, "") || undefined;
    // LGPD (revisão pré-deploy 2026-10-11): o CPF só fica no pedido quando serve
    // pra trava — lote com limite por pessoa. Nos demais, não guarda.
    const cpfParaGuardar = reservation.items.some((i) => lotById.get(i.ticketLotId)?.limitPerCpf)
      ? cpfDoPedido
      : undefined;
    const qtdPorLote = new Map<string, number>();
    for (const item of reservation.items) {
      qtdPorLote.set(item.ticketLotId, (qtdPorLote.get(item.ticketLotId) ?? 0) + item.quantity);
    }
    // Esta soma é só a recusa RÁPIDA, antes de criar conta: roda fora da
    // transação e não segura corrida. A que vale é refeita dentro dela, com trava.
    for (const [ticketLotId, quantidade] of qtdPorLote) {
      const limite = lotById.get(ticketLotId)?.limitPerCpf;
      if (!limite) continue;
      if (!cpfDoPedido) {
        throw new BadRequestException("Informe seu CPF para garantir este ingresso");
      }
      if ((await ingressosDoCpfNoLote(prisma, ticketLotId, cpfDoPedido)) + quantidade > limite) {
        throw new BadRequestException(mensagemDoLimitePorCpf(limite));
      }
    }
    // lotes com limite, em ordem FIXA (por id): dois pedidos que travam os mesmos
    // lotes sempre pedem as travas na mesma sequência e nunca esperam um pelo
    // outro em cruz
    const lotesComLimite = [...qtdPorLote.keys()]
      .filter((ticketLotId) => lotById.get(ticketLotId)?.limitPerCpf)
      .sort();
    // CONVITE POR E-MAIL (2026-10-12): lote EMAIL só sai para o e-mail que
    // recebeu o convite (a reserva já exigiu o link). Recusa aqui, antes de
    // criar conta; o convite vira "usado" dentro da transação, lá embaixo.
    const convitesDoPedido = await convitesParaOPedido([...qtdPorLote.keys()], input.contactEmail, userId);
    let effectiveUserId = userId;
    let accountCreatedByOrder = false;
    if (!effectiveUserId && input.contactEmail) {
      const email = input.contactEmail.trim().toLowerCase();
      // sem diferenciar caixa (contas gêmeas, 2026-12-01): conta antiga com
      // maiúscula é a MESMA pessoa — criar outra aqui gerava a conta gêmea
      const existing = await acharContaPorEmail(email);
      if (existing) {
        // INCIDENTE 2026-08-10: anexar o pedido à conta de um e-mail informado
        // sem prova de posse dava acesso a pedidos alheios (e abria a correção
        // de e-mail como sequestro de conta). Sem sessão, o pedido nasce SEM
        // dono — o verifyOtp reivindica quando a pessoa provar o e-mail dela.
        effectiveUserId = undefined;
      } else {
        const cpf = input.contactCpf?.replace(/\D/g, "") || undefined;
        const phone = input.contactPhone?.replace(/\D/g, "") || undefined;
        const [cpfLivre, phoneLivre] = await Promise.all([
          cpf ? prisma.user.findUnique({ where: { cpf } }).then((u) => !u) : Promise.resolve(false),
          phone ? prisma.user.findUnique({ where: { phone } }).then((u) => !u) : Promise.resolve(false),
        ]);
        const criarConta = (comDocumentos: boolean) =>
          prisma.user.create({
            data: {
              email,
              name: input.contactName ?? undefined,
              ...(comDocumentos && cpf && cpfLivre ? { cpf } : {}),
              ...(comDocumentos && phone && phoneLivre ? { phone } : {}),
              termsAcceptedAt: new Date(),
            },
          });
        // CORRIDA (2026-10-11): dois checkouts ao mesmo tempo podem ver o mesmo
        // e-mail/CPF/celular "livre" e o 2º create estourava como erro 500. Se o
        // e-mail ganhou conta nesse meio-tempo, segue a regra de e-mail existente
        // (pedido sem dono); se foi CPF/celular, a conta nasce sem eles — como
        // quando já estavam em uso.
        let created: { id: string } | null = null;
        try {
          created = await criarConta(true);
        } catch (erro) {
          if (!(erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002")) throw erro;
          const jaTemConta = await acharContaPorEmail(email);
          created = jaTemConta ? null : await criarConta(false);
        }
        if (created) {
          effectiveUserId = created.id;
          accountCreatedByOrder = true;
        }
      }
    }
    // CPF na conta só quando a sessão é do próprio dono ou a conta nasceu
    // deste pedido — nunca escrevendo em conta de terceiro
    if (effectiveUserId && input.contactCpf) {
      const cpf = input.contactCpf.replace(/\D/g, "");
      const dono = await prisma.user.findUnique({ where: { cpf } });
      if (!dono) {
        await prisma.user.updateMany({
          where: { id: effectiveUserId, cpf: null },
          data: { cpf },
        });
      }
    }

    const expiresAt = new Date(Date.now() + ORDER_PAYMENT_WINDOW_MINUTES * 60 * 1000);

    const order = await prisma.$transaction(async (tx) => {
      // LIMITE POR CPF À PROVA DE CORRIDA (2026-10-11): a soma lá de cima roda
      // fora da transação — dois pedidos do mesmo CPF disparados juntos viam os
      // dois "0 ingressos" e passavam os dois. Aqui cada par lote+CPF pega uma
      // trava do Postgres (solta sozinha no fim da transação) e a soma é refeita
      // com tx: o segundo pedido espera o primeiro gravar, já o enxerga e é
      // recusado. Só espera quem usa o MESMO CPF no MESMO lote. $executeRaw, não
      // $queryRaw: a função devolve void e o $queryRaw não sabe ler esse tipo.
      if (cpfDoPedido) {
        for (const ticketLotId of lotesComLimite) {
          const limite = lotById.get(ticketLotId)!.limitPerCpf!;
          const chave = `${ticketLotId}:${cpfDoPedido}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${chave}::text, 0))`;
          const jaTem = await ingressosDoCpfNoLote(tx, ticketLotId, cpfDoPedido);
          if (jaTem + (qtdPorLote.get(ticketLotId) ?? 0) > limite) {
            throw new BadRequestException(mensagemDoLimitePorCpf(limite));
          }
        }
      }

      // guarda de corrida contra o worker de expiração: só converte se ainda ACTIVE
      const converted = await tx.reservation.updateMany({
        where: { id: reservation.id, status: "ACTIVE" },
        data: { status: "CONVERTED" },
      });
      if (converted.count === 0) {
        throw new BadRequestException("Reserva não está mais ativa");
      }

      // o estoque já está seguro em reserved_count; a venda (sold_count) só se
      // confirma quando o pagamento aprovar — nunca na criação do pedido
      const created = await tx.order.create({
        data: {
          eventId: reservation.eventId,
          reservationId: reservation.id,
          userId: effectiveUserId ?? reservation.userId,
          accountCreatedByOrder,
          contactEmail: input.contactEmail,
          contactName: input.contactName,
          contactPhone: input.contactPhone?.replace(/\D/g, ""),
          contactCpf: cpfParaGuardar,
          status: semCusto ? "PAID" : "PAYMENT_PENDING",
          paidAt: semCusto ? new Date() : undefined,
          totalCents,
          protectionPurchased: protectionFeeCents > 0,
          protectionFeeCents,
          discountCents,
          expiresAt: semCusto ? undefined : expiresAt,
          salesPartnerId,
          partnerCommissionCents,
          promoterLinkId,
          promoterSellerId,
          promoterCommissionCents,
          attributionSource: salesPartnerId ? "LINK" : undefined,
          items: {
            create: reservation.items.map((item) => ({
              ticketLotId: item.ticketLotId,
              quantity: item.quantity,
              priceCents: item.priceCents,
              feeCents: item.feeCents,
              halfPrice: item.halfPrice,
            })),
          },
        },
        include: { items: true },
      });

      // convite por e-mail: vira "usado" junto com o pedido. Dois pedidos com o
      // mesmo convite: só um troca; o outro é recusado e nada dele fica gravado
      await marcarConvitesComoUsados(tx, convitesDoPedido, created.id);

      if (addOnSelections.length > 0) {
        await tx.orderAddOnItem.createMany({
          data: addOnSelections.map((sel) => ({
            orderId: created.id,
            addOnId: sel.addOnId,
            quantity: sel.quantity,
            priceCents: addOnById.get(sel.addOnId)!.priceCents,
          })),
        });
      }

      if (input.attendees?.length) {
        await tx.orderAttendee.createMany({
          data: input.attendees.map((a) => ({
            orderId: created.id,
            ticketLotId: a.ticketLotId,
            name: a.name,
            cpf: a.cpf?.replace(/\D/g, ""),
          })),
        });
      }

      if (input.consent) {
        // LGPD: aceite versionado e provável em auditoria — com IP e navegador
        // de quem clicou (as colunas existiam e nunca eram gravadas)
        const ip = origem.ip ?? null;
        const userAgent = origem.userAgent ?? null;
        await tx.consent.createMany({
          data: [
            { orderId: created.id, userId: effectiveUserId ?? null, document: "terms", version: input.consent.version, ip, userAgent },
            { orderId: created.id, userId: effectiveUserId ?? null, document: "privacy", version: input.consent.version, ip, userAgent },
          ],
        });
      }

      if (coupon) {
        // resgate atômico: só conta se ainda houver saldo de usos
        const redeemed = await tx.coupon.updateMany({
          where: {
            id: coupon.id,
            active: true,
            OR: [
              { maxRedemptions: null },
              { redeemedCount: { lt: coupon.maxRedemptions ?? undefined } },
            ],
          },
          data: { redeemedCount: { increment: 1 } },
        });
        if (redeemed.count === 0) {
          throw new BadRequestException("Cupom esgotado");
        }
        await tx.couponRedemption.create({
          data: { couponId: coupon.id, orderId: created.id, amountCents: discountCents },
        });
      }

      if (semCusto) {
        // o mesmo que applyPaid faz quando o gateway confirma, menos o ledger:
        // R$ 0 não gera SALE_CREDIT nem PLATFORM_FEE, e a comissão é zero pelo teto
        for (const item of reservation.items) {
          await confirmSaleInventory(tx, item.ticketLotId, item.quantity);
        }
        await tx.outboxEvent.create({
          data: {
            aggregateType: "order",
            aggregateId: created.id,
            eventType: "order.paid",
            payload: { orderId: created.id, semCusto: true },
          },
        });
      }

      // InitiateCheckout para a Meta (2026-08-26): sai pelo outbox, junto da
      // transação, para o worker mandar server-side. É o evento que alimenta
      // remarketing de carrinho abandonado — aqui já temos e-mail e telefone,
      // então a correspondência fica alta.
      await tx.outboxEvent.create({
        data: {
          aggregateType: "order",
          aggregateId: created.id,
          eventType: "order.created",
          payload: { orderId: created.id },
        },
      });

      return created;
    });

    // a reserva virou pedido: o job de expiração da reserva não é mais necessário
    await this.expirationQueue.remove(reservation.id);

    return order;
  }

  async findByPublicToken(publicToken: string) {
    const order = await prisma.order.findUnique({
      where: { publicToken },
      include: {
        items: true,
        payments: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            method: true,
            status: true,
            amountCents: true,
            pixQrCodeText: true,
            installments: true,
            failReason: true,
            expiresAt: true,
            paidAt: true,
            // só para o sinal valorDiferente abaixo — NUNCA sai na resposta
            // (pode ter dado do pagador); é tirado de cada pagamento no return
            metadata: true,
          },
        },
        tickets: { select: { id: true, code: true, status: true } },
        user: { select: { emailVerifiedAt: true } },
        event: { select: { startsAt: true } },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    // portão do 1º ingresso: sem verificar, o /status não entrega nem os ids
    // dos ingressos (eram a porta de entrada para o PNG do QR)
    const locked = Boolean(order.user && !order.user.emailVerifiedAt);
    // PAGOU VALOR DIFERENTE DO COBRADO (2026-10-12): o mesmo sim/não do sync do
    // pagamento (payments/valor-diferente.ts), agora também no /status que a
    // página do pedido consulta a cada 3 s — a troca de "Aguardando pagamento"
    // por "Pagamento não confirmado" aparece na hora, sem esperar a conferência
    // de ~30 s. Lido do banco na mesma consulta: se a consulta falha, a rota
    // inteira falha (nunca um "não" inventado).
    const valorDiferente = pagouValorDiferente(order);
    const payments = order.payments.map(({ metadata: _metadata, ...pagamento }) => pagamento);
    // proteção de reembolso: pode pedir enquanto pago e ANTES do evento começar
    const podePedirProtegido =
      order.protectionPurchased &&
      order.status !== "REFUNDED" &&
      ["PAID", "FULFILLED", "PARTIALLY_REFUNDED"].includes(order.status) &&
      order.event.startsAt.getTime() > Date.now();
    // contactCpf nunca sai (revisão pré-deploy 2026-10-11): este link anda por
    // e-mail, WhatsApp e pixel — quem tem o link não pode ler o CPF de ninguém
    const { user: _user, event: _event, contactCpf: _cpf, ...rest } = order;
    return {
      ...rest,
      payments,
      valorDiferente,
      tickets: locked ? [] : order.tickets,
      requiresVerification: locked,
      protection: {
        purchased: order.protectionPurchased,
        feeCents: order.protectionFeeCents,
        canRefund: podePedirProtegido,
      },
    };
  }

  /** Detalhe de um pedido para o painel do produtor (tela Vendas). */
  async getOrderDetailForProducer(orderId: string, actorUserId: string): Promise<any> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        event: { select: { id: true, title: true, organizationId: true } },
        items: { include: { ticketLot: { include: { ticketType: true } } } },
        // só o que a tela de Vendas usa (auditoria 2026-08-29): o Payment cru
        // trazia CPF do pagador em metadata, pixQrCodeText e ids do gateway
        payments: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true, provider: true, method: true, status: true,
            amountCents: true, createdAt: true, paidAt: true,
          },
        },
        tickets: { select: { id: true, code: true, status: true, attendeeName: true, ticketLotId: true } },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    await this.orgAccess.assertPermission(order.event.organizationId, actorUserId, PERMISSIONS.FINANCE_VIEW);
    // sem CPF do comprador (mesma regra da auditoria 2026-08-29 sobre o pagador)
    // e sem o código do link de convidado: quem vê vendas (finance) não troca nem
    // distribui o link — isso exige EVENT_CREATE (revisão pré-deploy 2026-10-11)
    const { contactCpf: _cpf, items, ...semCpf } = order;
    return {
      ...semCpf,
      // o painel diz "a pessoa recebe um e-mail" só quando há caixa de verdade
      // (lista e porta usam endereço sintético) — a regra mora em contracts
      contactEmailReal: !semEmailReal(order.contactEmail),
      items: items.map(({ ticketLot: { inviteToken: _convite, ...lote }, ...item }) => ({ ...item, ticketLot: lote })),
    };
  }

  /**
   * PDV (venda presencial): sem checkout/reserva prévia — reserva e confirma o
   * estoque na mesma transação, cria o pedido já `PAID` e credita o ledger da
   * organização como uma venda normal. Reusa o outbox `order.paid` para que o
   * worker emita os ingressos exatamente como numa compra online (mesmo
   * caminho de cortesias, mas com valor real).
   */
  /**
   * Conta invisível na venda de BALCÃO (2026-08-31, pedido do Arthur): mesma
   * regra do checkout online — e-mail NOVO cria a conta na hora (o comprador
   * recebe o ingresso e já entra pelo celular após confirmar o e-mail);
   * e-mail JÁ EXISTENTE deixa o pedido SEM dono (anexar sem prova de posse
   * era o sequestro de conta do incidente 2026-08-10 — o verifyOtp reivindica
   * quando a pessoa provar o e-mail). Sem termsAcceptedAt: no balcão ninguém
   * clicou nos termos — consentimento não se fabrica.
   */
  private async contaInvisivelDoBalcao(
    db: Pick<typeof prisma, "user">,
    email: string | undefined,
    nome: string | undefined,
  ): Promise<string | undefined> {
    if (!email) return undefined;
    // sem diferenciar caixa (contas gêmeas, 2026-12-01)
    const existente = await acharContaPorEmail(email, db);
    if (existente) return undefined; // reivindicação via OTP, nunca anexo direto
    // SEM CPF (achado 2026-09-01, "grilagem"): o CPF digitado pelo promoter é
    // de terceiro e sem checagem — gravá-lo na conta permitiria interceptar
    // transferências por CPF. O documento fica no auditLog da venda.
    const created = await db.user.create({
      data: { email, name: nome ?? undefined },
    });
    return created.id;
  }

  /** Lotes vendáveis no balcão — inclui os pdvOnly que o site esconde. */
  async listPdvLots(eventId: string, actorUserId: string) {
    const event = await prisma.event.findUnique({ where: { id: eventId }, select: { organizationId: true } });
    if (!event) throw new NotFoundException("Evento não encontrado");
    await this.orgAccess.assertPermission(event.organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);

    // NADA DE CORTESIA NA PORTA (decisao do Arthur, pos-mortem Hello World
    // 2026-09-07): quem opera o portao podia cunhar entrada gratis a vontade
    // ate estourar a capacidade do lote — "liberacao de gente demais por
    // amizade". Lote gratuito nao aparece no balcao; convite se faz ANTES,
    // pela lista de convidados, com nome cadastrado.
    const todos = await prisma.ticketLot.findMany({
      where: { status: "ACTIVE", ticketType: { eventId } },
      orderBy: { createdAt: "asc" },
      include: { ticketType: { select: { id: true, name: true } } },
    });
    // O balcão só devolve o que dá para vender AGORA (2026-09-07): sem lote
    // gratuito (cortesia não se gera na porta) e sem lote esgotado. O filtro de
    // esgotado morava só na tela — regra no cliente é a mesma doença que fez o
    // Pix "deixar vender" o que o servidor recusava. A lista agora é confiável
    // por si só, e a tela não precisa saber a regra.
    const lots = todos.filter(
      (lot) =>
        lot.priceCents + lot.feeCents > 0 &&
        lot.capacity - lot.soldCount - lot.reservedCount > 0 &&
        // a porta respeita as datas do lote como o site (2026-10-12)
        loteNaJanela(lot),
    );
    return lots.map((lot) => ({
      ticketTypeId: lot.ticketType.id,
      ticketTypeName: lot.ticketType.name,
      lotId: lot.id,
      lotName: lot.name,
      priceCents: lot.priceCents,
      feeCents: lot.feeCents,
      halfPriceEnabled: lot.halfPriceEnabled,
      pdvOnly: lot.pdvOnly,
      available: Math.max(lot.capacity - lot.soldCount - lot.reservedCount, 0),
    }));
  }

  /**
   * Ingressos de um pedido do BALCÃO pro VENDEDOR (achado 2026-09-01): a rota
   * pública de tickets aplica o portão do 1º ingresso (conta não verificada →
   * lista vazia) — correto pro link do comprador, mas quebrava o check-in
   * automático da porta. Aqui quem pede é o vendedor autenticado
   * (SALES_PERFORM) do pedido que ele mesmo criou.
   */
  async getPdvOrderTickets(eventId: string, orderId: string, actorUserId: string) {
    const event = await prisma.event.findUnique({ where: { id: eventId }, select: { organizationId: true } });
    if (!event) throw new NotFoundException("Evento não encontrado");
    await this.orgAccess.assertPermission(event.organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);
    const order = await prisma.order.findFirst({
      where: { id: orderId, eventId },
      select: {
        status: true,
        tickets: {
          orderBy: { seq: "asc" },
          select: {
            id: true, code: true, qrToken: true, status: true, attendeeName: true,
            ticketLot: { select: { name: true, ticketType: { select: { name: true } } } },
          },
        },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado neste evento");
    return {
      orderStatus: order.status,
      tickets: order.tickets.map((t) => ({
        id: t.id, code: t.code, qrToken: t.qrToken, status: t.status,
        attendeeName: t.attendeeName, lotName: t.ticketLot.name, typeName: t.ticketLot.ticketType.name,
      })),
    };
  }

  /**
   * IDEMPOTENTE POR HEADER (2026-09-13): sem isto, um timeout depois do POST
   * seguido de "tentar de novo" criava uma SEGUNDA venda paga — com segundo
   * consumo de estoque, e o promoter sem permissão de estorno para desfazer.
   * Mesma chave + mesmo corpo devolvem a resposta gravada; falha libera a chave.
   */
  async createManualSale(eventId: string, actorUserId: string, input: PdvOrderInput, idempotencyKey?: string) {
    return this.idempotency.run(idempotencyKey, `pdv-cash:${eventId}:${actorUserId}`, input, () =>
      this.createManualSaleInner(eventId, actorUserId, input),
    );
  }

  private async createManualSaleInner(eventId: string, actorUserId: string, input: PdvOrderInput) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException("Evento não encontrado");
    assertPortaAberta(event);
    const nomeDoPedido = input.buyerName?.trim() || rotuloDaPorta();
    const membership = await this.orgAccess.assertPermission(event.organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);

    const partnerId = membership.role.key === "seller"
      ? membership.salesPartnerId ?? undefined
      : input.salesPartnerId ?? undefined;
    if (membership.role.key === "seller" && !partnerId) {
      throw new ForbiddenException("Vendedor sem atlética/parceiro vinculado");
    }
    if (partnerId) {
      const partner = await prisma.salesPartner.findFirst({ where: { id: partnerId, organizationId: event.organizationId, active: true } });
      if (!partner) throw new ForbiddenException("Parceiro de vendas inválido para esta organização");
    }

    const lot = await prisma.ticketLot.findFirst({
      where: { id: input.ticketLotId, ticketType: { eventId } },
    });
    if (!lot) throw new BadRequestException("Lote não pertence a este evento");
    // PDV não pode vender lote em rascunho/pausado/encerrado (auditoria
    // 2026-08-12): só ACTIVE. Sem isto, uma venda presencial furava a mesma
    // regra que o checkout online já respeita.
    if (lot.status !== "ACTIVE") {
      throw new BadRequestException("Este lote não está ativo para venda");
    }
    const foraDaJanelaDinheiro = motivoForaDaJanela(lot);
    if (foraDaJanelaDinheiro) throw new BadRequestException(foraDaJanelaDinheiro);
    // MEIA-ENTRADA NA PORTA (decisão do Arthur, 2026-09-15): mesmo portão de
    // qualquer ingresso — só existe se o lote permitir. Documento é conferido
    // pelo próprio operador, na hora, que é quem está vendo a pessoa.
    if (input.halfPrice && !lot.halfPriceEnabled) {
      throw new BadRequestException("Este lote não oferece meia-entrada");
    }
    const precoUnitario = input.halfPrice ? Math.round(lot.priceCents / 2) : lot.priceCents;

    // organização não é mais lida aqui: taxa zero no dinheiro (2026-09-14) não precisa dela
    const unitCents = precoUnitario + lot.feeCents;
    const totalCents = unitCents * input.quantity;
    // defesa no servidor: a UI nem lista lote gratuito, mas o endpoint tem que
    // recusar por conta propria — senao basta ter o token para liberar geral.
    if (totalCents === 0) {
      throw new BadRequestException(
        "Cortesia não sai na porta. Cadastre o convidado na lista de convidados antes do evento.",
      );
    }
    const partner = partnerId
      ? await prisma.salesPartner.findUnique({ where: { id: partnerId }, select: { commissionBps: true } })
      : null;
    const partnerCommissionCents = partner ? Math.floor((totalCents * partner.commissionBps) / 10_000) : 0;
    // TAXA ZERO NA VENDA EM DINHEIRO (decisão do Arthur, 2026-09-14). Reter do
    // repasse online do evento uma taxa sobre um valor que a plataforma nunca
    // viu — o vendedor digitou, ninguém confere — vira disputa com o produtor.
    // Mesmo caminho do Eventbrite ("free for offline transactions"). Pix da
    // porta continua pagando a taxa normal: aquele dinheiro passa pelo gateway
    // e a plataforma vê o valor de verdade.
    const feeCents = 0;
    // e-mail normalizado UMA vez (achado 2026-09-01): o contactEmail cru com
    // caixa diferente nunca casava com a reivindicação do OTP — pedido pago
    // ficava sem dono pra sempre
    const emailNormalizado = input.buyerEmail?.trim().toLowerCase() || undefined;
    const buyerEmail = emailNormalizado ?? emailSinteticoPdv();

    const order = await prisma
      .$transaction(async (tx) => {
        // conta invisível DENTRO da transação (achado 2026-09-01): venda que
        // falha (estoque) não pode deixar conta órfã de terceiro pra trás
        const donoId = await this.contaInvisivelDoBalcao(tx, emailNormalizado, nomeDoPedido);
        await reserveInventory(tx, lot.id, input.quantity);
        await confirmSaleInventory(tx, lot.id, input.quantity);

        const reservation = await tx.reservation.create({
          data: {
            eventId,
            status: "CONVERTED",
            expiresAt: new Date(),
            items: {
              create: [{
                ticketLotId: lot.id, quantity: input.quantity,
                priceCents: precoUnitario, feeCents: lot.feeCents, halfPrice: input.halfPrice ?? false,
              }],
            },
          },
        });

        const created = await tx.order.create({
          data: {
            eventId,
            reservationId: reservation.id,
            salesPartnerId: partnerId,
            soldByUserId: actorUserId,
            partnerCommissionCents,
            contactEmail: buyerEmail,
            contactName: nomeDoPedido,
            userId: donoId,
            // conta nasceu DESTE pedido (achado 2026-09-01): sem a flag, o
            // corrigir-e-mail do balcão recusava sempre — e um typo de e-mail
            // fazia o ingresso pago cair na conta de um estranho pra sempre
            accountCreatedByOrder: donoId !== undefined,
            status: "PAID",
            paidAt: new Date(),
            totalCents,
            items: {
              create: [{
                ticketLotId: lot.id, quantity: input.quantity,
                priceCents: precoUnitario, feeCents: lot.feeCents, halfPrice: input.halfPrice ?? false,
              }],
            },
          },
        });

        const ledgerAccount = await tx.ledgerAccount.upsert({
          where: { organizationId: event.organizationId },
          update: {},
          create: { organizationId: event.organizationId },
        });

        // SEM SALE_CREDIT NA VENDA EM DINHEIRO (2026-09-08): o dinheiro vai
        // direto para o caixa de quem vendeu, não para a plataforma. SEM
        // PLATFORM_FEE também, desde 2026-09-14: taxa zero no dinheiro — nada
        // fica a lançar aqui. `ledgerAccount` continua criada (upsert acima)
        // porque a venda de porta em Pix, no mesmo evento, ainda usa a conta.

        await tx.outboxEvent.create({
          data: {
            aggregateType: "order",
            aggregateId: created.id,
            eventType: "order.paid",
            payload: { orderId: created.id, pdv: true },
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            organizationId: event.organizationId,
            action: "order.pdv_sale",
            entityType: "order",
            entityId: created.id,
            metadata: {
              ticketLotId: lot.id,
              quantity: input.quantity,
              buyerName: input.buyerName,
              buyerDocument: input.buyerDocument,
              totalCents,
            },
          },
        });

        return created;
      })
      .catch((error) => {
        if (error instanceof InsufficientStockError) {
          throw new BadRequestException("Estoque insuficiente para esta venda");
        }
        throw error;
      });

    return { orderId: order.id, publicToken: order.publicToken };
  }

  /**
   * VENDA NA PORTA — modo Pix (2026-08-12): igual ao createManualSale, MAS o
   * pedido nasce PAYMENT_PENDING (não pago) e RESERVA o estoque sem confirmar —
   * a confirmação (sold_count + ledger + emissão + push) só acontece quando o
   * webhook do Pix aprova, pelo mesmo caminho do online. Grava `soldByUserId`
   * (a casa cobra o repasse de quem vendeu) e NÃO cria conta para o comprador
   * (userId nulo → sem portão de verificação: o ingresso já aparece ao pagar,
   * o vendedor mostra na porta). O QR do Pix é gerado pelo controller via
   * PaymentsService. Se não pagar na janela, o worker de expiração devolve o
   * estoque.
   */
  /**
   * IDEMPOTENTE POR HEADER (2026-09-13): sem isto, um timeout depois do POST
   * seguido de "tentar de novo" criava uma SEGUNDA venda paga — com segundo
   * consumo de estoque, e o promoter sem permissão de estorno para desfazer.
   * Mesma chave + mesmo corpo devolvem a resposta gravada; falha libera a chave.
   */
  async createManualPixSale(eventId: string, actorUserId: string, input: PdvOrderInput, idempotencyKey?: string) {
    return this.idempotency.run(idempotencyKey, `pdv-pix:${eventId}:${actorUserId}`, input, () =>
      this.createManualPixSaleInner(eventId, actorUserId, input),
    );
  }

  private async createManualPixSaleInner(eventId: string, actorUserId: string, input: PdvOrderInput) {
    const event = await prisma.event.findUnique({ where: { id: eventId } });
    if (!event) throw new NotFoundException("Evento não encontrado");
    assertPortaAberta(event);
    const nomeDoPedido = input.buyerName?.trim() || rotuloDaPorta();
    const membership = await this.orgAccess.assertPermission(
      event.organizationId,
      actorUserId,
      PERMISSIONS.SALES_PERFORM,
    );

    const partnerId =
      membership.role.key === "seller"
        ? membership.salesPartnerId ?? undefined
        : input.salesPartnerId ?? undefined;
    if (membership.role.key === "seller" && !partnerId) {
      throw new ForbiddenException("Vendedor sem atlética/parceiro vinculado");
    }
    if (partnerId) {
      const partner = await prisma.salesPartner.findFirst({
        where: { id: partnerId, organizationId: event.organizationId, active: true },
      });
      if (!partner) throw new ForbiddenException("Parceiro de vendas inválido para esta organização");
    }

    const lot = await prisma.ticketLot.findFirst({
      where: { id: input.ticketLotId, ticketType: { eventId } },
    });
    if (!lot) throw new BadRequestException("Lote não pertence a este evento");
    if (lot.status !== "ACTIVE") throw new BadRequestException("Este lote não está ativo para venda");
    const foraDaJanelaPix = motivoForaDaJanela(lot);
    if (foraDaJanelaPix) throw new BadRequestException(foraDaJanelaPix);
    // mesma regra da venda em dinheiro: meia só existe se o lote permitir
    if (input.halfPrice && !lot.halfPriceEnabled) {
      throw new BadRequestException("Este lote não oferece meia-entrada");
    }
    const precoUnitario = input.halfPrice ? Math.round(lot.priceCents / 2) : lot.priceCents;

    const unitCents = precoUnitario + lot.feeCents;
    const totalCents = unitCents * input.quantity;
    if (totalCents === 0) {
      throw new BadRequestException(
        "Lote gratuito não gera Pix — use o botão de cortesia (emite na hora)",
      );
    }
    // mesmo mínimo do Pix online (2026-10-11): antes o pedido nascia pendente,
    // segurava o estoque 30 min e só o QR falhava. Na porta tem saída: dinheiro.
    if (abaixoDoMinimoOnline(totalCents)) {
      throw new BadRequestException(
        `O Pix começa em ${emReais(minimoDaCobrancaCents())}. Receba em dinheiro ou some mais ingressos na venda.`,
      );
    }
    // CPF do pagador: exigência do GATEWAY, não do Pix (2026-09-11).
    //
    // O pós-mortem do Hello World concluiu "Pix na porta exige CPF" e a regra
    // foi escrita aqui como universal. Ela é do Asaas, que recusa a cobrança
    // sem cpfCnpj do customer — o Mercado Pago emite sem documento nenhum.
    // Como universal, ela obrigava o operador a digitar o CPF de um terceiro
    // no meio da fila, que é exatamente o atrito que trava a porta (e um CPF
    // digitado por outra pessoa não prova posse de nada).
    //
    // Agora quem responde é o provedor que VAI cobrar. Com o Pix roteado para
    // um gateway que dispensa documento, a porta vira maquininha: o cliente
    // escaneia o QR no app do banco, paga e entra.
    const pixExigeCpf = getGatewayForMethod("PIX").pixRequiresPayerDocument === true;
    if (pixExigeCpf && !ehCpfValido(input.buyerDocument)) {
      throw new BadRequestException(
        "Este provedor de Pix exige o CPF do comprador para gerar o QR. Peça o CPF ou receba em dinheiro.",
      );
    }
    // CPF é OPCIONAL na porta — mas se vier, tem que conferir. Sem esta linha um
    // provedor que dispensa documento fazia o servidor engolir "11111111111" e
    // gravar lixo no pedido (balcao-lab §7b, 2026-09-13).
    if (!pixExigeCpf && input.buyerDocument && !ehCpfValido(input.buyerDocument)) {
      throw new BadRequestException("O CPF informado não confere. Corrija ou deixe em branco.");
    }
    const partner = partnerId
      ? await prisma.salesPartner.findUnique({ where: { id: partnerId }, select: { commissionBps: true } })
      : null;
    const partnerCommissionCents = partner ? Math.floor((totalCents * partner.commissionBps) / 10_000) : 0;
    const expiresAt = new Date(Date.now() + ORDER_PAYMENT_WINDOW_MINUTES * 60 * 1000);
    const emailNormalizado = input.buyerEmail?.trim().toLowerCase() || undefined;

    const order = await prisma
      .$transaction(async (tx) => {
        const donoId = await this.contaInvisivelDoBalcao(tx, emailNormalizado, nomeDoPedido);
        // RESERVA (sem confirmar): o estoque vira sold_count só quando o Pix aprova
        await reserveInventory(tx, lot.id, input.quantity);

        const reservation = await tx.reservation.create({
          data: {
            eventId,
            status: "CONVERTED",
            expiresAt,
            items: {
              create: [{
                ticketLotId: lot.id, quantity: input.quantity,
                priceCents: precoUnitario, feeCents: lot.feeCents, halfPrice: input.halfPrice ?? false,
              }],
            },
          },
        });

        const created = await tx.order.create({
          data: {
            eventId,
            reservationId: reservation.id,
            salesPartnerId: partnerId,
            soldByUserId: actorUserId,
            partnerCommissionCents,
            contactEmail: emailNormalizado ?? emailSinteticoPdv(),
            contactName: nomeDoPedido,
            userId: donoId,
            accountCreatedByOrder: donoId !== undefined,
            status: "PAYMENT_PENDING",
            expiresAt,
            totalCents,
            items: {
              create: [{
                ticketLotId: lot.id, quantity: input.quantity,
                priceCents: precoUnitario, feeCents: lot.feeCents, halfPrice: input.halfPrice ?? false,
              }],
            },
          },
        });

        await tx.auditLog.create({
          data: {
            actorUserId,
            organizationId: event.organizationId,
            action: "order.pdv_pix_sale",
            entityType: "order",
            entityId: created.id,
            metadata: { ticketLotId: lot.id, quantity: input.quantity, buyerName: input.buyerName, totalCents },
          },
        });

        return created;
      })
      .catch((error) => {
        if (error instanceof InsufficientStockError) {
          throw new BadRequestException("Estoque insuficiente para esta venda");
        }
        throw error;
      });

    return { orderId: order.id, publicToken: order.publicToken };
  }

  /**
   * Reembolso pelo painel do produtor (org-scoped, equivalente ao
   * `admin.refundOrder` mas exigindo permissão na organização em vez de
   * `platformRole=ADMIN`). Pedidos com pagamento real (Pix/cartão) disparam
   * o estorno no gateway; pedidos do PDV (sem `Payment`, pagos em dinheiro)
   * são estornados manualmente no ledger.
   */
  async refundOrder(orderId: string, actorUserId: string, input: RefundOrderInput): Promise<any> {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      select: { id: true, event: { select: { organizationId: true } } },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    await this.orgAccess.assertPermission(order.event.organizationId, actorUserId, PERMISSIONS.ORDER_REFUND);

    await executarReembolso(order.id, actorUserId, input);
    // não devolver o Payment cru (auditoria 2026-08-30): traz CPF do pagador em
    // metadata, pixQrCodeText e ids do gateway. Só o resumo que a tela usa.
    const estornado = await prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        payments: {
          orderBy: { createdAt: "desc" },
          select: { id: true, provider: true, method: true, status: true, amountCents: true, createdAt: true, paidAt: true },
        },
      },
    });
    const { contactCpf: _cpf, ...semCpf } = estornado;
    return semCpf;
  }

  /**
   * Reembolso PROTEGIDO (self-service do comprador). Quem comprou a proteção
   * (+R$1,50) pede o reembolso do INGRESSO — nunca do prêmio — até o início do
   * evento. Como a venda só libera pra saque D+2 depois do evento, o dinheiro
   * ainda está retido nesse momento: o produtor devolve do que está parado,
   * NUNCA do bolso, e fica com o prêmio de lucro. O ingresso volta ao estoque.
   */
  async requestProtectionRefund(publicToken: string, actorUserId: string) {
    const order = await prisma.order.findUnique({
      where: { publicToken },
      include: {
        event: { select: { startsAt: true } },
        payments: { select: { id: true } },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    // dono do pedido (auditoria 2026-08-30): a rota exige sessão e aqui
    // confirmamos que quem pede é o comprador — a posse do link do pedido não
    // basta para uma ação irreversível de dinheiro (cancelar ingresso alheio).
    if (!order.userId || order.userId !== actorUserId) {
      throw new ForbiddenException("Só o titular do pedido pode pedir o reembolso protegido");
    }
    if (!order.protectionPurchased || order.protectionFeeCents <= 0) {
      throw new BadRequestException("Este pedido não tem proteção de reembolso");
    }
    if (order.status === "REFUNDED") {
      throw new BadRequestException("Este pedido já foi reembolsado");
    }
    if (!["PAID", "FULFILLED", "PARTIALLY_REFUNDED"].includes(order.status)) {
      throw new BadRequestException("Pedido não está pago");
    }
    if (order.event.startsAt.getTime() <= Date.now()) {
      throw new BadRequestException(
        "A janela do reembolso protegido fechou — ela vai até o início do evento",
      );
    }

    // ingresso = total − prêmio, MENOS o que já foi estornado (auditoria
    // 2026-08-30): sem descontar parciais anteriores, o self-service pediria o
    // ingresso cheio de novo e o teto de estorno recusaria.
    const ingressoCents = order.totalCents - order.protectionFeeCents;
    const idsPagamento = order.payments.map((pg) => pg.id);
    const deb = idsPagamento.length
      ? await prisma.ledgerEntry.aggregate({
          where: { referenceType: "payment", referenceId: { in: idsPagamento }, type: "REFUND_DEBIT" },
          _sum: { amountCents: true },
        })
      : { _sum: { amountCents: 0 } };
    const jaDevolvido = Math.abs(deb._sum.amountCents ?? 0);
    const restanteCents = ingressoCents - jaDevolvido;
    if (restanteCents <= 0) {
      throw new BadRequestException("O ingresso deste pedido já foi reembolsado");
    }
    const { refundedCents } = await executarReembolso(order.id, order.userId ?? null, {
      amountCents: restanteCents,
      reason: "Reembolso protegido solicitado pelo comprador",
    });

    return { refunded: true, refundedCents, protectionKeptCents: order.protectionFeeCents };
  }

  /**
   * Corrige o e-mail digitado errado — só enquanto a conta criada no checkout
   * ainda não foi verificada (depois disso, e-mail é identidade). A posse do
   * publicToken é a prova de que quem pede é a sessão que pagou.
   */
  async correctEmail(publicToken: string, newEmail: string) {
    const email = newEmail.trim().toLowerCase();
    if (!email.includes("@") || ehEmailAnonimo(email) || semEmailReal(email)) {
      throw new BadRequestException("E-mail inválido");
    }

    const order = await prisma.order.findUnique({
      where: { publicToken },
      include: {
        user: { select: { id: true, emailVerifiedAt: true, passwordHash: true, sessionVersion: true } },
        event: { select: { title: true } },
        guestListEntries: { select: { id: true }, take: 1 },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    // conta com senha = conta de produtor real; jamais tocável por aqui
    if (order.user?.passwordHash) {
      throw new BadRequestException("Não é possível alterar o e-mail deste pedido");
    }
    // Só corrige o e-mail quando a conta NASCEU deste pedido e ainda não foi
    // verificada. Sem isso, informar o e-mail de terceiro no checkout viraria
    // sequestro de conta (incidente 2026-08-10).
    if (!order.user || !order.accountCreatedByOrder || order.user.emailVerifiedAt) {
      throw new BadRequestException(
        "Não é possível alterar o e-mail deste pedido — fale com o suporte",
      );
    }
    // sem diferenciar caixa: "Fulana@" já ocupado barra "fulana@" (contas gêmeas)
    const ocupado = await acharContaPorEmail(email);
    if (ocupado) {
      throw new BadRequestException(
        "Este e-mail já tem conta BoraFest — entre com o código enviado a ele",
      );
    }

    // sessionVersion sobe junto (2026-12-01): o link mágico que já tinha ido
    // para o e-mail ANTIGO amarra o sv antigo e morre aqui. Sem isso, quem
    // digitou o e-mail de outra pessoa na correção clicava no link que chegou
    // na própria caixa e a conta ficava "verificada" com um e-mail que não é
    // dela. E e-mail verificado agora também herda o vínculo da conta gêmea.
    const [contaCorrigida] = await prisma.$transaction([
      prisma.user.update({ where: { id: order.user.id }, data: { email, sessionVersion: { increment: 1 } } }),
      prisma.order.update({ where: { id: order.id }, data: { contactEmail: email } }),
    ]);

    // reenvia o aviso com link mágico para o e-mail corrigido
    const claimToken = await createSessionToken(
      { sub: order.user.id, purpose: "email-verify", sv: contaCorrigida.sessionVersion, orderToken: order.publicToken },
      "7d",
    );
    const base = process.env.WEB_BASE_URL ?? "https://borafest.com.br";
    await prisma.notification.create({
      data: {
        channel: "EMAIL",
        recipient: email,
        template: "account_claim",
        payload: {
          contactName: order.contactName,
          eventTitle: order.event.title,
          claimUrl: `${base}/acesso?token=${encodeURIComponent(claimToken)}`,
          contaNova: true, // correção de e-mail só existe para conta nascida do pedido
          cortesia: rotuloDoEmailGratis(order),
        },
        orderId: order.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        action: "order.email_corrected",
        entityType: "order",
        entityId: order.id,
        metadata: { newEmail: email },
      },
    });
    return { ok: true, contactEmail: email };
  }

  /**
   * "Este pedido é meu — traz pra minha conta" (incidente 2026-09-02).
   *
   * Sai do DEADLOCK de quem digitou o e-mail errado no checkout: o pedido gruda
   * numa conta-fantasma inalcançável, o `correctEmail` recusa porque o e-mail
   * certo JÁ tem conta, e a reivindicação por OTP só pega pedido SEM dono. Sem
   * isto, o comprador pagou e não tem NENHUMA saída sozinho.
   *
   * Prova exigida (as duas juntas): sessão autenticada — quem é dono do e-mail
   * de destino — MAIS a posse do publicToken, que é o link entregue à sessão
   * que pagou. Só move pedido órfão ou preso em conta-fantasma; conta
   * verificada ou com senha é identidade real e nunca é tocada.
   */
  async claimOrder(publicToken: string, userId: string) {
    const order = await prisma.order.findUnique({
      where: { publicToken },
      include: {
        user: { select: { id: true, email: true, emailVerifiedAt: true, passwordHash: true } },
      },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");

    const dono = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true },
    });
    if (!dono) throw new NotFoundException("Conta não encontrada");
    if (order.userId === userId) return { ok: true, jaEra: true, contactEmail: order.contactEmail };

    if (order.user) {
      const fantasma =
        order.accountCreatedByOrder && !order.user.emailVerifiedAt && !order.user.passwordHash;
      if (!fantasma) {
        throw new BadRequestException(
          "Este pedido já pertence a uma conta confirmada — fale com o suporte",
        );
      }
    }

    // O link do pedido NÃO basta: ele pode ter sido repassado. Além da sessão,
    // o e-mail da conta tem de CASAR com o do pedido — igual, a correção óbvia
    // do typo, ou o mesmo nome antes do "@" (é o caso real: "…@gmail.comm" vs
    // "…@gmail.com"). Sem isso, qualquer um com o link levava o pedido embora.
    const doPedido = order.contactEmail.trim().toLowerCase();
    const daConta = dono.email?.trim().toLowerCase();
    const correcao = sugerirCorrecaoEmail(doPedido)?.sugestao;
    const casa =
      !!daConta &&
      (doPedido === daConta ||
        correcao === daConta ||
        doPedido.split("@")[0] === daConta.split("@")[0]);
    if (!casa) {
      throw new BadRequestException(
        "Este pedido não confere com o e-mail da sua conta — entre com o e-mail usado na compra ou fale com o suporte",
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: {
          userId,
          // conta sem e-mail (login por outro meio) mantém o contato do pedido
          ...(dono.email ? { contactEmail: dono.email } : {}),
          // a conta de destino não nasceu deste pedido: sem isso, o
          // correctEmail passaria a aceitar renomear a conta REAL do comprador
          accountCreatedByOrder: false,
        },
      });
      if (order.user) {
        await tx.ticket.updateMany({
          where: { orderId: order.id, ownerUserId: order.user.id },
          data: { ownerUserId: userId },
        });
      }
      await tx.auditLog.create({
        data: {
          actorUserId: userId,
          action: "order.claimed",
          entityType: "order",
          entityId: order.id,
          metadata: { de: order.user?.email ?? null, para: dono.email ?? null },
        },
      });
    });

    return { ok: true, contactEmail: dono.email ?? order.contactEmail };
  }

  /**
   * FECHAMENTO DE CAIXA DA PORTA (2026-09-10).
   *
   * A venda em DINHEIRO não cria `Payment`: o dinheiro vai direto para o caixa
   * de quem vendeu e o acerto com a produção é OFFLINE (ver createManualSale,
   * onde o SALE_CREDIT foi removido de propósito). Até aqui esse acerto não
   * tinha número em lugar nenhum — ninguém sabia quanto cada vendedor tinha em
   * mãos no fim da noite, e a decisão de "o acerto vem depois" ficava sem onde
   * acontecer.
   *
   * A regra que separa os dois caminhos, sem coluna nova:
   *   pedido de balcão (soldByUserId) SEM pagamento aprovado  -> DINHEIRO (a acertar)
   *   pedido de balcão COM pagamento aprovado                 -> PIX (já entrou na plataforma)
   *
   * Quem tem só SALES_PERFORM vê o próprio caixa — o vendedor não enxerga o
   * dinheiro alheio. FINANCE_VIEW vê o de todos, que é quem fecha a noite.
   */
  async getPdvFechamento(eventId: string, actorUserId: string) {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
      select: { id: true, organizationId: true },
    });
    if (!event) throw new NotFoundException("Evento não encontrado");

    const membership = await this.orgAccess.assertPermission(
      event.organizationId,
      actorUserId,
      PERMISSIONS.SALES_PERFORM,
    );
    const veTudo = roleHasPermission(membership.role.key, PERMISSIONS.FINANCE_VIEW);

    // CONTROLE COMPLETO POR LOGIN (decisão do Arthur, 2026-09-14): não "últimas
    // 20" — TODAS as vendas do vendedor, uma a uma. Sem isto "conferir no caixa"
    // não tinha o que conferir e "vendi 12, diz 11" não se resolvia na porta.
    // Volume de porta é de centenas por noite, no máximo — cabe sem paginação.
    //
    // Classificação (2026-09-14): venda de porta NÃO tem reembolso, então o
    // status é sempre PAID/FULFILLED e a forma é só "tem Payment = Pix, não tem
    // = dinheiro". Cortesia (R$0) não existe no PDV — fica de fora por defesa.
    const pedidos = await prisma.order.findMany({
      where: {
        eventId,
        ...(veTudo ? { soldByUserId: { not: null } } : { soldByUserId: actorUserId }),
        status: { in: ["PAID", "FULFILLED"] },
        totalCents: { gt: 0 },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        createdAt: true,
        totalCents: true,
        contactName: true,
        soldByUserId: true,
        soldByUser: { select: { id: true, name: true, email: true } },
        items: {
          select: {
            quantity: true,
            halfPrice: true,
            ticketLot: { select: { name: true, ticketType: { select: { name: true } } } },
          },
        },
        payments: { select: { id: true }, take: 1 },
        tickets: { select: { status: true } },
      },
    });

    type Linha = {
      userId: string;
      nome: string;
      dinheiroCents: number;
      dinheiroPedidos: number;
      pixCents: number;
      pixPedidos: number;
      ingressos: number;
    };
    const porVendedor = new Map<string, Linha>();
    let dinheiroCents = 0;
    let dinheiroPedidos = 0;
    let pixCents = 0;
    let pixPedidos = 0;
    let ingressos = 0;
    // MEIA-ENTRADA NA TELA DA PORTA (Decreto 8.537/2015, art. 11, §único): o
    // ponto de venda tem que MOSTRAR quantos dos ingressos vendidos ali são
    // meia. Sem isso a meia é garantida independente da cota de 40%, e a
    // produção paga a diferença — não é preciosismo, é exposição financeira.
    let ingressosMeia = 0;

    const vendas = pedidos.map((pedido) => {
      const vendedorId = pedido.soldByUserId!;
      const vendedorNome = pedido.soldByUser?.name ?? pedido.soldByUser?.email ?? "Vendedor";
      const qtd = pedido.items.reduce((soma, item) => soma + item.quantity, 0);
      const forma: "dinheiro" | "pix" = pedido.payments.length === 0 ? "dinheiro" : "pix";
      const entraram = pedido.tickets.filter((t) => t.status === "CHECKED_IN").length;

      let linha = porVendedor.get(vendedorId);
      if (!linha) {
        linha = { userId: vendedorId, nome: vendedorNome, dinheiroCents: 0, dinheiroPedidos: 0, pixCents: 0, pixPedidos: 0, ingressos: 0 };
        porVendedor.set(vendedorId, linha);
      }
      const qtdMeia = pedido.items.reduce((soma, item) => soma + (item.halfPrice ? item.quantity : 0), 0);
      linha.ingressos += qtd;
      ingressos += qtd;
      ingressosMeia += qtdMeia;
      if (forma === "dinheiro") {
        linha.dinheiroCents += pedido.totalCents; linha.dinheiroPedidos += 1;
        dinheiroCents += pedido.totalCents; dinheiroPedidos += 1;
      } else {
        linha.pixCents += pedido.totalCents; linha.pixPedidos += 1;
        pixCents += pedido.totalCents; pixPedidos += 1;
      }

      const primeiro = pedido.items[0]?.ticketLot;
      return {
        orderId: pedido.id,
        at: pedido.createdAt,
        vendedorId,
        vendedorNome,
        ingresso: primeiro ? `${primeiro.ticketType.name} · ${primeiro.name}` : "—",
        quantidade: qtd,
        totalCents: pedido.totalCents,
        forma,
        comprador: pedido.contactName,
        /** quantos dos ingressos desta venda já entraram — a venda de porta libera na hora */
        entraram,
        emitidos: pedido.tickets.length,
        /** quantos ingressos DESTA venda são meia — Decreto 8.537/2015 */
        meia: qtdMeia,
      };
    });

    return {
      veTudo,
      euId: actorUserId,
      // DINHEIRO = o que precisa ser acertado com a produção (está em mãos)
      dinheiro: { pedidos: dinheiroPedidos, totalCents: dinheiroCents },
      // PIX = já entrou na plataforma, não entra no acerto
      pix: { pedidos: pixPedidos, totalCents: pixCents },
      ingressos,
      /** total de ingressos meia vendidos na porta — exigido em tela pelo Decreto 8.537/2015 */
      ingressosMeia,
      porVendedor: [...porVendedor.values()].sort((a, b) => b.dinheiroCents - a.dinheiroCents),
      /** todas as vendas do escopo (só as minhas, ou de todos com finance:view), mais recente primeiro */
      vendas,
    };
  }


  /** configuração da porta: exige SALES_PERFORM (mesmo portão da venda) */
  async getPdvConfig(eventId: string, actorUserId: string) {
    const event = await prisma.event.findUnique({ where: { id: eventId }, select: { organizationId: true } });
    if (!event) throw new NotFoundException("Evento não encontrado");
    await this.orgAccess.assertPermission(event.organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);
    const pix = getGatewayForMethod("PIX");
    return {
      pixProvider: pix.provider,
      // false = maquininha: o cliente escaneia no app do banco e pronto
      pixExigeCpf: pix.pixRequiresPayerDocument === true,
    };
  }


  /**
   * CANCELAR PIX PENDENTE DA PORTA (2026-09-13). Até aqui NÃO existia rota de
   * cancelar pedido em lugar nenhum: o "Cancelar" da tela só zerava estado do
   * React. A cobrança ficava pagável, a vaga presa por 30 min (listPdvLots
   * escondia o lote como esgotado com ingresso sobrando no banco) e, se o
   * cliente pagasse depois, o dinheiro entrava e ninguém liberava a entrada.
   *
   * Espelha a transação de apps/worker/src/expire-orders.ts (estado local):
   * pedido CANCELED, reserva devolvida, cobranças abertas CANCELED. Só o
   * PRÓPRIO vendedor cancela o PRÓPRIO pedido, e só enquanto pendente — pedido
   * pago não passa por aqui (o updateMany com filtro de status garante isso
   * mesmo em corrida com o webhook).
   */
  async cancelPdvPendingSale(eventId: string, actorUserId: string, orderId: string) {
    const order = await prisma.order.findFirst({
      where: { id: orderId, eventId },
      select: { id: true, status: true, soldByUserId: true, event: { select: { organizationId: true } } },
    });
    if (!order) throw new NotFoundException("Pedido não encontrado");
    await this.orgAccess.assertPermission(order.event.organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);
    if (order.soldByUserId !== actorUserId) {
      throw new ForbiddenException("Só quem vendeu pode cancelar este pedido");
    }
    if (!["CREATED", "PAYMENT_PENDING"].includes(order.status)) {
      // já pagou (ou já expirou): nada a cancelar — a tela precisa saber
      return { canceled: false, status: order.status };
    }

    const canceled = await prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: { id: orderId, status: { in: ["CREATED", "PAYMENT_PENDING"] } },
        data: { status: "CANCELED" },
      });
      if (updated.count === 0) return false; // pagou no meio do caminho
      const items = await tx.orderItem.findMany({ where: { orderId } });
      for (const item of items) await releaseInventory(tx, item.ticketLotId, item.quantity);
      await tx.payment.updateMany({
        where: { orderId, status: { in: ["PENDING", "AUTHORIZED"] } },
        data: { status: "CANCELED" },
      });
      await tx.auditLog.create({
        data: {
          actorUserId,
          organizationId: order.event.organizationId,
          action: "order.pdv_pix_canceled",
          entityType: "order",
          entityId: orderId,
          metadata: { eventId },
        },
      });
      return true;
    });

    if (!canceled) {
      const atual = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true } });
      return { canceled: false, status: atual?.status ?? "PAID" };
    }
    return { canceled: true, status: "CANCELED" as const };
  }

}
