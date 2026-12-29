import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { VaiinillaApiError } from "./api-error";
import type { StaffOrderInput } from "../types/api";

const baseUrl = "https://vaiinillaback-development.up.railway.app/api/v1";

const server = setupServer();

const orderFixture = {
  id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
  folio: 42,
  fecha_operativa: "2026-08-11",
  estado: "por_cobrar" as const,
  metodo_pago: "efectivo" as const,
  destino: "para_llevar" as const,
  espacio: null,
  subtotal: "26.00",
  ahorro_combinado: "0.00",
  cashback_otorgado: "0.00",
  total: "26.00",
  version: 1,
  creado_en: "2026-08-11T12:00:00Z",
  actualizado_en: "2026-08-11T12:00:00Z",
  notas_cocina: null,
  usuario: { nombre: "Ana Pérez", matricula: "A01234" },
  items: [
    {
      id: 501,
      producto_id: 101,
      nombre_producto: "Chocolate frío",
      estacion_preparacion: "caja" as const,
      cantidad: 1,
      precio_digital_unitario: "26.00",
      subtotal: "26.00",
      opciones: [],
    },
  ],
};

beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Vaiinilla API client", () => {
  it("consulta versiones legales y solicita verificación por el backend", async () => {
    server.use(
      http.get(`${baseUrl}/publico/legal/vigente`, () =>
        HttpResponse.json({
          data: {
            terminos_version: "2026-07",
            terminos_url: "https://app.vaiinilla.app/legal/terminos/2026-07",
            privacidad_version: "2026-07",
            privacidad_url:
              "https://app.vaiinilla.app/legal/privacidad/2026-07",
          },
          meta: {},
          error: null,
        }),
      ),
      http.post(`${baseUrl}/publico/correos/verificacion`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer firebase-token",
        );
        return HttpResponse.json(
          { data: { aceptado: true }, meta: {}, error: null },
          { status: 202 },
        );
      }),
    );

    await expect(api.getLegalVersions()).resolves.toMatchObject({
      terminos_version: "2026-07",
    });
    await expect(
      api.requestEmailVerification("firebase-token"),
    ).resolves.toBeUndefined();
  });

  it("registra identidad con consentimiento e idempotencia", async () => {
    server.use(
      http.post(`${baseUrl}/identidad/alta`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer firebase-token",
        );
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        await expect(request.json()).resolves.toEqual({
          nombre: "Ana Pérez",
          terminos_version: "2026-07",
          privacidad_version: "2026-07",
        });
        return HttpResponse.json(
          {
            data: {
              usuario: {
                id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
                nombre: "Ana Pérez",
                email: "ana@ejemplo.com",
                email_verificado_en: "2026-08-07T12:00:00Z",
              },
              consentimiento: {
                terminos_version: "2026-07",
                privacidad_version: "2026-07",
                aceptado_en: "2026-08-07T12:00:00Z",
              },
            },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
    );

    const result = await api.registerIdentity("firebase-token", {
      nombre: "Ana Pérez",
      terminos_version: "2026-07",
      privacidad_version: "2026-07",
    });
    expect(result.usuario.nombre).toBe("Ana Pérez");
  });

  it("elimina la cuenta propia con token reciente y llave idempotente estable", async () => {
    const deletionKey = "f5538f5a-ddea-40cb-a992-beb6ea4a91cd"; // gitleaks:allow (UUID inventada de prueba)
    server.use(
      http.delete(`${baseUrl}/identidad/cuenta`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer firebase-token-reciente",
        );
        expect(request.headers.get("Idempotency-Key")).toBe(deletionKey);
        await expect(request.json()).resolves.toEqual({
          confirmacion: "ELIMINAR",
        });
        return HttpResponse.json({
          data: {
            solicitud_id: "8a79bc4b-ffb9-44d1-a4a2-92dd8af08ef4",
            estado: "eliminada",
            eliminada_en: "2026-08-18T12:00:00.000Z",
          },
          meta: {},
          error: null,
        });
      }),
    );

    await expect(
      api.deleteOwnAccount("firebase-token-reciente", deletionKey),
    ).resolves.toMatchObject({ estado: "eliminada" });
  });

  it("solicita recuperación sin exponer si la cuenta existe", async () => {
    server.use(
      http.post(
        `${baseUrl}/publico/correos/recuperacion`,
        async ({ request }) => {
          await expect(request.json()).resolves.toEqual({
            email: "ana@ejemplo.com",
          });
          return HttpResponse.json(
            { data: { aceptado: true }, meta: {}, error: null },
            { status: 202 },
          );
        },
      ),
    );

    await expect(
      api.requestPasswordRecovery("ana@ejemplo.com"),
    ).resolves.toBeUndefined();
  });

  it("acepta la invitación enviando el token solo en el body", async () => {
    server.use(
      http.post(`${baseUrl}/invitaciones/aceptar`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer firebase-token",
        );
        expect(request.headers.get("Idempotency-Key")).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        );
        expect(request.url).not.toContain("token-invitacion");
        await expect(request.json()).resolves.toEqual({
          token: "token-invitacion",
        });
        return HttpResponse.json({
          data: {
            invitacion_id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
            membresia: {
              id: "5c96cbf1-178d-43b3-a1ed-2690e0658631",
              establecimiento_id: "4cb7a3de-34c3-4d53-b0dc-36ae45ea36ac",
              rol: "admin",
              activo: true,
            },
            aceptada_en: "2026-08-05T20:00:00Z",
          },
          meta: {},
          error: null,
        });
      }),
    );

    const result = await api.acceptInvitation(
      "firebase-token",
      "token-invitacion",
    );
    expect(result.membresia.rol).toBe("admin");
  });

  it("envía el token Firebase al consultar accesos", async () => {
    server.use(
      http.get(`${baseUrl}/sesiones/accesos`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer firebase-token",
        );
        return HttpResponse.json({
          data: [
            {
              membresia_id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
              establecimiento: {
                id: "4cb7a3de-34c3-4d53-b0dc-36ae45ea36ac",
                nombre: "Cafetería Centro",
                slug: "cafeteria-centro",
              },
              rol: "admin",
              identificador_cliente: null,
              estado_establecimiento: "activo",
              cierre_operativo_disponible: false,
            },
          ],
          meta: {},
          error: null,
        });
      }),
    );

    const accesses = await api.listAccesses("firebase-token");
    expect(accesses).toHaveLength(1);
    expect(accesses[0]?.rol).toBe("admin");
  });

  it("dice que hay que aceptar otra vez cuando la cuenta solo tiene la versión legal anterior", async () => {
    server.use(
      http.get(`${baseUrl}/sesiones/accesos`, () =>
        HttpResponse.json({
          data: [],
          meta: {
            page: null,
            total_pages: null,
            total_items: null,
            cursor: null,
            reconsentimiento: {
              requerido: true,
              terminos_version: "2026-10",
              privacidad_version: "2026-10",
            },
          },
          error: null,
        }),
      ),
    );

    const { reconsentimiento } = await api.accessStatus("firebase-token");
    expect(reconsentimiento).toEqual({
      requerido: true,
      terminos_version: "2026-10",
      privacidad_version: "2026-10",
    });
  });

  it("devoluciones pendientes: sin total sigue regresando la lista y solo manda limit y offset si se piden", async () => {
    const urls: string[] = [];
    server.use(
      http.get(`${baseUrl}/devoluciones`, ({ request }) => {
        urls.push(new URL(request.url).search);
        const total = urls.length === 1 ? null : 450;
        return HttpResponse.json({
          data: [{ id: "r1" }],
          meta: { page: null, total_pages: null, total_items: total, cursor: null },
          error: null,
        });
      }),
    );

    expect(await api.pendingRefunds("t", 7)).toEqual([{ id: "r1" }]);
    const page = await api.pendingRefundsPage("t", { spaceId: 7, limit: 200, offset: 200 });
    expect(page.totalItems).toBe(450);
    expect(urls).toEqual(["?espacio_id=7", "?espacio_id=7&limit=200&offset=200"]);
  });

  describe("lectura compartida de accesos", () => {
    const accesosVacios = () =>
      HttpResponse.json({
        data: [],
        meta: { reconsentimiento: { requerido: false, terminos_version: "1", privacidad_version: "1" } },
        error: null,
      });

    function contarLlamadas() {
      const conteo = { llamadas: 0 };
      server.use(
        http.get(`${baseUrl}/sesiones/accesos`, () => {
          conteo.llamadas += 1;
          return accesosVacios();
        }),
      );
      return conteo;
    }

    afterEach(() => {
      api.forgetAccesses();
      vi.useRealTimers();
    });

    it("hace una sola petición para accessStatus y listAccesses del mismo usuario", async () => {
      const conteo = contarLlamadas();
      await Promise.all([
        api.accessStatus("token", "uid-1"),
        api.listAccesses("token", "uid-1"),
      ]);
      await api.listAccesses("token", "uid-1");
      expect(conteo.llamadas).toBe(1);
    });

    it("sin uid siempre consulta", async () => {
      const conteo = contarLlamadas();
      await api.listAccesses("token");
      await api.listAccesses("token");
      expect(conteo.llamadas).toBe(2);
    });

    it("otro usuario o cerrar sesión piden de nuevo", async () => {
      const conteo = contarLlamadas();
      await api.listAccesses("token-1", "uid-1");
      await api.listAccesses("token-2", "uid-2");
      expect(conteo.llamadas).toBe(2);
      api.forgetAccesses();
      await api.listAccesses("token-2", "uid-2");
      expect(conteo.llamadas).toBe(3);
    });

    it("`fresco` vuelve a preguntar y deja esa lectura para las siguientes", async () => {
      const conteo = contarLlamadas();
      await api.accessStatus("token", "uid-1");
      await api.accessStatus("token", "uid-1", { fresco: true });
      await api.listAccesses("token", "uid-1");
      expect(conteo.llamadas).toBe(2);
    });

    it("pasado el tiempo corto vuelve a consultar", async () => {
      const conteo = contarLlamadas();
      vi.useFakeTimers({ toFake: ["Date"] });
      await api.listAccesses("token", "uid-1");
      vi.setSystemTime(Date.now() + 6_000);
      await api.listAccesses("token", "uid-1");
      expect(conteo.llamadas).toBe(2);
    });

    it("un error no se queda guardado", async () => {
      let llamadas = 0;
      server.use(
        http.get(`${baseUrl}/sesiones/accesos`, () => {
          llamadas += 1;
          return llamadas === 1
            ? HttpResponse.json({ data: null, meta: {}, error: { code: "ERROR", message: "x" } }, { status: 500 })
            : accesosVacios();
        }),
      );
      await expect(api.listAccesses("token", "uid-1")).rejects.toBeInstanceOf(VaiinillaApiError);
      await expect(api.listAccesses("token", "uid-1")).resolves.toEqual([]);
      expect(llamadas).toBe(2);
    });
  });

  it("agrega una llave idempotente al crear una invitación", async () => {
    server.use(
      http.post(`${baseUrl}/personal/invitaciones`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        expect(request.headers.get("Idempotency-Key")).toMatch(
          /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
        );
        await expect(request.json()).resolves.toEqual({
          email: "caja@ejemplo.com",
          rol: "cajero",
        });
        return HttpResponse.json(
          {
            data: {
              id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
              email: "caja@ejemplo.com",
              rol: "cajero",
              estado: "pendiente",
              expira_en: "2026-08-08T20:00:00Z",
              creado_en: "2026-08-05T20:00:00Z",
              reemplaza_invitacion_id: null,
            },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
    );

    const invitation = await api.createInvitation("tenant-token", {
      email: "caja@ejemplo.com",
      rol: "cajero",
    });
    expect(invitation.estado).toBe("pendiente");
  });

  it("consulta el estado y los pedidos operativos con el contexto del tenant", async () => {
    server.use(
      http.get(`${baseUrl}/estado-operativo`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        return HttpResponse.json({
          data: {
            recibiendo_pedidos: true,
            sesion_caja_abierta: true,
            caja_en_linea: true,
            cocina_en_linea: true,
            tiempo_estimado_min: 12,
            consultado_en: "2026-08-11T12:00:00Z",
          },
          meta: {},
          error: null,
        });
      }),
      http.get(`${baseUrl}/pedidos`, ({ request }) => {
        const url = new URL(request.url);
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        expect(url.searchParams.get("estado")).toBe("por_cobrar,listo");
        expect(url.searchParams.get("limit")).toBe("20");
        return HttpResponse.json({
          data: [orderFixture],
          meta: { cursor: "next-page" },
          error: null,
        });
      }),
    );

    await expect(api.operationalStatus("tenant-token")).resolves.toMatchObject({
      recibiendo_pedidos: true,
    });
    await expect(
      api.listOrders("tenant-token", {
        estado: ["por_cobrar", "listo"],
        limit: 20,
      }),
    ).resolves.toMatchObject({ orders: [{ folio: 42 }], cursor: "next-page" });
  });

  it("cobra, entrega y registra el latido con los cuerpos aprobados", async () => {
    server.use(
      http.post(
        `${baseUrl}/pedidos/${orderFixture.id}/cobros-efectivo`,
        async ({ request }) => {
          expect(request.headers.get("Idempotency-Key")).toBeTruthy();
          await expect(request.json()).resolves.toEqual({
            monto_recibido: "100.00",
            version_esperada: 1,
          });
          return HttpResponse.json(
            {
              data: {
                pedido: { ...orderFixture, estado: "listo", version: 3 },
                monto_recibido: "100.00",
                cambio: "74.00",
              },
              meta: {},
              error: null,
            },
            { status: 201 },
          );
        },
      ),
      http.post(
        `${baseUrl}/pedidos/${orderFixture.id}/transiciones`,
        async ({ request }) => {
          expect(request.headers.get("Idempotency-Key")).toBeTruthy();
          await expect(request.json()).resolves.toEqual({
            estado_objetivo: "entregado",
            version_esperada: 3,
            qr_token: "qr-opaco",
          });
          return HttpResponse.json(
            {
              data: { ...orderFixture, estado: "entregado", version: 4 },
              meta: {},
              error: null,
            },
            { status: 201 },
          );
        },
      ),
      http.post(`${baseUrl}/latidos`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeNull();
        await expect(request.json()).resolves.toEqual({
          dispositivo: "web-caja-01",
          rol: "cajero",
        });
        return new HttpResponse(null, { status: 204 });
      }),
    );

    await expect(
      api.collectCash("tenant-token", orderFixture.id, "100.00", 1),
    ).resolves.toMatchObject({ cambio: "74.00" });
    await expect(
      api.deliverOrder("tenant-token", orderFixture.id, 3, "qr-opaco"),
    ).resolves.toMatchObject({ estado: "entregado" });
    await expect(
      api.heartbeat("tenant-token", "web-caja-01", "cajero"),
    ).resolves.toBeUndefined();
  });

  it("avanza Cocina con versión esperada e idempotencia", async () => {
    server.use(
      http.post(
        `${baseUrl}/pedidos/${orderFixture.id}/transiciones`,
        async ({ request }) => {
          expect(request.headers.get("Authorization")).toBe(
            "Bearer tenant-token",
          );
          expect(request.headers.get("Idempotency-Key")).toBeTruthy();
          await expect(request.json()).resolves.toEqual({
            estado_objetivo: "preparando",
            version_esperada: 2,
          });
          return HttpResponse.json(
            {
              data: { ...orderFixture, estado: "preparando", version: 3 },
              meta: {},
              error: null,
            },
            { status: 201 },
          );
        },
      ),
    );

    await expect(
      api.transitionOrder("tenant-token", orderFixture.id, "preparando", 2),
    ).resolves.toMatchObject({ estado: "preparando", version: 3 });
  });

  it("administra el catálogo sin enviar el precio digital", async () => {
    const input = {
      categoria_id: 10,
      estacion_preparacion: "caja" as const,
      nombre: "Chocolate frío",
      descripcion: null,
      ingredientes: null,
      alergenos: null,
      tiempo_estimado_min: 5,
      precio_mostrador: "20.00",
      disponible: true,
      grupos_opcion: [],
    };
    const product = {
      id: 101,
      ...input,
      precio_digital: "26.00",
      imagen_url: null,
    };

    server.use(
      http.get(`${baseUrl}/catalogo`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        return HttpResponse.json({
          data: {
            categorias: [{ id: 10, nombre: "Bebidas", orden: 0 }],
            productos: [product],
          },
          meta: {},
          error: null,
        });
      }),
      http.post(`${baseUrl}/catalogo/productos`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        const body = await request.json();
        expect(body).toEqual(input);
        expect(body).not.toHaveProperty("precio_digital");
        return HttpResponse.json(
          { data: product, meta: {}, error: null },
          { status: 201 },
        );
      }),
      http.post(`${baseUrl}/catalogo/categorias`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        await expect(request.json()).resolves.toEqual({
          nombre: "Postres",
          orden: 20,
        });
        return HttpResponse.json(
          {
            data: { id: 30, nombre: "Postres", orden: 20 },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
      http.patch(`${baseUrl}/catalogo/categorias/30`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        await expect(request.json()).resolves.toEqual({ orden: 15 });
        return HttpResponse.json({
          data: { id: 30, nombre: "Postres", orden: 15 },
          meta: {},
          error: null,
        });
      }),
      http.put(`${baseUrl}/catalogo/productos/101`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        const body = await request.json();
        expect(body).toEqual(input);
        expect(body).not.toHaveProperty("precio_digital");
        return HttpResponse.json({ data: product, meta: {}, error: null });
      }),
      http.post(
        `${baseUrl}/catalogo/productos/101/disponibilidad`,
        async ({ request }) => {
          expect(request.headers.get("Idempotency-Key")).toBeTruthy();
          await expect(request.json()).resolves.toEqual({ disponible: false });
          return HttpResponse.json({
            data: { ...product, disponible: false },
            meta: {},
            error: null,
          });
        },
      ),
      http.put(
        `${baseUrl}/catalogo/productos/101/imagen`,
        async ({ request }) => {
          expect(request.headers.get("Idempotency-Key")).toBeTruthy();
          expect(request.headers.get("Content-Type")).toContain(
            "multipart/form-data",
          );
          expect((await request.arrayBuffer()).byteLength).toBeGreaterThan(0);
          return HttpResponse.json({
            data: { ...product, imagen_url: "https://cdn.test/producto.png" },
            meta: {},
            error: null,
          });
        },
      ),
      http.delete(`${baseUrl}/catalogo/productos/101/imagen`, ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        return HttpResponse.json({ data: product, meta: {}, error: null });
      }),
    );

    await expect(api.catalog("tenant-token")).resolves.toMatchObject({
      productos: [{ precio_digital: "26.00" }],
    });
    await expect(
      api.createProduct("tenant-token", input),
    ).resolves.toMatchObject({ id: 101 });
    await expect(
      api.createCategory("tenant-token", { nombre: "Postres", orden: 20 }),
    ).resolves.toMatchObject({ id: 30 });
    await expect(
      api.updateCategory("tenant-token", 30, { orden: 15 }),
    ).resolves.toMatchObject({
      orden: 15,
    });
    await expect(
      api.updateProduct("tenant-token", 101, input),
    ).resolves.toMatchObject({
      id: 101,
    });
    await expect(
      api.changeProductAvailability("tenant-token", 101, false),
    ).resolves.toMatchObject({
      disponible: false,
    });
    const image = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])],
      "producto.png",
      { type: "image/png" },
    );
    await expect(
      api.uploadProductImage("tenant-token", 101, image),
    ).resolves.toMatchObject({
      imagen_url: "https://cdn.test/producto.png",
    });
    await expect(
      api.deleteProductImage("tenant-token", 101),
    ).resolves.toMatchObject({
      imagen_url: null,
    });
  });

  it("convierte errores de dominio en mensajes claros", async () => {
    server.use(
      http.get(`${baseUrl}/plataforma/resumen`, () =>
        HttpResponse.json(
          {
            data: null,
            meta: {},
            error: {
              code: "MFA_REQUIRED",
              message: "Segundo factor requerido.",
            },
          },
          { status: 401 },
        ),
      ),
    );

    const promise = api.platformSummary("platform-token");
    await expect(promise).rejects.toBeInstanceOf(VaiinillaApiError);
    await expect(promise).rejects.toMatchObject({
      code: "MFA_REQUIRED",
      status: 401,
    });
  });

  it("consulta métricas del tenant y de plataforma con el periodo seleccionado", async () => {
    const report = {
      periodo: { desde: "2026-08-01", hasta: "2026-08-12" },
      resumen: {
        ventas_totales: "200.00",
        pedidos: 5,
        ticket_promedio: "40.00",
        productos_vendidos: 6,
        recargas: "50.00",
        comisiones: "10.00",
      },
      ventas_por_dia: [],
      metodos_pago: [],
      pedidos_por_estado: [],
      productos: [],
      calculado_en: "2026-08-12T20:00:00Z",
    };
    server.use(
      http.get(`${baseUrl}/reportes/resumen`, ({ request }) => {
        const url = new URL(request.url);
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        expect(url.searchParams.get("desde")).toBe("2026-08-01");
        expect(url.searchParams.get("hasta")).toBe("2026-08-12");
        return HttpResponse.json({ data: report, meta: {}, error: null });
      }),
      http.get(`${baseUrl}/plataforma/metricas`, ({ request }) => {
        const url = new URL(request.url);
        expect(request.headers.get("Authorization")).toBe(
          "Bearer platform-token",
        );
        expect(url.searchParams.get("desde")).toBe("2026-08-01");
        expect(url.searchParams.get("hasta")).toBe("2026-08-12");
        return HttpResponse.json({
          data: { ...report, operacion: {}, establecimientos: [] },
          meta: {},
          error: null,
        });
      }),
    );

    const period = { desde: "2026-08-01", hasta: "2026-08-12" };
    await expect(
      api.tenantAnalytics("tenant-token", period),
    ).resolves.toMatchObject({
      resumen: { pedidos: 5 },
    });
    await expect(
      api.platformAnalytics("platform-token", period),
    ).resolves.toMatchObject({
      establecimientos: [],
    });
  });

  it("consulta y configura cashback con contexto e idempotencia", async () => {
    const rule = {
      id: "3d196e4d-9082-4b5d-aa7a-65f0e21ac654",
      nombre: "Happy hour",
      porcentaje: "5.00",
      hora_inicio: "16:00:00",
      hora_fin: "19:00:00",
      dias_activos: [1, 2, 3, 4, 5],
      vigencia_inicio: "2026-08-01",
      vigencia_fin: "2026-08-31",
      activa: true,
      creado_en: "2026-08-13T12:00:00Z",
      actualizado_en: "2026-08-13T12:00:00Z",
    };
    server.use(
      http.get(`${baseUrl}/wallets/reglas-cashback`, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        return HttpResponse.json({ data: rule, meta: {}, error: null });
      }),
      http.post(`${baseUrl}/wallets/reglas-cashback`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        await expect(request.json()).resolves.toEqual({
          nombre: "Happy hour",
          porcentaje: "5.00",
          hora_inicio: "16:00",
          hora_fin: "19:00",
          dias_activos: [1, 2, 3, 4, 5],
          vigencia_inicio: "2026-08-01",
          vigencia_fin: "2026-08-31",
          activa: true,
        });
        return HttpResponse.json(
          { data: rule, meta: {}, error: null },
          { status: 201 },
        );
      }),
    );

    await expect(api.cashbackRule("tenant-token")).resolves.toMatchObject({
      porcentaje: "5.00",
    });
    await expect(
      api.configureCashback("tenant-token", {
        nombre: "Happy hour",
        porcentaje: "5.00",
        hora_inicio: "16:00",
        hora_fin: "19:00",
        dias_activos: [1, 2, 3, 4, 5],
        vigencia_inicio: "2026-08-01",
        vigencia_fin: "2026-08-31",
        activa: true,
      }),
    ).resolves.toMatchObject({ activa: true });
  });

  it("administra el onboarding Stripe de plataforma con las tres rutas reales", async () => {
    const establishmentId = "3d196e4d-9082-4b5d-aa7a-65f0e21ac654";
    const onboardingKey = "onboarding-key-001";
    const configurationKey = "configuration-key-001";
    const account = {
      stripe_account_id: "acct_test_demo",
      account_link_url: "https://connect.stripe.test/setup/demo",
      account_link_expires_at: 1780000000,
      estado_onboarding: "pendiente" as const,
      charges_enabled: false,
      payouts_enabled: false,
    };
    const configuration = {
      stripe_enabled: true,
      stripe_account_id: account.stripe_account_id,
      charges_enabled: true,
      payouts_enabled: true,
      estado_onboarding: "habilitada" as const,
    };

    server.use(
      http.post(
        `${baseUrl}/plataforma/establecimientos/${establishmentId}/stripe/onboarding`,
        async ({ request }) => {
          expect(request.headers.get("Authorization")).toBe(
            "Bearer platform-token",
          );
          expect(request.headers.get("Idempotency-Key")).toBe(onboardingKey);
          expect(await request.text()).toBe("");
          return HttpResponse.json(
            { data: account, meta: {}, error: null },
            { status: 201 },
          );
        },
      ),
      http.get(
        `${baseUrl}/plataforma/establecimientos/${establishmentId}/stripe`,
        ({ request }) => {
          expect(request.headers.get("Authorization")).toBe(
            "Bearer platform-token",
          );
          return HttpResponse.json({
            data: configuration,
            meta: {},
            error: null,
          });
        },
      ),
      http.patch(
        `${baseUrl}/plataforma/establecimientos/${establishmentId}/stripe/configuracion`,
        async ({ request }) => {
          expect(request.headers.get("Authorization")).toBe(
            "Bearer platform-token",
          );
          expect(request.headers.get("Idempotency-Key")).toBe(configurationKey);
          await expect(request.json()).resolves.toEqual({
            stripe_enabled: true,
          });
          return HttpResponse.json({
            data: configuration,
            meta: {},
            error: null,
          });
        },
      ),
    );

    await expect(
      api.createPlatformStripeOnboarding(
        "platform-token",
        establishmentId,
        onboardingKey,
      ),
    ).resolves.toMatchObject({ account_link_url: account.account_link_url });
    await expect(
      api.getPlatformStripeConfiguration("platform-token", establishmentId),
    ).resolves.toMatchObject({ stripe_account_id: account.stripe_account_id });
    await expect(
      api.configurePlatformStripe(
        "platform-token",
        establishmentId,
        true,
        configurationKey,
      ),
    ).resolves.toMatchObject({ stripe_enabled: true });
  });
  it("cobra la cuenta del espacio dividida, con la terminal y sin efectivo recibido", async () => {
    let body: unknown;
    server.use(
      http.post(`${baseUrl}/espacios/7/sesion/cobros`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBeTruthy();
        body = await request.json();
        return HttpResponse.json(
          {
            data: {
              pedidos_cobrados: 1,
              total: "120.00",
              metodo_pago: "terminal",
              monto_recibido: null,
              cambio: "0.00",
              restante: "80.00",
            },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
    );

    await expect(
      api.collectSpaceAccount("tenant-token", 7, {
        metodo: "terminal",
        totalEsperado: "120.00",
        pedidoIds: ["p1"],
      }),
    ).resolves.toMatchObject({ restante: "80.00" });
    expect(body).toEqual({
      metodo_pago: "terminal",
      total_esperado: "120.00",
      pedido_ids: ["p1"],
    });
  });

  it("cobra la cuenta completa en efectivo con lo recibido", async () => {
    let body: unknown;
    server.use(
      http.post(`${baseUrl}/espacios/7/sesion/cobros`, async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(
          {
            data: {
              pedidos_cobrados: 2,
              total: "200.00",
              metodo_pago: "efectivo",
              monto_recibido: "500.00",
              cambio: "300.00",
              restante: "0.00",
            },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
    );

    await api.collectSpaceAccount("tenant-token", 7, {
      metodo: "efectivo",
      montoRecibido: "500.00",
      totalEsperado: "200.00",
    });
    expect(body).toEqual({
      metodo_pago: "efectivo",
      monto_recibido: "500.00",
      total_esperado: "200.00",
    });
  });

  it("aparta una renta de mostrador para renovar al fin del turno y la cobra en efectivo", async () => {
    const bodies: unknown[] = [];
    const rental = {
      id: "r1",
      espacio: { id: 3, nombre: "Cancha 1", tipo: "cancha" },
      inicio: "2026-10-01T19:00:00Z",
      fin: "2026-10-01T20:00:00Z",
      duracion_min: 60,
      monto: "300.00",
      estado: "pendiente_pago",
      version: 1,
    };
    server.use(
      http.post(`${baseUrl}/reservas`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(
          { data: rental, meta: {}, error: null },
          { status: 201 },
        );
      }),
      http.post(`${baseUrl}/reservas/r1/pago`, async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(
          {
            data: {
              reserva: rental,
              pedido: {},
              cobro: { monto_recibido: "500.00", cambio: "200.00" },
            },
            meta: {},
            error: null,
          },
          { status: 201 },
        );
      }),
    );

    await api.startCounterRental("tenant-token", {
      espacioId: 3,
      duracionMin: 60,
      inicio: "2026-10-01T19:00:00Z",
    });
    await expect(
      api.payCounterRental("tenant-token", "r1", "500.00"),
    ).resolves.toMatchObject({ cobro: { cambio: "200.00" } });
    expect(bodies).toEqual([
      { espacio_id: 3, duracion_min: 60, inicio: "2026-10-01T19:00:00Z" },
      { metodo_pago: "efectivo", monto_recibido: "500.00" },
    ]);
  });

  it("consulta la cuenta de una sesión cerrada con sus grupos por persona", async () => {
    const sessionId = "3d196e4d-9082-4b5d-aa7a-65f0e21ac654";
    const closed = {
      espacio: { id: 7, nombre: "Mesa 7", tipo: "mesa" },
      sesion: {
        id: sessionId,
        estado: "cerrada",
        inicio: "2026-10-01T18:00:00Z",
        fin_previsto: null,
        version: 5,
      },
      cuenta: {
        pedidos: [],
        grupos: [
          {
            etiqueta: "Persona 1",
            participante_id: null,
            pedidos: [],
            total: 120,
            pagado: 120,
            pendiente: 0,
          },
          {
            etiqueta: "Pedido general",
            participante_id: null,
            pedidos: [],
            total: 30.5,
            pagado: 0,
            pendiente: 30.5,
          },
        ],
        total: 150.5,
        pendiente: 30.5,
        pagado: 120,
        saldada: false,
      },
    };
    server.use(
      http.get(
        `${baseUrl}/espacios/7/sesiones/${sessionId}/cuenta`,
        ({ request }) => {
          expect(request.headers.get("Authorization")).toBe(
            "Bearer tenant-token",
          );
          return HttpResponse.json({ data: closed, meta: {}, error: null });
        },
      ),
    );

    await expect(
      api.getClosedSessionAccount("tenant-token", 7, sessionId),
    ).resolves.toMatchObject({
      cuenta: {
        total: 150.5,
        grupos: [{ etiqueta: "Persona 1" }, { etiqueta: "Pedido general" }],
      },
    });
  });

  it("rechaza un pedido desde Cocina con su versión y el motivo", async () => {
    let body: unknown;
    server.use(
      http.post(
        `${baseUrl}/pedidos/${orderFixture.id}/cancelaciones`,
        async ({ request }) => {
          body = await request.json();
          return HttpResponse.json(
            { data: {}, meta: {}, error: null },
            { status: 201 },
          );
        },
      ),
    );

    await api.rejectOrder("tenant-token", orderFixture.id, 2, "Se terminó");
    expect(body).toEqual({ version_esperada: 2, motivo: "Se terminó" });
  });

  it("crea un pedido de staff con la llave que pone quien llama", async () => {
    const key = "7d0c3a52-6a4e-4d1e-9b47-1f0c2a9e8b10"; // gitleaks:allow (UUID inventada de prueba)
    const input: StaffOrderInput = {
      metodo_pago: "efectivo",
      destino: "en_espacio",
      espacio_id: 5,
      pago_diferido: true,
      items: [{ producto_id: 101, cantidad: 2, opcion_ids: [201] }],
    };
    server.use(
      http.post(`${baseUrl}/pedidos`, async ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer tenant-token",
        );
        expect(request.headers.get("Idempotency-Key")).toBe(key);
        await expect(request.json()).resolves.toEqual(input);
        return HttpResponse.json(
          { data: orderFixture, meta: {}, error: null },
          { status: 201 },
        );
      }),
    );

    await expect(
      api.createStaffOrder("tenant-token", input, key),
    ).resolves.toMatchObject({
      folio: 42,
    });
  });

  it("consulta cortes del día y reporte contable con parámetros", async () => {
    server.use(
      http.get(`${baseUrl}/sesiones-caja/cortes`, ({ request }) => {
        expect(new URL(request.url).searchParams.get("fecha")).toBe(
          "2026-11-04",
        );
        return HttpResponse.json({
          data: { resumen: { ventas: 100 } },
          meta: {},
          error: null,
        });
      }),
      http.get(`${baseUrl}/reportes/contable`, ({ request }) => {
        const url = new URL(request.url);
        expect(url.searchParams.get("desde")).toBe("2026-11-01");
        expect(url.searchParams.get("hasta")).toBe("2026-11-04");
        return HttpResponse.json({
          data: { resumen: { ventas: 100 } },
          meta: {},
          error: null,
        });
      }),
      http.get(`${baseUrl}/sesiones-caja/session-id/corte`, () =>
        HttpResponse.json({
          data: { resumen: { ventas: 75 } },
          meta: {},
          error: null,
        }),
      ),
    );
    await expect(
      api.cashDayCut("tenant-token", "2026-11-04"),
    ).resolves.toMatchObject({ resumen: { ventas: 100 } });
    await expect(
      api.cashSessionCut("tenant-token", "session-id"),
    ).resolves.toMatchObject({ resumen: { ventas: 75 } });
    await expect(
      api.accountingReport("tenant-token", "2026-11-01", "2026-11-04"),
    ).resolves.toMatchObject({ resumen: { ventas: 100 } });
  });

  it("envía la conversación al asistente de configuración como trabajo y espera su respuesta", async () => {
    const messages = [{ rol: "dueno" as const, texto: "Tengo una cafetería" }];
    server.use(
      http.post(
        `${baseUrl}/establecimiento/asistente/trabajos`,
        async ({ request }) => {
          await expect(request.json()).resolves.toEqual({ mensajes: messages });
          return HttpResponse.json(
            {
              data: { trabajo_id: "j1", estado: "pensando" },
              meta: {},
              error: null,
            },
            { status: 202 },
          );
        },
      ),
      http.get(`${baseUrl}/establecimiento/asistente/trabajos/j1`, () =>
        HttpResponse.json({
          data: {
            trabajo_id: "j1",
            estado: "listo",
            respuesta: {
              mensaje: "¿Qué horario manejas?",
              opciones: ["Mañana", "Tarde"],
            },
          },
          meta: {},
          error: null,
        }),
      ),
    );
    await expect(
      api.askStoreAssistant("tenant-token", messages),
    ).resolves.toMatchObject({ mensaje: "¿Qué horario manejas?" });
  });

  it("manda los Excel del asistente en archivos", async () => {
    const messages = [
      { rol: "dueno" as const, texto: "Mi inventario [excel1]" },
    ];
    const files = [
      { id: "excel1", nombre: "Inventario.xlsx", contenido: "UEsDBA==" },
    ];
    server.use(
      http.post(
        `${baseUrl}/establecimiento/asistente/trabajos`,
        async ({ request }) => {
          await expect(request.json()).resolves.toEqual({
            mensajes: messages,
            archivos: files,
          });
          return HttpResponse.json(
            {
              data: { trabajo_id: "j2", estado: "pensando" },
              meta: {},
              error: null,
            },
            { status: 202 },
          );
        },
      ),
      http.get(`${baseUrl}/establecimiento/asistente/trabajos/j2`, () =>
        HttpResponse.json({
          data: {
            trabajo_id: "j2",
            estado: "listo",
            respuesta: {
              mensaje: "Leí tu Excel",
              opciones: [],
              propuesta: null,
              sigue: false,
              quedan_mensajes: 58,
            },
          },
          meta: {},
          error: null,
        }),
      ),
    );
    await expect(
      api.askStoreAssistant("tenant-token", messages, files),
    ).resolves.toMatchObject({ quedan_mensajes: 58 });
  });

  it("registra el movimiento del asistente con su id como Idempotency-Key", async () => {
    const id = "7d9f3c1a-0b2e-4c5d-8e6f-1a2b3c4d5e6f";
    server.use(
      http.post(`${baseUrl}/inventario/movimientos`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBe(id);
        await expect(request.json()).resolves.toEqual({
          id,
          insumo_id: 7,
          tipo: "entrada",
          cantidad: 5,
        });
        return HttpResponse.json(
          { data: { id }, meta: {}, error: null },
          { status: 201 },
        );
      }),
    );
    await expect(
      api.registerInventoryMovement("tenant-token", {
        id,
        insumo_id: 7,
        tipo: "entrada",
        cantidad: 5,
      }),
    ).resolves.toBeUndefined();
  });

  it("deja una reserva del asistente por cobrar en Caja con llaves estables", async () => {
    server.use(
      http.post(`${baseUrl}/reservas`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBe("llave-reserva");
        await expect(request.json()).resolves.toEqual({
          espacio_id: 3,
          inicio: "2026-11-10T00:00:00.000Z",
          duracion_min: 60,
        });
        return HttpResponse.json(
          { data: { id: "r1" }, meta: {}, error: null },
          { status: 201 },
        );
      }),
      http.post(`${baseUrl}/reservas/r1/pago`, async ({ request }) => {
        expect(request.headers.get("Idempotency-Key")).toBe("llave-pago");
        await expect(request.json()).resolves.toEqual({
          metodo_pago: "efectivo",
        });
        return HttpResponse.json({ data: {}, meta: {}, error: null });
      }),
    );
    const booking = await api.createStaffBooking(
      "tenant-token",
      { espacio_id: 3, inicio: "2026-11-10T00:00:00.000Z", duracion_min: 60 },
      "llave-reserva",
    );
    await api.markBookingCashLater("tenant-token", booking.id, "llave-pago");
  });

  it("trae los insumos con los permisos de la migración 205 desde GET /inventario/insumos", async () => {
    server.use(
      http.get(`${baseUrl}/inventario/insumos`, () =>
        HttpResponse.json({
          data: {
            insumos: [{ id: 7, nombre: "Harina", unidad: "kg", existencia: 3 }],
            permisos: { puede_editar: false, cocina_edita: false },
          },
          meta: {},
          error: null,
        }),
      ),
    );
    await expect(api.inventoryOverview("tenant-token")).resolves.toEqual({
      insumos: [{ id: 7, nombre: "Harina", unidad: "kg", existencia: 3 }],
      permisos: { puede_editar: false, cocina_edita: false },
    });
  });

  it("cambia el permiso de Cocina sobre el inventario con PATCH /inventario/permisos", async () => {
    server.use(
      http.patch(`${baseUrl}/inventario/permisos`, async ({ request }) => {
        await expect(request.json()).resolves.toEqual({ cocina_edita: true });
        return HttpResponse.json({
          data: { cocina_edita: true },
          meta: {},
          error: null,
        });
      }),
    );
    await expect(
      api.setInventoryKitchenPermission("tenant-token", true),
    ).resolves.toEqual({ cocina_edita: true });
  });

  it("consulta, aprueba y revoca la tarjeta de un negocio con motivo e Idempotency-Key", async () => {
    const id = "3d196e4d-9082-4b5d-aa7a-65f0e21ac654";
    const base = `${baseUrl}/plataforma/establecimientos/${id}/stripe/aprobacion`;
    const aprobacion = {
      estado: "aprobada",
      vigente: true,
      origen: "plataforma",
      aprobada_en: "2026-11-18T10:00:00Z",
      revocada_en: null,
    };
    const posts: { path: string; key: string | null; body: unknown }[] = [];
    server.use(
      http.get(base, ({ request }) => {
        expect(request.headers.get("Authorization")).toBe(
          "Bearer platform-token",
        );
        return HttpResponse.json({
          data: {
            establecimiento_id: id,
            tipo: "cafeteria",
            aprobable: true,
            aprobacion,
            stripe: null,
            historial: [],
          },
          meta: {},
          error: null,
        });
      }),
      http.post(base, async ({ request }) => {
        posts.push({
          path: "aprobar",
          key: request.headers.get("Idempotency-Key"),
          body: await request.json(),
        });
        return HttpResponse.json({
          data: {
            establecimiento_id: id,
            cambio: true,
            aprobacion,
            stripe: null,
          },
          meta: {},
          error: null,
        });
      }),
      http.post(`${base}/revocar`, async ({ request }) => {
        posts.push({
          path: "revocar",
          key: request.headers.get("Idempotency-Key"),
          body: await request.json(),
        });
        return HttpResponse.json(
          {
            data: null,
            meta: {},
            error: { code: "STRIPE_PLATFORM_APPROVAL_REQUIRED", message: "x" },
          },
          { status: 409 },
        );
      }),
    );

    await expect(
      api.platformCardApproval("platform-token", id),
    ).resolves.toMatchObject({
      aprobable: true,
      aprobacion: { vigente: true },
    });
    await expect(
      api.decidePlatformCardApproval(
        "platform-token",
        id,
        "aprobar",
        "Alta",
        "key-1",
      ),
    ).resolves.toMatchObject({ cambio: true });
    const revocar = api.decidePlatformCardApproval(
      "platform-token",
      id,
      "revocar",
      "Baja",
      "key-2",
    );
    await expect(revocar).rejects.toBeInstanceOf(VaiinillaApiError);
    await expect(revocar).rejects.toMatchObject({
      status: 409,
      code: "STRIPE_PLATFORM_APPROVAL_REQUIRED",
    });
    expect(posts).toEqual([
      { path: "aprobar", key: "key-1", body: { motivo: "Alta" } },
      { path: "revocar", key: "key-2", body: { motivo: "Baja" } },
    ]);
  });
});
