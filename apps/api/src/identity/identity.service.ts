import { ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Prisma, prisma } from "@borafest/database";
import {
  generateOtpCode,
  hashOtpCode,
  verifyOtpCode,
  createSessionToken,
  verifySessionToken,
  OTP_TTL_MINUTES,
  OTP_MAX_ATTEMPTS,
  hashPassword,
  verifyPassword,
  generateResetToken,
  hashResetToken,
  PASSWORD_RESET_TTL_MINUTES,
} from "@borafest/auth";
import { withContext } from "@borafest/observability";
import { acharContaPorEmail, contasDoEmail, herdarVinculosDasGemeas } from "../common/conta-por-email";
import type {
  PasswordLoginInput,
  RecoverPasswordInput,
  RegisterInput,
  RequestOtpInput,
  ResetPasswordInput,
  VerifyOtpInput,
} from "@borafest/contracts";

const log = withContext({ module: "identity" });

/**
 * Hash-isca para o login gastar o MESMO custo quando a conta não existe —
 * sem isso, o tempo de resposta denunciava se um e-mail tinha conta.
 */
const IDENTITY_DUMMY_HASH = hashPassword("borafest-timing-equalizer");

/**
 * Versão vigente dos Termos de Uso e da Política de Privacidade — a que o
 * cadastro do painel mostra (o link vai para o /legal do site). É a MESMA do
 * CONSENT_VERSION de apps/checkout/lib/consent.ts: publicar texto novo é trocar
 * nos dois lugares juntos (o contrato do cadastro não carrega a versão).
 */
export const VERSAO_DOS_TERMOS = "v2026-07";

const CONTA_JA_EXISTE = "Já existe uma conta com este e-mail — faça login";

/** IP e navegador de quem aceitou (mesmo formato do aceite do checkout). */
export type OrigemDoAceite = { ip?: string; userAgent?: string };

@Injectable()
export class IdentityService {
  private async activateInvitedMemberships(userId: string) {
    await prisma.organizationMember.updateMany({
      where: { userId, status: "INVITED" },
      data: { status: "ACTIVE", joinedAt: new Date() },
    });
  }

  async requestOtp(input: RequestOtpInput) {
    const code = generateOtpCode();
    const codeHash = hashOtpCode(code, input.destination);
    const expiresAt = new Date(Date.now() + OTP_TTL_MINUTES * 60 * 1000);

    await prisma.$transaction([
      prisma.otpChallenge.create({
        data: {
          destination: input.destination,
          channel: input.channel,
          codeHash,
          expiresAt,
        },
      }),
      // envio real via fila persistente de notificações (worker entrega pelo
      // adapter configurado — devlog em dev, provedor real em produção)
      prisma.notification.create({
        data: {
          // SMS não tem sender próprio ainda — destino telefônico vai pelo WhatsApp
          channel: input.channel === "EMAIL" ? "EMAIL" : "WHATSAPP",
          recipient: input.destination,
          template: "otp_code",
          payload: { code, ttlMinutes: OTP_TTL_MINUTES },
        },
      }),
    ]);

    log.info({ destination: input.destination, channel: input.channel }, "otp requested");
    if (process.env.NODE_ENV !== "production") {
      log.info({ code }, "otp code (dev only)");
    }

    return { sent: true, expiresAt };
  }

  async verifyOtp(input: VerifyOtpInput) {
    const challenge = await prisma.otpChallenge.findFirst({
      where: {
        destination: input.destination,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!challenge) {
      throw new UnauthorizedException("Código inválido ou expirado");
    }

    // TOCTOU (auditoria 2026-08-29): antes lia `attempts`, checava e só
    // incrementava DEPOIS — duas requisições paralelas liam o mesmo valor e o
    // teto de 5 tentativas virava ilimitado, permitindo força-bruta do código
    // de 6 dígitos. Agora a tentativa é RESERVADA atomicamente no banco antes
    // de comparar o código: o `attempts < MAX` no WHERE é avaliado sob trava de
    // linha, então N requisições concorrentes nunca passam do teto.
    const claim = await prisma.otpChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
      data: { attempts: { increment: 1 } },
    });
    if (claim.count === 0) {
      throw new UnauthorizedException("Código inválido ou expirado");
    }

    const isValid = verifyOtpCode(input.code, input.destination, challenge.codeHash);

    if (!isValid) {
      // a tentativa já foi contada no claim acima
      throw new UnauthorizedException("Código inválido ou expirado");
    }

    // código digitado = posse do e-mail comprovada — abre o 1º ingresso.
    // Busca SEM diferenciar caixa (contas gêmeas, 2026-12-01): o upsert pela
    // grafia exata criava uma 2ª conta para quem tinha a antiga com maiúscula.
    const user = await this.contaDoCanalVerificada(input.destination);

    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { consumedAt: new Date(), userId: user.id },
    });

    // OTP verificado = posse do e-mail comprovada: reivindica os pedidos feitos
    // como convidado com este e-mail, para os ingressos aparecerem na carteira.
    await prisma.order.updateMany({
      where: { userId: null, contactEmail: { equals: input.destination, mode: "insensitive" } },
      data: { userId: user.id },
    });

    const token = await createSessionToken({ sub: user.id, sv: user.sessionVersion });

    // NAO devolver a User row crua (auditoria 2026-08-29): ela carrega
    // passwordHash, cpf e telefone. `platformRole` volta (2026-09-25): é o
    // papel da própria pessoa logada, não é segredo — e o backoffice decide o
    // acesso por ele; sem o campo, nenhum ADMIN conseguia entrar.
    return { token, user: { id: user.id, name: user.name, email: user.email, platformRole: user.platformRole } };
  }
  /**
   * Link mágico do e-mail de "seu ingresso está pronto": clicar É a prova de
   * posse do e-mail — verifica a conta, loga e devolve o pedido de destino.
   */
  async verifyMagicLink(token: string) {
    let claims: { sub?: string; purpose?: string; orderToken?: string; sv?: number };
    try {
      claims = (await verifySessionToken(token)) as typeof claims;
    } catch {
      throw new UnauthorizedException("Link inválido ou expirado — peça um código no site");
    }
    if (claims.purpose !== "email-verify" || !claims.sub) {
      throw new UnauthorizedException("Link inválido ou expirado — peça um código no site");
    }
    // amarra o link ao session_version (auditoria 2026-08-30): trocar a senha
    // (ou apagar a conta) incrementa o sv e invalida os links de e-mail antigos,
    // como já acontece com as sessões. Link de conta sem senha nasce com sv=0.
    const alvo = await prisma.user.findUnique({
      where: { id: claims.sub },
      select: { sessionVersion: true },
    });
    const svToken = typeof claims.sv === "number" ? claims.sv : 0;
    if (!alvo || alvo.sessionVersion !== svToken) {
      throw new UnauthorizedException("Link expirado — peça um novo (a conta mudou desde o envio)");
    }
    const user = await prisma.user.update({
      where: { id: claims.sub },
      data: { emailVerifiedAt: new Date() },
    });
    // mesmo efeito do OTP: reivindica pedidos de convidado antigos deste e-mail
    if (user.email) {
      await prisma.order.updateMany({
        where: { userId: null, contactEmail: { equals: user.email, mode: "insensitive" } },
        data: { userId: user.id },
      });
    }
    const session = await createSessionToken({ sub: user.id, sv: user.sessionVersion });
    // idem verifyOtp: nada de User row crua (passwordHash/cpf/telefone)
    return {
      token: session,
      user: { id: user.id, name: user.name, email: user.email, platformRole: user.platformRole },
      orderToken: claims.orderToken ?? null,
    };
  }

  // --- auth por senha (painel do produtor) ---------------------------------

  async registerWithPassword(input: RegisterInput, origem: OrigemDoAceite = {}) {
    const existing = await acharContaPorEmail(input.email);
    // TAKEOVER DE CONTA (auditoria de seguranca 2026-08-29): o codigo antigo so
    // barrava quem JA tinha senha. Toda conta SEM senha — e todo comprador do
    // checkout tem uma, criada pelo e-mail — caia no ramo de update: quem
    // soubesse o e-mail definia a senha e recebia um token de sessao da conta
    // da vitima (ingressos, pedidos, vinculos de organizacao). Provado ao vivo.
    //
    // Registro NUNCA reivindica uma conta que ja existe. Quem comprou e quer
    // senha usa "entrar" -> "esqueci a senha": o link vai para o e-mail DELE,
    // que e a unica prova de posse aceitavel.
    if (existing) {
      throw new ConflictException(
        existing.passwordHash
          ? CONTA_JA_EXISTE
          : "Já existe uma conta com este e-mail (criada em uma compra). Clique em \"Entrar\" e depois em \"Esqueci minha senha\" para definir a sua.",
      );
    }

    // LGPD (2026-10-12): o aceite do cadastro vira prova, como no checkout —
    // uma linha por documento (termos e privacidade), com a versão vigente, a
    // hora, o IP e o navegador de quem clicou. Antes só ficava a data em
    // users.termsAcceptedAt. Conta e aceite saem juntos, ou nenhum.
    const aceitoEm = new Date();
    const ip = origem.ip ?? null;
    const userAgent = origem.userAgent ?? null;
    // o hash (scrypt, caro de propósito) sai antes: a transação fica curta
    const passwordHash = hashPassword(input.password);
    const user = await prisma
      .$transaction(async (tx) => {
        const criado = await tx.user.create({
          data: {
            name: input.name,
            email: input.email,
            passwordHash,
            termsAcceptedAt: aceitoEm,
          },
        });
        await tx.consent.createMany({
          data: [
            { userId: criado.id, document: "terms", version: VERSAO_DOS_TERMOS, acceptedAt: aceitoEm, ip, userAgent },
            { userId: criado.id, document: "privacy", version: VERSAO_DOS_TERMOS, acceptedAt: aceitoEm, ip, userAgent },
          ],
        });
        return criado;
      })
      .catch((error: unknown) => {
        // clique duplo no "Criar conta": as duas chamadas passam pela busca acima
        // e só uma cria — a outra recebe o aviso de conta existente, não um 500
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException(CONTA_JA_EXISTE);
        }
        throw error;
      });

    await this.activateInvitedMemberships(user.id);
    log.info({ userId: user.id }, "conta de produtor criada (senha)");
    const token = await createSessionToken({ sub: user.id, sv: user.sessionVersion });
    return { token, user: { id: user.id, name: user.name, email: user.email } };
  }

  async loginWithPassword(input: PasswordLoginInput) {
    // busca insensível a caixa (auditoria 2026-08-30): o schema já normaliza o
    // input, mas contas antigas podem ter sido gravadas com maiúscula — sem CI,
    // o login delas quebraria.
    //
    // CONTAS GÊMEAS (2026-12-01): o mesmo e-mail pode ter duas contas antigas,
    // uma com maiúscula. O findFirst escolhia uma delas por sorte e a senha
    // certa da outra dava "senha inválida". Agora a senha é conferida contra
    // cada gêmea com senha, em ordem estável, e vale a primeira que bater.
    const comSenha = (await contasDoEmail(input.email)).filter((c) => c.passwordHash);
    // Timing constante (auditoria 2026-08-29): antes, e-mail inexistente pulava
    // o scrypt e respondia mais rápido — dava pra enumerar contas pelo tempo.
    // Agora sempre gastamos o mesmo custo, comparando contra um hash-isca quando
    // a conta não existe ou não tem senha.
    let user: (typeof comSenha)[number] | null = null;
    if (comSenha.length === 0) {
      verifyPassword(input.password, IDENTITY_DUMMY_HASH);
    } else {
      for (const conta of comSenha) {
        if (verifyPassword(input.password, conta.passwordHash!)) {
          user = conta;
          break;
        }
      }
    }
    if (!user) {
      throw new UnauthorizedException("E-mail ou senha inválidos");
    }
    await this.activateInvitedMemberships(user.id);
    await this.herdarDasGemeas(user.id);
    const token = await createSessionToken({ sub: user.id, sv: user.sessionVersion });
    return { token, user: { id: user.id, name: user.name, email: user.email } };
  }

  /** Sempre responde {sent:true} — sem enumeração de contas. */
  async recoverPassword(input: RecoverPasswordInput) {
    // ordem estável entre gêmeas (minúscula exata primeiro): o link sempre
    // vai para a mesma conta, e não para uma escolhida por sorte
    const user = await acharContaPorEmail(input.email);
    if (user) {
      const { token, tokenHash } = generateResetToken();
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000);
      const baseUrl = process.env.PRODUCER_BASE_URL ?? "http://localhost:3001";
      await prisma.$transaction([
        // um pedido novo invalida os anteriores (auditoria 2026-08-29): antes
        // todos os links emitidos continuavam valendo em paralelo
        prisma.passwordResetToken.updateMany({
          where: { userId: user.id, usedAt: null },
          data: { usedAt: new Date() },
        }),
        prisma.passwordResetToken.create({ data: { userId: user.id, tokenHash, expiresAt } }),
        prisma.notification.create({
          data: {
            channel: "EMAIL",
            recipient: input.email,
            template: "password_reset",
            payload: {
              resetUrl: `${baseUrl}/redefinir-senha?token=${token}`,
              ttlMinutes: PASSWORD_RESET_TTL_MINUTES,
            },
          },
        }),
      ]);
      log.info({ userId: user.id }, "recuperação de senha solicitada");
    }
    return { sent: true };
  }

  async resetPassword(input: ResetPasswordInput) {
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashResetToken(input.token) },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Link de redefinição inválido ou expirado");
    }

    const [user] = await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        // trocar a senha invalida as sessões antigas (ver session.guard):
        // sem bump do sessionVersion, um token roubado sobrevivia à troca
        data: { passwordHash: hashPassword(input.password), sessionVersion: { increment: 1 } },
      }),
      // todos os links de reset pendentes deste usuário morrem aqui, não só o usado
      prisma.passwordResetToken.updateMany({
        where: { userId: record.userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      // o link chegou na caixa do e-mail: isso prova o e-mail (2026-10-13).
      // Sem isto, quem só pôs senha pelo "esqueci a senha" ficava com a conta
      // não verificada e a exportação/exclusão deixava de fora os pedidos
      // feitos sem login com o mesmo e-mail
      prisma.user.updateMany({
        where: { id: record.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: new Date() },
      }),
    ]);

    // o reset acabou de comprovar o e-mail: se a pessoa tem uma conta gêmea com
    // a produtora, esta conta passa a enxergá-la já neste login
    await this.herdarDasGemeas(user.id);
    const token = await createSessionToken({ sub: user.id, sv: user.sessionVersion });
    return { token, user: { id: user.id, name: user.name, email: user.email } };
  }

  /**
   * Conta do destino do código, já marcada como verificada. E-mail: busca sem
   * diferenciar caixa e só cria se não houver nenhuma. Celular: como antes.
   */
  private async contaDoCanalVerificada(destino: string) {
    const agora = new Date();
    if (destino.includes("@")) {
      const existente = await acharContaPorEmail(destino);
      if (existente) {
        return prisma.user.update({ where: { id: existente.id }, data: { emailVerifiedAt: agora } });
      }
    }
    return prisma.user.upsert({
      where: { email: destino },
      update: { emailVerifiedAt: agora },
      create: { email: destino, emailVerifiedAt: agora },
    });
  }

  /**
   * Herda os vínculos de produtora da conta gêmea (ver conta-por-email.ts).
   * Falhar aqui não pode impedir o login. Mas também não pode sumir calado:
   * vai para o log, com a conta, para dar para investigar.
   */
  private async herdarDasGemeas(userId: string) {
    try {
      const herdadas = await herdarVinculosDasGemeas(userId);
      if (herdadas.length > 0) log.info({ userId, organizationIds: herdadas }, "vinculos herdados da conta gemea");
    } catch (erro) {
      log.error({ userId, err: erro }, "falha ao herdar vinculos da conta gemea");
    }
  }
}
