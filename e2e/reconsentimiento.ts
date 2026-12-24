import { randomUUID } from 'node:crypto';
import { expect, type Page, type Response } from '@playwright/test';

// Desde backend#318, /sesiones/contexto responde 403 LEGAL_CONSENT_REQUIRED si la cuenta solo aceptó una versión
// legal anterior, y desde web#224 el panel muestra «Términos y privacidad» hasta aceptarla. Las cuentas QA de la tienda
// de CI son cuentas reales de develop: cuando cambia la versión vigente la aceptan aquí, para que las pruebas vean
// el panel y no se queden en /accesos.
//
// Se acepta con la misma llamada que hace la tapa (POST /identidad/alta con el ID token de Firebase y las versiones
// que manda el backend), no con clics: el E2E corre contra el front ya desplegado en develop, que puede ir atrás
// o adelante de este commit en dónde muestra la tapa. Después se recarga la página para que el panel vuelva a
// preguntar y ya no la muestre. Se decide con la respuesta de GET /sesiones/accesos (meta.reconsentimiento),
// no con lo que se vea en pantalla, porque la tapa aparece después de esa consulta y mirar antes sería una carrera.

/** Registra la espera de GET /sesiones/accesos. Llámala ANTES de la acción que inicia sesión. */
export function esperarAccesos(page: Page): Promise<Response> {
  return page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/sesiones/accesos'),
    { timeout: 30_000 },
  );
}

type Reconsentimiento = { requerido?: boolean; terminos_version?: string; privacidad_version?: string };

/** Si el backend pide reaceptar los términos, los acepta y recarga la página. Devuelve si tuvo que aceptar. */
export async function aceptarTerminosSiHaceFalta(page: Page, accesos: Promise<Response>): Promise<boolean> {
  const respuesta = await accesos;
  const cuerpo = (await respuesta.json().catch(() => null)) as { meta?: { reconsentimiento?: Reconsentimiento } } | null;
  const pendiente = cuerpo?.meta?.reconsentimiento;
  if (pendiente?.requerido !== true) return false;

  const authorization = (await respuesta.request().allHeaders())['authorization'];
  expect(authorization, 'El panel no envió Authorization al leer /sesiones/accesos.').toBeTruthy();
  const alta = await page.request.post(respuesta.url().replace(/\/sesiones\/accesos(\?.*)?$/, '/identidad/alta'), {
    headers: { Authorization: authorization, Accept: 'application/json', 'Idempotency-Key': randomUUID() },
    // El backend no pisa el nombre real al reaceptar; «Equipo» es el mismo relleno que manda la tapa.
    data: { nombre: 'Equipo', terminos_version: pendiente.terminos_version, privacidad_version: pendiente.privacidad_version },
  });
  if (!alta.ok()) {
    const codigo = ((await alta.json().catch(() => null)) as { error?: { code?: string } } | null)?.error?.code;
    throw new Error(`Aceptar los términos vigentes respondió ${alta.status()} (${codigo ?? 'sin código'}).`);
  }

  // Se espera una PETICIÓN nueva, no una respuesta: una consulta que salió antes de aceptar puede responder después
  // (la tapa y la lista de accesos preguntan casi al mismo tiempo) y diría que sigue pendiente.
  const reconsulta = page.waitForRequest(
    (r) => r.method() === 'GET' && new URL(r.url()).pathname.endsWith('/sesiones/accesos'),
    { timeout: 30_000 },
  );
  await page.reload();
  const nueva = await (await reconsulta).response();
  const despues = (await nueva?.json().catch(() => null)) as { meta?: { reconsentimiento?: Reconsentimiento } } | null;
  expect(despues?.meta?.reconsentimiento?.requerido, 'El backend sigue pidiendo aceptar los términos.').not.toBe(true);
  await expect(page.getByRole('heading', { name: 'Términos y privacidad' })).toHaveCount(0);
  return true;
}
