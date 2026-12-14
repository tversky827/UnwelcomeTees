import { ProviderError } from "@/lib/fulfillment/types";

/**
 * Low-level Printify REST client (https://developers.printify.com).
 *
 *  - Bearer-token auth (Personal Access Token or OAuth token)
 *  - Required User-Agent header
 *  - Retries 429/5xx with exponential backoff + Retry-After for idempotent requests;
 *    non-idempotent POSTs are retried only on 429 (request was definitely not processed)
 *  - Converts error payloads into ProviderError with the response body attached
 */
export interface PrintifyClientOptions {
  token: string;
  baseUrl?: string;
  userAgent?: string;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface RequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** Safe to retry on 5xx/network errors (GET/PUT/DELETE default true; POST default false). */
  idempotent?: boolean;
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export class PrintifyClient {
  private token: string;
  private baseUrl: string;
  private userAgent: string;
  private fetchImpl: typeof fetch;
  private maxRetries: number;
  private timeoutMs: number;
  private sleep: (ms: number) => Promise<void>;

  constructor(opts: PrintifyClientOptions) {
    this.token = opts.token;
    this.baseUrl = (opts.baseUrl ?? "https://api.printify.com").replace(/\/$/, "");
    this.userAgent = opts.userAgent ?? "UNWELCOME-Storefront/1.0";
    this.fetchImpl = opts.fetchImpl ?? fetch;
    this.maxRetries = opts.maxRetries ?? 4;
    this.timeoutMs = opts.timeoutMs ?? 30_000;
    this.sleep = opts.sleep ?? defaultSleep;
  }

  async request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const method = opts.method ?? "GET";
    const idempotent = opts.idempotent ?? method !== "POST";
    const url = new URL(this.baseUrl + path);
    for (const [k, v] of Object.entries(opts.query ?? {})) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }

    let attempt = 0;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      attempt++;
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method,
          headers: {
            Authorization: `Bearer ${this.token}`,
            "User-Agent": this.userAgent,
            Accept: "application/json",
            ...(opts.body !== undefined ? { "Content-Type": "application/json;charset=utf-8" } : {}),
          },
          body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
          signal: AbortSignal.timeout(this.timeoutMs),
          cache: "no-store",
        });
      } catch (err) {
        if (idempotent && attempt <= this.maxRetries) {
          await this.sleep(this.backoff(attempt));
          continue;
        }
        throw new ProviderError(`Printify request failed: ${(err as Error).message}`, undefined, { path, method }, true);
      }

      if (res.ok) {
        if (res.status === 204) return undefined as T;
        const text = await res.text();
        if (!text) return undefined as T;
        try {
          return JSON.parse(text) as T;
        } catch {
          return text as unknown as T;
        }
      }

      const retryable = res.status === 429 || res.status >= 500;
      const canRetry = res.status === 429 || (idempotent && res.status >= 500);
      if (canRetry && attempt <= this.maxRetries) {
        const retryAfter = Number(res.headers.get("retry-after"));
        await this.sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : this.backoff(attempt));
        continue;
      }

      let details: unknown;
      const raw = await res.text().catch(() => "");
      try {
        details = JSON.parse(raw);
      } catch {
        details = raw.slice(0, 2000);
      }
      const msg =
        (details && typeof details === "object" && "message" in details && typeof (details as { message: unknown }).message === "string"
          ? (details as { message: string }).message
          : null) ?? `HTTP ${res.status}`;
      throw new ProviderError(`Printify ${method} ${path}: ${msg}`, res.status, details, retryable);
    }
  }

  private backoff(attempt: number): number {
    const base = Math.min(500 * 2 ** (attempt - 1), 8_000);
    return base + Math.floor(Math.random() * 250);
  }
}
