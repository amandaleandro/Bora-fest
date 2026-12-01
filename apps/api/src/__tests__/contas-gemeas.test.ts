import assert from "node:assert/strict";
import { after, test } from "node:test";
import { prisma } from "@borafest/database";
import { hashOtpCode, hashPassword } from "@borafest/auth";
import { closeRedisConnection } from "@borafest/queues";
import { IdentityService } from "../identity/identity.service";
import { OrganizationsService } from "../organizations/organizations.service";
import { OrgAccessService } from "../common/org-access.service";
import { acharOuCriarContaPorEmail } from "../common/conta-por-email";

/**
 * Bug da Marcela (2026-12-01): a produtora estava na conta "Marcela@…" e o
 * login caía na gêmea "marcela@…". O cadastro respondia "Já existe uma
 * organização com esse CPF". Cada teste monta as duas contas do zero.
 */

after(async () => {
  await closeRedisConnection();
});

const identity = new IdentityService();
const orgs = new OrganizationsService(new OrgAccessService());

function sufixo() {
  return Math.random().toString(36).slice(2, 10);
}

/** Conta antiga com maiúscula (dona da produtora) + gêmea minúscula. */
async function cenario(opts: { gemeaVerificada: boolean }) {
  const s = sufixo();
  const minusculo = `marcela-${s}@borafest.dev`;
  const comMaiuscula = `Marcela-${s}@borafest.dev`;
  const document = `${Math.floor(1e10 + Math.random() * 9e10)}`;
  const ownerRole = await prisma.role.findUniqueOrThrow({ where: { key: "owner" } });

  const dona = await prisma.user.create({
    data: { email: comMaiuscula, name: "Marcela", passwordHash: hashPassword("senha-antiga-1") },
  });
  const org = await prisma.organization.create({
    data: {
      name: `Bonde ${s}`,
      slug: `bonde-${s}`,
      kind: "INDIVIDUAL",
      producerType: "PRODUTORA",
      document,
      members: { create: { userId: dona.id, roleId: ownerRole.id, status: "ACTIVE", joinedAt: new Date() } },
    },
  });
  const gemea = await prisma.user.create({
    data: {
      email: minusculo,
      name: "marcela",
      passwordHash: hashPassword("senha-nova-2"),
      emailVerifiedAt: opts.gemeaVerificada ? new Date() : null,
    },
  });
  const limpar = async () => {
    await prisma.auditLog.deleteMany({ where: { organizationId: org.id } });
    await prisma.organization.deleteMany({ where: { id: org.id } });
    await prisma.user.deleteMany({ where: { email: { equals: minusculo, mode: "insensitive" } } });
  };
  return { s, minusculo, comMaiuscula, document, org, dona, gemea, ownerRoleId: ownerRole.id, limpar };
}

const cadastro = (document: string) => ({
  name: "marcela de castro",
  kind: "INDIVIDUAL" as const,
  document,
  producerType: "PRODUTORA" as const,
});

test("gêmea com e-mail comprovado: o cadastro devolve a produtora dela, não o erro do CPF", async () => {
  const c = await cenario({ gemeaVerificada: true });
  try {
    const r = await orgs.create(c.gemea.id, cadastro(c.document));
    assert.equal(r.id, c.org.id, "mesma organização, sem duplicata");
    assert.equal((r as { reused?: boolean }).reused, true);

    const vinculo = await prisma.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: c.org.id, userId: c.gemea.id } },
      include: { role: true },
    });
    assert.equal(vinculo.status, "ACTIVE");
    assert.equal(vinculo.role.key, "owner", "herda o papel da gêmea");
    assert.equal(await prisma.organization.count({ where: { document: c.document } }), 1);

    const trilha = await prisma.auditLog.findFirst({
      where: { organizationId: c.org.id, action: "member.inherited_from_same_email" },
    });
    assert.ok(trilha, "fica registrado na auditoria");
    assert.equal((trilha!.metadata as { fromUserId: string }).fromUserId, c.dona.id);

    // dona continua dona
    const daDona = await prisma.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: c.org.id, userId: c.dona.id } },
    });
    assert.equal(daDona.status, "ACTIVE");
  } finally {
    await c.limpar();
  }
});

test("gêmea SEM e-mail comprovado: nada é herdado e a mensagem manda confirmar pelo e-mail", async () => {
  const c = await cenario({ gemeaVerificada: false });
  try {
    await assert.rejects(() => orgs.create(c.gemea.id, cadastro(c.document)), /Esqueci minha senha/);
    const vinculo = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: c.org.id, userId: c.gemea.id } },
    });
    assert.equal(vinculo, null);
  } finally {
    await c.limpar();
  }
});

test("estranho com e-mail comprovado que chuta o CPF continua recusado, sem saber de quem é", async () => {
  const c = await cenario({ gemeaVerificada: true });
  const estranho = await prisma.user.create({
    data: { email: `estranho-${c.s}@borafest.dev`, emailVerifiedAt: new Date() },
  });
  try {
    await assert.rejects(
      () => orgs.create(estranho.id, cadastro(c.document)),
      (e: Error) => /Já existe uma organização/.test(e.message) && !/seu e-mail/.test(e.message),
    );
    assert.equal(await prisma.organizationMember.count({ where: { userId: estranho.id } }), 0);
  } finally {
    await prisma.user.delete({ where: { id: estranho.id } });
    await c.limpar();
  }
});

test("login confere a senha em cada gêmea; a gêmea comprovada já entra com a produtora", async () => {
  const c = await cenario({ gemeaVerificada: true });
  try {
    const pelaAntiga = await identity.loginWithPassword({ email: c.minusculo, password: "senha-antiga-1" });
    assert.equal(pelaAntiga.user.id, c.dona.id, "a senha da conta com maiúscula entra nela");

    const pelaNova = await identity.loginWithPassword({ email: c.minusculo.toUpperCase(), password: "senha-nova-2" });
    assert.equal(pelaNova.user.id, c.gemea.id, "a senha da gêmea entra na gêmea");

    await assert.rejects(
      () => identity.loginWithPassword({ email: c.minusculo, password: "errada-999" }),
      /E-mail ou senha inválidos/,
    );

    const vinculo = await prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId: c.org.id, userId: c.gemea.id } },
    });
    assert.equal(vinculo?.status, "ACTIVE", "o login da gêmea comprovada herdou a produtora");
  } finally {
    await c.limpar();
  }
});

test("login de gêmea NÃO comprovada não herda nada", async () => {
  const c = await cenario({ gemeaVerificada: false });
  try {
    const r = await identity.loginWithPassword({ email: c.minusculo, password: "senha-nova-2" });
    assert.equal(r.user.id, c.gemea.id);
    assert.equal(await prisma.organizationMember.count({ where: { userId: c.gemea.id } }), 0);
  } finally {
    await c.limpar();
  }
});

test("vínculo REMOVIDO não ressuscita e papel mais forte não é rebaixado", async () => {
  const c = await cenario({ gemeaVerificada: true });
  try {
    await prisma.organizationMember.create({
      data: { organizationId: c.org.id, userId: c.gemea.id, roleId: c.ownerRoleId, status: "REMOVED" },
    });
    await identity.loginWithPassword({ email: c.minusculo, password: "senha-nova-2" });
    const vinculo = await prisma.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: c.org.id, userId: c.gemea.id } },
    });
    assert.equal(vinculo.status, "REMOVED", "remoção do dono continua valendo");
  } finally {
    await c.limpar();
  }
});

test("código do site no e-mail minúsculo entra na conta antiga com maiúscula — não cria gêmea", async () => {
  const s = sufixo();
  const antiga = await prisma.user.create({ data: { email: `Comprador-${s}@borafest.dev` } });
  const destino = `comprador-${s}@borafest.dev`;
  try {
    await prisma.otpChallenge.create({
      data: {
        destination: destino,
        channel: "EMAIL",
        codeHash: hashOtpCode("123456", destino),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const r = await identity.verifyOtp({ destination: destino, code: "123456" });
    assert.equal(r.user.id, antiga.id);
    assert.equal(
      await prisma.user.count({ where: { email: { equals: destino, mode: "insensitive" } } }),
      1,
      "nenhuma conta nova",
    );
    const depois = await prisma.user.findUniqueOrThrow({ where: { id: antiga.id } });
    assert.ok(depois.emailVerifiedAt, "o código comprovou o e-mail");
  } finally {
    await prisma.otpChallenge.deleteMany({ where: { destination: destino } });
    await prisma.user.deleteMany({ where: { email: { equals: destino, mode: "insensitive" } } });
  }
});

test("código do site para e-mail novo continua criando a conta, em minúsculas", async () => {
  const destino = `novo-${sufixo()}@borafest.dev`;
  try {
    await prisma.otpChallenge.create({
      data: {
        destination: destino,
        channel: "EMAIL",
        codeHash: hashOtpCode("654321", destino),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });
    const r = await identity.verifyOtp({ destination: destino, code: "654321" });
    const conta = await prisma.user.findUniqueOrThrow({ where: { id: r.user.id } });
    assert.equal(conta.email, destino);
    assert.ok(conta.emailVerifiedAt);
  } finally {
    await prisma.otpChallenge.deleteMany({ where: { destination: destino } });
    await prisma.user.deleteMany({ where: { email: destino } });
  }
});

test("convite/conta básica por e-mail com outra caixa reaproveita a conta que já existe", async () => {
  const s = sufixo();
  const existente = await prisma.user.create({ data: { email: `fulana-${s}@borafest.dev` } });
  try {
    const r = await acharOuCriarContaPorEmail(`  FULANA-${s}@BoraFest.dev `);
    assert.equal(r.criada, false);
    assert.equal(r.conta.id, existente.id);
    const nova = await acharOuCriarContaPorEmail(`Nova-${s}@BoraFest.dev`);
    assert.equal(nova.criada, true);
    assert.equal(nova.conta.email, `nova-${s}@borafest.dev`, "grava minúsculo");
  } finally {
    await prisma.user.deleteMany({ where: { email: { in: [`fulana-${s}@borafest.dev`, `nova-${s}@borafest.dev`] } } });
  }
});
