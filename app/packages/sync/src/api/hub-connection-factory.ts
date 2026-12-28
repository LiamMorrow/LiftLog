import { HubConnectionBuilder, IRetryPolicy } from '@microsoft/signalr';
import type { RequestTarget } from './api-client';

export class HubConnectionFactory {
  create(target: RequestTarget, path: string, options?: { reconnectPolicy?: IRetryPolicy }) {
    const builder = new HubConnectionBuilder().withUrl(`${target.url}${path}`, { headers: target.headers });
    return (options?.reconnectPolicy ? builder.withAutomaticReconnect(options.reconnectPolicy) : builder).build();
  }
}
