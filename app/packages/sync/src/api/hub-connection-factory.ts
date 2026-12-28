import { HubConnectionBuilder, IRetryPolicy, LogLevel } from '@microsoft/signalr';
import type { RequestTarget } from './api-client';

export class HubConnectionFactory {
  constructor(private readonly logLevel?: LogLevel) {}

  create(target: RequestTarget, path: string, options?: { reconnectPolicy?: IRetryPolicy }) {
    const builder = new HubConnectionBuilder().withUrl(`${target.url}${path}`, { headers: target.headers });
    if (this.logLevel !== undefined) {
      builder.configureLogging(this.logLevel);
    }
    return (options?.reconnectPolicy ? builder.withAutomaticReconnect(options.reconnectPolicy) : builder).build();
  }
}
