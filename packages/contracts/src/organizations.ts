import { z } from "zod";

export const producerTypeSchema = z.enum(["CASA", "ATLETICA", "PRODUTORA", "INDEPENDENTE", "OUTRO"]);
export type ProducerTypeInput = z.infer<typeof producerTypeSchema>;

export const createOrganizationSchema = z.object({
  name: z.string().min(2),
  kind: z.enum(["INDIVIDUAL", "COMPANY"]),
  document: z.string().min(11),
  /** classificação comercial — obrigatória no cadastro novo */
  producerType: producerTypeSchema,
});
export type CreateOrganizationInput = z.infer<typeof createOrganizationSchema>;

/**
 * E-mail de convite sempre minúsculo (contas gêmeas, 2026-12-01): "Fulana@" e
 * "fulana@" são a mesma caixa, e o unique do banco diferencia caixa.
 */
const emailDeConvite = z
  .string()
  .trim()
  .email()
  .transform((e) => e.toLowerCase());

export const inviteMemberSchema = z.object({
  email: emailDeConvite,
  roleKey: z.enum(["owner", "admin", "operator", "finance", "seller"]),
  partnerId: z.string().uuid().optional(),
});
export type InviteMemberInput = z.infer<typeof inviteMemberSchema>;

export const createSalesPartnerSchema = z.object({
  name: z.string().min(2),
  commissionBps: z.number().int().min(0).max(10000).default(0),
});
export type CreateSalesPartnerInput = z.infer<typeof createSalesPartnerSchema>;

export const createBankAccountSchema = z.object({
  holderName: z.string().min(2),
  holderDocument: z.string().min(11).max(18),
  bankCode: z.string().min(3).max(3),
  agency: z.string().min(1).max(6),
  account: z.string().min(1).max(15),
  accountType: z.enum(["corrente", "poupanca"]),
  pixKey: z.string().optional(),
});
export type CreateBankAccountInput = z.infer<typeof createBankAccountSchema>;

/** Atualização do nome comercial legado da organização. */
export const updateOrganizationSchema = z.object({
  /** nome mostrado ao público no lugar do nome civil/razão social */
  displayName: z.string().trim().min(2).max(80).nullable().optional(),
});
export type UpdateOrganizationInput = z.infer<typeof updateOrganizationSchema>;

const publicHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .max(300)
  .refine((value) => /^https?:\/\//i.test(value), {
    message: "Use uma URL começando com http:// ou https://",
  });

/** Identidade permanente da Casa no perfil público da BoraFest. */
export const updateOrganizationPublicProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(80).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
  instagramUrl: publicHttpUrlSchema.nullable().optional(),
  websiteUrl: publicHttpUrlSchema.nullable().optional(),
});
export type UpdateOrganizationPublicProfileInput = z.infer<typeof updateOrganizationPublicProfileSchema>;

/**
 * Convite de promoter (Promoter v3): a CASA convida uma PESSOA por e-mail.
 * Comissão definida pela casa: NONE (só contabiliza, dinheiro fica com a casa),
 * PERCENT (% do ingresso) ou FIXED (valor por ingresso). Promoter não precisa
 * ser produtor — conta simples basta; chave Pix só ao sacar.
 */
export const invitePromoterSchema = z
  .object({
    email: emailDeConvite,
    /** escopo: ausente = todos os eventos da casa; presente = SÓ este evento */
    eventId: z.string().uuid().optional(),
    commissionType: z.enum(["NONE", "PERCENT", "FIXED"]).default("NONE"),
    /** PERCENT: bps (500 = 5%) */
    commissionBps: z.number().int().min(0).max(5000).optional(),
    /** FIXED: centavos por ingresso vendido */
    commissionFixedCents: z.number().int().min(0).max(1_000_000).optional(),
    /** quantas cortesias esta pessoa pode cadastrar na lista de convidados (0 = nenhuma) */
    guestQuota: z.number().int().min(0).max(1000).optional(),
    /** código pessoal do promoter (ex.: BIA10) — o comprador digita no checkout */
    code: z.string().min(3).max(16).regex(/^[A-Za-z0-9]+$/, "Use só letras e números").optional(),
  })
  .refine((v) => v.commissionType !== "PERCENT" || (v.commissionBps ?? 0) > 0, {
    message: "Comissão percentual precisa de um valor maior que zero",
  })
  .refine((v) => v.commissionType !== "FIXED" || (v.commissionFixedCents ?? 0) > 0, {
    message: "Comissão fixa precisa de um valor por ingresso maior que zero",
  });
export type InvitePromoterInput = z.infer<typeof invitePromoterSchema>;

const textoDoCodigo = "O código precisa de 3 a 16 letras ou números";

/**
 * A CASA ajusta o vínculo do promoter depois do convite (2026-10-12). A cota
 * de convidados nascia 0 e não havia onde liberar — o promoter tentava pôr
 * alguém na lista e levava "peça para a produção liberar a sua cota", e a
 * produção não tinha tela nem rota. O código pessoal também não tinha campo.
 *
 * - `guestQuota`: quantos convidados o promoter pode pôr na lista de cada
 *   evento (0 = nenhum). Mesmo teto do convite.
 * - `code`: código pessoal, sempre gravado em MAIÚSCULAS; `null` tira o código.
 *
 * Pelo menos um dos dois precisa vir.
 */
export const updatePromoterLinkSchema = z
  .object({
    guestQuota: z
      .number()
      .int("A cota precisa ser um número inteiro")
      .min(0, "A cota vai de 0 a 1000")
      .max(1000, "A cota vai de 0 a 1000")
      .optional(),
    code: z
      .string()
      .trim()
      .min(3, textoDoCodigo)
      .max(16, textoDoCodigo)
      .regex(/^[A-Za-z0-9]+$/, "Use só letras e números no código")
      .transform((codigo) => codigo.toUpperCase())
      .nullable()
      .optional(),
  })
  .refine((v) => v.guestQuota !== undefined || v.code !== undefined, {
    message: "Informe a cota de convidados ou o código",
  });
export type UpdatePromoterLinkInput = z.infer<typeof updatePromoterLinkSchema>;

/** Convite de vendedor (nível 3): o promoter convida uma pessoa por e-mail. Vendedor nunca recebe dinheiro pela plataforma. */
export const inviteSellerSchema = z.object({
  email: emailDeConvite,
});
export type InviteSellerInput = z.infer<typeof inviteSellerSchema>;
