import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccessSelectionPage } from './access-selection-page';

const mocks = vi.hoisted(() => ({
  reconsent: null as null | { requerido: boolean; terminos_version: string; privacidad_version: string },
  acceptReconsent: vi.fn(),
  openTenantSession: vi.fn(),
}));

vi.mock('../context/auth-context', () => ({
  useAuth: () => ({
    user: { uid: 'u-1', displayName: 'Equipo', getIdToken: () => Promise.resolve('firebase-token') },
    ready: true,
    configured: true,
    signOut: vi.fn(),
    reconsent: mocks.reconsent,
    acceptReconsent: mocks.acceptReconsent,
  }),
}));

vi.mock('../context/session-context', () => ({
  useSessions: () => ({
    tenant: null,
    tenantReady: true,
    openTenantSession: mocks.openTenantSession,
    clearAll: vi.fn(),
  }),
}));

vi.mock('../lib/api', () => ({
  api: {
    listAccesses: vi.fn().mockResolvedValue([
      {
        membresia_id: 'm-1',
        establecimiento: { id: 'e-1', nombre: 'Café de prueba', slug: 'cafe-prueba', modo_escuela: false },
        rol: 'cajero',
        identificador_cliente: null,
        estado_establecimiento: 'activo',
      },
    ]),
    getLegalVersions: vi.fn().mockResolvedValue({
      terminos_version: '2026-10',
      privacidad_version: '2026-10',
      terminos_url: 'https://example.test/terminos',
      privacidad_url: 'https://example.test/privacidad',
    }),
  },
}));

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AccessSelectionPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('selección de accesos con términos pendientes', () => {
  beforeEach(() => {
    mocks.reconsent = null;
    mocks.acceptReconsent.mockReset().mockResolvedValue(undefined);
    mocks.openTenantSession.mockReset();
  });

  it('pide aceptar los términos antes de dejar elegir el negocio', async () => {
    // El backend ya no firma el contexto (LEGAL_CONSENT_REQUIRED) sin la aceptación vigente.
    mocks.reconsent = { requerido: true, terminos_version: '2026-10', privacidad_version: '2026-10' };
    renderPage();

    expect(screen.getByRole('heading', { name: 'Términos y privacidad' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: '¿Dónde vas a trabajar?' })).toBeNull();
    expect(screen.queryByText('Café de prueba')).toBeNull();

    const [terminos, privacidad] = screen.getAllByRole('checkbox') as [HTMLElement, HTMLElement];
    fireEvent.click(terminos);
    fireEvent.click(privacidad);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar y continuar' }));
    await vi.waitFor(() => expect(mocks.acceptReconsent).toHaveBeenCalledTimes(1));
    expect(mocks.openTenantSession).not.toHaveBeenCalled();
  });

  it('muestra los accesos cuando la cuenta está al día', async () => {
    renderPage();
    expect(screen.queryByRole('heading', { name: 'Términos y privacidad' })).toBeNull();
    expect(screen.getByRole('heading', { name: '¿Dónde vas a trabajar?' })).toBeTruthy();
    expect(await screen.findByText('Café de prueba')).toBeTruthy();
  });
});
