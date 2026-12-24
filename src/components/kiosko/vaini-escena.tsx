import { useEffect, useRef, useState } from 'react';
import {
  Color,
  DirectionalLight,
  HemisphereLight,
  NeutralToneMapping,
  PMREMGenerator,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Timer,
  Vector2,
  WebGLRenderer,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import glbUrl from '../../assets/kiosko/vaini_kiosko.glb?url';
import { KIOSKO_MOLESTAR, KIOSKO_VAINI_VIDA } from '../../lib/kiosko-feature';
import type { SecuenciaVaini } from '../../lib/kiosko/vaini-acciones';
import { DirectorVaini, esMallaDeVaini, type ZonaLibre } from '../../lib/kiosko/vaini-director';

export type { ZonaLibre };

interface Props {
  secuencia: SecuenciaVaini;
  zona: ZonaLibre;
  /** Si el modelo no carga o el equipo no tiene WebGL; la página sigue funcionando sin Vaini. */
  alFallar?: () => void;
}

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
    let director: DirectorVaini | null = null;
    let modelo: Object3D | null = null;
    let W = 1;
    let H = 1;

    reproducirRef.current = (s) => director?.reproducir(s);

    const medir = () => {
      W = Math.max(1, div.clientWidth);
      H = Math.max(1, div.clientHeight);
      renderer.setSize(W, H, false);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(div);

    // Mirada: Vaini voltea hacia el último toque o hacia el puntero.
    const alPuntero = (e: PointerEvent) => {
      if (!director) return;
      const rect = div.getBoundingClientRect();
      const z = zonaRef.current;
      const cx = rect.left + (z.x + z.ancho / 2) * rect.width;
      const cy = rect.top + (z.y + z.alto * 0.4) * rect.height;
      director.mirarA((e.clientX - cx) / (rect.width / 2), -(e.clientY - cy) / (rect.height / 2));
    };
    window.addEventListener('pointermove', alPuntero);
    window.addEventListener('pointerdown', alPuntero);

    // Picar a Vaini: solo cuenta el toque que cae sobre él, no sobre el escenario.
    const rayo = new Raycaster();
    const punto = new Vector2();
    const alPicar = (e: PointerEvent) => {
      if (!director || !modelo || !KIOSKO_MOLESTAR) return;
      const rect = renderer.domElement.getBoundingClientRect();
      punto.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      rayo.setFromCamera(punto, camara);
      const tocado = rayo.intersectObject(modelo, true).find((golpe) => golpe.object.visible);
      // Una malla de varias partes llega como hijo del nodo con el nombre: revisar hacia arriba.
      for (let o: Object3D | null = tocado?.object ?? null; o && o !== modelo; o = o.parent) {
        if (esMallaDeVaini(o.name)) {
          director.tocado();
          return;
        }
      }
    };
    renderer.domElement.addEventListener('pointerdown', alPicar);

    let cuadro = 0;
    const animar = (t: number) => {
      cuadro = requestAnimationFrame(animar);
      reloj.update(t);
      const dt = Math.min(reloj.getDelta(), 0.1);
      if (director) {
        director.avanzar(dt);
        director.encuadrar(camara, W, H, zonaRef.current, dt);
      }
      renderer.render(escena, camara);
    };
    cuadro = requestAnimationFrame(animar);

    cargarModelo(
      glbUrl,
      (gltf) => {
        if (!vivo) return;
        modelo = gltf.scene;
        escena.add(modelo);
        director = new DirectorVaini(modelo, gltf.animations, { vida: KIOSKO_VAINI_VIDA, molestar: KIOSKO_MOLESTAR });
        director.reproducir(secuenciaRef.current);
        // Pose de la primera acción desde el primer cuadro (sin ver todos los objetos a la vez).
        director.avanzar(0);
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
      renderer.domElement.removeEventListener('pointerdown', alPicar);
      director?.detener();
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
