import {
  AnimationMixer,
  AnimationUtils,
  LoopOnce,
  LoopRepeat,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { ACCIONES_AMPLIAS, ACCIONES_UNA_VEZ, type AccionVaini, type SecuenciaVaini } from './vaini-acciones';
import { Molestia, type ReaccionVaini } from './molestar';
import { VidaVaini, VIDA_VAINI } from './vida-vaini';

/** Parte de la pantalla que no tapa el panel, en fracciones (0 a 1) del ancho y alto. */
export interface ZonaLibre {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

/*
 * Encuadre: la cámara mira siempre desde el mismo ángulo que los GIF del modelo
 * (/mnt/project-files/vaiinilla/vaini-3d/kiosko) y solo cambia qué tan cerca está y qué parte
 * queda al centro. «caja» es lo que tiene que caber, en unidades del modelo (Vaini mide 2.4).
 */
export const DIRECCION_CAMARA = new Vector3(2.3, 1.15, 10.8).normalize();
export const DISTANCIA_CAMARA = 11.1;
export const ENCUADRES = {
  normal: { centro: new Vector3(0, 1.55, 0.3), ancho: 3.4, alto: 3.9 },
  caja: { centro: new Vector3(0.95, 1.45, 0.3), ancho: 5.4, alto: 3.7 },
  tele: { centro: new Vector3(-1.2, 1.45, 0.3), ancho: 6, alto: 3.7 },
};
const CRUCE_A_UNA_VEZ = 0.15;
const CRUCE_A_BUCLE = 0.3;

function encuadreDe(accion: AccionVaini | undefined) {
  if (!accion || !ACCIONES_AMPLIAS.has(accion)) return ENCUADRES.normal;
  return accion === 'reposo_tele' ? ENCUADRES.tele : ENCUADRES.caja;
}

/**
 * Lo que Vaini hace y cómo se encuadra, sin DOM ni WebGL: la escena del kiosko lo usa cada
 * cuadro, y también sirve para dibujar los pasos sin pantalla al revisarlos.
 */
export interface OpcionesDirector {
  /** Rebote, mirada, respiración y parpadeo en código (KIOSKO_VAINI_VIDA). */
  vida: boolean;
  /** Reacciones cuando lo pican (KIOSKO_MOLESTAR). */
  molestar: boolean;
  azar?: () => number;
}

/** Mallas que cuentan como tocar a Vaini: su cuerpo, ojos, brazos y patas, y el traje. */
export function esMallaDeVaini(nombre: string): boolean {
  return nombre.startsWith('Vaini_') || nombre === 'Traje' || nombre.startsWith('Traje_');
}

export class DirectorVaini {
  readonly mixer: AnimationMixer;
  private readonly vida: VidaVaini | null;
  private readonly clips = new Map<string, AnimationClip>();
  // Reacciones: se tocan aditivas, encima de la acción del flujo, sin cruce.
  private readonly reacciones = new Map<ReaccionVaini, AnimationAction>();
  private readonly molestia: Molestia | null;
  private reloj = 0;
  private lista: AccionVaini[] = [];
  private indice = 0;
  private actual: AnimationAction | null = null;
  private accion: AccionVaini | undefined;
  // Encuadre suavizado.
  private readonly centro = ENCUADRES.normal.centro.clone();
  private ancho = ENCUADRES.normal.ancho;
  private alto = ENCUADRES.normal.alto;
  private primerCuadro = true;

  constructor(modelo: Object3D, clips: readonly AnimationClip[], opciones: OpcionesDirector) {
    this.mixer = new AnimationMixer(modelo);
    for (const clip of clips) {
      if (!clip.name.startsWith('reaccion_')) {
        this.clips.set(clip.name, clip);
      } else if (opciones.molestar) {
        // Si se tocaran como una acción normal apagarían el traje y el escenario (LEEME del modelo).
        const aditiva = this.mixer.clipAction(AnimationUtils.makeClipAdditive(clip.clone()));
        aditiva.setLoop(LoopOnce, 1);
        aditiva.clampWhenFinished = false;
        this.reacciones.set(clip.name as ReaccionVaini, aditiva);
      }
    }
    this.molestia = opciones.molestar && this.reacciones.size > 0 ? new Molestia() : null;
    this.vida = opciones.vida ? new VidaVaini(modelo, opciones.azar ?? Math.random) : null;
    this.mixer.addEventListener('finished', (e) => {
      if (e.action !== this.actual) return;
      if (this.indice < this.lista.length - 1) {
        this.indice += 1;
        this.tocar(this.lista[this.indice]!);
      }
    });
  }

  get accionActual(): AccionVaini | undefined {
    return this.accion;
  }

  reproducir(s: SecuenciaVaini): void {
    this.lista = s.acciones;
    this.indice = 0;
    const primera = this.lista[0];
    if (primera) this.tocar(primera);
  }

  mirarA(x: number, y: number): void {
    this.vida?.mirarA(x, y);
  }

  /**
   * Alguien tocó a Vaini. Reacciona según cuántas veces seguidas lo han picado; devuelve la
   * reacción que tocó, o null si no hizo caso (está codeando, en algo de una vez o ya reaccionando).
   */
  tocado(): ReaccionVaini | null {
    const reaccion = this.molestia?.tocar(this.reloj, this.accion) ?? null;
    if (reaccion) this.reaccionar(reaccion);
    return reaccion;
  }

  /** Toca una reacción encima de lo que esté haciendo. */
  reaccionar(reaccion: ReaccionVaini): void {
    const accion = this.reacciones.get(reaccion);
    if (!accion) return;
    accion.reset().setEffectiveWeight(1).fadeIn(0.08).play();
    this.vida?.patada(0.5);
  }

  /** Avanza la animación dt segundos. */
  avanzar(dt: number): void {
    this.reloj += dt;
    const calma = this.molestia?.revisar(this.reloj, this.accion);
    if (calma) this.reaccionar(calma);
    // Quitar la vida del cuadro anterior antes de que el mixer ponga la pose (ver vida-vaini.ts).
    this.vida?.deshacer();
    this.mixer.update(dt);
    if (this.vida) {
      const unaVez = this.accion !== undefined && ACCIONES_UNA_VEZ.has(this.accion);
      this.vida.actualizar(dt, unaVez ? VIDA_VAINI.pesoEnAccionesDeUnaVez : 1);
    }
  }

  /** Pone la cámara para que lo que importa del paso quepa en la zona libre de una pantalla W×H. */
  encuadrar(camara: PerspectiveCamera, W: number, H: number, z: ZonaLibre, dt: number): void {
    const meta = encuadreDe(this.accion);
    const k = this.primerCuadro ? 1 : 1 - Math.exp(-3 * dt);
    this.primerCuadro = false;
    this.centro.lerp(meta.centro, k);
    this.ancho += (meta.ancho - this.ancho) * k;
    this.alto += (meta.alto - this.alto) * k;

    const libreW = z.ancho * W;
    const libreH = z.alto * H;
    // Pixeles por unidad del modelo para que la caja quepa en la zona libre, con margen.
    const ppu = Math.max(1e-3, Math.min((0.92 * libreW) / this.ancho, (0.9 * libreH) / this.alto));
    const fov = (2 * Math.atan(H / (2 * DISTANCIA_CAMARA * ppu)) * 180) / Math.PI;
    camara.aspect = W / H;
    camara.fov = Math.min(55, Math.max(8, fov));
    camara.position.copy(this.centro).addScaledVector(DIRECCION_CAMARA, DISTANCIA_CAMARA);
    camara.lookAt(this.centro);
    const fcx = (z.x + z.ancho / 2) * W;
    const fcy = (z.y + z.alto / 2) * H;
    camara.setViewOffset(W, H, W / 2 - fcx, H / 2 - fcy, W, H);
    camara.updateProjectionMatrix();
  }

  detener(): void {
    this.mixer.stopAllAction();
  }

  private tocar(accion: AccionVaini): void {
    const clip = this.clips.get(accion);
    if (!clip) return;
    const unaVez = ACCIONES_UNA_VEZ.has(accion);
    const cruce = unaVez ? CRUCE_A_UNA_VEZ : CRUCE_A_BUCLE;
    const nueva = this.mixer.clipAction(clip);
    nueva.setLoop(unaVez ? LoopOnce : LoopRepeat, unaVez ? 1 : Infinity);
    nueva.clampWhenFinished = unaVez;
    nueva.reset();
    nueva.setEffectiveWeight(1);
    if (this.actual && this.actual !== nueva && cruce > 0) {
      nueva.play();
      this.actual.crossFadeTo(nueva, cruce, false);
    } else {
      if (this.actual && this.actual !== nueva) this.actual.stop();
      nueva.play();
    }
    this.actual = nueva;
    this.accion = accion;
    this.vida?.patada(unaVez ? 1 : 0.6);
  }
}
