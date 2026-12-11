/**
 * Kiosko de recarga de saldo con Vaini (ruta /kiosko). Vive en su propio módulo, como
 * wallet-caja-feature.ts: las pruebas e2e sustituyen features.ts con solo las banderas que
 * conocen.
 *
 * Hoy la pantalla corre sola, en modo de prueba: no llama al back ni lee hardware. El QR, los
 * billetes y las monedas se simulan con el panel de prueba (ver src/lib/kiosko/servicio.ts y
 * src/lib/kiosko/depositos.ts para dónde entran el back y el ESP32).
 */
export const KIOSKO_ENABLED = true;

/**
 * Paso «¿Cómo deseas recargar?» con Efectivo y Tarjeta. Apagado: la recarga va directo a
 * efectivo, que es lo único que acepta el kiosko por ahora. Prenderlo cuando haya terminal de
 * tarjeta (por ejemplo Stripe Terminal) y su ruta en el back.
 */
export const KIOSKO_PAGO_TARJETA = false;

/**
 * Movimiento en código encima de las animaciones del modelo: rebote al cambiar de acción,
 * mirada que sigue a la persona (o vaga si no hay nadie), respiración variable y parpadeo al
 * azar. Los valores para ajustarlo están en src/lib/kiosko/vida-vaini.ts (VIDA_VAINI).
 */
export const KIOSKO_VAINI_VIDA = true;
