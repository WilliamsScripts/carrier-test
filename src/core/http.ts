export interface HttpResponse {
  status: number;
  body: string;
  headers?: Record<string, string>;
}

export interface HttpClient {
  post(args: {
    url: string;
    headers?: Record<string, string>;
    body: string;
    timeoutMs: number;
  }): Promise<HttpResponse>;
}
