import { useCallback, useEffect, useRef, useState } from "react";
import { demoApi } from "./api.demo";
import { firebaseApi, type Api } from "./api.firebase";
import { isConfigured } from "./firebase";

let mode: "live" | "demo" = isConfigured ? "live" : "demo";
export const setMode = (m: "live" | "demo") => { mode = m; };
export const getMode = () => mode;

/** Single entry point. Routes every call to Firebase or the in-memory demo. */
export const api: Api = new Proxy({} as Api, {
  get: (_t, key: keyof Api) => (mode === "demo" ? demoApi : firebaseApi)[key],
});

/** Load data, expose loading/error and a reload function. */
export function useData<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await fn();
      if (alive.current) setData(d);
    } catch (e) {
      if (alive.current) setError((e as Error).message);
    } finally {
      if (alive.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    alive.current = true;
    load();
    return () => { alive.current = false; };
  }, [load]);

  return { data, error, loading, reload: load };
}
