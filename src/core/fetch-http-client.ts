import { HttpClient, HttpResponse } from "./http.js";

export class FetchHttpClient implements HttpClient {
  async post(args: {
    url: string;
    headers?: Record<string, string>;
    body: string;
    timeoutMs: number;
  }): Promise<HttpResponse> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), args.timeoutMs);

    try {
      const response = await fetch(args.url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(args.headers ?? {}),
        },
        body: args.body,
        signal: controller.signal,
      });

      const body = await response.text();
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => {
        headers[key] = value;
      });

      return {
        status: response.status,
        body,
        headers,
      };
    } finally {
      clearTimeout(timeout);
    }
  }
}
