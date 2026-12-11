import { useEffect, useRef, useState } from 'react';
import {
  AnimationMixer,
  Color,
  DirectionalLight,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  Timer,
  Vector3,
  WebGLRenderer,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import glbUrl from '../../assets/kiosko/vaini_kiosko.glb?url';
import { KIOSKO_VAINI_VIDA } from '../../lib/kiosko-feature';
import { ACCIONES_AMPLIAS, ACCIONES_UNA_VEZ, type AccionVaini, type SecuenciaVaini } from '../../lib/kiosko/vaini-acciones';
import { VidaVaini, VIDA_VAINI } from '../../lib/kiosko/vida-vaini';

/** Parte de la pantalla que no tapa el panel, en fracciones (0 a 1) del ancho y alto. */
export interface ZonaLibre {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

interface Props {
  secuencia: SecuenciaVaini;
  zona: ZonaLibre;
  /** Si el modelo no carga o el equipo no tiene WebGL; la página sigue funcionando sin Vaini. */
  alFallar?: () => void;
}

/*
 * Encuadre: la cámara mira siempre desde el mismo ángulo que los GIF del modelo
 * (/mnt/project-files/vaiinilla/vaini-3d/kiosko) y solo cambia qué tan cerca está y qué parte
 * queda al centro. «caja» es lo que tiene que caber, en unidades del modelo (Vaini mide 2.4).
 */
const DIRECCION_CAMARA = new Vector3(2.3, 1.15, 10.8).normalize();
const DISTANCIA_CAMARA = 11.1;
const ENCUADRES = {
  normal: { centro: new Vector3(0, 1.55, 0.3), ancho: 3.4, alto: 3.9 },
  caja: { centro: new Vector3(0.95, 1.45, 0.3), ancho: 5.4, alto: 3.7 },
  tele: { centro: new Vector3(-1.2, 1.45, 0.3), ancho: 6, alto: 3.7 },
};
const CRUCE_A_UNA_VEZ = 0.15;
const CRUCE_A_BUCLE = 0.3;

/**
 * Carga el modelo. Si viene incrustado como data: URL (la vista previa de un solo archivo lo
 * empaqueta así), lo decodifica aquí en vez de pedirlo por red.
 */
function cargarModelo(url: string, listo: (gltf: GLTF) => void, fallo: () => void) {
  const loader = new GLTFLoader();
  if (!url.startsWith('data:')) {
    loader.load(url, listo, undefined, fallo);
    return;
  }
  try {
    const binario = atob(url.slice(url.indexOf(',') + 1));
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    loader.parse(bytes.buffer, '', listo, fallo);
  } catch {
    fallo();
  }
}

function encuadreDe(accion: AccionVaini | undefined) {
  if (!accion || !ACCIONES_AMPLIAS.has(accion)) return ENCUADRES.normal;
  return accion === 'reposo_tele' ? ENCUADRES.tele : ENCUADRES.caja;
}

export function VainiEscena({ secuencia, zona, alFallar }: Props) {
  const contenedor = useRef<HTMLDivElement>(null);
  const secuenciaRef = useRef(secuencia);
  const zonaRef = useRef(zona);
  const alFallarRef = useRef(alFallar);
  const reproducirRef = useRef<((s: SecuenciaVaini) => void) | null>(null);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    zonaRef.current = zona;
    alFallarRef.current = alFallar;
  });

  useEffect(() => {
    secuenciaRef.current = secuencia;
    reproducirRef.current?.(secuencia);
    // La clave decide cuándo volver a empezar; las acciones van incluidas en ella.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secuencia.clave]);

  useEffect(() => {
    const div = contenedor.current;
    if (!div) return;
    let vivo = true;

    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    } catch {
      // Sin WebGL: la página sigue sin Vaini.
      queueMicrotask(() => {
        setCargando(false);
        alFallarRef.current?.();
      });
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = NeutralToneMapping;
    renderer.domElement.className = 'kiosko-vaini-canvas';
    div.appendChild(renderer.domElement);

    const escena = new Scene();
    escena.background = new Color('#f4f0e4');
    const pmrem = new PMREMGenerator(renderer);
    const entorno = pmrem.fromScene(new RoomEnvironment(), 0.04);
    escena.environment = entorno.texture;
    escena.environmentIntensity = 0.55;
    escena.add(new HemisphereLight(0xffffff, 0xd9d2bd, 0.9));
    const sol = new DirectionalLight(0xffffff, 1.7);
    sol.position.set(3, 6, 6);
    escena.add(sol);

    const camara = new PerspectiveCamera(25, 1, 0.1, 100);
    const reloj = new Timer();
    let mixer: AnimationMixer | null = null;
    let vida: VidaVaini | null = null;
    let modelo: Object3D | null = null;
    const clips = new Map<string, AnimationClip>();

    // Secuencia en curso.
    let lista: AccionVaini[] = [];
    let indice = 0;
    let actual: AnimationAction | null = null;
    let accionActual: AccionVaini | undefined;

    // Encuadre suavizado.
    const centro = ENCUADRES.normal.centro.clone();
    let ancho = ENCUADRES.normal.ancho;
    let alto = ENCUADRES.normal.alto;
    let primerCuadro = true;
    let W = 1;
    let H = 1;

    const tocar = (accion: AccionVaini, cruce: number) => {
      if (!mixer) return;
      const clip = clips.get(accion);
      if (!clip) return;
      const nueva = mixer.clipAction(clip);
      const unaVez = ACCIONES_UNA_VEZ.has(accion);
      nueva.setLoop(unaVez ? LoopOnce : LoopRepeat, unaVez ? 1 : Infinity);
      nueva.clampWhenFinished = unaVez;
      nueva.reset();
      nueva.setEffectiveWeight(1);
      if (actual && actual !== nueva && cruce > 0) {
        nueva.play();
        actual.crossFadeTo(nueva, cruce, false);
      } else {
        if (actual && actual !== nueva) actual.stop();
        nueva.play();
      }
      actual = nueva;
      accionActual = accion;
      vida?.patada(unaVez ? 1 : 0.6);
    };

    const reproducir = (s: SecuenciaVaini) => {
      lista = s.acciones;
      indice = 0;
      const primera = lista[0];
      if (!primera || !mixer) return;
      tocar(primera, ACCIONES_UNA_VEZ.has(primera) ? CRUCE_A_UNA_VEZ : CRUCE_A_BUCLE);
    };
    reproducirRef.current = reproducir;

    const medir = () => {
      W = Math.max(1, div.clientWidth);
      H = Math.max(1, div.clientHeight);
      renderer.setSize(W, H, false);
      camara.aspect = W / H;
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(div);

    // Mirada: Vaini voltea hacia el último toque o hacia el puntero.
    const alPuntero = (e: PointerEvent) => {
      if (!vida) return;
      const rect = div.getBoundingClientRect();
      const z = zonaRef.current;
      const cx = rect.left + (z.x + z.ancho / 2) * rect.width;
      const cy = rect.top + (z.y + z.alto * 0.4) * rect.height;
      vida.mirarA((e.clientX - cx) / (rect.width / 2), -(e.clientY - cy) / (rect.height / 2));
    };
    window.addEventListener('pointermove', alPuntero);
    window.addEventListener('pointerdown', alPuntero);

    const encuadrar = (dt: number) => {
      const meta = encuadreDe(accionActual);
      const k = primerCuadro ? 1 : 1 - Math.exp(-3 * dt);
      primerCuadro = false;
      centro.lerp(meta.centro, k);
      ancho += (meta.ancho - ancho) * k;
      alto += (meta.alto - alto) * k;

      const z = zonaRef.current;
      const libreW = z.ancho * W;
      const libreH = z.alto * H;
      // Pixeles por unidad del modelo para que la caja quepa en la zona libre, con margen.
      const ppu = Math.max(1e-3, Math.min((0.92 * libreW) / ancho, (0.9 * libreH) / alto));
      const fov = (2 * Math.atan(H / (2 * DISTANCIA_CAMARA * ppu)) * 180) / Math.PI;
      camara.fov = Math.min(55, Math.max(8, fov));
      camara.position.copy(centro).addScaledVector(DIRECCION_CAMARA, DISTANCIA_CAMARA);
      camara.lookAt(centro);
      const fcx = (z.x + z.ancho / 2) * W;
      const fcy = (z.y + z.alto / 2) * H;
      camara.setViewOffset(W, H, W / 2 - fcx, H / 2 - fcy, W, H);
      camara.updateProjectionMatrix();
    };

    let cuadro = 0;
    const animar = (t: number) => {
      cuadro = requestAnimationFrame(animar);
      reloj.update(t);
      const dt = Math.min(reloj.getDelta(), 0.1);
      if (mixer) mixer.update(dt);
      if (vida && KIOSKO_VAINI_VIDA) {
        const peso = accionActual && ACCIONES_UNA_VEZ.has(accionActual) ? VIDA_VAINI.pesoEnAccionesDeUnaVez : 1;
        vida.actualizar(dt, peso);
      }
      encuadrar(dt);
      renderer.render(escena, camara);
    };
    cuadro = requestAnimationFrame(animar);

    cargarModelo(
      glbUrl,
      (gltf) => {
        if (!vivo) return;
        modelo = gltf.scene;
        escena.add(modelo);
        for (const clip of gltf.animations) clips.set(clip.name, clip);
        mixer = new AnimationMixer(modelo);
        mixer.addEventListener('finished', (e) => {
          if (e.action !== actual) return;
          if (indice < lista.length - 1) {
            indice += 1;
            const siguiente = lista[indice]!;
            tocar(siguiente, ACCIONES_UNA_VEZ.has(siguiente) ? CRUCE_A_UNA_VEZ : CRUCE_A_BUCLE);
          }
        });
        vida = new VidaVaini(modelo);
        reproducir(secuenciaRef.current);
        // Pose de la primera acción desde el primer cuadro (sin ver todos los objetos a la vez).
        mixer.update(0);
        setCargando(false);
      },
      () => {
        if (!vivo) return;
        setCargando(false);
        alFallarRef.current?.();
      },
    );

    return () => {
      vivo = false;
      reproducirRef.current = null;
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      window.removeEventListener('pointermove', alPuntero);
      window.removeEventListener('pointerdown', alPuntero);
      mixer?.stopAllAction();
      modelo?.traverse((o) => {
        const malla = o as Mesh;
        if (!malla.isMesh) return;
        malla.geometry.dispose();
        const materiales = Array.isArray(malla.material) ? malla.material : [malla.material];
        materiales.forEach((m: Material) => m.dispose());
      });
      entorno.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  return (
    <div ref={contenedor} className="kiosko-vaini" aria-hidden="true">
      {cargando ? <div className="kiosko-vaini-cargando">Despertando a Vaini…</div> : null}
    </div>
  );
}
