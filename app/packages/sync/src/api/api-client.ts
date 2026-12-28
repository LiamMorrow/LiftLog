import { uint8ArrayToBase64 } from '@liftlog/models/utils/base64';
import { ApiErrorType, ApiResult, ResponseError } from './api-error';
import type { Fetch, FetchResponse } from './fetch';

export type Base64Response<T> = T extends Uint8Array
  ? string
  : T extends Uint8Array | undefined
    ? string | undefined
    : T extends (infer U)[]
      ? Base64Response<U>[]
      : T extends object
        ? { [K in keyof T]: Base64Response<T[K]> }
        : T;

export interface RequestTarget {
  url: string;
  headers: Record<string, string>;
}

export interface ApiClientOptions {
  fetch: Fetch;
  /** Called for every request. An error that this function throws becomes the error of the request. */
  getTarget: () => RequestTarget;
}

export abstract class ApiClient {
  constructor(private readonly options: ApiClientOptions) {}

  /** Uses the target from the options unless there is a `target`. */
  protected async request(
    path: `/${string}`,
    init?: { method?: string; body?: unknown; target?: RequestTarget | undefined },
  ): Promise<FetchResponse> {
    const target = init?.target ?? this.options.getTarget();
    const hasBody = init?.body !== undefined;
    const response = await this.options.fetch(`${target.url}${path}`, {
      method: init?.method ?? 'GET',
      headers: {
        ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
        ...target.headers,
      },
      body: hasBody ? stringify(init.body) : undefined,
    });
    this.ensureSuccessStatusCode(response);
    return response;
  }

  protected async getApiResultAsync<T>(action: () => Promise<T>): Promise<ApiResult<T>> {
    try {
      const data = await action();
      return new ApiResult<T>(data);
    } catch (error) {
      if (error instanceof ResponseError) {
        const response = error.response;
        console.debug('Error response', response, await response.text());
        const status = response.status;

        if (status === 400) {
          return ApiResult.fromError({
            type: ApiErrorType.BadRequest,
            message: response.statusText,
            exception: error,
          });
        } else if (status === 404) {
          return ApiResult.fromError({
            type: ApiErrorType.NotFound,
            message: response.statusText,
            exception: error,
          });
        } else if (status === 401) {
          return ApiResult.fromError({
            type: ApiErrorType.Unauthorized,
            message: response.statusText,
            exception: error,
          });
        } else if (status === 429) {
          return ApiResult.fromError({
            type: ApiErrorType.RateLimited,
            message: response.statusText,
            exception: error,
          });
        }
      }

      return ApiResult.fromError({
        type: ApiErrorType.Unknown,
        message: (error as { message: string })?.message || 'An unknown error occurred',
        exception: error,
      });
    }
  }

  private ensureSuccessStatusCode(response: FetchResponse): void {
    if (!response.ok) {
      throw new ResponseError(response);
    }
  }
}

function stringify(value: unknown): string {
  return JSON.stringify(value, (key, val: unknown) => {
    if (val instanceof Uint8Array) {
      return uint8ArrayToBase64(val);
    }
    return val;
  });
}
