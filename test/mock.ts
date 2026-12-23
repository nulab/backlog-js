import * as qs from "qs";
import { fetch as undiciFetch, FormData as UndiciFormData, MockAgent, Interceptable } from "undici";
import type { Fetch } from "../src/types";

let undiciInterceptable: Interceptable;
let mockAgent: MockAgent;

interface MockParams {
  method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, any>;
  body?: string | RegExp | ((body: string) => boolean);
  status: number;
  data: any;
  headers?: Record<string, any>;
  reqHeaders?: Record<string, string>;
  times: number;
}

export const mockRequest = ({
  path,
  method,
  query,
  body,
  status,
  data,
  headers,
  reqHeaders,
  times,
}: MockParams) => {
  const queryStr = qs.stringify(query, { arrayFormat: "brackets" });
  const newPath = queryStr ? `${path}?${queryStr}` : path;

  const interceptor = undiciInterceptable.intercept({
    method,
    path: newPath,
    ...(body !== undefined && { body }),
    ...(reqHeaders !== undefined && { headers: reqHeaders }),
  });

  interceptor.reply(status, data, { headers }).times(times);
};

/**
 * The fetch implementation the suite installs as `globalThis.fetch` in setup.ts,
 * so clients exercise the default `configure.fetch ?? globalThis.fetch` path.
 *
 * It binds undici's own `fetch` to the current `MockAgent` explicitly instead of
 * relying on `setGlobalDispatcher()`. The global dispatcher is not a reliable
 * hook: undici 8 (bundled from Node.js 26) moved its global dispatcher to a new
 * symbol, so a `MockAgent` installed by the `undici` package no longer
 * intercepts `globalThis.fetch`, and requests silently escape to the real
 * backlog.jp. Passing the dispatcher per request keeps mocking independent of
 * which undici the running Node.js happens to bundle.
 */
export const mockFetch: Fetch = (input, init) => {
  // `dispatcher: undefined` makes undici fall back to its global dispatcher and
  // hit the real network, which is exactly what this module exists to prevent.
  // Reaching here without a live MockAgent means mockPrepare() was not called,
  // or mockCleanup() already ran -- fail instead of leaking a request.
  if (!mockAgent) {
    throw new Error("mockFetch was called without an active MockAgent. Call mockPrepare() first.");
  }
  let body: RequestInit["body"] | UndiciFormData = init?.body;
  if (body instanceof FormData) {
    // Undici's fetch recognizes only its own FormData class for multipart bodies.
    const multipart = new UndiciFormData();
    body.forEach((value, name) => {
      multipart.append(name, value);
    });
    body = multipart;
  }
  return <any>undiciFetch(<any>input, { ...(<any>init), body, dispatcher: mockAgent });
};

export const mockPrepare = (host: string) => {
  mockAgent = new MockAgent();
  // Fail fast with MockNotMatchedError on unmatched requests instead of
  // letting them escape to the real network.
  mockAgent.disableNetConnect();
  undiciInterceptable = mockAgent.get(host);
  return mockAgent;
};

export const mockCleanup = () => {
  undiciInterceptable.close();
  mockAgent.close();
  mockAgent = undefined as unknown as MockAgent;
};
