import { describe, expect, it } from 'vitest';
import { Molestia, reaccionPorToques } from './molestar';

describe('Molestia', () => {
  it('sube de tono con toques seguidos', () => {
    expect([1, 2, 3, 4, 5, 9].map(reaccionPorToques)).toEqual([
      'reaccion_sorpresa',
      'reaccion_cosquillas',
      'reaccion_molesto',
      'reaccion_molesto',
      'reaccion_mareado',
      'reaccion_mareado',
    ]);
    const m = new Molestia();
    const vistas: (string | null)[] = [];
    let t = 0;
    for (let i = 0; i < 5; i++) {
      const r = m.tocar(t, 'atento');
      vistas.push(r);
      t += 2.2; // la reacción más larga dura 2 s
    }
    expect(vistas).toEqual(['reaccion_sorpresa', 'reaccion_cosquillas', 'reaccion_molesto', 'reaccion_molesto', 'reaccion_mareado']);
  });

  it('no se encima: ignora toques mientras reacciona', () => {
    const m = new Molestia();
    expect(m.tocar(0, 'atento')).toBe('reaccion_sorpresa');
    expect(m.tocar(0.3, 'atento')).toBeNull();
    expect(m.tocar(0.8, 'atento')).toBe('reaccion_cosquillas');
  });

  it('empieza de nuevo si lo dejan en paz', () => {
    const m = new Molestia();
    m.tocar(0, 'esperar_qr');
    expect(m.tocar(10, 'esperar_qr')).toBe('reaccion_sorpresa');
  });

  it('no hace caso mientras codea o hace algo de una vez', () => {
    const m = new Molestia();
    expect(m.tocar(0, 'codear')).toBeNull();
    expect(m.tocar(0, 'sacar_lector')).toBeNull();
    expect(m.tocar(0, undefined)).toBeNull();
    expect(m.tocar(0, 'reposo_sentado')).toBe('reaccion_sorpresa');
  });

  it('se calma unos segundos después de enojarse', () => {
    const m = new Molestia();
    let t = 0;
    for (let i = 0; i < 3; i++) {
      m.tocar(t, 'atento');
      t += 2;
    }
    // Molesto acabó a los 4 + 1.75 s; la calma llega 3 s después.
    expect(m.revisar(6, 'atento')).toBeNull();
    expect(m.revisar(8.8, 'atento')).toBe('reaccion_calma');
    expect(m.revisar(12, 'atento')).toBeNull();
    // Tras calmarse, el siguiente toque vuelve a ser sorpresa.
    expect(m.tocar(13, 'atento')).toBe('reaccion_sorpresa');
  });

  it('después de una sorpresa no hace falta calmarse', () => {
    const m = new Molestia();
    m.tocar(0, 'atento');
    expect(m.revisar(10, 'atento')).toBeNull();
  });
});
