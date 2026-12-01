import type { UpdateOrganizationInput } from "@borafest/contracts";
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { prisma, Prisma, type PromoterLink } from "@borafest/database";
import { acharOuCriarContaPorEmail, herdarVinculosDasGemeas, normalizarEmail } from "../common/conta-por-email";
import { PERMISSIONS } from "@borafest/auth";
import type {
  CreateOrganizationInput,
  CreateSalesPartnerInput,
  InviteMemberInput,
  InvitePromoterInput,
  UpdatePromoterLinkInput,
} from "@borafest/contracts";
import { OrgAccessService } from "../common/org-access.service";
import { getEarningsByEventCents, getOrganizationEarnings } from "../common/ledger";

function slugify(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** id em formato de UUID: o resto vira 404 em vez de erro do banco (500) */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O que a tela precisa saber do vínculo do promoter depois de editar. */
function vinculoEditado(link: {
  id: string;
  status: string;
  code: string | null;
  guestQuota: number;
  eventId: string | null;
}) {
  return {
    id: link.id,
    status: link.status,
    code: link.code,
    guestQuota: link.guestQuota,
    eventId: link.eventId,
  };
}

@Injectable()
export class OrganizationsService {
  constructor(private readonly orgAccess: OrgAccessService) {}


  /**
   * Resumo da produtora numa tacada (2026-08-19). Antes o painel montava esta
   * tela com 1 + N requisições — listava os eventos e depois pedia o dashboard
   * COMPLETO de cada um só para somar receita e ingressos. Com 8 eventos eram
   * 10 idas à API em 3 rodadas encadeadas, e trocar de produtora demorava.
   * Aqui são 4 consultas agregadas em paralelo, numa requisição só.
   *
   * 2026-08-29: a receita saía de `order.totalCents` — o BRUTO, com a taxa
   * da plataforma dentro, e sumindo por inteiro no primeiro reembolso
   * parcial. Agora o dinheiro vem do ledger (`getOrganizationEarnings`),
   * que é o que de fato é do produtor.
   */
  async getSummary(organizationId: string, actorUserId: string) {
    // mesma régua do dashboard do evento: financeiro vê; vendedor também
    // (ele já via o dashboard de cada evento separadamente). DINHEIRO, porém,
    // é só de quem tem finance:view — o vendedor continua vendo os eventos e a
    // contagem de ingressos, e recebe `earnings: null` em vez do saldo da casa.
    let podeVerDinheiro = true;
    try {
      await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.FINANCE_VIEW);
    } catch {
      await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.SALES_PERFORM);
      podeVerDinheiro = false;
    }

    const [events, lots, earnings, porEvento] = await Promise.all([
      prisma.event.findMany({
        where: { organizationId },
        orderBy: { startsAt: "asc" },
        select: {
          id: true, title: true, slug: true, status: true,
          startsAt: true, endsAt: true, bannerUrl: true, organizationId: true,
        },
      }),
      prisma.ticketLot.aggregate({
        where: { ticketType: { event: { organizationId } } },
        _sum: { capacity: true, soldCount: true },
      }),
      podeVerDinheiro ? getOrganizationEarnings(organizationId) : Promise.resolve(null),
      podeVerDinheiro
        ? getEarningsByEventCents(organizationId)
        : Promise.resolve(new Map<string, number>()),
    ]);

    return {
      organizationId,
      earnings,
      ticketsSold: lots._sum.soldCount ?? 0,
      ticketsCapacity: lots._sum.capacity ?? 0,
      events: events.map((e) => ({
        ...e,
        netCents: podeVerDinheiro ? porEvento.get(e.id) ?? 0 : null,
      })),
    };
  }

  async create(userId: string, input: CreateOrganizationInput) {
    const ownerRole = await prisma.role.findUniqueOrThrow({ where: { key: "owner" } });
    const baseSlug = slugify(input.name);
    const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 7)}`;
    // Documento sempre normalizado (só dígitos): evita duplicata mascarada
    // ("103.176.886-69" vs "10317688669") e mantém o unique honesto.
    const document = input.document.replace(/\D/g, "");
    if (document.length < 11) {
      throw new BadRequestException("Documento inválido — informe um CPF (11 dígitos) ou CNPJ (14 dígitos).");
    }

    // JÁ É DONO DESSE DOCUMENTO? DEIXA ENTRAR (bug da Marcela, 2026-09-15).
    //
    // Quem chegou ao formulário de cadastro já tendo organização — por um
    // pós-login que não conseguiu listar, um link antigo, um atalho salvo —
    // digitava o próprio CPF e levava "Já existe uma organização cadastrada com
    // esse CPF/CNPJ. Use a que já existe ou fale com o suporte". Beco sem saída:
    // a organização É dela, mas a tela mandava procurar o suporte.
    //
    // Só vale para quem JÁ é membro ATIVO: devolver a organização de outra
    // pessoa a quem chutou um CPF seria entregar acesso de graça. Nesse caso a
    // mensagem de conflito continua valendo, e continua sem dizer de quem é.
    const daDona = () =>
      prisma.organization.findFirst({
        where: { document, members: { some: { userId, status: "ACTIVE" } } },
        include: { members: true },
      });
    let jaMinha = await daDona();

    // A PRODUTORA ESTÁ NA CONTA GÊMEA? (bug da Marcela, 2026-12-01)
    //
    // O mesmo e-mail com outra caixa ("Marcela@" e "marcela@") podia ter duas
    // contas. A produtora ficava numa e o login caía na outra. Se este
    // documento é de uma produtora onde a GÊMEA é membro ativo, a conta logada
    // herda o vínculo, desde que tenha o e-mail comprovado. Quem controla a
    // caixa já tomaria a gêmea pelo "esqueci a senha"; regra completa em
    // conta-por-email.ts.
    if (!jaMinha) {
      const eu = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true, emailVerifiedAt: true },
      });
      const daGemea = eu?.email
        ? await prisma.organization.findFirst({
            where: {
              document,
              members: {
                some: {
                  status: "ACTIVE",
                  userId: { not: userId },
                  user: { email: { equals: normalizarEmail(eu.email), mode: "insensitive" } },
                },
              },
            },
            select: { id: true },
          })
        : null;
      if (daGemea) {
        if (!eu?.emailVerifiedAt) {
          throw new ConflictException(
            "Este CPF/CNPJ já tem uma produtora em outra conta com o seu e-mail. Para juntar as duas: saia, clique em “Esqueci minha senha”, use o link que chegar no seu e-mail e entre de novo.",
          );
        }
        await herdarVinculosDasGemeas(userId);
        jaMinha = await daDona();
      }
    }
    // `reused` discrimina sem mudar o shape: quem lê `.id` continua lendo, e a
    // tela pode dizer a verdade ("você já tem a organização X") em vez de fechar
    // o formulário como se tivesse criado — ou, pior, gravar conta bancária
    // nova por cima da que já estava lá
    if (jaMinha) return { ...jaMinha, reused: true as const };

    const criada = await prisma.organization
      .create({
        data: {
          name: input.name,
          slug,
          kind: input.kind,
          producerType: input.producerType,
          document,
          members: {
            create: {
              userId,
              roleId: ownerRole.id,
              status: "ACTIVE",
              joinedAt: new Date(),
            },
          },
        },
        include: { members: true },
      })
      .catch((error: unknown) => {
        // document é @unique global: o mesmo CPF/CNPJ não abre duas
        // organizações. Antes isso vazava como 500 "Internal server error".
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const alvo = Array.isArray(error.meta?.target)
            ? (error.meta?.target as string[]).join(",")
            : String(error.meta?.target ?? "");
          if (alvo.includes("document")) {
            throw new ConflictException(
              "Já existe uma organização cadastrada com esse CPF/CNPJ. Use a que já existe ou fale com o suporte.",
            );
          }
          throw new ConflictException("Não foi possível criar: já existe uma organização com esses dados.");
        }
        throw error;
      });

    // "A mesma conta cresce" (decisão 2026-08-11): quem juntou comissão como
    // promoter (carteira de PESSOA) e agora completou o cadastro leva o saldo
    // junto — a carteira vira da organização, com histórico e datas de
    // maturação intactos, e passa a usar o motor de saque normal.
    const carteiraPessoal = await prisma.ledgerAccount.findUnique({ where: { userId } });
    if (carteiraPessoal) {
      await prisma.ledgerAccount.update({
        where: { id: carteiraPessoal.id },
        data: { organizationId: criada.id, userId: null },
      });
      await prisma.auditLog.create({
        data: {
          actorUserId: userId,
          organizationId: criada.id,
          action: "wallet.promoted_to_organization",
          entityType: "ledger_account",
          entityId: carteiraPessoal.id,
        },
      });
    }

    return { ...criada, reused: false as const };
  }

  /**
   * Carteira do promoter PESSOA (antes de virar produtor): saldo acumulado em
   * comissões e o que já está liberado. Sacar exige completar o cadastro —
   * quando isso acontece, a carteira migra para a organização (ver create()).
   */
  async getMyWallet(userId: string) {
    const account = await prisma.ledgerAccount.findUnique({ where: { userId } });
    if (!account) return { balanceCents: 0, availableCents: 0, needsProducerAccount: true };
    const agora = new Date();
    const [total, maduro] = await Promise.all([
      prisma.ledgerEntry.aggregate({
        where: { ledgerAccountId: account.id },
        _sum: { amountCents: true },
      }),
      prisma.ledgerEntry.aggregate({
        where: { ledgerAccountId: account.id, availableAt: { lte: agora } },
        _sum: { amountCents: true },
      }),
    ]);
    return {
      balanceCents: total._sum.amountCents ?? 0,
      availableCents: Math.max(maduro._sum.amountCents ?? 0, 0),
      // saque só pelo motor da organização: complete o cadastro para sacar
      needsProducerAccount: true,
    };
  }

  async listForUser(userId: string) {
    const memberships = await prisma.organizationMember.findMany({
      where: { userId, status: "ACTIVE" },
      include: { organization: true, role: true },
      orderBy: { joinedAt: "asc" },
    });

    return memberships.map((membership) => ({
      id: membership.organization.id,
      name: membership.organization.name,
      displayName: membership.organization.displayName,
      slug: membership.organization.slug,
      kind: membership.organization.kind,
      status: membership.organization.status,
      roleKey: membership.role.key,
    }));
  }

  /** Perfil público da organização (nome comercial). Só quem gerencia membros edita. */
  async update(organizationId: string, actorUserId: string, input: UpdateOrganizationInput) {
    await this.orgAccess.assertPermission(
      organizationId,
      actorUserId,
      PERMISSIONS.ORG_MANAGE_MEMBERS,
    );
    return prisma.organization.update({
      where: { id: organizationId },
      data: { displayName: input.displayName === undefined ? undefined : input.displayName },
      select: { id: true, name: true, displayName: true, slug: true },
    });
  }

  async inviteMember(organizationId: string, actorUserId: string, input: InviteMemberInput) {
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);

    const role = await prisma.role.findUnique({ where: { key: input.roleKey } });
    if (!role) throw new NotFoundException("Papel invalido");

    // só DONO cria outro dono — admin promovendo alguém a owner era escalação
    // de privilégio (auditoria 2026-08-10)
    if (input.roleKey === "owner") {
      const ator = await prisma.organizationMember.findUnique({
        where: { organizationId_userId: { organizationId, userId: actorUserId } },
        include: { role: true },
      });
      if (ator?.role.key !== "owner") {
        throw new ForbiddenException("Apenas o dono da organização pode convidar outro dono");
      }
    }

    // sem diferenciar caixa: convidar "Fulana@" não pode criar uma gêmea da
    // conta "fulana@" que já existe (contas gêmeas, 2026-12-01)
    const { conta: invitedUser } = await acharOuCriarContaPorEmail(input.email);

    // partnerId só vale para vendedor E precisa ser DESTA organização
    // (auditoria 2026-08-29): antes era validado só no if, mas gravado sempre no
    // upsert final — um id de parceiro de outra casa entrava como FK cross-tenant.
    let partnerIdParaGravar: string | null = null;
    if (input.roleKey === "seller" && input.partnerId) {
      const partner = await prisma.salesPartner.findFirst({ where: { id: input.partnerId, organizationId } });
      if (!partner) throw new NotFoundException("Parceiro de vendas não encontrado");
      partnerIdParaGravar = input.partnerId;
    }

    // NUNCA rebaixar quem já é membro (incidente 2026-08-10: convidar um
    // e-mail que já era DONO sobrescrevia papel e status — a pessoa perdia a
    // edição dos próprios eventos). Membro ATIVO: papel e status são
    // intocáveis pelo convite; só o vínculo de parceiro pode ser somado.
    const existing = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId: invitedUser.id } },
      include: { role: true },
    });
    if (existing && existing.status === "ACTIVE") {
      if (existing.role.key === input.roleKey) {
        // idempotente: mesmo papel — no máximo anexa o parceiro
        const membership =
          partnerIdParaGravar && existing.salesPartnerId !== partnerIdParaGravar
            ? await prisma.organizationMember.update({
                where: { id: existing.id },
                data: { salesPartnerId: partnerIdParaGravar },
              })
            : existing;
        if (input.roleKey === "seller" && input.partnerId) {
          await prisma.salesPartnerMember.upsert({
            where: { partnerId_userId: { partnerId: input.partnerId, userId: invitedUser.id } },
            update: {},
            create: { partnerId: input.partnerId, userId: invitedUser.id },
          });
        }
        return membership;
      }
      throw new BadRequestException(
        `Este e-mail já é membro da organização (papel: ${existing.role.key}). ` +
          "Para trocar o papel, remova o membro e convide de novo.",
      );
    }

    const membership = await prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId, userId: invitedUser.id } },
      update: { roleId: role.id, status: "INVITED", salesPartnerId: partnerIdParaGravar },
      create: {
        organizationId,
        userId: invitedUser.id,
        roleId: role.id,
        status: "INVITED",
        salesPartnerId: partnerIdParaGravar,
      },
    });

    if (input.roleKey === "seller" && input.partnerId) {
      await prisma.salesPartnerMember.upsert({
        where: { partnerId_userId: { partnerId: input.partnerId, userId: invitedUser.id } },
        update: {},
        create: { partnerId: input.partnerId, userId: invitedUser.id },
      });
    }

    const org = await prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true, displayName: true },
    });
    await prisma.notification
      .create({
        data: {
          channel: "EMAIL",
          recipient: input.email.toLowerCase().trim(),
          template: "member_invited",
          payload: {
            orgName: org?.displayName ?? org?.name ?? "uma casa na BoraFest",
            roleKey: input.roleKey,
            panelUrl: `${process.env.PRODUCER_BASE_URL ?? "https://painel.borafest.com.br"}/organizacoes`,
          },
        },
      })
      .catch(() => undefined);

    return membership;
  }

  /** Equipe da organização (papéis internos): quem gerencia membros vê todo mundo, ativo ou convidado. */
  async listMembers(organizationId: string, actorUserId: string) {
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    return prisma.organizationMember.findMany({
      where: { organizationId, status: { in: ["INVITED", "ACTIVE"] } },
      include: {
        user: { select: { id: true, name: true, email: true } },
        role: { select: { key: true } },
      },
      orderBy: [{ status: "asc" }, { invitedAt: "desc" }],
    });
  }

  /** Remove um membro da equipe (revoga acesso). Dono não é removível por aqui. */
  async removeMember(organizationId: string, actorUserId: string, memberId: string) {
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    const membership = await prisma.organizationMember.findFirst({
      where: { id: memberId, organizationId },
      include: { role: true },
    });
    if (!membership) throw new NotFoundException("Membro não encontrado");
    if (membership.role.key === "owner") {
      throw new ForbiddenException("Não é possível remover o dono da organização por aqui");
    }
    if (membership.userId === actorUserId) {
      throw new BadRequestException("Você não pode remover a si mesmo da equipe");
    }
    if (membership.salesPartnerId) {
      await prisma.salesPartnerMember.deleteMany({
        where: { partnerId: membership.salesPartnerId, userId: membership.userId },
      });
    }
    return prisma.organizationMember.update({
      where: { id: memberId },
      data: { status: "REMOVED", salesPartnerId: null },
    });
  }

  async createSalesPartner(organizationId: string, userId: string, input: CreateSalesPartnerInput) {
    await this.orgAccess.assertPermission(organizationId, userId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    const baseSlug = slugify(input.name) || "parceiro";
    let slug = baseSlug;
    let suffix = 2;
    // slug precisa ser único por organização — tenta o nome puro, senão vai incrementando
    while (await prisma.salesPartner.findFirst({ where: { organizationId, slug } })) {
      slug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }
    return prisma.salesPartner.create({ data: { organizationId, name: input.name, slug, commissionBps: input.commissionBps } });
  }

  async listSalesPartners(organizationId: string, userId: string) {
    await this.orgAccess.assertPermission(organizationId, userId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    return prisma.salesPartner.findMany({
      where: { organizationId, active: true },
      include: { members: { include: { user: { select: { id: true, name: true, email: true } } } } },
      orderBy: { name: "asc" },
    });
  }

  /** Comprador segue o produtor — qualquer usuário logado, sem checagem de membership. */
  async follow(organizationId: string, userId: string) {
    const organization = await prisma.organization.findUnique({ where: { id: organizationId } });
    if (!organization) throw new NotFoundException("Organização não encontrada");
    return prisma.organizationFollow.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId },
      update: {},
    });
  }

  async unfollow(organizationId: string, userId: string) {
    await prisma.organizationFollow.deleteMany({ where: { organizationId, userId } });
    return { following: false };
  }

  async isFollowing(organizationId: string, userId: string) {
    const follow = await prisma.organizationFollow.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    return { following: !!follow };
  }

  async addBankAccount(organizationId: string, userId: string, input: {
    holderName: string; holderDocument: string; bankCode: string;
    agency: string; account: string; accountType: string; pixKey?: string;
  }) {
    // trocar o DESTINO DO DINHEIRO é ato de gestão, não de leitura financeira
    // (auditoria 2026-08-10: bastava FINANCE_VIEW)
    await this.orgAccess.assertPermission(organizationId, userId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    // a conta nova vira a padrão de repasse; trocar destino do dinheiro
    // carimba a quarentena de saque (48h) — defesa contra conta invadida
    const [, created] = await prisma.$transaction([
      prisma.bankAccount.updateMany({ where: { organizationId }, data: { isDefault: false } }),
      prisma.bankAccount.create({
        data: { organizationId, ...input, isDefault: true, pixKeyUpdatedAt: new Date() },
      }),
    ]);
    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        organizationId,
        action: "bank_account.changed",
        entityType: "bank_account",
        entityId: created.id,
        metadata: { quarantineHours: 48 },
      },
    });
    return created;
  }

  /**
   * Busca de contas de produtor para convite de promoter (nome, nome
   * comercial, CPF ou CNPJ). Documento só é comparado por igualdade exata
   * (nada de varrer por prefixo de CPF) e volta mascarado.
   */
  /** Só quem administra uma organização convida promoters (evita enumeração). */
  private async assertProducer(userId: string) {
    const administra = await prisma.organizationMember.findFirst({
      where: { userId, status: "ACTIVE", role: { key: { in: ["owner", "admin"] } } },
      select: { id: true },
    });
    if (!administra) {
      throw new ForbiddenException("Só produtores podem convidar promoters");
    }
  }

  /** Garante uma conta simples (e-mail) para o convidado — a barreira de entrada. */
  private async upsertBasicUser(email: string) {
    // sem diferenciar caixa (contas gêmeas, 2026-12-01)
    return (await acharOuCriarContaPorEmail(email)).conta;
  }

  private commissionSummary(link: {
    commissionType: string;
    commissionBps: number;
    commissionFixedCents: number;
  }) {
    if (link.commissionType === "PERCENT") return { commissionType: "PERCENT", commissionBps: link.commissionBps };
    if (link.commissionType === "FIXED")
      return { commissionType: "FIXED", commissionFixedCents: link.commissionFixedCents };
    return { commissionType: "NONE" };
  }

  /**
   * A CASA convida uma PESSOA (por e-mail) para ser promoter. Conta simples é
   * criada na hora se não existir — sem exigir produtor nem banco. Comissão
   * NONE/PERCENT/FIXED definida pela casa.
   */
  async invitePromoter(
    organizationId: string,
    actorUserId: string,
    // tipo vem do CONTRATO (2026-09-10): a copia manual daqui nao acompanhou
    // guestQuota/code quando eles nasceram e a API parou de compilar.
    input: InvitePromoterInput,
  ) {
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    const promoter = await this.upsertBasicUser(input.email);

    // escopo por evento (decisão 2026-08-15): o evento tem que ser DESTA casa
    if (input.eventId) {
      const evento = await prisma.event.findFirst({
        where: { id: input.eventId, organizationId },
        select: { id: true },
      });
      if (!evento) throw new BadRequestException("Evento não pertence a esta organização");
    }

    const data = {
      commissionType: input.commissionType,
      commissionBps: input.commissionType === "PERCENT" ? input.commissionBps ?? 0 : 0,
      commissionFixedCents: input.commissionType === "FIXED" ? input.commissionFixedCents ?? 0 : 0,
      eventId: input.eventId ?? null,
      guestQuota: input.guestQuota ?? 0,
      // código pessoal sempre em MAIÚSCULAS: o comprador digita como quiser
      code: input.code ? input.code.trim().toUpperCase() : null,
    };
    const existente = await prisma.promoterLink.findUnique({
      where: { organizationId_promoterUserId: { organizationId, promoterUserId: promoter.id } },
    });
    if (existente && existente.status !== "DECLINED" && existente.status !== "REMOVED") {
      throw new BadRequestException("Esta pessoa já foi convidada");
    }
    if (data.code) {
      const emUso = await prisma.promoterLink.findFirst({
        where: { code: data.code, ...(existente ? { NOT: { id: existente.id } } : {}) },
        select: { id: true },
      });
      if (emUso) {
        throw new BadRequestException(
          `O código ${data.code} já está em uso por outro promoter — escolha outro.`,
        );
      }
    }
    const slug = `${input.email.split("@")[0].replace(/[^a-z0-9]/gi, "").slice(0, 12)}-${Math.random().toString(36).slice(2, 6)}`;
    let link: PromoterLink;
    try {
      link = existente
        ? await prisma.promoterLink.update({
            where: { id: existente.id },
            data: { ...data, status: "INVITED", invitedBy: actorUserId, invitedAt: new Date(), respondedAt: null },
          })
        : await prisma.promoterLink.create({
            data: { organizationId, promoterUserId: promoter.id, ...data, slug, invitedBy: actorUserId },
          });
    } catch (error: unknown) {
      // corrida (2026-10-12): dois cliques em Convidar, ou o mesmo código
      // gravado por outra casa no mesmo instante — o unique do banco decide e
      // a resposta diz o motivo, em vez de "Internal server error"
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const alvo = Array.isArray(error.meta?.target)
          ? (error.meta?.target as string[]).join(",")
          : String(error.meta?.target ?? "");
        if (alvo.includes("code")) {
          throw new BadRequestException(`O código ${data.code} já está em uso por outro promoter — escolha outro.`);
        }
        // slug sorteado repetido (raríssimo): outro clique sorteia outro
        if (alvo.includes("slug")) {
          throw new ConflictException("Não foi possível criar o link do promoter agora — tente de novo.");
        }
        throw new BadRequestException("Esta pessoa já foi convidada");
      }
      throw error;
    }
    await prisma.auditLog.create({
      data: {
        actorUserId,
        organizationId,
        action: "promoter.invited",
        entityType: "promoter_link",
        entityId: link.id,
        metadata: { promoterUserId: promoter.id, ...data },
      },
    });

    // aviso por e-mail (bug 2026-08-15: convite ficava invisível — a pessoa
    // não recebia NADA). Best-effort pela fila persistente.
    const [org, eventoEscopo] = await Promise.all([
      prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true, displayName: true } }),
      input.eventId
        ? prisma.event.findUnique({ where: { id: input.eventId }, select: { title: true } })
        : Promise.resolve(null),
    ]);
    await prisma.notification
      .create({
        data: {
          channel: "EMAIL",
          recipient: input.email.toLowerCase().trim(),
          template: "promoter_invited",
          payload: {
            orgName: org?.displayName ?? org?.name ?? "uma casa na BoraFest",
            eventTitle: eventoEscopo?.title ?? null,
            panelUrl: `${process.env.PRODUCER_BASE_URL ?? "https://painel.borafest.com.br"}/organizacoes`,
          },
        },
      })
      .catch(() => undefined);
    return link;
  }

  /**
   * A CASA revoga o acesso do promoter (decisão 2026-08-15): o link para de
   * atribuir/comissionar NA HORA (guards filtram status ACTIVE) e os
   * vendedores dele ficam inertes junto (o caminho ?vd= exige o link ativo).
   */
  async revokePromoter(linkId: string, actorUserId: string) {
    const link = await prisma.promoterLink.findUnique({ where: { id: linkId } });
    if (!link) throw new NotFoundException("Promoter não encontrado");
    await this.orgAccess.assertPermission(link.organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    if (link.status === "REMOVED") throw new BadRequestException("Este promoter já foi removido");
    const updated = await prisma.promoterLink.update({
      where: { id: linkId },
      data: { status: "REMOVED", respondedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId,
        organizationId: link.organizationId,
        action: "promoter.revoked",
        entityType: "promoter_link",
        entityId: linkId,
        metadata: { promoterUserId: link.promoterUserId, slug: link.slug },
      },
    });
    return updated;
  }

  /**
   * A CASA muda a cota de convidados e o código pessoal de um promoter DELA
   * (2026-10-12). A cota nascia 0 e não havia rota nem tela para liberar: o
   * promoter tentava pôr alguém na lista e ouvia "peça para a produção liberar
   * a sua cota", e a produção não tinha onde. O código pessoal (ex.: BIA10)
   * também só existia no convite feito pela API.
   *
   * Regras no servidor, não na tela:
   *  - só dono ou administrador da Casa (a mesma régua de convidar e remover);
   *  - só vínculo desta Casa — o de outra responde como inexistente;
   *  - vínculo removido ou recusado não se edita (convide de novo);
   *  - código único em toda a plataforma, sempre em MAIÚSCULAS; `null` tira;
   *  - a mudança e o rastro na auditoria entram juntos, com o vínculo travado:
   *    dois cliques em Salvar esperam um pelo outro e o segundo, sem nada a
   *    mudar, não grava nem suja o histórico.
   */
  async updatePromoterLink(
    organizationId: string,
    linkId: string,
    actorUserId: string,
    input: UpdatePromoterLinkInput,
  ) {
    if (!UUID.test(organizationId) || !UUID.test(linkId)) {
      throw new NotFoundException("Promoter não encontrado nesta Casa");
    }
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);

    // o contrato já devolve em maiúsculas; a regra mora aqui também para quem
    // chamar o serviço sem passar por ele
    const codigo =
      input.code === undefined ? undefined : input.code === null ? null : input.code.trim().toUpperCase();
    if (codigo && !/^[A-Z0-9]{3,16}$/.test(codigo)) {
      throw new BadRequestException("O código precisa de 3 a 16 letras ou números");
    }
    const cota = input.guestQuota;
    if (cota !== undefined && (!Number.isInteger(cota) || cota < 0 || cota > 1000)) {
      throw new BadRequestException("A cota vai de 0 a 1000");
    }
    if (codigo === undefined && cota === undefined) {
      throw new BadRequestException("Informe a cota de convidados ou o código");
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const travado = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT id FROM promoter_links
          WHERE id = ${linkId}::uuid AND organization_id = ${organizationId}::uuid
          FOR UPDATE`;
        if (travado.length === 0) throw new NotFoundException("Promoter não encontrado nesta Casa");

        // lido DEPOIS da trava: o segundo clique já enxerga o que o primeiro gravou
        const link = await tx.promoterLink.findUniqueOrThrow({ where: { id: linkId } });
        if (link.status !== "INVITED" && link.status !== "ACTIVE") {
          throw new BadRequestException(
            "Este promoter não faz mais parte da Casa. Convide de novo para mudar o código ou a cota.",
          );
        }

        const data: Prisma.PromoterLinkUpdateInput = {};
        const antes: Record<string, string | number | null> = {};
        const depois: Record<string, string | number | null> = {};
        if (cota !== undefined && cota !== link.guestQuota) {
          data.guestQuota = cota;
          antes.guestQuota = link.guestQuota;
          depois.guestQuota = cota;
        }
        if (codigo !== undefined && codigo !== link.code) {
          if (codigo) {
            const emUso = await tx.promoterLink.findFirst({
              where: { code: codigo, NOT: { id: linkId } },
              select: { id: true },
            });
            if (emUso) {
              throw new ConflictException(`O código ${codigo} já está em uso por outro promoter — escolha outro.`);
            }
          }
          data.code = codigo;
          antes.code = link.code;
          depois.code = codigo;
        }

        if (Object.keys(depois).length === 0) return vinculoEditado(link);

        const atualizado = await tx.promoterLink.update({ where: { id: linkId }, data });
        await tx.auditLog.create({
          data: {
            actorUserId,
            organizationId,
            action: "promoter.updated",
            entityType: "promoter_link",
            entityId: linkId,
            metadata: { promoterUserId: link.promoterUserId, antes, depois },
          },
        });
        return vinculoEditado(atualizado);
      });
    } catch (error) {
      // corrida entre duas casas gravando o mesmo código: o unique do banco decide
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException(`O código ${codigo ?? ""} já está em uso por outro promoter — escolha outro.`);
      }
      throw error;
    }
  }

  /** Visão da CASA: promoters com vendas e comissão acumulada. */
  async listPromoters(organizationId: string, actorUserId: string) {
    await this.orgAccess.assertPermission(organizationId, actorUserId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    const links = await prisma.promoterLink.findMany({
      where: { organizationId, status: { in: ["INVITED", "ACTIVE"] } },
      include: {
        promoterUser: { select: { name: true, email: true } },
        // slug: o "Copiar link" do vínculo com escopo leva direto à festa dele
        event: { select: { title: true, slug: true } },
        _count: { select: { sellers: true } },
      },
      orderBy: { invitedAt: "desc" },
    });
    const stats = await prisma.order.groupBy({
      by: ["promoterLinkId"],
      // totalCents > 0: pedido de lista nasce PAID com 0 e não é venda — mesma
      // definição do relatório de promoter (paid_orders), para as telas baterem
      where: { promoterLinkId: { in: links.map((l) => l.id) }, status: { in: ["PAID", "FULFILLED"] }, totalCents: { gt: 0 } },
      _count: { _all: true },
      _sum: { promoterCommissionCents: true, totalCents: true },
    });
    const porLink = new Map(stats.map((s) => [s.promoterLinkId, s]));
    return links.map((link) => ({
      id: link.id,
      status: link.status,
      slug: link.slug,
      /** null = todos os eventos; senão, o título do evento do escopo */
      eventTitle: link.event?.title ?? null,
      /** escopo do vínculo (null = todos os eventos): a tela do evento filtra por ele */
      eventId: link.eventId,
      eventSlug: link.event?.slug ?? null,
      /** código pessoal (ex.: BIA10) e cota de convidados — a Casa edita (2026-10-12) */
      code: link.code,
      guestQuota: link.guestQuota,
      promoterName: link.promoterUser.name ?? link.promoterUser.email,
      sellers: link._count.sellers,
      paidOrders: porLink.get(link.id)?._count._all ?? 0,
      soldCents: porLink.get(link.id)?._sum.totalCents ?? 0,
      commissionCents: porLink.get(link.id)?._sum.promoterCommissionCents ?? 0,
      ...this.commissionSummary(link),
    }));
  }

  /** Convites de promoter pendentes para ESTE usuário (pessoa convidada). */
  async listMyPromoterInvites(userId: string) {
    return prisma.promoterLink.findMany({
      where: { promoterUserId: userId, status: "INVITED" },
      include: { organization: { select: { id: true, name: true, displayName: true } } },
      orderBy: { invitedAt: "desc" },
    });
  }

  /** A pessoa convidada aceita/recusa ser promoter. */
  async respondPromoterInvite(linkId: string, userId: string, accept: boolean) {
    const link = await prisma.promoterLink.findUniqueOrThrow({ where: { id: linkId } });
    if (link.promoterUserId !== userId) throw new ForbiddenException("Convite não é seu");
    if (link.status !== "INVITED") throw new BadRequestException("Convite já respondido");
    const updated = await prisma.promoterLink.update({
      where: { id: linkId },
      data: { status: accept ? "ACTIVE" : "DECLINED", respondedAt: new Date() },
    });
    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        organizationId: link.organizationId,
        action: accept ? "promoter.accepted" : "promoter.declined",
        entityType: "promoter_link",
        entityId: linkId,
      },
    });
    return updated;
  }

  /** Lado do PROMOTER: meus vínculos ativos, link e vendas (dinheiro só se houver comissão). */
  async listMyPromoterEngagements(userId: string) {
    const links = await prisma.promoterLink.findMany({
      where: { promoterUserId: userId, status: "ACTIVE" },
      include: {
        organization: { select: { name: true, displayName: true } },
        // O EVENTO precisa vir junto (2026-09-08): sem ele o link do promoter só
        // podia apontar para a HOME (/?pr=slug) e o comprador caía na loja para
        // caçar a festa sozinho — atrito em cima do funil que mais converte.
        // Agora dá para montar /{eventSlug}?pr={slug}, como o link da atlética
        // já fazia.
        event: { select: { id: true, title: true, slug: true, startsAt: true } },
      },
      orderBy: { invitedAt: "desc" },
    });
    const stats = await prisma.order.groupBy({
      by: ["promoterLinkId"],
      // totalCents > 0: pedido de lista nasce PAID com 0 e não é venda — mesma
      // definição do relatório de promoter (paid_orders), para as telas baterem
      where: { promoterLinkId: { in: links.map((l) => l.id) }, status: { in: ["PAID", "FULFILLED"] }, totalCents: { gt: 0 } },
      _count: { _all: true },
      // soldCents: o promoter precisa ver o que VENDEU, não só a comissão —
      // a casa já via isso (listPromoters), ele não.
      _sum: { promoterCommissionCents: true, totalCents: true },
    });
    const porLink = new Map(stats.map((s) => [s.promoterLinkId, s]));

    // Vínculo sem evento vale para TODOS os eventos da casa: devolvemos a
    // agenda publicada dela para a tela montar um link por evento mesmo assim.
    const semEscopo = links.filter((l) => !l.eventId).map((l) => l.organizationId);
    const agenda = semEscopo.length
      ? await prisma.event.findMany({
          where: {
            organizationId: { in: semEscopo },
            status: "PUBLISHED",
            // privado só por link do produtor (2026-10-11); promoter de evento privado = vínculo com escopo
            isPrivate: false,
            endsAt: { gte: new Date() },
          },
          select: { id: true, title: true, slug: true, startsAt: true, organizationId: true },
          orderBy: { startsAt: "asc" },
          take: 50,
        })
      : [];

    return links.map((link) => ({
      id: link.id,
      hostName: link.organization.displayName ?? link.organization.name,
      slug: link.slug,
      code: link.code,
      guestQuota: link.guestQuota,
      paidOrders: porLink.get(link.id)?._count._all ?? 0,
      soldCents: porLink.get(link.id)?._sum.totalCents ?? 0,
      /** evento do escopo (null = vale para todos os eventos da casa) */
      event: link.event
        ? { id: link.event.id, title: link.event.title, slug: link.event.slug, startsAt: link.event.startsAt }
        : null,
      /** quando o vínculo não tem escopo, a agenda da casa para escolher o evento */
      events: link.eventId
        ? []
        : agenda
            .filter((e) => e.organizationId === link.organizationId)
            .map((e) => ({ id: e.id, title: e.title, slug: e.slug, startsAt: e.startsAt })),
      ...(link.commissionType !== "NONE"
        ? { ...this.commissionSummary(link), commissionCents: porLink.get(link.id)?._sum.promoterCommissionCents ?? 0 }
        : {}),
    }));
  }

  // ---- vendedores do promoter (nível 3) -----------------------------------

  /** O PROMOTER convida uma pessoa (por e-mail) para vender no link dele. */
  async inviteSeller(promoterLinkId: string, actorUserId: string, input: { email: string }) {
    const link = await prisma.promoterLink.findUniqueOrThrow({ where: { id: promoterLinkId } });
    if (link.promoterUserId !== actorUserId) throw new ForbiddenException("Este promoter não é seu");
    if (link.status !== "ACTIVE") throw new BadRequestException("Aceite o convite de promoter primeiro");
    const seller = await this.upsertBasicUser(input.email);
    if (seller.id === actorUserId) throw new BadRequestException("Você já é o promoter");
    const existente = await prisma.promoterSeller.findUnique({
      where: { promoterLinkId_sellerUserId: { promoterLinkId, sellerUserId: seller.id } },
    });
    if (existente && existente.status !== "DECLINED" && existente.status !== "REMOVED") {
      throw new BadRequestException("Esta pessoa já foi convidada");
    }
    const slug = `${input.email.split("@")[0].replace(/[^a-z0-9]/gi, "").slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`;
    return existente
      ? prisma.promoterSeller.update({
          where: { id: existente.id },
          data: { status: "INVITED", invitedAt: new Date(), respondedAt: null },
        })
      : prisma.promoterSeller.create({ data: { promoterLinkId, sellerUserId: seller.id, slug } });
  }

  /** Convites de vendedor pendentes para ESTE usuário. */
  async listMySellerInvites(userId: string) {
    return prisma.promoterSeller.findMany({
      where: { sellerUserId: userId, status: "INVITED" },
      include: {
        promoterLink: {
          include: {
            organization: { select: { name: true, displayName: true } },
            promoterUser: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { invitedAt: "desc" },
    });
  }

  async respondSellerInvite(sellerId: string, userId: string, accept: boolean) {
    const seller = await prisma.promoterSeller.findUniqueOrThrow({ where: { id: sellerId } });
    if (seller.sellerUserId !== userId) throw new ForbiddenException("Convite não é seu");
    if (seller.status !== "INVITED") throw new BadRequestException("Convite já respondido");
    return prisma.promoterSeller.update({
      where: { id: sellerId },
      data: { status: accept ? "ACTIVE" : "DECLINED", respondedAt: new Date() },
    });
  }

  /** Lado do VENDEDOR: meus vínculos ativos e quanto EU vendi (nunca dinheiro). */
  async listMySellerEngagements(userId: string) {
    const sellers = await prisma.promoterSeller.findMany({
      where: { sellerUserId: userId, status: "ACTIVE" },
      include: {
        promoterLink: {
          include: {
            organization: { select: { name: true, displayName: true } },
            promoterUser: { select: { name: true, email: true } },
          },
        },
      },
      orderBy: { invitedAt: "desc" },
    });
    const stats = await prisma.order.groupBy({
      by: ["promoterSellerId"],
      where: { promoterSellerId: { in: sellers.map((s) => s.id) }, status: { in: ["PAID", "FULFILLED"] } },
      _count: { _all: true },
      _sum: { totalCents: true },
    });
    const porSeller = new Map(stats.map((s) => [s.promoterSellerId, s]));
    return sellers.map((seller) => ({
      id: seller.id,
      slug: seller.slug,
      hostName: seller.promoterLink.organization.displayName ?? seller.promoterLink.organization.name,
      promoterName: seller.promoterLink.promoterUser.name ?? seller.promoterLink.promoterUser.email,
      paidOrders: porSeller.get(seller.id)?._count._all ?? 0,
      soldCents: porSeller.get(seller.id)?._sum.totalCents ?? 0,
    }));
  }

  /** Cascata: o PROMOTER vê quanto cada vendedor dele vendeu. */
  async listSellersOfPromoter(promoterLinkId: string, actorUserId: string) {
    const link = await prisma.promoterLink.findUniqueOrThrow({ where: { id: promoterLinkId } });
    // o proprio promoter ve a downline dele; do lado da casa, exige GESTAO
    // (auditoria 2026-08-30): antes QUALQUER membro ativo — ate um vendedor de
    // baixo privilegio — via a downline e o faturamento de qualquer promoter.
    if (link.promoterUserId !== actorUserId) {
      await this.orgAccess.assertPermission(
        link.organizationId,
        actorUserId,
        PERMISSIONS.FINANCE_VIEW,
      );
    }
    const sellers = await prisma.promoterSeller.findMany({
      where: { promoterLinkId, status: { in: ["INVITED", "ACTIVE"] } },
      include: { sellerUser: { select: { name: true, email: true } } },
      orderBy: { invitedAt: "desc" },
    });
    const stats = await prisma.order.groupBy({
      by: ["promoterSellerId"],
      where: { promoterSellerId: { in: sellers.map((s) => s.id) }, status: { in: ["PAID", "FULFILLED"] } },
      _count: { _all: true },
      _sum: { totalCents: true },
    });
    const porSeller = new Map(stats.map((s) => [s.promoterSellerId, s]));
    return sellers.map((seller) => ({
      id: seller.id,
      status: seller.status,
      slug: seller.slug,
      sellerName: seller.sellerUser.name ?? seller.sellerUser.email,
      paidOrders: porSeller.get(seller.id)?._count._all ?? 0,
      soldCents: porSeller.get(seller.id)?._sum.totalCents ?? 0,
    }));
  }

  async listBankAccounts(organizationId: string, userId: string) {
    // dado bancário completo (documento do titular, agência, conta, chave Pix)
    // exige gestão da organização, não só ver o financeiro (auditoria 2026-08-29)
    await this.orgAccess.assertPermission(organizationId, userId, PERMISSIONS.ORG_MANAGE_MEMBERS);
    return prisma.bankAccount.findMany({ where: { organizationId }, orderBy: { createdAt: "desc" } });
  }

}
