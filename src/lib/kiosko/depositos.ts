import type { Deposito } from './maquina';

/*
 * De dónde llegan los billetes y monedas. Hoy solo existe la fuente de prueba
 * (crearFuenteSimulada), que se alimenta con los botones del panel de prueba.
 *
 * ESP32: el plan es que el ESP32 cuente los pulsos de los aceptadores y mande cada billete o
 * moneda DIRECTO al back por wifi, con el token del kiosko y un id único por evento (para que un
 * reintento no abone dos veces). La pantalla no habla con el ESP32: se entera por el back
 * (tiempo real o consulta corta mientras está en el paso de dinero). Esa fuente se agrega aquí
 * con la misma forma (crearFuenteServidor) y la página la usa en vez de la simulada.
 *
 * habilitar() e inhibir() son la línea de inhibición de los aceptadores: solo reciben dinero
 * cuando hay un cliente identificado en pantalla. En la versión real se le pide al back, y el
 * ESP32 la lee de ahí.
 */
export interface FuenteDepositos {
  habilitar(): void;
  inhibir(): void;
  habilitada(): boolean;
  /** Avisa cada billete o moneda que entra. Regresa la función para dejar de escuchar. */
  escuchar(alRecibir: (deposito: Deposito) => void): () => void;
  /** Avisa cuando se abren o cierran los aceptadores (el panel de prueba se apaga si están cerrados). */
  alCambiar(cambio: (habilitada: boolean) => void): () => void;
}

export interface FuenteSimulada extends FuenteDepositos {
  /** Panel de prueba: mete un billete o moneda. No hace nada si los aceptadores están cerrados. */
  meter(tipo: Deposito['tipo'], centavos: number): boolean;
}

export const BILLETES_MXN = [20, 50, 100, 200, 500] as const;
export const MONEDAS_MXN = [1, 2, 5, 10] as const;

export function crearFuenteSimulada(): FuenteSimulada {
  let abierta = false;
  let siguiente = 1;
  const oyentes = new Set<(deposito: Deposito) => void>();
  const cambios = new Set<(habilitada: boolean) => void>();
  const avisar = () => cambios.forEach((cambio) => cambio(abierta));
  return {
    habilitar() {
      if (abierta) return;
      abierta = true;
      avisar();
    },
    inhibir() {
      if (!abierta) return;
      abierta = false;
      avisar();
    },
    habilitada: () => abierta,
    escuchar(alRecibir) {
      oyentes.add(alRecibir);
      return () => oyentes.delete(alRecibir);
    },
    alCambiar(cambio) {
      cambios.add(cambio);
      return () => cambios.delete(cambio);
    },
    meter(tipo, centavos) {
      if (!abierta) return false;
      const deposito: Deposito = { id: `demo-${Date.now()}-${siguiente++}`, tipo, centavos };
      oyentes.forEach((oyente) => oyente(deposito));
      return true;
    },
  };
}
