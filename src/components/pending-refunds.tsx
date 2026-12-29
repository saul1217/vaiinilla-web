// Devoluciones pendientes: dinero que el negocio debe regresar a mano (lo abonado de
// más a una cuenta, o algo quitado que ya se había pagado con terminal, saldo o mezcla).
// Caja confirma cuándo y cómo lo devolvió; en efectivo sale del cajón.
// Contrato: vaiinilla_back docs/devoluciones.md.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandCoins } from 'lucide-react';
import { useState } from 'react';
import { Button, Feedback, Field } from './ui';
import { api } from '../lib/api';
import { errorMessage, VaiinillaApiError } from '../lib/api-error';
import { formatMoney } from '../lib/money';
import { refundCashBlocked, suggestedRefundMethod } from '../lib/refunds';
import type { PendingRefund, RefundMethod } from '../types/api';

const ORIGIN_LABEL: Record<PendingRefund['origen'], string> = {
  sobrante_cuenta: 'Se abonó de más a la cuenta',
  rechazo_articulo: 'Se quitó un artículo ya pagado',
  cancelacion: 'Se canceló un pedido ya pagado',
  reserva_cancelada: 'Se canceló una reserva ya pagada',
};

/** Filas que regresa el back por consulta; con exactamente esta cantidad y sin total, puede haber más. */
const REFUNDS_PAGE_SIZE = 200;

function methodLabel(method: string): string {
  return method.replace('+', ' y ');
}

/** Al cambiar de espacio se empieza de cero (se descartan las filas de «Ver más»). La llave no lleva el token: se renueva solo y no debe borrar la lista. */
export function PendingRefunds(props: { token: string; spaceId?: number; canConfirm: boolean }) {
  return <PendingRefundsList key={props.spaceId ?? 'all'} {...props} />;
}

function PendingRefundsList({
  token,
  spaceId,
  canConfirm,
}: {
  token: string;
  /** Solo las de este espacio; sin él, todas las del negocio. */
  spaceId?: number;
  /** Solo Caja confirma; los demás solo las ven. */
  canConfirm: boolean;
}) {
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  // La devolución con «Otro» pide escribir cómo se devolvió.
  const [other, setOther] = useState<{ id: string; note: string } | null>(null);
  const refunds = useQuery({
    queryKey: ['pending-refunds', spaceId ?? 'all'],
    enabled: Boolean(token),
    queryFn: () => api.pendingRefundsPage(token, { spaceId, limit: REFUNDS_PAGE_SIZE }),
    // Con la pestaña oculta no consulta (el valor por omisión de TanStack Query).
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
  });
  // Las que se cargaron con «Ver más»; la primera página se refresca sola cada 10 s.
  const [more, setMore] = useState<{ rows: PendingRefund[]; hasMore: boolean | null; stuck: boolean; loading: boolean; failed: boolean }>({
    rows: [],
    hasMore: null,
    stuck: false,
    loading: false,
    failed: false,
  });
  const firstRows = refunds.data?.data ?? [];
  const firstIds = new Set(firstRows.map((row) => row.id));
  const list = [...firstRows, ...more.rows.filter((row) => !firstIds.has(row.id))];
  const totalItems = refunds.data?.totalItems ?? null;
  // Con total, manda el total; sin total, una página llena o la última carga llena indica que hay más.
  const hasHidden =
    more.stuck ||
    (totalItems !== null
      ? totalItems > list.length
      : more.rows.length > 0 && more.hasMore !== null
        ? more.hasMore
        : firstRows.length >= REFUNDS_PAGE_SIZE);
  const loadMore = async () => {
    setMore((current) => ({ ...current, loading: true, failed: false }));
    try {
      const page = await api.pendingRefundsPage(token, { spaceId, limit: REFUNDS_PAGE_SIZE, offset: list.length });
      const known = new Set(list.map((row) => row.id));
      const fresh = page.data.filter((row) => !known.has(row.id));
      setMore((current) => ({
        rows: [...current.rows, ...fresh],
        hasMore: fresh.length > 0 && page.data.length >= REFUNDS_PAGE_SIZE,
        // El back no entregó nada nuevo aunque faltan: todavía no pagina.
        stuck: fresh.length === 0 && page.totalItems === null,
        loading: false,
        failed: false,
      }));
    } catch {
      setMore((current) => ({ ...current, loading: false, failed: true }));
    }
  };
  const status = useQuery({
    queryKey: ['operational-status', 'refunds'],
    enabled: Boolean(token) && canConfirm && list.length > 0,
    queryFn: () => api.operationalStatus(token),
    staleTime: 15_000,
  });
  const cashOpen = status.data?.sesion_caja_abierta;
  const confirm = useMutation({
    mutationFn: ({ refund, method, note }: { refund: PendingRefund; method: RefundMethod; note?: string }) =>
      note ? api.confirmRefund(token, refund.id, method, note) : api.confirmRefund(token, refund.id, method),
    onSuccess: async (done) => {
      setOther(null);
      setMore((current) => ({ ...current, rows: current.rows.filter((row) => row.id !== done.id), hasMore: null, stuck: false }));
      setNotice({ tone: 'success', text: `Devolución de ${formatMoney(done.monto)} confirmada.` });
      await queryClient.invalidateQueries({ queryKey: ['pending-refunds'] });
    },
    onError: async (error, { refund }) => {
      // Solo si ya no existe o ya la confirmó otra persona (REFUND_ALREADY_DONE o REFUND_NOT_FOUND) deja de mostrarse entre las de «Ver más».
      if (error instanceof VaiinillaApiError && (error.code === 'REFUND_ALREADY_DONE' || error.code === 'REFUND_NOT_FOUND')) {
        setMore((current) => ({ ...current, rows: current.rows.filter((row) => row.id !== refund.id), hasMore: null, stuck: false }));
      }
      setNotice({ tone: 'error', text: errorMessage(error) });
      await queryClient.invalidateQueries({ queryKey: ['pending-refunds'] });
    },
  });

  if (list.length === 0 && !notice) return null;

  return (
    <section className="pending-refunds" aria-label="Devoluciones pendientes">
      {notice && <Feedback tone={notice.tone}>{notice.text}</Feedback>}
      {hasHidden && (
        <Feedback tone="info">
          {totalItems !== null
            ? `Hay más devoluciones pendientes (${totalItems} en total). Se muestran ${list.length}.`
            : `Puede haber más devoluciones pendientes además de estas ${list.length}.`}
          {more.stuck && ' Todavía no se pueden cargar más: confirma estas y se actualiza la lista.'}
          {more.failed && ' No se pudieron cargar; intenta de nuevo.'}
        </Feedback>
      )}
      {list.map((refund) => {
        const original = refund.metodo_original;
        const suggested = suggestedRefundMethod(original);
        const cashBlocked = refundCashBlocked(cashOpen, original);
        const busy = confirm.isPending && confirm.variables?.refund.id === refund.id;
        const writing = other?.id === refund.id ? other : null;
        return (
          <article key={refund.id} className="pending-refund" role="alert">
            <HandCoins aria-hidden="true" />
            <div>
              <strong>Devolver {formatMoney(refund.monto)}</strong>
              <p>
                {ORIGIN_LABEL[refund.origen] ?? 'Dinero por devolver'} · se pagó con {methodLabel(original)}
              </p>
            </div>
            {canConfirm && (
              <div className="pending-refund__actions">
                {!(suggested === 'efectivo' && cashBlocked) && (
                  <Button
                    variant="dark"
                    loading={busy && confirm.variables?.method === suggested}
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate({ refund, method: suggested })}
                  >
                    Devuelto en {suggested}
                  </Button>
                )}
                {suggested !== 'efectivo' && !cashBlocked && (
                  <Button
                    variant="secondary"
                    loading={busy && confirm.variables?.method === 'efectivo'}
                    disabled={confirm.isPending}
                    onClick={() => confirm.mutate({ refund, method: 'efectivo' })}
                  >
                    En efectivo
                  </Button>
                )}
                <Button
                  variant="ghost"
                  disabled={confirm.isPending}
                  aria-expanded={Boolean(writing)}
                  onClick={() => setOther(writing ? null : { id: refund.id, note: '' })}
                >
                  Otro
                </Button>
                {cashBlocked && <p className="pending-refund__hint">La caja está cerrada: ábrela para devolver efectivo.</p>}
                {writing && (
                  <form
                    className="pending-refund__other"
                    onSubmit={(event) => {
                      event.preventDefault();
                      if (writing.note.trim()) confirm.mutate({ refund, method: 'otro', note: writing.note.trim() });
                    }}
                  >
                    <Field
                      name={`refund-note-${refund.id}`}
                      label="¿Cómo se devolvió?"
                      placeholder="Por ejemplo: transferencia a su cuenta"
                      maxLength={200}
                      value={writing.note}
                      onChange={(event) => setOther({ id: refund.id, note: event.target.value })}
                    />
                    <Button type="submit" variant="dark" loading={busy && confirm.variables?.method === 'otro'} disabled={!writing.note.trim() || confirm.isPending}>
                      Confirmar devolución
                    </Button>
                  </form>
                )}
              </div>
            )}
          </article>
        );
      })}
      {hasHidden && !more.stuck && (
        <Button variant="secondary" loading={more.loading} disabled={more.loading} onClick={loadMore}>
          Ver más
        </Button>
      )}
    </section>
  );
}
