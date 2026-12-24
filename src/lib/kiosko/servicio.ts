import { parseWalletUserQr } from '../wallet-caja';
import { centavosDe, montoDe, type ClienteKiosko, type Deposito } from './maquina';

/*
 * Lo que el kiosko necesita del back. Hoy solo existe la versión de prueba (servicioDemo).
 *
 * BACK: falta construir la ruta del kiosko en vaiinilla_back. La recarga de Caja
 * (POST /wallets/:usuarioId/recargas-efectivo) no sirve tal cual: pide un usuario con rol cajero
 * y una sesión de Caja abierta, y anota el dinero en el cajón de Caja. Lo que se propuso:
 *   - El kiosko como dispositivo del negocio, vinculado con código como las Pantallas de TV
 *     (pantalla.routes.js), con su propio token. Nunca con la sesión de una persona.
 *   - GET  /kiosko/clientes/:usuarioId → nombre corto y saldo (buscarCliente).
 *   - Los billetes los manda el ESP32 directo al back, cada uno con su id único (ver depositos.ts);
 *     la pantalla solo los ve llegar.
 *   - POST /kiosko/recargas con Idempotency-Key → abona la suma, con un movimiento nuevo
 *     «recarga_kiosko» y su propio corte de la caja del kiosko (abonar).
 * Cuando exista, se agrega aquí un servicioApi con la misma forma y la página lo usa en vez del demo.
 */
export interface ServicioKiosko {
  /** Lee el texto del QR personal del cliente y regresa a quién va la recarga. */
  buscarCliente(textoQr: string): Promise<ClienteKiosko>;
  /** Abona al saldo lo recibido. Con la misma llave no abona dos veces. Regresa el saldo nuevo ("230.00"). */
  abonar(entrada: { usuarioId: string; centavos: number; depositos: Deposito[]; metodo: 'efectivo' | 'tarjeta'; llave: string }): Promise<string>;
}

export class ErrorServicioKiosko extends Error {
  constructor(
    readonly codigo: 'QR_INVALIDO' | 'CLIENTE_NO_ENCONTRADO' | 'SIN_RECARGAS' | 'SIN_CONEXION' | 'ABONO_FALLO',
    mensaje: string,
  ) {
    super(mensaje);
    this.name = 'ErrorServicioKiosko';
  }
}

/** Clientes de prueba: el QR de su app es /u/<uuid>, igual que el de verdad. */
export const CLIENTES_DEMO: ReadonlyArray<ClienteKiosko & { etiqueta: string }> = [
  { usuarioId: '7b1f0c2e-4d5a-4e8b-9c3d-2a6f8e1b0c01', nombreCorto: 'Ana G.', saldo: '80.00', etiqueta: 'Ana' },
  { usuarioId: '3e9a7d10-5b2c-4f6e-8a1d-9c0b7e4f2a02', nombreCorto: 'Luis M.', saldo: '0.00', etiqueta: 'Luis' },
];

export function qrDemo(usuarioId: string): string {
  return `https://vaiinilla.app/u/${usuarioId}`;
}

const esperar = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface ServicioDemo extends ServicioKiosko {
  /** Encendido: el abono falla como si el back no respondiera, para ver a Vaini en el paso de error. */
  simularFalla(encendida: boolean): void;
}

/** Servicio de prueba: clientes de ejemplo y saldo en memoria. */
export function crearServicioDemo(): ServicioDemo {
  const saldos = new Map(CLIENTES_DEMO.map((cliente) => [cliente.usuarioId, centavosDe(cliente.saldo)]));
  // Una llave abona una sola vez, aunque llegue dos veces al mismo tiempo (como lo haría el back).
  const abonos = new Map<string, Promise<string>>();
  let falla = false;
  return {
    simularFalla(encendida) {
      falla = encendida;
    },
    async buscarCliente(textoQr) {
      await esperar(350);
      const usuarioId = parseWalletUserQr(textoQr);
      if (!usuarioId) throw new ErrorServicioKiosko('QR_INVALIDO', 'Ese código no es de vaiinilla. Muestra el código de tu app.');
      const cliente = CLIENTES_DEMO.find((demo) => demo.usuarioId === usuarioId);
      if (!cliente) throw new ErrorServicioKiosko('CLIENTE_NO_ENCONTRADO', 'No encuentro esa cuenta en este negocio.');
      return { usuarioId: cliente.usuarioId, nombreCorto: cliente.nombreCorto, saldo: montoDe(saldos.get(cliente.usuarioId) ?? 0) };
    },
    abonar({ usuarioId, centavos, llave }) {
      const previo = abonos.get(llave);
      if (previo) return previo;
      const abono = (async () => {
        // Se tarda un poco a propósito para ver a Vaini programando.
        await esperar(2200);
        if (falla) throw new ErrorServicioKiosko('ABONO_FALLO', 'No pude hablar con el servidor.');
        const nuevo = (saldos.get(usuarioId) ?? 0) + centavos;
        saldos.set(usuarioId, nuevo);
        return montoDe(nuevo);
      })();
      abonos.set(llave, abono);
      // Si falló, el reintento con la misma llave vuelve a intentar.
      abono.catch(() => abonos.delete(llave));
      return abono;
    },
  };
}
