import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KioskoPage } from './kiosko-page';

// Sin WebGL en jsdom: se prueba el flujo de la pantalla sin el modelo 3D.
vi.mock('../components/kiosko/vaini-escena', () => ({
  VainiEscena: ({ secuencia }: { secuencia: { acciones: string[] } }) => <div data-testid="vaini">{secuencia.acciones.join(',')}</div>,
}));

beforeEach(() => {
  vi.useFakeTimers();
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => vi.useRealTimers());

const avanzar = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const tocar = (nombre: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nombre }));

describe('KioskoPage', () => {
  it('recarga en efectivo de principio a fin', async () => {
    render(<KioskoPage />);
    expect(screen.getByTestId('vaini')).toHaveTextContent('reposo_sentado');

    tocar('Iniciar recarga');
    expect(screen.getByTestId('vaini')).toHaveTextContent('ponerse_traje');
    await avanzar(1700);
    expect(screen.getByRole('heading', { name: 'Escanea el código de tu celular' })).toBeInTheDocument();
    // Los billetes no entran hasta saber a quién va la recarga.
    expect(screen.getByRole('button', { name: '$100' })).toBeDisabled();

    tocar('QR de Ana');
    await avanzar(400);
    expect(screen.getByText('Hola, Ana G.')).toBeInTheDocument();
    tocar('$100');
    tocar('$50');
    tocar('$5');
    expect(screen.getByLabelText('Total recibido')).toHaveTextContent('$155.00');
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();

    tocar('Listo');
    expect(screen.getByRole('heading', { name: '¿Confirmas tu recarga de $155.00?' })).toBeInTheDocument();
    tocar('Confirmar');
    expect(screen.getByTestId('vaini')).toHaveTextContent('codear');
    await avanzar(2300);
    expect(screen.getByRole('heading', { name: '¡Tu saldo ha sido actualizado!' })).toBeInTheDocument();
    expect(screen.getByText('$235.00')).toBeInTheDocument();

    await avanzar(4600);
    expect(screen.getByRole('heading', { name: '¡El que sigue!' })).toBeInTheDocument();
    // Nadie llega: Vaini se quita el traje y vuelve a sus escenas.
    await avanzar(20_100);
    await avanzar(1700);
    expect(screen.getByRole('button', { name: 'Iniciar recarga' })).toBeInTheDocument();
    expect(screen.getByTestId('vaini')).toHaveTextContent('reposo_');
  });

  it('lee el QR del lector USB que escribe como teclado', async () => {
    render(<KioskoPage />);
    tocar('Iniciar recarga');
    await avanzar(1700);
    for (const letra of 'https://vaiinilla.app/u/3e9a7d10-5b2c-4f6e-8a1d-9c0b7e4f2a02') {
      fireEvent.keyDown(window, { key: letra });
    }
    fireEvent.keyDown(window, { key: 'Enter' });
    await avanzar(400);
    expect(screen.getByText('Hola, Luis M.')).toBeInTheDocument();
  });

  it('con un QR que no es de vaiinilla avisa y se queda esperando', async () => {
    render(<KioskoPage />);
    tocar('Iniciar recarga');
    await avanzar(1700);
    tocar('QR que no sirve');
    await avanzar(400);
    expect(screen.getByText(/no es de vaiinilla/)).toBeInTheDocument();
  });

  it('si falla el abono, el dinero queda y reintenta solo', async () => {
    render(<KioskoPage />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hacer que falle el abono' }));
    tocar('Iniciar recarga');
    await avanzar(1700);
    tocar('QR de Ana');
    await avanzar(400);
    tocar('$20');
    tocar('Listo');
    tocar('Confirmar');
    await avanzar(2300);
    expect(screen.getByRole('heading', { name: 'No pude abonar tu saldo' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancelar' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Hacer que falle el abono' }));
    await avanzar(15_100);
    await avanzar(2300);
    expect(screen.getByRole('heading', { name: '¡Tu saldo ha sido actualizado!' })).toBeInTheDocument();
  });
});
