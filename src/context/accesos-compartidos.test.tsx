import { render, screen, waitFor } from '@testing-library/react';
import { HttpResponse, http } from 'msw';
import { setupServer } from 'msw/node';
import type { User } from 'firebase/auth';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../lib/api';
import { endBrowserSession, rememberTenantMembership } from '../lib/browser-session';
import { AuthProvider, useAuth } from './auth-context';
import { SessionProvider, useSessions } from './session-context';

const baseUrl = 'https://vaiinillaback-development.up.railway.app/api/v1';
const MEMBRESIA = '3d196e4d-9082-4b5d-aa7a-65f0e21ac654';

const firebase = vi.hoisted(() => ({
  listener: null as null | ((user: unknown) => void),
}));

vi.mock('../lib/firebase', () => ({
  firebaseConfigured: true,
  firebaseSignOut: vi.fn().mockResolvedValue(undefined),
  setBeforeSignOut: vi.fn(),
  observeAuth: (cb: (user: unknown) => void) => {
    firebase.listener = cb;
    return () => {
      firebase.listener = null;
    };
  },
}));

const server = setupServer();
let llamadasAccesos = 0;
let requerido = false;

function usuario(uid: string): User {
  return { uid, displayName: 'Ana', getIdToken: vi.fn().mockResolvedValue(`token-${uid}`) } as unknown as User;
}

function Probe() {
  const { tenantReady } = useSessions();
  const { reconsent, acceptReconsent } = useAuth();
  return (
    <div>
      <span>{tenantReady ? 'lista' : 'recuperando'}</span>
      <span>{reconsent ? 'reconsiente' : 'sin-reconsentimiento'}</span>
      <button type="button" onClick={() => void acceptReconsent()}>aceptar</button>
    </div>
  );
}

function entrar(user: User | null) {
  firebase.listener?.(user);
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterAll(() => server.close());

describe('accesos compartidos entre reconsentimiento y restauración', () => {
  beforeEach(() => {
    llamadasAccesos = 0;
    requerido = false;
    endBrowserSession();
    api.forgetAccesses();
    // `hasBrowserSession` exige una sesión marcada para no cerrar al usuario.
    rememberTenantMembership(MEMBRESIA);
    server.use(
      http.get(`${baseUrl}/sesiones/accesos`, () => {
        llamadasAccesos += 1;
        return HttpResponse.json({
          data: [
            {
              membresia_id: MEMBRESIA,
              establecimiento: { id: 'e1', nombre: 'Café', slug: 'cafe' },
              rol: 'cajero',
              identificador_cliente: null,
              estado_establecimiento: 'activo',
              cierre_operativo_disponible: false,
            },
          ],
          meta: {
            reconsentimiento: { requerido, terminos_version: '2', privacidad_version: '2' },
          },
          error: null,
        });
      }),
      http.post(`${baseUrl}/sesiones/contexto`, () =>
        HttpResponse.json({ data: null, meta: {}, error: { code: 'X', message: 'x' } }, { status: 500 }),
      ),
      http.post(`${baseUrl}/identidad/alta`, () => {
        requerido = false;
        return HttpResponse.json({ data: {}, meta: {}, error: null });
      }),
    );
  });

  afterEach(() => {
    server.resetHandlers();
    endBrowserSession();
  });

  function montar() {
    return render(
      <AuthProvider>
        <SessionProvider>
          <Probe />
        </SessionProvider>
      </AuthProvider>,
    );
  }

  it('una carga con sesión y membresía guardada hace una sola llamada; otro usuario, una más', async () => {
    montar();
    await waitFor(() => expect(firebase.listener).not.toBeNull());
    entrar(usuario('uid-1'));
    await waitFor(() => expect(screen.getByText('lista')).toBeVisible());
    await waitFor(() => expect(llamadasAccesos).toBe(1));
    expect(llamadasAccesos).toBe(1);

    entrar(null);
    entrar(usuario('uid-2'));
    await waitFor(() => expect(llamadasAccesos).toBe(2));
    expect(llamadasAccesos).toBe(2);
  });

  it('aceptar el reconsentimiento vuelve a consultar', async () => {
    requerido = true;
    montar();
    await waitFor(() => expect(firebase.listener).not.toBeNull());
    entrar(usuario('uid-1'));
    await screen.findByText('reconsiente');
    expect(llamadasAccesos).toBe(1);

    screen.getByRole('button', { name: 'aceptar' }).click();
    await screen.findByText('sin-reconsentimiento');
    expect(llamadasAccesos).toBe(2);
  });
});
