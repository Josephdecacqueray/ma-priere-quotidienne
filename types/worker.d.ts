/* =========================================================
   DÉCLARATIONS AMBIANTES CLOUDFLARE WORKER (checkJs)
   ========================================================= */

interface Error {
  status?: number;
  code?: string;
  retryAfter?: number;
  retryAfterSec?: number;
}

interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
}

interface D1Result<T = Record<string, unknown>> {
  results?: T[];
  success?: boolean;
  meta?: D1Meta;
}

interface D1PreparedStatement {
  bind: (...values: unknown[]) => D1PreparedStatement;
  first: <T = Record<string, unknown>>(colName?: string) => Promise<T | null>;
  all: <T = Record<string, unknown>>() => Promise<D1Result<T>>;
  run: () => Promise<D1Result>;
}

interface D1Database {
  prepare: (query: string) => D1PreparedStatement;
  batch: <T = Record<string, unknown>>(statements: D1PreparedStatement[]) => Promise<Array<D1Result<T>>>;
  exec: (query: string) => Promise<unknown>;
}

interface ExecutionContext {
  waitUntil: (promise: Promise<unknown>) => void;
  passThroughOnException?: () => void;
}
