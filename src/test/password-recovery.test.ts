import { describe, expect, it } from "vitest";

import { classificarResultadoCadastro, enderecoRedefinirSenha } from "@/lib/auth";

describe("Recuperação e criação de conta", () => {
  it("trata e-mail com identities vazio como conta existente", () => {
    expect(classificarResultadoCadastro({ identities: [] }, null)).toBe("ja_existe");
  });

  it("trata sessão nula com identities preenchido como aguardando confirmação de e-mail", () => {
    expect(classificarResultadoCadastro({ identities: [{ id: "1" }] }, null)).toBe("confirmacao");
  });

  it("trata sessão presente como acesso já liberado", () => {
    expect(classificarResultadoCadastro({ identities: [{ id: "1" }] }, { access_token: "x" })).toBe("entrou");
  });

  it("aponta o link de redefinição para /redefinir-senha na mesma origem", () => {
    const endereco = new URL(enderecoRedefinirSenha());
    expect(endereco.pathname).toBe("/redefinir-senha");
    expect(endereco.origin).toBe(window.location.origin);
  });
});
