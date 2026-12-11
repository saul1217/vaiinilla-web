import { Euler, Quaternion, Vector3, type Object3D } from 'three';

/*
 * Movimiento en código encima de las acciones del modelo, para que Vaini se sienta vivo
 * (bandera KIOSKO_VAINI_VIDA). Cada cuadro: deshacer() ANTES de mixer.update() y actualizar()
 * DESPUÉS. El mixer pone la pose de la acción y esto le suma desviaciones chicas.
 *
 * deshacer() es obligatorio: el mixer de three solo escribe un valor cuando cambió desde el cuadro
 * anterior, así que en una pose quieta (una acción en pausa o con claves iguales) no vuelve a poner
 * la pose limpia. Sin deshacer, el aplastamiento y el giro se acumularían cuadro tras cuadro y
 * Vaini terminaría deformado (pasó al sacar el lector QR, 11 dic 2026).
 *
 * - Rebote: un resorte que aplasta y estira el cuerpo cuando cambia de acción o recibe dinero.
 * - Mirada: los ojos (y un poco el cuerpo) siguen el último toque o el puntero; si nadie toca en
 *   un rato, la mirada vaga sola.
 * - Respiración: el cuerpo se infla un poco, con un ritmo que cambia en cada respiro.
 * - Parpadeo: al azar, a veces doble. Si la acción ya está parpadeando, no se encima.
 *
 * Todos los números para ajustarlo están en VIDA_VAINI.
 */
export const VIDA_VAINI = {
  rebote: {
    /** Qué tanto se aplasta al cambiar de acción (0.06 = 6 %). */
    fuerza: 0.06,
    /** Resorte: más rigidez rebota más rápido; más amortiguamiento rebota menos veces. */
    rigidez: 170,
    amortiguamiento: 11,
  },
  mirada: {
    /** Cuánto se mueven los ojos sobre la cara, en unidades del modelo (Vaini mide 2.4). */
    ojosX: 0.07,
    ojosY: 0.045,
    /** Cuánto gira y se inclina el cuerpo hacia donde mira, en radianes. */
    giroCuerpo: 0.13,
    inclinacionCuerpo: 0.05,
    /** Qué tan rápido alcanza la mirada su objetivo (más alto, más rápido). */
    suavizado: 5,
    /** Segundos sin toques ni puntero para que la mirada empiece a vagar. */
    olvidarPunteroSeg: 4,
    /** Cada cuánto cambia de lugar la mirada que vaga. */
    vagarMinSeg: 1.2,
    vagarMaxSeg: 3.6,
    /** Hasta dónde vaga (1 = orilla de la pantalla). */
    vagarAmplitud: 0.55,
  },
  respiracion: {
    /** Cuánto se infla (0.012 = 1.2 %). */
    amplitud: 0.012,
    periodoMinSeg: 2.6,
    periodoMaxSeg: 4.2,
  },
  parpadeo: {
    minSeg: 2.4,
    maxSeg: 6.5,
    duracionSeg: 0.15,
    dobleProbabilidad: 0.2,
    /** Escala del ojo cerrado (0.1 = casi una línea). */
    cerrado: 0.1,
  },
  /** En acciones de «una vez» (sacar la caja, festejar…) el movimiento extra pesa menos. */
  pesoEnAccionesDeUnaVez: 0.35,
} as const;

const TAU = Math.PI * 2;

interface Huesos {
  cuerpo: Object3D;
  ojoL: Object3D;
  ojoR: Object3D;
}

export class VidaVaini {
  private readonly huesos: Huesos | null;
  private readonly azar: () => number;
  // Rebote
  private resorte = 0;
  private velocidad = 0;
  // Mirada
  private miradaX = 0;
  private miradaY = 0;
  private objetivoX = 0;
  private objetivoY = 0;
  private sinPuntero = Infinity;
  private proximoVagar = 0;
  // Respiración
  private fase = 0;
  private periodo = 3.2;
  // Parpadeo
  private proximoParpadeo: number;
  private parpadeoT = -1;
  private parpadeoDoble = false;
  private readonly giro = new Quaternion();
  private readonly euler = new Euler();
  // Pose del mixer antes de sumarle la vida, para deshacerla.
  private aplicado = false;
  private readonly base = {
    escalaCuerpo: new Vector3(),
    giroCuerpo: new Quaternion(),
    posOjoL: new Vector3(),
    posOjoR: new Vector3(),
    escalaOjoL: new Vector3(),
    escalaOjoR: new Vector3(),
  };

  constructor(raiz: Object3D, azar: () => number = Math.random) {
    this.azar = azar;
    const cuerpo = raiz.getObjectByName('cuerpo');
    const ojoL = raiz.getObjectByName('ojo_L');
    const ojoR = raiz.getObjectByName('ojo_R');
    this.huesos = cuerpo && ojoL && ojoR ? { cuerpo, ojoL, ojoR } : null;
    this.proximoParpadeo = this.entre(VIDA_VAINI.parpadeo.minSeg, VIDA_VAINI.parpadeo.maxSeg);
  }

  private entre(min: number, max: number): number {
    return min + (max - min) * this.azar();
  }

  /** Un rebote (al cambiar de acción, al recibir un billete). */
  patada(veces = 1): void {
    this.velocidad -= VIDA_VAINI.rebote.fuerza * 22 * veces;
  }

  /**
   * Hacia dónde mirar: x e y de -1 a 1, relativos a Vaini en pantalla (x positiva a la derecha
   * de la pantalla, y positiva hacia arriba).
   */
  mirarA(x: number, y: number): void {
    this.objetivoX = Math.max(-1, Math.min(1, x));
    this.objetivoY = Math.max(-1, Math.min(1, y));
    this.sinPuntero = 0;
  }

  /** Lo que mueve el resorte, para pruebas. */
  get aplastamiento(): number {
    return this.resorte;
  }

  actualizar(dt: number, peso = 1): void {
    const paso = Math.min(dt, 1 / 20);
    // Resorte (integración semi-implícita: estable con cuadros lentos).
    const { rigidez, amortiguamiento } = VIDA_VAINI.rebote;
    this.velocidad += (-rigidez * this.resorte - amortiguamiento * this.velocidad) * paso;
    this.resorte += this.velocidad * paso;

    // Mirada: si nadie toca en un rato, vaga.
    const m = VIDA_VAINI.mirada;
    this.sinPuntero += paso;
    if (this.sinPuntero > m.olvidarPunteroSeg) {
      this.proximoVagar -= paso;
      if (this.proximoVagar <= 0) {
        this.objetivoX = (this.azar() * 2 - 1) * m.vagarAmplitud;
        this.objetivoY = (this.azar() * 2 - 1) * m.vagarAmplitud * 0.5;
        this.proximoVagar = this.entre(m.vagarMinSeg, m.vagarMaxSeg);
      }
    }
    const k = 1 - Math.exp(-m.suavizado * paso);
    this.miradaX += (this.objetivoX - this.miradaX) * k;
    this.miradaY += (this.objetivoY - this.miradaY) * k;

    // Respiración con ritmo variable.
    const r = VIDA_VAINI.respiracion;
    this.fase += (TAU / this.periodo) * paso;
    if (this.fase >= TAU) {
      this.fase -= TAU;
      this.periodo = this.entre(r.periodoMinSeg, r.periodoMaxSeg);
    }

    // Parpadeo al azar.
    const p = VIDA_VAINI.parpadeo;
    if (this.parpadeoT < 0) {
      this.proximoParpadeo -= paso;
      if (this.proximoParpadeo <= 0) {
        this.parpadeoT = 0;
        this.parpadeoDoble = this.azar() < p.dobleProbabilidad;
        this.proximoParpadeo = this.entre(p.minSeg, p.maxSeg);
      }
    } else {
      this.parpadeoT += paso;
      const largo = p.duracionSeg * (this.parpadeoDoble ? 2.4 : 1);
      if (this.parpadeoT > largo) this.parpadeoT = -1;
    }

    this.aplicar(peso);
  }

  private cierre(): number {
    if (this.parpadeoT < 0) return 0;
    const d = VIDA_VAINI.parpadeo.duracionSeg;
    const t = this.parpadeoT;
    if (t <= d) return Math.sin((Math.PI * t) / d);
    const t2 = t - d * 1.4;
    return t2 >= 0 && t2 <= d ? Math.sin((Math.PI * t2) / d) : 0;
  }

  /** Regresa los huesos a la pose que dejó el mixer. Llamarlo antes de mixer.update(). */
  deshacer(): void {
    if (!this.huesos || !this.aplicado) return;
    const { cuerpo, ojoL, ojoR } = this.huesos;
    const b = this.base;
    cuerpo.scale.copy(b.escalaCuerpo);
    cuerpo.quaternion.copy(b.giroCuerpo);
    ojoL.position.copy(b.posOjoL);
    ojoR.position.copy(b.posOjoR);
    ojoL.scale.copy(b.escalaOjoL);
    ojoR.scale.copy(b.escalaOjoR);
    this.aplicado = false;
  }

  private aplicar(peso: number): void {
    if (!this.huesos) return;
    const { cuerpo, ojoL, ojoR } = this.huesos;
    const m = VIDA_VAINI.mirada;
    if (this.aplicado) this.deshacer();
    const b = this.base;
    b.escalaCuerpo.copy(cuerpo.scale);
    b.giroCuerpo.copy(cuerpo.quaternion);
    b.posOjoL.copy(ojoL.position);
    b.posOjoR.copy(ojoR.position);
    b.escalaOjoL.copy(ojoL.scale);
    b.escalaOjoR.copy(ojoR.scale);
    this.aplicado = true;

    // Cuerpo: aplastar y estirar (rebote) más respirar. El hueso nace en la base del cuerpo, así
    // que crece hacia arriba.
    const aire = Math.sin(this.fase) * VIDA_VAINI.respiracion.amplitud * peso;
    const estirar = this.resorte + aire;
    cuerpo.scale.y *= 1 + estirar;
    cuerpo.scale.x *= 1 - estirar * 0.5;
    cuerpo.scale.z *= 1 - estirar * 0.5;

    // Cuerpo: gira e inclina un poco hacia donde mira.
    this.euler.set(-this.miradaY * m.inclinacionCuerpo * peso, this.miradaX * m.giroCuerpo * peso, 0);
    this.giro.setFromEuler(this.euler);
    cuerpo.quaternion.multiply(this.giro);

    // Ojos: se mueven sobre la cara y parpadean, si la acción no los está cerrando ya.
    const cierre = this.cierre();
    for (const ojo of [ojoL, ojoR]) {
      ojo.position.x += this.miradaX * m.ojosX * peso;
      ojo.position.y += this.miradaY * m.ojosY * peso;
      if (cierre > 0 && ojo.scale.y > 0.9) {
        ojo.scale.y *= 1 - (1 - VIDA_VAINI.parpadeo.cerrado) * cierre;
      }
    }
  }
}
