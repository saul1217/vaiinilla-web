import { expect, type Page, type Response } from '@playwright/test';

// Desde web#224 el panel queda tapado por «Términos y privacidad» si la cuenta solo aceptó una versión
// legal anterior. Las cuentas QA de la tienda de CI son cuentas reales de develop: cuando cambia la versión
// vigente, la aceptan aquí igual que lo haría una persona, para que las pruebas vean el panel y no la tapa.
//
// Se decide con la respuesta de GET /sesiones/accesos (meta.reconsentimiento), no con lo que se vea en pantalla:
// la tapa aparece después de que esa consulta responde, así que mirar la pantalla antes daría una carrera.

/** Registra la espera de GET /sesiones/accesos. Llámala ANTES de la acción que inicia sesión. */
export function esperarAccesos(page: Page): Promise<Response> {
  return page.waitForResponse(
    (r) => r.request().method() === 'GET' && new URL(r.url()).pathname.endsWith('/sesiones/accesos'),
    { timeout: 30_000 },
  );
}

/** Si el backend pide reaceptar los términos, marca las dos casillas, acepta y espera a que se quite la tapa. */
export async function aceptarTerminosSiHaceFalta(page: Page, accesos: Promise<Response>) {
  const respuesta = await accesos;
  const cuerpo = (await respuesta.json().catch(() => null)) as
    | { meta?: { reconsentimiento?: { requerido?: boolean } } }
    | null;
  if (cuerpo?.meta?.reconsentimiento?.requerido !== true) return;

  const tapa = page.getByRole('heading', { name: 'Términos y privacidad' });
  await expect(tapa, 'El backend pidió reaceptar los términos pero el panel no mostró la tapa.').toBeVisible({ timeout: 20_000 });
  await page.getByRole('checkbox', { name: /Acepto los términos y condiciones/ }).check();
  await page.getByRole('checkbox', { name: /Acepto el aviso de privacidad/ }).check();
  await page.getByRole('button', { name: 'Aceptar y continuar' }).click();
  await expect(tapa, 'No se guardó la aceptación de los términos vigentes en develop.').toHaveCount(0, { timeout: 20_000 });
}
