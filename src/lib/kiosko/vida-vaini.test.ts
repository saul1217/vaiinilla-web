import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { VidaVaini } from './vida-vaini';

function modelo() {
  const raiz = new Object3D();
  const cuerpo = new Object3D();
  cuerpo.name = 'cuerpo';
  const ojoL = new Object3D();
  ojoL.name = 'ojo_L';
  const ojoR = new Object3D();
  ojoR.name = 'ojo_R';
  cuerpo.add(ojoL, ojoR);
  raiz.add(cuerpo);
  return { raiz, cuerpo, ojoL };
}

/** Como el mixer: cada cuadro vuelve a poner la pose limpia antes de la capa de vida. */
function poseLimpia(cuerpo: Object3D, ojo: Object3D) {
  cuerpo.scale.set(1, 1, 1);
  cuerpo.quaternion.identity();
  ojo.position.set(0, 0, 0);
  ojo.scale.set(1, 1, 1);
}

describe('VidaVaini', () => {
  it('el rebote se apaga solo', () => {
    const { raiz } = modelo();
    const vida = new VidaVaini(raiz, () => 0.5);
    vida.patada();
    let maximo = 0;
    for (let i = 0; i < 60; i++) {
      vida.actualizar(1 / 60);
      maximo = Math.max(maximo, Math.abs(vida.aplastamiento));
    }
    expect(maximo).toBeGreaterThan(0.02);
    for (let i = 0; i < 240; i++) vida.actualizar(1 / 60);
    expect(Math.abs(vida.aplastamiento)).toBeLessThan(0.002);
  });

  it('los ojos voltean hacia donde tocan', () => {
    const { raiz, cuerpo, ojoL } = modelo();
    const vida = new VidaVaini(raiz, () => 0.5);
    vida.mirarA(1, 0);
    for (let i = 0; i < 60; i++) {
      poseLimpia(cuerpo, ojoL);
      vida.actualizar(1 / 60);
    }
    expect(ojoL.position.x).toBeGreaterThan(0.03);
  });

  it('no parpadea encima de un ojo que la acción ya cerró', () => {
    const { raiz, cuerpo, ojoL } = modelo();
    // Azar en 0: el primer parpadeo llega pronto.
    const vida = new VidaVaini(raiz, () => 0);
    let cerroSolo = false;
    for (let i = 0; i < 400; i++) {
      poseLimpia(cuerpo, ojoL);
      ojoL.scale.y = 0.5;
      vida.actualizar(1 / 60);
      if (ojoL.scale.y < 0.5) cerroSolo = true;
    }
    expect(cerroSolo).toBe(false);
  });

  it('parpadea al azar con los ojos abiertos', () => {
    const { raiz, cuerpo, ojoL } = modelo();
    const vida = new VidaVaini(raiz, () => 0);
    let minimo = 1;
    for (let i = 0; i < 400; i++) {
      poseLimpia(cuerpo, ojoL);
      vida.actualizar(1 / 60);
      minimo = Math.min(minimo, ojoL.scale.y);
    }
    expect(minimo).toBeLessThan(0.5);
  });

  it('no truena si al modelo le faltan huesos', () => {
    const vida = new VidaVaini(new Object3D());
    expect(() => vida.actualizar(1 / 60)).not.toThrow();
  });
  it('no se acumula cuando la pose de la acción está quieta (el mixer no la reescribe)', () => {
    const { raiz, cuerpo, ojoL } = modelo();
    cuerpo.scale.set(1, 1.1, 1);
    const vida = new VidaVaini(raiz, Math.random);
    vida.mirarA(1, 1);
    // Diez segundos con patadas, sin que nadie vuelva a poner la pose: como una acción en pausa.
    for (let i = 0; i < 600; i++) {
      if (i % 90 === 0) vida.patada();
      vida.deshacer();
      vida.actualizar(1 / 60);
    }
    expect(cuerpo.scale.y).toBeGreaterThan(1.1 * 0.85);
    expect(cuerpo.scale.y).toBeLessThan(1.1 * 1.15);
    expect(cuerpo.scale.x).toBeGreaterThan(0.9);
    expect(cuerpo.scale.x).toBeLessThan(1.1);
    // El giro es chico, no crece cuadro tras cuadro.
    expect(Math.abs(cuerpo.quaternion.w)).toBeGreaterThan(Math.cos(0.2 / 2));
    expect(Math.abs(ojoL.position.x)).toBeLessThan(0.1);
    vida.deshacer();
    expect(cuerpo.scale.y).toBeCloseTo(1.1, 6);
    expect(cuerpo.quaternion.w).toBeCloseTo(1, 6);
    expect(ojoL.position.x).toBeCloseTo(0, 6);
  });
});
