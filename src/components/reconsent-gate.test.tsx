import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LegalConsent } from "../context/auth-context";
import { ReconsentGate } from "./reconsent-gate";

const mocks = vi.hoisted(() => ({
  acceptReconsent: vi.fn(),
  retryLegal: vi.fn(),
  signOut: vi.fn(),
  legal: { status: "requerido" } as LegalConsent,
}));

vi.mock("../context/auth-context", () => ({
  useAuth: () => ({
    user: { displayName: "Equipo" },
    ready: true,
    configured: true,
    signOut: mocks.signOut,
    legal: mocks.legal,
    retryLegal: mocks.retryLegal,
    acceptReconsent: mocks.acceptReconsent,
  }),
}));

vi.mock("../lib/api", () => ({
  api: {
    getLegalVersions: vi.fn().mockResolvedValue({
      terminos_version: "2026-10",
      privacidad_version: "2026-10",
      terminos_url: "https://example.test/terminos",
      privacidad_url: "https://example.test/privacidad",
    }),
  },
}));

const requerido: LegalConsent = {
  status: "requerido",
  reconsent: { requerido: true, terminos_version: "2026-10", privacidad_version: "2026-10" },
};

const montar = () =>
  render(
    <MemoryRouter>
      <ReconsentGate>
        <p>Panel del negocio</p>
      </ReconsentGate>
    </MemoryRouter>,
  );

describe("revalidación de términos del panel", () => {
  beforeEach(() => {
    mocks.acceptReconsent.mockReset().mockResolvedValue(undefined);
    mocks.signOut.mockReset();
    mocks.retryLegal.mockReset();
    mocks.legal = requerido;
  });

  it("tapa el panel hasta aceptar los dos documentos", async () => {
    montar();

    expect(screen.queryByText("Panel del negocio")).toBeNull();
    expect(screen.getByText(/Actualizamos los términos/)).toBeTruthy();
    const continuar = screen.getByRole("button", {
      name: "Aceptar y continuar",
    });
    expect(continuar).toHaveProperty("disabled", true);

    const [terminos, privacidad] = screen.getAllByRole("checkbox") as [HTMLElement, HTMLElement];
    fireEvent.click(terminos);
    expect(continuar).toHaveProperty("disabled", true);
    fireEvent.click(privacidad);
    fireEvent.click(continuar);
    await vi.waitFor(() =>
      expect(mocks.acceptReconsent).toHaveBeenCalledTimes(1),
    );
  });

  it("deja ver el panel cuando la cuenta está al día", () => {
    mocks.legal = { status: "al-dia" };
    montar();
    expect(screen.getByText("Panel del negocio")).toBeTruthy();
  });

  it("no deja ver el panel mientras se comprueba el consentimiento", () => {
    mocks.legal = { status: "comprobando" };
    montar();
    expect(screen.queryByText("Panel del negocio")).toBeNull();
    expect(screen.getByText("Validando tu cuenta…")).toBeTruthy();
  });

  it("si la consulta al servidor falló no abre el panel y ofrece reintentar o cerrar sesión", () => {
    mocks.legal = { status: "sin-comprobar" };
    montar();

    expect(screen.queryByText("Panel del negocio")).toBeNull();
    expect(screen.getByText("No pudimos comprobar tu cuenta")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(mocks.retryLegal).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Cerrar sesión" }));
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
  });
});
