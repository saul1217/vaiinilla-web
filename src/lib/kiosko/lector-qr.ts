/*
 * Lector QR USB («pistola»): se conecta como teclado, escribe el texto del código muy rápido y
 * termina con Enter. Esto junta esas teclas y separa lo que escribió el lector de lo que teclea
 * una persona (que va más lento). Es la opción por omisión del kiosko porque no depende de la
 * cámara ni de la luz.
 */
export interface LectorTeclado {
  /** Pasarle cada tecla (event.key) con su hora en ms. */
  tecla(key: string, ahora: number): void;
  reiniciar(): void;
}

export const LECTOR_HUECO_MAX_MS = 80;
export const LECTOR_LARGO_MIN = 8;

export function crearLectorTeclado(alLeer: (texto: string) => void, huecoMaxMs = LECTOR_HUECO_MAX_MS): LectorTeclado {
  let buffer = '';
  let ultima = 0;
  return {
    tecla(key, ahora) {
      if (buffer && ahora - ultima > huecoMaxMs) buffer = '';
      ultima = ahora;
      if (key === 'Enter') {
        const texto = buffer.trim();
        buffer = '';
        if (texto.length >= LECTOR_LARGO_MIN) alLeer(texto);
        return;
      }
      if (key.length === 1) buffer += key;
    },
    reiniciar() {
      buffer = '';
    },
  };
}
