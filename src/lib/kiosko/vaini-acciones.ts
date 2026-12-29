import type { EstadoKiosko } from './maquina';

/*
 * Qué hace Vaini en cada paso, con las acciones de src/assets/kiosko/vaini_kiosko.glb
 * (lista y duraciones en /mnt/project-files/vaiinilla/vaini-3d/kiosko/acciones.json).
 * Una secuencia toca sus acciones en orden: las de «una vez» se tocan completas y la última se
 * queda (en bucle si es de bucle).
 */
export type AccionVaini =
  | 'reposo_sentado'
  | 'reposo_comiendo'
  | 'reposo_gym'
  | 'reposo_tele'
  | 'ponerse_traje'
  | 'quitarse_traje'
  | 'atento'
  | 'preguntar_pago'
  | 'sacar_lector'
  | 'esperar_qr'
  | 'guardar_lector'
  | 'sacar_caja'
  | 'esperar_dinero'
  | 'recibir_dinero'
  | 'sacar_terminal'
  | 'esperar_tarjeta'
  | 'recibir_tarjeta'
  | 'confirmar'
  | 'codear'
  | 'festejar'
  | 'el_que_sigue'
  | 'error';

export const ACCIONES_UNA_VEZ: ReadonlySet<AccionVaini> = new Set([
  'ponerse_traje',
  'quitarse_traje',
  'sacar_lector',
  'guardar_lector',
  'sacar_caja',
  'recibir_dinero',
  'sacar_terminal',
  'recibir_tarjeta',
  'festejar',
]);

/** Escenas de reposo y cuántos segundos se queda en cada una (unas 2 o 3 vueltas de su bucle). */
export const ESCENAS_REPOSO: ReadonlyArray<{ accion: AccionVaini; segundos: number }> = [
  { accion: 'reposo_sentado', segundos: 12 },
  { accion: 'reposo_comiendo', segundos: 12 },
  { accion: 'reposo_gym', segundos: 9 },
  { accion: 'reposo_tele', segundos: 12 },
];

/** Acciones con la caja o la tele a un lado: la cámara se abre para que quepan. */
export const ACCIONES_AMPLIAS: ReadonlySet<AccionVaini> = new Set([
  'reposo_tele',
  'sacar_caja',
  'esperar_dinero',
  'recibir_dinero',
]);

export interface SecuenciaVaini {
  acciones: AccionVaini[];
  /** Cambia cuando la secuencia debe volver a empezar aunque sus acciones sean las mismas. */
  clave: string;
}

export function secuenciaVaini(estado: EstadoKiosko, escenaReposo: number): SecuenciaVaini {
  const s = (clave: string, ...acciones: AccionVaini[]): SecuenciaVaini => ({ acciones, clave });
  switch (estado.paso) {
    case 'reposo': {
      const escena = ESCENAS_REPOSO[escenaReposo % ESCENAS_REPOSO.length]!;
      return s(`reposo-${escenaReposo}`, escena.accion);
    }
    case 'traje':
      return s('traje', 'ponerse_traje', 'atento');
    case 'pago':
      return s('pago', 'preguntar_pago');
    case 'qr':
      return s(`qr-${estado.cliente ? 'otra' : 'primera'}`, 'sacar_lector', 'esperar_qr');
    case 'dinero': {
      const nuevos = estado.depositos.length - estado.depositosAlEntrar;
      if (nuevos <= 0) {
        // Primera vez: guarda el lector y saca la caja. Al volver de confirmar, solo saca la caja.
        return estado.vueltas === 0
          ? s('dinero-0', 'guardar_lector', 'sacar_caja', 'esperar_dinero')
          : s(`dinero-${estado.vueltas}`, 'sacar_caja', 'esperar_dinero');
      }
      // Un brinco por cada billete o moneda.
      return s(`dinero-${estado.vueltas}-${nuevos}`, 'recibir_dinero', 'esperar_dinero');
    }
    case 'tarjeta':
      return estado.montoTarjetaCentavos
        ? s('tarjeta-esperando', 'sacar_terminal', 'esperar_tarjeta')
        : s('tarjeta', 'guardar_lector', 'atento');
    case 'confirmar':
      return s(`confirmar-${estado.depositos.length}`, 'confirmar');
    case 'procesando':
      return estado.metodo === 'tarjeta' ? s('procesando', 'recibir_tarjeta', 'codear') : s('procesando', 'codear');
    case 'listo':
      return s('listo', 'festejar');
    case 'siguiente':
      return s('siguiente', 'el_que_sigue');
    case 'quitando':
      return s('quitando', 'quitarse_traje');
    case 'error':
      return s('error', 'error');
  }
}
