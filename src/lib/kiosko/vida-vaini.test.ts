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
});
