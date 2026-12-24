import { describe, expect, it } from 'vitest';
import {
  ESTADO_INICIAL,
  TIEMPOS,
  aceptaDinero,
  centavosDe,
  esperaInactividad,
  formatoPesos,
  kioskoReducer,
  montoDe,
  totalCentavos,
  type EstadoKiosko,
  type EventoKiosko,
} from './maquina';

const ana = { usuarioId: 'u-ana', nombreCorto: 'Ana G.', saldo: '80.00' };
const correr = (eventos: EventoKiosko[], desde: EstadoKiosko = ESTADO_INICIAL) => eventos.reduce(kioskoReducer, desde);
const billete = (id: string, pesos: number): EventoKiosko => ({ tipo: 'DEPOSITO', deposito: { id, tipo: 'billete', centavos: pesos * 100 } });

const enDinero = () =>
  correr([
    { tipo: 'INICIAR', pagoConTarjeta: false },
    { tipo: 'TRAJE_LISTO', pagoConTarjeta: false },
    { tipo: 'QR_LEIDO', cliente: ana },
  ]);

describe('kioskoReducer', () => {
  it('sin bandera de tarjeta va directo a efectivo y al QR', () => {
    const estado = correr([
      { tipo: 'INICIAR', pagoConTarjeta: false },
      { tipo: 'TRAJE_LISTO', pagoConTarjeta: false },
    ]);
    expect(estado.paso).toBe('qr');
    expect(estado.metodo).toBe('efectivo');
  });

  it('con bandera de tarjeta pregunta cómo pagar', () => {
    const estado = correr([
      { tipo: 'INICIAR', pagoConTarjeta: true },
      { tipo: 'TRAJE_LISTO', pagoConTarjeta: true },
    ]);
    expect(estado.paso).toBe('pago');
    expect(correr([{ tipo: 'ELEGIR_PAGO', metodo: 'tarjeta' }], estado)).toMatchObject({ paso: 'qr', metodo: 'tarjeta' });
  });

  it('flujo completo en efectivo: dinero, confirmar, abonar, festejar y el que sigue', () => {
    let estado = correr([billete('a', 100), billete('b', 50), { tipo: 'TERMINAR' }], enDinero());
    expect(estado.paso).toBe('confirmar');
    expect(totalCentavos(estado)).toBe(15000);
    estado = correr([{ tipo: 'CONFIRMAR', llave: 'k1' }], estado);
    expect(estado).toMatchObject({ paso: 'procesando', llave: 'k1' });
    estado = correr([{ tipo: 'ABONO_OK', saldoNuevo: '230.00' }, { tipo: 'FESTEJO_TERMINADO' }], estado);
    expect(estado.paso).toBe('siguiente');
    expect(estado.cliente).toBeNull();
    // El siguiente cliente no espera el traje.
    expect(correr([{ tipo: 'INICIAR', pagoConTarjeta: false }], estado).paso).toBe('qr');
    // Si nadie llega, se quita el traje y vuelve al reposo.
    expect(correr([{ tipo: 'INACTIVIDAD', llave: 'x' }, { tipo: 'QUITADO' }], estado).paso).toBe('reposo');
  });

  it('no cuenta dos veces el mismo billete', () => {
    const estado = correr([billete('a', 100), billete('a', 100)], enDinero());
    expect(totalCentavos(estado)).toBe(10000);
  });

  it('acepta un billete que llega tarde en confirmar', () => {
    const estado = correr([billete('a', 100), { tipo: 'TERMINAR' }, billete('b', 20)], enDinero());
    expect(estado.paso).toBe('confirmar');
    expect(totalCentavos(estado)).toBe(12000);
  });

  it('no deja cancelar ni cambiar de cliente con dinero adentro', () => {
    const estado = correr([billete('a', 100)], enDinero());
    expect(correr([{ tipo: 'CANCELAR' }], estado).paso).toBe('dinero');
    expect(correr([{ tipo: 'NO_SOY_YO' }], estado).cliente).toEqual(ana);
  });

  it('sin dinero sí deja cancelar o cambiar de cliente', () => {
    expect(correr([{ tipo: 'CANCELAR' }], enDinero()).paso).toBe('quitando');
    expect(correr([{ tipo: 'NO_SOY_YO' }], enDinero())).toMatchObject({ paso: 'qr', cliente: null });
  });

  it('agregar más regresa a dinero y cuenta la vuelta', () => {
    const estado = correr([billete('a', 100), { tipo: 'TERMINAR' }, { tipo: 'AGREGAR_MAS' }], enDinero());
    expect(estado).toMatchObject({ paso: 'dinero', vueltas: 1, depositosAlEntrar: 1 });
  });

  it('por inactividad: con dinero pasa a confirmar y luego confirma solo', () => {
    let estado = correr([billete('a', 100), { tipo: 'INACTIVIDAD', llave: 'k' }], enDinero());
    expect(estado.paso).toBe('confirmar');
    estado = correr([{ tipo: 'INACTIVIDAD', llave: 'k2' }], estado);
    expect(estado).toMatchObject({ paso: 'procesando', llave: 'k2' });
  });

  it('por inactividad sin dinero se quita el traje', () => {
    expect(correr([{ tipo: 'INACTIVIDAD', llave: 'k' }], enDinero()).paso).toBe('quitando');
  });

  it('un error con dinero reintenta con la misma llave y no se puede cancelar', () => {
    let estado = correr(
      [billete('a', 100), { tipo: 'TERMINAR' }, { tipo: 'CONFIRMAR', llave: 'k1' }, { tipo: 'ABONO_FALLO', mensaje: 'sin red' }],
      enDinero(),
    );
    expect(estado).toMatchObject({ paso: 'error', error: { conDinero: true } });
    expect(correr([{ tipo: 'CANCELAR' }], estado).paso).toBe('error');
    estado = correr([{ tipo: 'INACTIVIDAD', llave: 'otra' }], estado);
    expect(estado).toMatchObject({ paso: 'procesando', llave: 'k1' });
  });

  it('con tarjeta, la terminal es la confirmación', () => {
    const estado = correr([
      { tipo: 'INICIAR', pagoConTarjeta: true },
      { tipo: 'TRAJE_LISTO', pagoConTarjeta: true },
      { tipo: 'ELEGIR_PAGO', metodo: 'tarjeta' },
      { tipo: 'QR_LEIDO', cliente: ana },
      { tipo: 'ELEGIR_MONTO_TARJETA', centavos: 20000 },
      { tipo: 'TARJETA_COBRADA', llave: 'kt' },
    ]);
    expect(estado).toMatchObject({ paso: 'procesando', metodo: 'tarjeta', llave: 'kt' });
    expect(totalCentavos(estado)).toBe(20000);
  });
});

describe('ayudantes', () => {
  it('abre los aceptadores solo en dinero con cliente', () => {
    expect(aceptaDinero(ESTADO_INICIAL)).toBe(false);
    expect(aceptaDinero(enDinero())).toBe(true);
    expect(aceptaDinero(correr([billete('a', 20), { tipo: 'TERMINAR' }], enDinero()))).toBe(false);
  });

  it('espera más con dinero adentro', () => {
    expect(esperaInactividad(ESTADO_INICIAL)).toBeNull();
    expect(esperaInactividad(enDinero())).toBe(TIEMPOS.sinActividad);
    expect(esperaInactividad(correr([billete('a', 20)], enDinero()))).toBe(TIEMPOS.dineroQuieto);
  });

  it('formatea y convierte montos', () => {
    expect(formatoPesos(125000)).toBe('$1,250.00');
    expect(formatoPesos(505)).toBe('$5.05');
    expect(centavosDe('80.5')).toBe(8050);
    expect(montoDe(23005)).toBe('230.05');
  });
});
