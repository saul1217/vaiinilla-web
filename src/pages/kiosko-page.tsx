import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { VainiEscena, type ZonaLibre } from '../components/kiosko/vaini-escena';
import { createIdempotencyKey } from '../lib/idempotency';
import { KIOSKO_PAGO_TARJETA } from '../lib/kiosko-feature';
import { BILLETES_MXN, MONEDAS_MXN, crearFuenteSimulada } from '../lib/kiosko/depositos';
import { crearLectorTeclado } from '../lib/kiosko/lector-qr';
import {
  ESTADO_INICIAL,
  TIEMPOS,
  aceptaDinero,
  centavosDe,
  esperaInactividad,
  formatoPesos,
  kioskoReducer,
  totalCentavos,
  type EstadoKiosko,
} from '../lib/kiosko/maquina';
import { CLIENTES_DEMO, ErrorServicioKiosko, crearServicioDemo, qrDemo } from '../lib/kiosko/servicio';
import { ESCENAS_REPOSO, secuenciaVaini } from '../lib/kiosko/vaini-acciones';
import '../styles/kiosko.css';

/*
 * Pantalla del kiosko de recarga (/kiosko). Corre a pantalla completa en la tablet o monitor del
 * kiosko, vertical u horizontal. Hoy está en modo de prueba: el QR, los billetes y las monedas se
 * simulan con el panel «Modo de prueba», y el saldo es de ejemplo.
 *
 * Dónde se conecta lo real:
 *   - Back: cambiar crearServicioDemo() por un servicio con la misma forma (src/lib/kiosko/servicio.ts).
 *   - ESP32: cambiar crearFuenteSimulada() por la fuente que escucha los billetes que el ESP32
 *     reporta al back (src/lib/kiosko/depositos.ts). La pantalla ya abre y cierra los aceptadores
 *     según el paso (aceptaDinero).
 *   - Lector QR USB: ya funciona; escribe como teclado y aquí se escucha (lector-qr.ts).
 */

const MONTOS_TARJETA = [50, 100, 200, 500];

function useHorizontal(): boolean {
  const consulta = '(orientation: landscape)';
  const [horizontal, setHorizontal] = useState(() => typeof window !== 'undefined' && window.matchMedia(consulta).matches);
  useEffect(() => {
    const media = window.matchMedia(consulta);
    const cambio = () => setHorizontal(media.matches);
    media.addEventListener('change', cambio);
    return () => media.removeEventListener('change', cambio);
  }, []);
  return horizontal;
}

/**
 * Qué parte del ancho de la pantalla ocupa el panel «Modo de prueba» (de la orilla izquierda a su
 * borde derecho, con margen), para que Vaini se acomode a un lado y el panel no lo tape.
 */
function useBordeDemo(abierto: boolean) {
  const ref = useRef<HTMLElement>(null);
  const [borde, setBorde] = useState(0);
  useEffect(() => {
    const panel = ref.current;
    if (!abierto || !panel) return;
    const medir = () => {
      const derecha = panel.getBoundingClientRect().right;
      setBorde(derecha > 0 ? Math.min(0.45, (derecha + 16) / Math.max(1, window.innerWidth)) : 0);
    };
    const cuadro = requestAnimationFrame(medir);
    const observador = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(medir);
    observador?.observe(panel);
    window.addEventListener('resize', medir);
    return () => {
      cancelAnimationFrame(cuadro);
      observador?.disconnect();
      window.removeEventListener('resize', medir);
    };
  }, [abierto]);
  return { ref, borde: abierto ? borde : 0 };
}

function contarDepositos(estado: EstadoKiosko): string {
  const billetes = estado.depositos.filter((deposito) => deposito.tipo === 'billete').length;
  const monedas = estado.depositos.length - billetes;
  const partes = [];
  if (billetes) partes.push(`${billetes} ${billetes === 1 ? 'billete' : 'billetes'}`);
  if (monedas) partes.push(`${monedas} ${monedas === 1 ? 'moneda' : 'monedas'}`);
  return partes.join(' y ');
}

export function KioskoPage() {
  const [estado, despachar] = useReducer(kioskoReducer, ESTADO_INICIAL);
  const [escenaReposo, setEscenaReposo] = useState(0);
  const [toques, setToques] = useState(0);
  const [restante, setRestante] = useState<number | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [aceptadores, setAceptadores] = useState(false);
  const [sinVaini, setSinVaini] = useState(false);
  const [demoAbierto, setDemoAbierto] = useState(true);
  const { ref: demoRef, borde: bordeDemo } = useBordeDemo(demoAbierto);
  const [fallaSimulada, setFallaSimulada] = useState(false);
  const [servicio] = useState(crearServicioDemo);
  const [fuente] = useState(crearFuenteSimulada);
  const estadoRef = useRef(estado);
  const horizontal = useHorizontal();

  useEffect(() => {
    estadoRef.current = estado;
  });

  const tocar = useCallback(() => setToques((n) => n + 1), []);
  const nuevaLlave = () => createIdempotencyKey();

  // Pasos que solo esperan a que Vaini termine su animación.
  useEffect(() => {
    const espera: Record<string, [number, () => void]> = {
      traje: [TIEMPOS.ponerseTraje, () => despachar({ tipo: 'TRAJE_LISTO', pagoConTarjeta: KIOSKO_PAGO_TARJETA })],
      quitando: [TIEMPOS.quitarseTraje, () => despachar({ tipo: 'QUITADO' })],
      listo: [TIEMPOS.festejo, () => despachar({ tipo: 'FESTEJO_TERMINADO' })],
    };
    const paso = espera[estado.paso];
    if (!paso) return;
    const temporizador = setTimeout(paso[1], paso[0] * 1000);
    return () => clearTimeout(temporizador);
  }, [estado.paso]);

  // En reposo, Vaini cambia de escena cada tanto (sentado, comiendo, gym, tele).
  useEffect(() => {
    if (estado.paso !== 'reposo') return;
    const escena = ESCENAS_REPOSO[escenaReposo % ESCENAS_REPOSO.length]!;
    const temporizador = setTimeout(() => setEscenaReposo((n) => n + 1), escena.segundos * 1000);
    return () => clearTimeout(temporizador);
  }, [estado.paso, escenaReposo]);

  // Sin tocar nada un rato, el kiosko avanza solo (ver TIEMPOS). Cualquier toque reinicia la cuenta.
  const espera = esperaInactividad(estado);
  useEffect(() => {
    if (espera === null) return;
    const limite = Date.now() + espera * 1000;
    const contar = () => setRestante(Math.max(0, Math.ceil((limite - Date.now()) / 1000)));
    const arranque = setTimeout(contar, 0);
    const reloj = setInterval(contar, 250);
    const temporizador = setTimeout(() => despachar({ tipo: 'INACTIVIDAD', llave: nuevaLlave() }), espera * 1000);
    return () => {
      clearTimeout(arranque);
      clearInterval(reloj);
      clearTimeout(temporizador);
    };
  }, [espera, estado.paso, estado.depositos.length, toques]);

  // Abonar: una sola llave por recarga, también en los reintentos.
  useEffect(() => {
    if (estado.paso !== 'procesando' || !estado.llave || !estado.cliente || !estado.metodo) return;
    const llave = estado.llave;
    servicio
      .abonar({
        usuarioId: estado.cliente.usuarioId,
        centavos: totalCentavos(estado),
        depositos: estado.depositos,
        metodo: estado.metodo,
        llave,
      })
      .then((saldoNuevo) => {
        if (estadoRef.current.paso === 'procesando' && estadoRef.current.llave === llave) {
          despachar({ tipo: 'ABONO_OK', saldoNuevo });
        }
      })
      .catch((error: unknown) => {
        if (estadoRef.current.paso !== 'procesando' || estadoRef.current.llave !== llave) return;
        const mensaje = error instanceof ErrorServicioKiosko ? error.message : 'No pude abonar tu saldo.';
        despachar({ tipo: 'ABONO_FALLO', mensaje });
      });
    // Solo al entrar a «procesando»; el resto del estado viaja con esa entrada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado.paso, estado.llave]);

  // Aceptadores de billetes y monedas (ESP32): abiertos solo en el paso de meter dinero.
  useEffect(() => {
    const quitarDeposito = fuente.escuchar((deposito) => {
      despachar({ tipo: 'DEPOSITO', deposito });
      tocar();
    });
    const quitarCambio = fuente.alCambiar(setAceptadores);
    return () => {
      quitarDeposito();
      quitarCambio();
      fuente.inhibir();
    };
  }, [fuente, tocar]);
  const abrirAceptadores = aceptaDinero(estado);
  useEffect(() => {
    if (abrirAceptadores) fuente.habilitar();
    else fuente.inhibir();
  }, [abrirAceptadores, fuente]);

  // Lector QR USB: escribe como teclado y termina con Enter.
  const leerQr = useCallback(
    (texto: string) => {
      if (estadoRef.current.paso !== 'qr') return;
      tocar();
      setBuscando(true);
      servicio
        .buscarCliente(texto)
        .then((cliente) => despachar({ tipo: 'QR_LEIDO', cliente }))
        .catch((error: unknown) => {
          const aviso = error instanceof ErrorServicioKiosko ? error.message : 'No pude leer ese código. Intenta otra vez.';
          despachar({ tipo: 'QR_INVALIDO', aviso });
        })
        .finally(() => setBuscando(false));
    },
    [servicio, tocar],
  );
  useEffect(() => {
    const lector = crearLectorTeclado(leerQr);
    const alTeclear = (evento: KeyboardEvent) => lector.tecla(evento.key, evento.timeStamp);
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  }, [leerQr]);

  const secuencia = useMemo(() => secuenciaVaini(estado, escenaReposo), [estado, escenaReposo]);
  const enReposo = estado.paso === 'reposo';
  const base: ZonaLibre = enReposo
    ? { x: 0, y: 0, ancho: 1, alto: 0.8 }
    : horizontal
      ? { x: 0, y: 0, ancho: 0.58, alto: 1 }
      : { x: 0, y: 0, ancho: 1, alto: 0.54 };
  // Con el panel de prueba abierto, Vaini se recorre a su derecha.
  const zona: ZonaLibre = { ...base, x: bordeDemo, ancho: base.ancho - bordeDemo };

  const total = totalCentavos(estado);
  const saldoAntes = estado.cliente ? centavosDe(estado.cliente.saldo) : 0;
  const pantallaCompleta = () => {
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <main
      className={`kiosko ${horizontal ? 'kiosko--horizontal' : 'kiosko--vertical'} kiosko--${estado.paso}`}
      onPointerDown={tocar}
    >
      <div className="kiosko-escena">
        {sinVaini ? <div className="kiosko-sin-vaini">vaiinilla</div> : <VainiEscena secuencia={secuencia} zona={zona} alFallar={() => setSinVaini(true)} />}
      </div>

      <section className="kiosko-panel" aria-live="polite">
        <PanelPaso
          estado={estado}
          total={total}
          saldoAntes={saldoAntes}
          restante={restante}
          buscando={buscando}
          despachar={despachar}
          nuevaLlave={nuevaLlave}
        />
      </section>

      {demoAbierto ? (
        <aside ref={demoRef} className="kiosko-demo" aria-label="Modo de prueba" onPointerDown={(e) => e.stopPropagation()}>
          <header>
            <strong>Modo de prueba</strong>
            <button type="button" onClick={() => setDemoAbierto(false)}>
              Ocultar
            </button>
          </header>
          <p className="kiosko-demo-titulo">Lector QR</p>
          <div className="kiosko-demo-fila">
            {CLIENTES_DEMO.map((cliente) => (
              <button key={cliente.usuarioId} type="button" disabled={estado.paso !== 'qr' || buscando} onClick={() => leerQr(qrDemo(cliente.usuarioId))}>
                QR de {cliente.etiqueta}
              </button>
            ))}
            <button type="button" disabled={estado.paso !== 'qr' || buscando} onClick={() => leerQr('https://otra-tienda.com/cupon/123')}>
              QR que no sirve
            </button>
          </div>
          <p className="kiosko-demo-titulo">
            Billetes y monedas <span className={aceptadores ? 'kiosko-demo-abierto' : 'kiosko-demo-cerrado'}>{aceptadores ? 'aceptando' : 'cerrado'}</span>
          </p>
          <div className="kiosko-demo-fila">
            {BILLETES_MXN.map((pesos) => (
              <button key={`b${pesos}`} type="button" disabled={!aceptadores} onClick={() => fuente.meter('billete', pesos * 100)}>
                ${pesos}
              </button>
            ))}
          </div>
          <div className="kiosko-demo-fila">
            {MONEDAS_MXN.map((pesos) => (
              <button key={`m${pesos}`} type="button" className="kiosko-demo-moneda" disabled={!aceptadores} onClick={() => fuente.meter('moneda', pesos * 100)}>
                ${pesos}
              </button>
            ))}
          </div>
          {KIOSKO_PAGO_TARJETA && (
            <>
              <p className="kiosko-demo-titulo">Terminal</p>
              <div className="kiosko-demo-fila">
                <button
                  type="button"
                  disabled={estado.paso !== 'tarjeta' || !estado.montoTarjetaCentavos}
                  onClick={() => despachar({ tipo: 'TARJETA_COBRADA', llave: nuevaLlave() })}
                >
                  Pasar tarjeta
                </button>
              </div>
            </>
          )}
          <label className="kiosko-demo-check">
            <input
              type="checkbox"
              checked={fallaSimulada}
              onChange={(e) => {
                setFallaSimulada(e.target.checked);
                servicio.simularFalla(e.target.checked);
              }}
            />
            Hacer que falle el abono
          </label>
          <div className="kiosko-demo-fila">
            <button type="button" onClick={pantallaCompleta}>
              Pantalla completa
            </button>
          </div>
        </aside>
      ) : (
        <button type="button" className="kiosko-demo-pestana" onPointerDown={(e) => e.stopPropagation()} onClick={() => setDemoAbierto(true)}>
          Prueba
        </button>
      )}
    </main>
  );
}

interface PanelProps {
  estado: EstadoKiosko;
  total: number;
  saldoAntes: number;
  restante: number | null;
  buscando: boolean;
  despachar: (evento: Parameters<typeof kioskoReducer>[1]) => void;
  nuevaLlave: () => string;
}

function PanelPaso({ estado, total, saldoAntes, restante, buscando, despachar, nuevaLlave }: PanelProps) {
  const nombre = estado.cliente?.nombreCorto ?? '';
  const cancelar = (
    <button type="button" className="kiosko-boton kiosko-boton--quieto" onClick={() => despachar({ tipo: 'CANCELAR' })}>
      Cancelar
    </button>
  );

  switch (estado.paso) {
    case 'reposo':
      return (
        <div className="kiosko-paso kiosko-paso--reposo">
          <p className="kiosko-sub">¿Necesitas saldo?</p>
          <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'INICIAR', pagoConTarjeta: KIOSKO_PAGO_TARJETA })}>
            Iniciar recarga
          </button>
        </div>
      );
    case 'traje':
      return (
        <div className="kiosko-paso">
          <h1>¡Hola!</h1>
          <p className="kiosko-sub">Dame un segundo, me pongo el traje…</p>
        </div>
      );
    case 'pago':
      return (
        <div className="kiosko-paso">
          <h1>¿Cómo deseas recargar?</h1>
          <div className="kiosko-opciones">
            <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'ELEGIR_PAGO', metodo: 'efectivo' })}>
              Efectivo
            </button>
            <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'ELEGIR_PAGO', metodo: 'tarjeta' })}>
              Tarjeta
            </button>
          </div>
          <div className="kiosko-acciones">{cancelar}</div>
        </div>
      );
    case 'qr':
      return (
        <div className="kiosko-paso">
          <h1>Escanea el código de tu celular</h1>
          <p className="kiosko-sub">Abre la app de vaiinilla y acerca tu código al lector.</p>
          {buscando ? <p className="kiosko-aviso kiosko-aviso--suave">Buscando tu cuenta…</p> : null}
          {estado.aviso && !buscando ? <p className="kiosko-aviso">{estado.aviso}</p> : null}
          <div className="kiosko-acciones">{cancelar}</div>
        </div>
      );
    case 'dinero': {
      const sinDinero = estado.depositos.length === 0;
      return (
        <div className="kiosko-paso">
          <p className="kiosko-sub">Hola, {nombre}</p>
          <h1>Mete tus billetes o monedas</h1>
          <p className="kiosko-total" aria-label="Total recibido">
            {formatoPesos(total)}
          </p>
          <p className="kiosko-detalle">{sinDinero ? `Tu saldo: ${formatoPesos(saldoAntes)}` : contarDepositos(estado)}</p>
          <p className="kiosko-nota">Esta máquina no da cambio: todo lo que metas se abona a tu saldo.</p>
          <div className="kiosko-acciones">
            <button type="button" className="kiosko-boton" disabled={sinDinero} onClick={() => despachar({ tipo: 'TERMINAR' })}>
              Listo
            </button>
            {sinDinero ? (
              <>
                <button type="button" className="kiosko-boton kiosko-boton--quieto" onClick={() => despachar({ tipo: 'NO_SOY_YO' })}>
                  No soy yo
                </button>
                {cancelar}
              </>
            ) : null}
          </div>
        </div>
      );
    }
    case 'tarjeta':
      if (!estado.montoTarjetaCentavos) {
        return (
          <div className="kiosko-paso">
            <p className="kiosko-sub">Hola, {nombre}</p>
            <h1>¿Cuánto quieres recargar?</h1>
            <div className="kiosko-opciones kiosko-opciones--montos">
              {MONTOS_TARJETA.map((pesos) => (
                <button
                  key={pesos}
                  type="button"
                  className="kiosko-boton"
                  onClick={() => despachar({ tipo: 'ELEGIR_MONTO_TARJETA', centavos: pesos * 100 })}
                >
                  ${pesos}
                </button>
              ))}
            </div>
            <div className="kiosko-acciones">
              <button type="button" className="kiosko-boton kiosko-boton--quieto" onClick={() => despachar({ tipo: 'NO_SOY_YO' })}>
                No soy yo
              </button>
              {cancelar}
            </div>
          </div>
        );
      }
      return (
        <div className="kiosko-paso">
          <h1>Pasa tu tarjeta por la terminal</h1>
          <p className="kiosko-total">{formatoPesos(estado.montoTarjetaCentavos)}</p>
          <div className="kiosko-acciones">
            <button type="button" className="kiosko-boton kiosko-boton--quieto" onClick={() => despachar({ tipo: 'ELEGIR_MONTO_TARJETA', centavos: 0 })}>
              Cambiar monto
            </button>
            {cancelar}
          </div>
        </div>
      );
    case 'confirmar':
      return (
        <div className="kiosko-paso">
          <h1>¿Confirmas tu recarga de {formatoPesos(total)}?</h1>
          <p className="kiosko-sub">
            Va para {nombre}. Tu saldo quedará en {formatoPesos(saldoAntes + total)}.
          </p>
          <div className="kiosko-acciones">
            <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'CONFIRMAR', llave: nuevaLlave() })}>
              Confirmar
            </button>
            <button type="button" className="kiosko-boton kiosko-boton--quieto" onClick={() => despachar({ tipo: 'AGREGAR_MAS' })}>
              Agregar más
            </button>
          </div>
          {restante !== null ? <p className="kiosko-nota">Si no tocas nada, confirmo solo en {restante} s.</p> : null}
        </div>
      );
    case 'procesando':
      return (
        <div className="kiosko-paso">
          <h1>Estoy abonando tu saldo…</h1>
          <p className="kiosko-sub">{formatoPesos(total)} para {nombre}</p>
        </div>
      );
    case 'listo':
      return (
        <div className="kiosko-paso kiosko-paso--listo">
          <h1>¡Tu saldo ha sido actualizado!</h1>
          <p className="kiosko-sub">Recargaste {formatoPesos(total)}.</p>
          {estado.saldoNuevo ? <p className="kiosko-total">{formatoPesos(centavosDe(estado.saldoNuevo))}</p> : null}
          <p className="kiosko-detalle">Saldo de {nombre}</p>
        </div>
      );
    case 'siguiente':
      return (
        <div className="kiosko-paso">
          <h1>¡El que sigue!</h1>
          <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'INICIAR', pagoConTarjeta: KIOSKO_PAGO_TARJETA })}>
            Iniciar recarga
          </button>
        </div>
      );
    case 'quitando':
      return (
        <div className="kiosko-paso">
          <h1>¡Hasta luego!</h1>
        </div>
      );
    case 'error':
      return (
        <div className="kiosko-paso kiosko-paso--error">
          <h1>No pude abonar tu saldo</h1>
          <p className="kiosko-sub">{estado.error?.mensaje}</p>
          {estado.error?.conDinero ? (
            <p className="kiosko-nota">
              {estado.metodo === 'tarjeta'
                ? `Tu pago de ${formatoPesos(total)} ya pasó.`
                : `Tu dinero (${formatoPesos(total)}) ya está guardado en la máquina.`}{' '}
              Lo vuelvo a intentar solo{restante !== null ? ` en ${restante} s` : ''}.
            </p>
          ) : null}
          <div className="kiosko-acciones">
            <button type="button" className="kiosko-boton kiosko-boton--grande" onClick={() => despachar({ tipo: 'REINTENTAR' })}>
              Reintentar
            </button>
            {estado.error?.conDinero ? null : cancelar}
          </div>
        </div>
      );
  }
}
