import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Logo, Spinner } from "./brand-mark";
import { Button } from "./ui";
import { useAuth } from "../context/auth-context";
import { api } from "../lib/api";
import type { LegalVersions } from "../types/api";

/**
 * A quien ya tenía cuenta se le pide aceptar la versión vigente de los términos cuando cambia.
 * Cubre el panel: sin aceptar no se entra a los negocios ni a Plataforma (puede cerrar sesión). Y si no se pudo
 * comprobar el consentimiento, tampoco se entra: se ofrece reintentar o cerrar sesión.
 */
export function ReconsentGate({ children }: { children: React.ReactNode }) {
  const { user, ready, legal, retryLegal, acceptReconsent, signOut } = useAuth();
  const [legalDocs, setLegalDocs] = useState<LegalVersions | null>(null);
  const [terms, setTerms] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const required = legal.status === "requerido";

  useEffect(() => {
    if (!required) return;
    void api
      .getLegalVersions()
      .then(setLegalDocs)
      .catch(() => setLegalDocs(null));
  }, [required]);

  if (!ready || !user) return <>{children}</>;

  if (legal.status === "comprobando") {
    return (
      <main className="grid min-h-screen place-items-center bg-cream px-5 py-10" role="status">
        <span className="inline-flex items-center gap-3 font-semibold text-ink">
          <Spinner /> Validando tu cuenta…
        </span>
      </main>
    );
  }

  if (legal.status === "sin-comprobar") {
    return (
      <main className="grid min-h-screen place-items-center bg-cream px-5 py-10">
        <section className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-xl">
          <Logo />
          <h1 className="mt-6 text-2xl font-black text-ink">
            No pudimos comprobar tu cuenta
          </h1>
          <p className="mt-2 text-sm text-muted">
            Revisa tu conexión y vuelve a intentarlo. Mientras tanto no abrimos
            el panel.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={retryLegal}>
              Reintentar
            </Button>
            <button
              type="button"
              className="text-sm underline"
              onClick={() => void signOut()}
            >
              Cerrar sesión
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (legal.status !== "requerido") return <>{children}</>;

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
              {legalDocs ? (
                <Link
                  to={`/legal/terminos/${legalDocs.terminos_version}`}
                  className="ml-2 underline"
                >
                  Leer {legalDocs.terminos_version}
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
              {legalDocs ? (
                <Link
                  to={`/legal/privacidad/${legalDocs.privacidad_version}`}
                  className="ml-2 underline"
                >
                  Leer {legalDocs.privacidad_version}
                </Link>
              ) : null}
            </span>
          </label>
          {legalDocs ? null : (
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
