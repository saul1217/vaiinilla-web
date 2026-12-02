import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Logo } from "./brand-mark";
import { Button } from "./ui";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import type { LegalVersions } from "../types/api";

/**
 * A quien ya tenía cuenta se le pide aceptar la versión vigente de los términos cuando cambia.
 * Cubre el panel: sin aceptar no se entra a los negocios ni a Plataforma (puede cerrar sesión).
 */
export function ReconsentGate({ children }: { children: React.ReactNode }) {
  const { reconsent, acceptReconsent, signOut } = useAuth();
  const [legal, setLegal] = useState<LegalVersions | null>(null);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reconsent) return;
    void api
      .getLegalVersions()
      .then(setLegal)
      .catch(() => setLegal(null));
  }, [reconsent]);

  if (!reconsent) return <>{children}</>;

  async function accept(event: FormEvent) {
    event.preventDefault();
    if (!terms || !privacy || busy) return;
    setBusy(true);
    setError(null);
    try {
      await acceptReconsent();
    } catch {
      setError("No pudimos guardar tu aceptación. Inténtalo de nuevo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center px-5 py-10">
      <form
        onSubmit={(event) => void accept(event)}
        className="w-full max-w-xl rounded-3xl bg-white p-8 shadow-xl"
      >
        <Logo />
        <h1 className="mt-6 text-2xl font-black text-ink">
          Términos y privacidad
        </h1>
        <p className="mt-2 text-sm text-muted">
          Actualizamos los términos y el aviso de privacidad. Acepta las
          versiones nuevas para seguir usando Vaiinilla.
        </p>
        <div className="mt-6 space-y-4">
          <label className="flex items-start gap-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={terms}
              onChange={(event) => setTerms(event.target.checked)}
            />
            <span>
              Acepto los términos y condiciones
              {legal ? (
                <Link
                  to={`/legal/terminos/${legal.terminos_version}`}
                  className="ml-2 underline"
                >
                  Leer {legal.terminos_version}
                </Link>
              ) : null}
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm text-ink">
            <input
              type="checkbox"
              checked={privacy}
              onChange={(event) => setPrivacy(event.target.checked)}
            />
            <span>
              Acepto el aviso de privacidad
              {legal ? (
                <Link
                  to={`/legal/privacidad/${legal.privacidad_version}`}
                  className="ml-2 underline"
                >
                  Leer {legal.privacidad_version}
                </Link>
              ) : null}
            </span>
          </label>
          {legal ? null : (
            <p className="text-sm text-muted">
              Cargando los documentos legales…
            </p>
          )}
        </div>
        {error ? (
          <p className="mt-4 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={!terms || !privacy || busy}
            loading={busy}
          >
            Aceptar y continuar
          </Button>
          <button
            type="button"
            className="text-sm underline"
            onClick={() => void signOut()}
          >
            Cerrar sesión
          </button>
        </div>
      </form>
    </main>
  );
}
