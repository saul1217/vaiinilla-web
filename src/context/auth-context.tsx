/* eslint-disable react-refresh/only-export-components */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { User } from "firebase/auth";
import { api } from "../lib/api";
import {
  firebaseConfigured,
  firebaseSignOut,
  observeAuth,
} from "../lib/firebase";
import { VaiinillaApiError } from "../lib/api-error";
import { hasBrowserSession } from "../lib/browser-session";
import type { Reconsentimiento } from "../types/api";

/**
 * Lo que se sabe del consentimiento de la cuenta. `sin-comprobar` es un fallo de red o del servidor: el panel no
 * se abre hasta poder confirmarlo, porque dar por bueno lo desconocido apagaría el requisito legal.
 */
export type LegalConsent =
  | { status: "comprobando" }
  | { status: "al-dia" }
  | { status: "sin-comprobar" }
  | { status: "requerido"; reconsent: Reconsentimiento };

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
  /** El estado del consentimiento legal de la cuenta con sesión. */
  legal: LegalConsent;
  /** Vuelve a preguntar al servidor si la cuenta está al día (útil tras un fallo de red). */
  retryLegal: () => void;
  /** Registra la aceptación de las versiones vigentes y vuelve a preguntar al servidor. */
  acceptReconsent: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!firebaseConfigured);
  const [answer, setAnswer] = useState<{ uid: string; legal: LegalConsent } | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Sin cuenta no hay nada que exigir; con ella, mientras no llegue la respuesta, no se asume nada.
  const legal: LegalConsent =
    !user ? { status: "al-dia" } : answer?.uid === user.uid ? answer.legal : { status: "comprobando" };

  useEffect(() => {
    let active = true;
    const unsubscribe = observeAuth((nextUser) => {
      if (nextUser && !hasBrowserSession()) {
        setUser(null);
        void firebaseSignOut().finally(() => {
          if (active) setReady(true);
        });
        return;
      }
      setUser(nextUser);
      setReady(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const settle = (next: LegalConsent) => {
      if (active) setAnswer({ uid: user.uid, legal: next });
    };
    void (async () => {
      try {
        const token = await user.getIdToken();
        const { reconsentimiento } = await api.accessStatus(token);
        settle(
          reconsentimiento.requerido
            ? { status: "requerido", reconsent: reconsentimiento }
            : { status: "al-dia" },
        );
      } catch (error) {
        // Sin identidad dada de alta todavía no hay aceptación que exigir: el alta pone los términos.
        if (error instanceof VaiinillaApiError && error.code === "IDENTITY_NOT_REGISTERED") {
          settle({ status: "al-dia" });
          return;
        }
        // Se cierra el paso: sin respuesta no se puede afirmar que la cuenta esté al día.
        settle({ status: "sin-comprobar" });
      }
    })();
    return () => {
      active = false;
    };
  }, [attempt, user]);

  const retryLegal = useCallback(() => {
    setAnswer(null);
    setAttempt((n) => n + 1);
  }, []);

  const acceptReconsent = useCallback(async () => {
    if (!user || legal.status !== "requerido") return;
    const token = await user.getIdToken();
    await api.registerIdentity(token, {
      nombre: user.displayName?.trim() || "Equipo",
      terminos_version: legal.reconsent.terminos_version,
      privacidad_version: legal.reconsent.privacidad_version,
    });
    try {
      const { reconsentimiento } = await api.accessStatus(token);
      setAnswer({
        uid: user.uid,
        legal: reconsentimiento.requerido
          ? { status: "requerido", reconsent: reconsentimiento }
          : { status: "al-dia" },
      });
    } catch {
      // La aceptación sí se guardó: si no se pudo confirmar, se reintenta la comprobación, no el guardado.
      setAnswer({ uid: user.uid, legal: { status: "sin-comprobar" } });
    }
  }, [legal, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      configured: firebaseConfigured,
      signOut: firebaseSignOut,
      legal,
      retryLegal,
      acceptReconsent,
    }),
    [acceptReconsent, legal, ready, retryLegal, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe usarse dentro de AuthProvider.");
  return context;
}
