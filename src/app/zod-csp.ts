import { z } from 'zod';

// Zod 4 prueba `new Function` para compilar validadores más rápidos. La CSP del panel no permite
// eval, así que esa prueba solo dejaría un reporte de violación en cada carga: se apaga aquí,
// antes de que se use cualquier esquema.
z.config({ jitless: true });
