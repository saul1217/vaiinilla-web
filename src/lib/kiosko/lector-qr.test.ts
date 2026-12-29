import { describe, expect, it, vi } from 'vitest';
import { crearLectorTeclado } from './lector-qr';

const escribir = (lector: ReturnType<typeof crearLectorTeclado>, texto: string, desde: number, hueco: number) => {
  let t = desde;
  for (const letra of texto) {
    lector.tecla(letra, t);
    t += hueco;
  }
  lector.tecla('Enter', t);
};

describe('crearLectorTeclado', () => {
  it('junta lo que escribe el lector y lo entrega al Enter', () => {
    const alLeer = vi.fn();
    escribir(crearLectorTeclado(alLeer), 'vaiinilla:u:1234', 0, 5);
    expect(alLeer).toHaveBeenCalledWith('vaiinilla:u:1234');
  });

  it('ignora lo que teclea una persona despacio', () => {
    const alLeer = vi.fn();
    escribir(crearLectorTeclado(alLeer), 'abcdefghij', 0, 300);
    expect(alLeer).not.toHaveBeenCalled();
  });

  it('ignora textos cortos y teclas especiales', () => {
    const alLeer = vi.fn();
    const lector = crearLectorTeclado(alLeer);
    lector.tecla('Shift', 0);
    escribir(lector, 'abc', 1, 5);
    expect(alLeer).not.toHaveBeenCalled();
  });
});
