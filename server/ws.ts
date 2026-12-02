import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

interface ExtendedSocket extends WebSocket {
  subscribedRooms?: Set<string>;
}

let wss: WebSocketServer | null = null;

export function attachWebSocketServer(server: HttpServer) {
  wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws: ExtendedSocket) => {
    ws.subscribedRooms = new Set<string>();

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; room?: string };
        if (msg.type === 'subscribe' && typeof msg.room === 'string' && msg.room.length <= 80) {
          ws.subscribedRooms?.add(msg.room);
          ws.send(JSON.stringify({ type: 'subscribed', room: msg.room }));
        } else if (msg.type === 'unsubscribe' && typeof msg.room === 'string') {
          ws.subscribedRooms?.delete(msg.room);
        }
      } catch {
        // Ignore malformed client frames
      }
    });
  });

  return wss;
}

export function broadcastToRoom(room: string, event: string, payload: unknown) {
  if (!wss) return;
  const serialized = JSON.stringify({ type: event, room, payload, ts: new Date().toISOString() });
  for (const client of wss.clients) {
    const ext = client as ExtendedSocket;
    if (client.readyState === WebSocket.OPEN && ext.subscribedRooms?.has(room)) {
      client.send(serialized);
    }
  }
}
