"use client";
// Live data: refetch on every SSE event from /api/events. If SSE fails,
// fall back to polling every 2 seconds.
import { useCallback, useEffect, useRef, useState } from "react";

export function useLive<T>(url: string | null, onEvent?: (e: { kind: string; [k: string]: unknown }) => void) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [transport, setTransport] = useState<"sse" | "polling">("sse");
  const inflight = useRef(false);
  const again = useRef(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const refresh = useCallback(async () => {
    if (!url) return;
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`${res.status}`);
      setData((await res.json()) as T);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      inflight.current = false;
      if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }, [url]);

  useEffect(() => {
    if (!url) return;
    void refresh();
    let poll: ReturnType<typeof setInterval> | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;
    let closed = false;
    const startPolling = () => {
      if (poll) return;
      setTransport("polling");
      poll = setInterval(() => void refresh(), 2000);
    };
    const stopPolling = () => {
      if (poll) clearInterval(poll);
      poll = null;
      setTransport("sse");
    };
    const connect = () => {
      if (closed) return;
      try {
        es = new EventSource("/api/events");
        es.onopen = () => {
          stopPolling();
          void refresh(); // catch up on anything missed while disconnected
        };
        es.onmessage = (m) => {
          try {
            const e = JSON.parse(m.data);
            onEventRef.current?.(e);
          } catch {
            /* ignore */
          }
          void refresh();
        };
        es.onerror = () => {
          es?.close();
          startPolling();
          retry = setTimeout(connect, 5000); // keep trying to get back to SSE
        };
      } catch {
        startPolling();
      }
    };
    connect();
    return () => {
      closed = true;
      es?.close();
      if (poll) clearInterval(poll);
      if (retry) clearTimeout(retry);
    };
  }, [url, refresh]);

  return { data, error, refresh, transport };
}
