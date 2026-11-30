// In-process event bus feeding the SSE stream (/api/events). Single app container,
// so in-memory is enough; clients fall back to 2-second polling if SSE drops.
import { EventEmitter } from "node:events";

// Every event belongs to one farm; each browser only hears its own farm.
export type HerdEvent =
  | { kind: "cow"; farmId: string; cowId: string }
  | { kind: "alert"; farmId: string; cowId: string; alertId: string }
  | { kind: "call"; farmId: string; callId: string; status: string }
  | { kind: "turn"; farmId: string; callId: string }
  | { kind: "reset"; farmId: string };

const g = globalThis as unknown as { __herdBus?: EventEmitter };
const bus = g.__herdBus ?? new EventEmitter();
bus.setMaxListeners(200);
g.__herdBus = bus;

export function emit(e: HerdEvent) {
  bus.emit("event", e);
}

export function subscribe(fn: (e: HerdEvent) => void): () => void {
  bus.on("event", fn);
  return () => bus.off("event", fn);
}
