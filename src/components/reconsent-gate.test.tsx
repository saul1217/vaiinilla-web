import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReconsentGate } from "./reconsent-gate";

const mocks = vi.hoisted(() => ({
  acceptReconsent: vi.fn(),
  signOut: vi.fn(),
  reconsent: {
    requerido: true,
    terminos_version: "2026-10",
    privacidad_version: "2026-10",
  },
}));

vi.mock("../context/auth-context", () => ({
  useAuth: () => ({
    user: { displayName: "Equipo" },
    ready: true,
    configured: true,
    signOut: mocks.signOut,
    reconsent: mocks.reconsent,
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

describe("revalidación de términos del panel", () => {
  beforeEach(() => {
    mocks.acceptReconsent.mockReset().mockResolvedValue(undefined);
    mocks.signOut.mockReset();
  });

  it("tapa el panel hasta aceptar los dos documentos", async () => {
    render(
      <MemoryRouter>
        <ReconsentGate>
          <p>Panel del negocio</p>
        </ReconsentGate>
      </MemoryRouter>,
    );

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
    // El contexto solo deja `reconsent` con valor cuando el servidor pide aceptar.
    mocks.reconsent = null as never;
    render(
      <MemoryRouter>
        <ReconsentGate>
          <p>Panel del negocio</p>
        </ReconsentGate>
      </MemoryRouter>,
    );
    expect(screen.getByText("Panel del negocio")).toBeTruthy();
    mocks.reconsent = {
      requerido: true,
      terminos_version: "2026-10",
      privacidad_version: "2026-10",
    };
  });
});
