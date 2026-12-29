import { ACCIONES_UNA_VEZ, type AccionVaini } from './vaini-acciones';

/*
 * Cuando alguien pica a Vaini en la pantalla, reacciona y sube de tono si lo siguen molestando
 * (bandera KIOSKO_MOLESTAR). Las reacciones vienen en el GLB y se suman a la acción que esté
 * sonando: Vaini reacciona sentado, con el lector en la mano o junto a la caja, sin que el flujo
 * cambie de paso.
 */
export type ReaccionVaini =
  | 'reaccion_sorpresa'
  | 'reaccion_cosquillas'
  | 'reaccion_molesto'
  | 'reaccion_mareado'
  | 'reaccion_calma';

/** Segundos de cada reacción en el GLB (acciones.json). */
export const DURACION_REACCION: Readonly<Record<ReaccionVaini, number>> = {
  reaccion_sorpresa: 0.75,
  reaccion_cosquillas: 1.25,
  reaccion_molesto: 1.75,
  reaccion_mareado: 2,
  reaccion_calma: 1,
};

export const MOLESTAR = {
  /** Toques a menos de esto (desde que acabó la reacción anterior) cuentan como seguidos. */
  seguidosSeg: 4,
  /** Tras molesto o mareado, si nadie lo toca en este tiempo, Vaini se calma. */
  calmaSeg: 3,
};

/**
 * Acciones durante las que Vaini no hace caso: mientras codea (se está abonando) y mientras hace
 * algo de una sola vez (ponerse el traje, sacar el lector, recibir un billete…), para no tapar lo
 * que está pasando.
 */
export function ignoraToques(accion: AccionVaini | undefined): boolean {
  return accion === undefined || accion === 'codear' || ACCIONES_UNA_VEZ.has(accion);
}

export function reaccionPorToques(toques: number): ReaccionVaini {
  if (toques <= 1) return 'reaccion_sorpresa';
  if (toques === 2) return 'reaccion_cosquillas';
  if (toques <= 4) return 'reaccion_molesto';
  return 'reaccion_mareado';
}

/** Cuenta los toques seguidos y decide cuál reacción toca. El tiempo va en segundos. */
export class Molestia {
  private toques = 0;
  private ultimoToque = -Infinity;
  private ocupadoHasta = -Infinity;
  private ultima: ReaccionVaini | null = null;

  /** Alguien tocó a Vaini. Devuelve la reacción a tocar, o null si no hace caso. */
  tocar(ahora: number, accion: AccionVaini | undefined): ReaccionVaini | null {
    if (ignoraToques(accion)) return null;
    // Mientras suena una reacción, los toques nuevos no se enciman.
    if (ahora < this.ocupadoHasta) return null;
    const desdeAnterior = ahora - Math.max(this.ultimoToque, this.ocupadoHasta);
    this.toques = desdeAnterior < MOLESTAR.seguidosSeg ? this.toques + 1 : 1;
    this.ultimoToque = ahora;
    return this.empezar(reaccionPorToques(this.toques), ahora);
  }

  /** Llamar cada cuadro: devuelve reaccion_calma cuando ya pasó el coraje o el mareo. */
  revisar(ahora: number, accion: AccionVaini | undefined): ReaccionVaini | null {
    if (this.ultima !== 'reaccion_molesto' && this.ultima !== 'reaccion_mareado') return null;
    if (ahora < this.ocupadoHasta + MOLESTAR.calmaSeg) return null;
    this.toques = 0;
    if (ignoraToques(accion)) {
      this.ultima = null;
      return null;
    }
    return this.empezar('reaccion_calma', ahora);
  }

  private empezar(reaccion: ReaccionVaini, ahora: number): ReaccionVaini {
    this.ultima = reaccion;
    this.ocupadoHasta = ahora + DURACION_REACCION[reaccion];
    return reaccion;
  }
}
