/** The parts of a fetch response that Expo's fetch and the global fetch both have. */
export interface FetchResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly statusText: string;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface FetchOptions {
  method: string;
  headers: Record<string, string>;
  body: string | undefined;
}

export type Fetch = (url: string, options: FetchOptions) => Promise<FetchResponse>;
