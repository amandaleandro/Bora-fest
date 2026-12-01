import { prisma, Prisma } from "@borafest/database";

/**
 * CONTAS GÊMEAS (bug da Marcela, 2026-12-01).
 *
 * `users.email` é @unique, mas o unique do Postgres diferencia maiúscula de
 * minúscula: "Marcela@gmail.com" e "marcela@gmail.com" cabem como DUAS contas.
 * O login e o cadastro já procuravam sem diferenciar caixa (auditoria de
 * 30/08), mas o checkout, o balcão, o código do site e os convites procuravam
 * pela grafia exata, minúscula. Resultado: quem tinha conta antiga gravada com
 * maiúscula ganhava uma segunda conta, vazia, na primeira compra pelo site.
 * Aí o "esqueci a senha" e o login escolhiam uma das duas por sorte (findFirst
 * sem ordem). A Marcela caiu na conta sem a produtora. O cadastro do painel
 * respondeu "Já existe uma organização com esse CPF", porque a produtora dela
 * estava na conta gêmea.
 *
 * Regra daqui em diante: e-mail se procura SEMPRE sem diferenciar caixa e se
 * grava SEMPRE minúsculo. Toda busca de conta por e-mail passa por aqui.
 */

type ComUser = Pick<typeof prisma, "user">;

export function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Todas as contas cujo e-mail é o mesmo ignorando maiúsculas. A ordem é
 * estável: primeiro a grafia minúscula exata, depois a mais antiga. Assim a
 * escolha nunca depende da ordem física das linhas no banco.
 */
export async function contasDoEmail(email: string, db: ComUser = prisma) {
  const alvo = normalizarEmail(email);
  if (!alvo) return [];
  const contas = await db.user.findMany({
    where: { email: { equals: alvo, mode: "insensitive" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  // sort estável: dentro de cada grupo continua valendo a ordem por data
  return contas.sort((a, b) => Number(b.email === alvo) - Number(a.email === alvo));
}

/** A conta deste e-mail, sem diferenciar caixa. Nunca cria nada. */
export async function acharContaPorEmail(email: string, db: ComUser = prisma) {
  const [conta] = await contasDoEmail(email, db);
  return conta ?? null;
}

/**
 * Acha a conta do e-mail ou cria uma, gravando o e-mail em minúsculas. Não
 * cria gêmea de conta antiga gravada com maiúscula. Se dois pedidos chegarem
 * ao mesmo tempo, quem perder a corrida do unique devolve a conta que ganhou.
 */
export async function acharOuCriarContaPorEmail(
  email: string,
  dados: Omit<Prisma.UserCreateInput, "email"> = {},
  db: ComUser = prisma,
) {
  const existente = await acharContaPorEmail(email, db);
  if (existente) return { conta: existente, criada: false as const };
  try {
    const conta = await db.user.create({ data: { ...dados, email: normalizarEmail(email) } });
    return { conta, criada: true as const };
  } catch (erro) {
    if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") {
      const venceu = await acharContaPorEmail(email, db);
      if (venceu) return { conta: venceu, criada: false as const };
    }
    throw erro;
  }
}

/** Do papel mais forte para o mais fraco. */
const FORCA_DO_PAPEL = ["owner", "admin", "finance", "operator", "seller"];
const forca = (chave: string) => {
  const i = FORCA_DO_PAPEL.indexOf(chave);
  return i === -1 ? FORCA_DO_PAPEL.length : i;
};

/**
 * A conta logada herda os vínculos de produtora das gêmeas dela. Gêmeas são
 * contas com o mesmo e-mail escrito com outra caixa.
 *
 * POR QUE É SEGURO: só roda para conta com e-mail COMPROVADO (`emailVerifiedAt`,
 * marcado pelo código do site, pelo link do e-mail ou pelo "esqueci a senha").
 * Quem controla a caixa de entrada já consegue tomar a gêmea pelo "esqueci a
 * senha". Herdar o vínculo não dá a ninguém um acesso que essa pessoa já não
 * tivesse. Conta sem e-mail comprovado não herda nada. (A correção de e-mail
 * do pedido sobe o sessionVersion, para o link mágico antigo não "comprovar"
 * o e-mail novo — ver orders.service.)
 *
 * Herda só vínculo ATIVO, com o mesmo papel (o mais forte, se a gêmea tiver
 * vários). Não rebaixa papel que a conta já tem e não ressuscita vínculo
 * REMOVIDO: remoção é decisão explícita do dono e continua valendo.
 *
 * Devolve os ids das organizações que passaram a valer para esta conta.
 */
export async function herdarVinculosDasGemeas(userId: string): Promise<string[]> {
  const eu = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerifiedAt: true },
  });
  if (!eu?.email || !eu.emailVerifiedAt) return [];

  const daGemea = await prisma.organizationMember.findMany({
    where: {
      status: "ACTIVE",
      userId: { not: userId },
      user: { email: { equals: normalizarEmail(eu.email), mode: "insensitive" } },
    },
    include: { role: { select: { key: true } } },
  });
  if (daGemea.length === 0) return [];

  // o vínculo mais forte de cada organização
  const melhorPorOrg = new Map<string, (typeof daGemea)[number]>();
  for (const v of daGemea) {
    const atual = melhorPorOrg.get(v.organizationId);
    if (!atual || forca(v.role.key) < forca(atual.role.key)) melhorPorOrg.set(v.organizationId, v);
  }

  const herdadas: string[] = [];
  for (const [organizationId, modelo] of melhorPorOrg) {
    const meu = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { role: { select: { key: true } } },
    });
    if (meu?.status === "REMOVED") continue;
    if (meu?.status === "ACTIVE" && forca(meu.role.key) <= forca(modelo.role.key)) continue;

    // dois logins ao mesmo tempo podem tentar criar o mesmo vínculo: quem
    // perde a corrida do unique (organização, conta) só segue adiante
    const vinculo = await prisma.organizationMember
      .upsert({
        where: { organizationId_userId: { organizationId, userId } },
        update: {
          status: "ACTIVE",
          roleId: modelo.roleId,
          salesPartnerId: modelo.salesPartnerId,
          joinedAt: meu?.joinedAt ?? new Date(),
        },
        create: {
          organizationId,
          userId,
          roleId: modelo.roleId,
          salesPartnerId: modelo.salesPartnerId,
          status: "ACTIVE",
          joinedAt: new Date(),
        },
      })
      .catch((erro: unknown) => {
        if (erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === "P2002") return null;
        throw erro;
      });
    if (!vinculo) continue;
    await prisma.auditLog.create({
      data: {
        actorUserId: userId,
        organizationId,
        action: "member.inherited_from_same_email",
        entityType: "organization_member",
        entityId: vinculo.id,
        metadata: { fromUserId: modelo.userId, roleKey: modelo.role.key, previousStatus: meu?.status ?? null },
      },
    });
    herdadas.push(organizationId);
  }
  return herdadas;
}
