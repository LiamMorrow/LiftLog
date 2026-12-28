import type { FetchOptions } from '@liftlog/sync/api/fetch';

interface FakeRequest {
  deviceId: string;
  toDeviceId: string;
  inboxToken: string;
  encryptedMessage: string;
  ids: number[];
}

interface FakeDevice {
  inboxToken: string;
  inbox: { id: number; encryptedMessage: string }[];
}

/** The device sync endpoints of the backend, in memory. */
export class FakeServer {
  isReachable = true;
  private readonly devices = new Map<string, FakeDevice>();
  private lastId = 0;

  countWaitingMessages(deviceId: string): number {
    return this.devices.get(deviceId)?.inbox.length ?? 0;
  }

  readonly fetch = async (url: string, { method, body }: FetchOptions): Promise<Response> => {
    if (!this.isReachable) {
      throw new TypeError('fetch failed');
    }
    return this.respond(`${method} ${new URL(url).pathname}`, JSON.parse(body ?? '{}') as FakeRequest);
  };

  private respond(endpoint: string, request: FakeRequest): Response {
    if (endpoint === 'POST /device-sync/create') {
      const deviceId = `device-${++this.lastId}`;
      this.devices.set(deviceId, { inboxToken: request.inboxToken, inbox: [] });
      return Response.json({ deviceId, secret: 'secret' });
    }
    const device = this.devices.get(request.deviceId ?? request.toDeviceId);
    if (!device) {
      return new Response(null, { status: 404 });
    }
    switch (endpoint) {
      case 'POST /device-sync/delete':
        this.devices.delete(request.deviceId);
        return new Response();
      case 'POST /device-sync/inbox':
        device.inboxToken = request.inboxToken;
        return Response.json({ messages: device.inbox, isLastPage: true });
      case 'POST /device-sync/inbox/ack':
        device.inbox = device.inbox.filter(({ id }) => !request.ids.includes(id));
        return new Response();
      case 'PUT /device-sync/inbox':
        if (device.inboxToken !== request.inboxToken) {
          return new Response(null, { status: 401 });
        }
        device.inbox.push({ id: ++this.lastId, encryptedMessage: request.encryptedMessage });
        return new Response();
      default:
        throw new Error(`The fake server has no endpoint ${endpoint}`);
    }
  }
}
