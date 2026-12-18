import * as Error from "./error";
import * as qs from "qs";
import type { Fetch } from "./types";

// Matches ASCII control characters (C0 range 0x00-0x1F and DEL 0x7F),
// including CR (0x0D) and LF (0x0A). Matching control characters is the intent
// here (rejecting them), so the lint rule is disabled for this line.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTER = /[\x00-\x1f\x7f]/;

export type ClientConfigure = {
  host: string;
  apiKey?: string;
  accessToken?: string;
  timeout?: number;
  fetch?: Fetch;
  userAgent?: string;
};

export default class Request {
  private readonly fetch: Fetch;

  constructor(private configure: ClientConfigure) {
    // Call fetch through a wrapper rather than as a method of this object.
    // Runtimes such as Cloudflare Workers throw "Illegal invocation" when the
    // native fetch is called with any `this` other than the global object.
    const fetch = configure.fetch ?? globalThis.fetch;
    this.fetch = (input, init) => fetch(input, init);
    // Reject control characters (including CR/LF) in userAgent to prevent header
    // injection: a value containing "\r\n" could otherwise smuggle extra headers.
    if (configure.userAgent !== undefined && CONTROL_CHARACTER.test(configure.userAgent)) {
      throw new globalThis.Error(
        "Invalid userAgent: control characters (including CR/LF) are not allowed.",
      );
    }
    // apiKey is sent as the Backlog-API-Key header, so it needs the same guard.
    if (configure.apiKey !== undefined && CONTROL_CHARACTER.test(configure.apiKey)) {
      throw new globalThis.Error(
        "Invalid apiKey: control characters (including CR/LF) are not allowed.",
      );
    }
  }

  public get<T>(path: string, params?: any): Promise<T> {
    return this.request({ method: "GET", path, params }).then<T>(this.parseJSON);
  }

  public post<T>(path: string, params?: any): Promise<T> {
    return this.request({ method: "POST", path, params }).then<T>(this.parseJSON);
  }

  public put<T>(path: string, params: any): Promise<T> {
    return this.request({ method: "PUT", path, params }).then<T>(this.parseJSON);
  }

  public patch<T>(path: string, params: any): Promise<T> {
    return this.request({ method: "PATCH", path, params }).then<T>(this.parseJSON);
  }

  public delete<T>(path: string, params?: any): Promise<T> {
    return this.request({ method: "DELETE", path, params }).then<T>(this.parseJSON);
  }

  public request(options: {
    method: string;
    path: string;
    params?: Params | FormData;
  }): Promise<Response> {
    const { method, path, params = <Params>{} } = options;
    const { apiKey, accessToken, timeout, userAgent } = this.configure;
    const query: Params = {};
    const headers: Record<string, string> = {};
    // Credentials can be in custom headers or in the OAuth token request body.
    // Reject redirects before fetch can forward either to another origin.
    const init: RequestInit = { method, headers, redirect: "error" };
    if (timeout) {
      init["timeout"] = timeout;
    }
    if (apiKey) {
      headers["Backlog-API-Key"] = apiKey;
    } else if (accessToken) {
      headers["Authorization"] = "Bearer " + accessToken;
    }
    // `User-Agent` is a forbidden header name in browsers and will be ignored there,
    // so it is only applied when explicitly provided (e.g. from Node.js clients).
    if (userAgent) {
      headers["User-Agent"] = userAgent;
    }
    if (typeof window !== "undefined") {
      init.mode = "cors";
    }
    if (method !== "GET") {
      if (params instanceof FormData) {
        init.body = <FormData>params;
      } else {
        headers["Content-type"] = "application/x-www-form-urlencoded";
        init.body = this.toQueryString(params);
      }
    } else {
      Object.keys(params).forEach((key) => (query[key] = params[key]));
    }
    const queryStr = this.toQueryString(query);
    const url = `${this.restBaseURL}/${path}` + (queryStr.length > 0 ? `?${queryStr}` : "");
    return this.fetch(url, init).then(this.checkStatus);
  }

  public checkStatus(response: Response): Promise<Response> {
    return new Promise((resolve, reject) => {
      if (200 <= response.status && response.status < 300) {
        resolve(response);
      } else {
        response
          .json()
          .then((data) => {
            if (response.status === 401) {
              reject(new Error.BacklogAuthError(response, data));
            } else {
              reject(new Error.BacklogApiError(response, data));
            }
          })
          .catch(() => reject(new Error.UnexpectedError(response)));
      }
    });
  }

  public parseJSON<T>(response: Response): Promise<T> {
    if (response.status === 204 || response.headers.get("Content-Length") === "0") {
      return Promise.resolve(undefined as unknown as T);
    }

    return response.json();
  }

  private toQueryString(params: Params): string {
    const formatted: Params = {};

    Object.keys(params).forEach((key) => {
      const value = params[key];
      if (key.startsWith("customField_") && Array.isArray(value)) {
        // Backlog API doesn't apply bracket-array syntax for customField_* params,
        // so we generate explicit indices: key[0], key[1], ...
        value.forEach((v, i) => {
          formatted[`${key}[${i}]`] = v;
        });
      } else {
        formatted[key] = value;
      }
    });

    return qs.stringify(formatted, { arrayFormat: "brackets" });
  }

  public get webAppBaseURL(): string {
    return `https://${this.configure.host}`;
  }

  public get restBaseURL(): string {
    return `${this.webAppBaseURL}/api/v2`;
  }
}

export type Params = { [index: string]: number | string | number[] | string[] };
