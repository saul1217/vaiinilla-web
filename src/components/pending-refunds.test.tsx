import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PendingRefund } from '../types/api';
import { VaiinillaApiError } from '../lib/api-error';
import { PendingRefunds } from './pending-refunds';

const apiMock = vi.hoisted(() => ({ pendingRefundsPage: vi.fn(), confirmRefund: vi.fn(), operationalStatus: vi.fn() }));
vi.mock('../lib/api', () => ({ api: apiMock }));

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const refund = (over: Partial<PendingRefund> = {}): PendingRefund => ({
  id: 'r1',
  origen: 'sobrante_cuenta',
  espacio_id: 7,
  pedido_id: null,
  metodo_original: 'efectivo',
  monto: '50.00',
  estado: 'pendiente',
  creado_en: '2026-10-02T20:00:00Z',
  metodo_devolucion: null,
  nota: null,
  devuelta_en: null,
  ...over,
});

const page = (data: PendingRefund[], totalItems: number | null = null) => ({ data, totalItems });

describe('devoluciones pendientes', () => {
  beforeEach(() => {
    apiMock.pendingRefundsPage.mockReset();
    apiMock.confirmRefund.mockReset();
    apiMock.operationalStatus.mockReset();
    apiMock.operationalStatus.mockResolvedValue({ sesion_caja_abierta: true });
  });

  it('el sobrante de una cuenta se ve como tarea de Caja con monto y método, y se confirma', async () => {
    apiMock.pendingRefundsPage.mockResolvedValueOnce(page([refund()])).mockResolvedValue(page([]));
    apiMock.confirmRefund.mockResolvedValue(refund({ estado: 'devuelta', metodo_devolucion: 'efectivo' }));
    const user = userEvent.setup();
    render(<PendingRefunds token="t" spaceId={7} canConfirm />, { wrapper });

    expect(await screen.findByText('Devolver $50.00 MXN')).toBeInTheDocument();
    expect(screen.getByText(/se abonó de más a la cuenta · se pagó con efectivo/i)).toBeInTheDocument();
    expect(apiMock.pendingRefundsPage).toHaveBeenCalledWith('t', { spaceId: 7, limit: 200 });

    await user.click(screen.getByRole('button', { name: 'Devuelto en efectivo' }));
    await waitFor(() => expect(apiMock.confirmRefund).toHaveBeenCalledWith('t', 'r1', 'efectivo'));
    expect(await screen.findByText('Devolución de $50.00 MXN confirmada.')).toBeInTheDocument();
  });

  it('lo pagado con terminal sugiere devolver en terminal; el mesero solo lo ve', async () => {
    apiMock.pendingRefundsPage.mockResolvedValue(page([refund({ origen: 'rechazo_articulo', metodo_original: 'efectivo+terminal', monto: '35.00' })]));
    render(<PendingRefunds token="t" canConfirm={false} />, { wrapper });

    expect(await screen.findByText('Devolver $35.00 MXN')).toBeInTheDocument();
    expect(screen.getByText(/se quitó un artículo ya pagado · se pagó con efectivo y terminal/i)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('con la caja cerrada no ofrece efectivo y avisa por qué', async () => {
    apiMock.operationalStatus.mockResolvedValue({ sesion_caja_abierta: false });
    apiMock.pendingRefundsPage.mockResolvedValue(page([refund({ origen: 'cancelacion', metodo_original: 'efectivo' })]));
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    expect(await screen.findByText(/La caja está cerrada/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /efectivo/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Otro' })).toBeInTheDocument();
  });

  it('lo cobrado en la puerta se puede devolver en efectivo aunque la caja esté cerrada', async () => {
    apiMock.operationalStatus.mockResolvedValue({ sesion_caja_abierta: false });
    apiMock.pendingRefundsPage.mockResolvedValue(page([refund({ origen: 'cancelacion', metodo_original: 'entrega_efectivo' })]));
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    expect(await screen.findByRole('button', { name: 'Devuelto en efectivo' })).toBeInTheDocument();
    expect(screen.queryByText(/La caja está cerrada/)).not.toBeInTheDocument();
  });

  it('con «Otro» pide escribir cómo se devolvió y lo manda como nota', async () => {
    apiMock.pendingRefundsPage.mockResolvedValueOnce(page([refund({ origen: 'reserva_cancelada', metodo_original: 'stripe' })])).mockResolvedValue(page([]));
    apiMock.confirmRefund.mockResolvedValue(refund({ estado: 'devuelta', metodo_devolucion: 'otro' }));
    const user = userEvent.setup();
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    expect(await screen.findByText(/se canceló una reserva ya pagada · se pagó con stripe/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Devuelto en terminal' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Otro' }));
    const confirmButton = screen.getByRole('button', { name: 'Confirmar devolución' });
    expect(confirmButton).toBeDisabled();
    await user.type(screen.getByLabelText('¿Cómo se devolvió?'), 'Transferencia');
    await user.click(confirmButton);

    await waitFor(() => expect(apiMock.confirmRefund).toHaveBeenCalledWith('t', 'r1', 'otro', 'Transferencia'));
  });

  it('si el total es mayor a lo mostrado avisa cuántas hay y «Ver más» trae el resto', async () => {
    const first = [refund({ id: 'r1' }), refund({ id: 'r2', monto: '20.00' })];
    apiMock.pendingRefundsPage
      .mockResolvedValueOnce(page(first, 3))
      .mockResolvedValue(page([refund({ id: 'r3', monto: '30.00' })], 3));
    const user = userEvent.setup();
    render(<PendingRefunds token="t" spaceId={7} canConfirm />, { wrapper });

    expect(await screen.findByText(/Hay más devoluciones pendientes \(3 en total\)/)).toBeInTheDocument();
    expect(screen.queryByText('Devolver $30.00 MXN')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver más' }));

    expect(await screen.findByText('Devolver $30.00 MXN')).toBeInTheDocument();
    expect(apiMock.pendingRefundsPage).toHaveBeenCalledWith('t', { spaceId: 7, limit: 200, offset: 2 });
    await waitFor(() => expect(screen.queryByText(/Hay más devoluciones pendientes/)).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
    // Una de las cargadas con «Ver más» también se puede confirmar.
    apiMock.confirmRefund.mockResolvedValue(refund({ id: 'r3', estado: 'devuelta' }));
    const buttons = screen.getAllByRole('button', { name: 'Devuelto en efectivo' });
    await user.click(buttons[2]!);
    await waitFor(() => expect(apiMock.confirmRefund).toHaveBeenCalledWith('t', 'r3', 'efectivo'));
  });

  it('con 200 filas exactas y sin total avisa que puede haber más y ofrece «Ver más»', async () => {
    const full = Array.from({ length: 200 }, (_, index) => refund({ id: `r${index}` }));
    apiMock.pendingRefundsPage.mockResolvedValue(page(full));
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    expect(await screen.findByText(/Puede haber más devoluciones pendientes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ver más' })).toBeInTheDocument();
  });

  it('si el back todavía no pagina y regresa lo mismo, sigue avisando sin duplicar filas', async () => {
    const full = Array.from({ length: 200 }, (_, index) => refund({ id: `r${index}` }));
    apiMock.pendingRefundsPage.mockResolvedValue(page(full));
    const user = userEvent.setup();
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    await user.click(await screen.findByRole('button', { name: 'Ver más' }));
    expect(await screen.findByText(/Todavía no se pueden cargar más/)).toBeInTheDocument();
    expect(screen.getAllByText('Devolver $50.00 MXN')).toHaveLength(200);
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();
  }, 30_000);

  it('una lista normal no muestra aviso ni «Ver más», y vacía no pinta la sección', async () => {
    apiMock.pendingRefundsPage.mockResolvedValueOnce(page([refund()], 1)).mockResolvedValue(page([], 0));
    render(<PendingRefunds token="t" canConfirm />, { wrapper });

    expect(await screen.findByText('Devolver $50.00 MXN')).toBeInTheDocument();
    expect(screen.queryByText(/más devoluciones/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ver más' })).not.toBeInTheDocument();

    apiMock.pendingRefundsPage.mockResolvedValue(page([], 0));
    const empty = render(<PendingRefunds token="t2" canConfirm />, { wrapper });
    await waitFor(() => expect(apiMock.pendingRefundsPage).toHaveBeenCalledWith('t2', { spaceId: undefined, limit: 200 }));
    expect(empty.container.querySelector('section')).toBeNull();
  });

  const loadedFromMore = async (status: number, code: string) => {
    const first = [refund({ id: 'r1' }), refund({ id: 'r2', monto: '20.00' })];
    apiMock.pendingRefundsPage.mockImplementation((_token: string, options: { offset?: number }) => Promise.resolve(
      options.offset ? page([refund({ id: 'r3', monto: '30.00' })], 3) : page(first, 3),
    ));
    apiMock.confirmRefund.mockRejectedValue(new VaiinillaApiError(status, { code, message: 'No se pudo.' }));
    const user = userEvent.setup();
    const view = render(<PendingRefunds token="t" canConfirm />, { wrapper });
    await user.click(await screen.findByRole('button', { name: 'Ver más' }));
    expect(await screen.findByText('Devolver $30.00 MXN')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: 'Devuelto en efectivo' })[2]!);
    await waitFor(() => expect(apiMock.confirmRefund).toHaveBeenCalledWith('t', 'r3', 'efectivo'));
    return view;
  };

  it('si una fila de «Ver más» ya la confirmaron (REFUND_ALREADY_DONE) deja de mostrarse', async () => {
    await loadedFromMore(409, 'REFUND_ALREADY_DONE');
    await waitFor(() => expect(screen.queryByText('Devolver $30.00 MXN')).not.toBeInTheDocument());
  }, 30_000);

  it('si falla por otra causa (VALIDATION_ERROR, 500) la fila de «Ver más» se queda', async () => {
    await loadedFromMore(422, 'VALIDATION_ERROR');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Devuelto en efectivo' })[2]).toBeEnabled());
    await waitFor(() => expect(apiMock.pendingRefundsPage.mock.calls.length).toBeGreaterThan(2));
    expect(screen.getByText('Devolver $30.00 MXN')).toBeInTheDocument();
  }, 30_000);

  it('al renovarse el token no se pierde lo cargado con «Ver más»', async () => {
    const first = [refund({ id: 'r1' })];
    apiMock.pendingRefundsPage
      .mockResolvedValueOnce(page(first, 2))
      .mockResolvedValue(page([refund({ id: 'r2', monto: '20.00' })], 2));
    const user = userEvent.setup();
    const { rerender } = render(<PendingRefunds token="t" canConfirm />, { wrapper });
    await user.click(await screen.findByRole('button', { name: 'Ver más' }));
    expect(await screen.findByText('Devolver $20.00 MXN')).toBeInTheDocument();
    rerender(<PendingRefunds token="t-nuevo" canConfirm />);
    expect(screen.getByText('Devolver $20.00 MXN')).toBeInTheDocument();
  }, 30_000);
});
