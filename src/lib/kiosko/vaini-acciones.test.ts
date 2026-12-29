import { describe, expect, it } from 'vitest';
import { ESTADO_INICIAL, kioskoReducer, type EstadoKiosko, type EventoKiosko } from './maquina';
import { ESCENAS_REPOSO, secuenciaVaini } from './vaini-acciones';

const ana = { usuarioId: 'u-ana', nombreCorto: 'Ana G.', saldo: '0.00' };
const correr = (eventos: EventoKiosko[]): EstadoKiosko => eventos.reduce(kioskoReducer, ESTADO_INICIAL);
const enDinero: EventoKiosko[] = [
  { tipo: 'INICIAR', pagoConTarjeta: false },
  { tipo: 'TRAJE_LISTO', pagoConTarjeta: false },
  { tipo: 'QR_LEIDO', cliente: ana },
];
const billete = (id: string): EventoKiosko => ({ tipo: 'DEPOSITO', deposito: { id, tipo: 'billete', centavos: 5000 } });

describe('secuenciaVaini', () => {
  it('rota las escenas de reposo', () => {
    const vistas = ESCENAS_REPOSO.map((_, i) => secuenciaVaini(ESTADO_INICIAL, i).acciones[0]);
    expect(new Set(vistas).size).toBe(ESCENAS_REPOSO.length);
    expect(secuenciaVaini(ESTADO_INICIAL, ESCENAS_REPOSO.length).acciones).toEqual(secuenciaVaini(ESTADO_INICIAL, 0).acciones);
  });

  it('guarda el lector y saca la caja al llegar a dinero', () => {
    expect(secuenciaVaini(correr(enDinero), 0).acciones).toEqual(['guardar_lector', 'sacar_caja', 'esperar_dinero']);
  });

  it('recibe cada billete con una clave nueva', () => {
    const uno = secuenciaVaini(correr([...enDinero, billete('a')]), 0);
    const dos = secuenciaVaini(correr([...enDinero, billete('a'), billete('b')]), 0);
    expect(uno.acciones).toEqual(['recibir_dinero', 'esperar_dinero']);
    expect(dos.clave).not.toBe(uno.clave);
  });

  it('al agregar más vuelve a sacar la caja sin el lector', () => {
    const estado = correr([...enDinero, billete('a'), { tipo: 'TERMINAR' }, { tipo: 'AGREGAR_MAS' }]);
    expect(secuenciaVaini(estado, 0).acciones).toEqual(['sacar_caja', 'esperar_dinero']);
  });
});
