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
import { hasBrowserSession } from "../lib/browser-session";
import type { Reconsentimiento } from "../types/api";

interface AuthContextValue {
  user: User | null;
  ready: boolean;
  configured: boolean;
  signOut: () => Promise<void>;
  /** La cuenta existe pero solo aceptó una versión legal anterior: hay que pedirla otra vez. */
  reconsent: Reconsentimiento | null;
  /** Registra la aceptación de las versiones vigentes y vuelve a preguntar al servidor. */
  acceptReconsent: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(!firebaseConfigured);
  const [reconsent, setReconsent] = useState<Reconsentimiento | null>(null);

  useEffect(() => {
    let active = true;
    const unsubscribe = observeAuth((nextUser) => {
      if (nextUser && !hasBrowserSession()) {
        setUser(null);
        api.forgetAccesses();
        void firebaseSignOut().finally(() => {
          if (active) setReady(true);
        });
        return;
      }
      setUser(nextUser);
      setReady(true);
      if (!nextUser) {
        api.forgetAccesses();
        setReconsent(null);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      if (!user) return;
      try {
        const token = await user.getIdToken();
        const { reconsentimiento } = await api.accessStatus(token, user.uid);
        if (active) setReconsent(reconsentimiento.requerido ? reconsentimiento : null);
      } catch {
        // Sin respuesta no se bloquea el panel: se vuelve a preguntar al volver a entrar.
        if (active) setReconsent(null);
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  const acceptReconsent = useCallback(async () => {
    if (!user || !reconsent) return;
    const token = await user.getIdToken();
    await api.registerIdentity(token, {
      nombre: user.displayName?.trim() || 'Equipo',
      terminos_version: reconsent.terminos_version,
      privacidad_version: reconsent.privacidad_version,
    });
    // Aquí sí se vuelve a preguntar: la lectura compartida es anterior al consentimiento.
    const { reconsentimiento } = await api.accessStatus(token, user.uid, { fresco: true });
    setReconsent(reconsentimiento.requerido ? reconsentimiento : null);
  }, [reconsent, user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      configured: firebaseConfigured,
      signOut: firebaseSignOut,
      reconsent,
      acceptReconsent,
    }),
    [acceptReconsent, ready, reconsent, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth debe usarse dentro de AuthProvider.");
  return context;
}
