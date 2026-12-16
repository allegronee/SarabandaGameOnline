/**
 * Lightweight, zero-dependency MQTT 3.1.1 over WebSocket (WSS) relay client.
 *
 * Used alongside PeerJS WebRTC so smartphones on 4G/5G CGNAT or strict Wi-Fi
 * firewalls (where P2P WebRTC ICE fails) can ALWAYS connect to the Host screen
 * over standard TLS WebSockets with ~50-100ms latency.
 */

const BROKER_URLS = [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function encodeVarInt(value: number): number[] {
  const bytes: number[] = [];
  let x = value;
  do {
    let encodedByte = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) encodedByte |= 128;
    bytes.push(encodedByte);
  } while (x > 0);
  return bytes;
}

function encodeUtf8String(str: string): Uint8Array {
  const utf8 = textEncoder.encode(str);
  const out = new Uint8Array(2 + utf8.length);
  out[0] = (utf8.length >> 8) & 0xff;
  out[1] = utf8.length & 0xff;
  out.set(utf8, 2);
  return out;
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function buildPacket(fixedHeaderByte: number, payload: Uint8Array): Uint8Array {
  const remLen = encodeVarInt(payload.length);
  const out = new Uint8Array(1 + remLen.length + payload.length);
  out[0] = fixedHeaderByte;
  out.set(remLen, 1);
  out.set(payload, 1 + remLen.length);
  return out;
}

function buildConnectPacket(clientId: string, keepAliveSec = 30): Uint8Array {
  const protoName = encodeUtf8String('MQTT');
  const protoLevel = new Uint8Array([4]); // MQTT 3.1.1
  const connectFlags = new Uint8Array([0x02]); // Clean Session
  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff]);
  const clientIdBytes = encodeUtf8String(clientId);
  return buildPacket(0x10, concatBytes([protoName, protoLevel, connectFlags, keepAlive, clientIdBytes]));
}

function buildSubscribePacket(packetId: number, topics: string[]): Uint8Array {
  const parts: Uint8Array[] = [new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff])];
  for (const topic of topics) {
    parts.push(encodeUtf8String(topic));
    parts.push(new Uint8Array([0x00])); // QoS 0
  }
  return buildPacket(0x82, concatBytes(parts));
}

function buildPublishPacket(topic: string, message: string): Uint8Array {
  const topicBytes = encodeUtf8String(topic);
  const payloadBytes = textEncoder.encode(message);
  return buildPacket(0x30, concatBytes([topicBytes, payloadBytes]));
}

const PINGREQ_PACKET = new Uint8Array([0xc0, 0x00]);
const DISCONNECT_PACKET = new Uint8Array([0xe0, 0x00]);

export function relayTopicToHost(roomCode: string): string {
  return `sarabanda-online/v2/${roomCode.trim().toUpperCase()}/h`;
}

export function relayTopicToClient(roomCode: string, clientId: string): string {
  return `sarabanda-online/v2/${roomCode.trim().toUpperCase()}/c/${clientId}`;
}

export function relayTopicPlayersBroadcast(roomCode: string): string {
  return `sarabanda-online/v2/${roomCode.trim().toUpperCase()}/p`;
}

export function relayTopicDirectorsBroadcast(roomCode: string): string {
  return `sarabanda-online/v2/${roomCode.trim().toUpperCase()}/d`;
}

export function relayTopicAdminRoom(roomCode: string): string {
  return `sarabanda-online/v2/${roomCode.trim().toUpperCase()}/adm`;
}

/** One-shot remote publish to close an active Host room even if running on another device/PC */
export function publishAdminCloseRoomRemote(roomCode: string, reason: string): void {
  const cleanCode = roomCode.trim().toUpperCase();
  if (!cleanCode) return;
  const cid = `srb_adm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const relay = new MqttWsRelay(cid, {
    onConnect: () => {
      relay.publish(relayTopicAdminRoom(cleanCode), {
        type: 'admin_close_room',
        roomCode: cleanCode,
        reason,
        at: Date.now(),
      });
      window.setTimeout(() => relay.destroy(), 500);
    },
    onMessage: () => {},
  });
  relay.start();
  window.setTimeout(() => relay.destroy(), 6000);
}

export interface MqttRelayCallbacks {
  onConnect?: () => void;
  onDisconnect?: () => void;
  onMessage: (topic: string, payload: string) => void;
}

export class MqttWsRelay {
  private ws: WebSocket | null = null;
  private callbacks: MqttRelayCallbacks;
  private clientId: string;
  private connected = false;
  private destroyed = false;
  private brokerIndex = 0;
  private packetId = 1;
  private subscribedTopics = new Set<string>();
  private rxBuf: Uint8Array = new Uint8Array(0);
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private connectTimeoutTimer: number | null = null;
  private connectSeq = 0;

  constructor(clientId: string, callbacks: MqttRelayCallbacks) {
    this.clientId = clientId;
    this.callbacks = callbacks;
  }

  public isConnected(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  public start() {
    this.destroyed = false;
    this.openSocket();
  }

  public subscribe(topic: string) {
    if (this.subscribedTopics.has(topic)) return;
    this.subscribedTopics.add(topic);
    if (this.connected && this.ws?.readyState === WebSocket.OPEN) {
      this.sendRaw(buildSubscribePacket(this.nextPacketId(), [topic]));
    }
  }

  public publish(topic: string, data: unknown): boolean {
    if (!this.connected || this.ws?.readyState !== WebSocket.OPEN) return false;
    try {
      const json = typeof data === 'string' ? data : JSON.stringify(data);
      this.sendRaw(buildPublishPacket(topic, json));
      return true;
    } catch {
      return false;
    }
  }

  public destroy() {
    this.destroyed = true;
    this.connectSeq += 1;
    this.connected = false;
    this.clearTimers();
    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(DISCONNECT_PACKET);
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.rxBuf = new Uint8Array(0);
  }

  private nextPacketId(): number {
    this.packetId = (this.packetId % 65534) + 1;
    return this.packetId;
  }

  private clearTimers() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.connectTimeoutTimer !== null) {
      window.clearTimeout(this.connectTimeoutTimer);
      this.connectTimeoutTimer = null;
    }
  }

  private openSocket() {
    if (this.destroyed) return;
    const seq = ++this.connectSeq;
    this.clearTimers();
    this.connected = false;
    this.rxBuf = new Uint8Array(0);

    if (this.ws) {
      try {
        this.ws.onopen = null;
        this.ws.onmessage = null;
        this.ws.onerror = null;
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    const url = BROKER_URLS[this.brokerIndex % BROKER_URLS.length];
    let ws: WebSocket;
    try {
      ws = new WebSocket(url, ['mqtt']);
      ws.binaryType = 'arraybuffer';
    } catch {
      this.scheduleReconnect(seq, true);
      return;
    }
    this.ws = ws;

    this.connectTimeoutTimer = window.setTimeout(() => {
      if (this.destroyed || seq !== this.connectSeq || this.connected) return;
      try {
        ws.close();
      } catch {
        // ignore
      }
      this.scheduleReconnect(seq, true);
    }, 5500);

    ws.onopen = () => {
      if (this.destroyed || seq !== this.connectSeq) return;
      this.sendRaw(buildConnectPacket(this.clientId, 30));
    };

    ws.onmessage = (event) => {
      if (this.destroyed || seq !== this.connectSeq) return;
      if (event.data instanceof ArrayBuffer) {
        this.handleIncomingBytes(new Uint8Array(event.data), seq);
      } else if (event.data instanceof Blob) {
        event.data
          .arrayBuffer()
          .then((buf) => {
            if (!this.destroyed && seq === this.connectSeq) {
              this.handleIncomingBytes(new Uint8Array(buf), seq);
            }
          })
          .catch(() => {});
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };

    ws.onclose = () => {
      if (this.destroyed || seq !== this.connectSeq) return;
      const wasConnected = this.connected;
      this.connected = false;
      this.clearTimers();
      if (wasConnected) {
        this.callbacks.onDisconnect?.();
      }
      this.scheduleReconnect(seq, !wasConnected);
    };
  }

  private scheduleReconnect(seq: number, switchBroker: boolean) {
    if (this.destroyed || seq !== this.connectSeq) return;
    if (switchBroker) {
      this.brokerIndex = (this.brokerIndex + 1) % BROKER_URLS.length;
    }
    this.clearTimers();
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.destroyed && seq === this.connectSeq) {
        this.openSocket();
      }
    }, 1500);
  }

  private sendRaw(packet: Uint8Array) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    try {
      this.ws.send(packet);
    } catch {
      // ignore
    }
  }

  private handleIncomingBytes(chunk: Uint8Array, seq: number) {
    if (this.rxBuf.length === 0) {
      this.rxBuf = chunk;
    } else {
      this.rxBuf = concatBytes([this.rxBuf, chunk]);
    }

    while (this.rxBuf.length >= 2) {
      const headerByte = this.rxBuf[0];
      // Decode variable remaining length
      let multiplier = 1;
      let remLen = 0;
      let pos = 1;
      let lenComplete = false;

      while (pos < this.rxBuf.length && pos <= 4) {
        const b = this.rxBuf[pos];
        remLen += (b & 127) * multiplier;
        pos += 1;
        if ((b & 128) === 0) {
          lenComplete = true;
          break;
        }
        multiplier *= 128;
      }

      if (!lenComplete) break; // wait for more bytes
      const packetTotalLen = pos + remLen;
      if (this.rxBuf.length < packetTotalLen) break; // wait for full packet

      const body = this.rxBuf.subarray(pos, packetTotalLen);
      this.rxBuf = this.rxBuf.subarray(packetTotalLen);

      const packetType = (headerByte >> 4) & 0x0f;
      if (packetType === 2) {
        // CONNACK
        const returnCode = body[1] ?? 1;
        if (returnCode === 0 && !this.connected) {
          this.connected = true;
          if (this.connectTimeoutTimer !== null) {
            window.clearTimeout(this.connectTimeoutTimer);
            this.connectTimeoutTimer = null;
          }
          // Subscribe to all pending topics
          if (this.subscribedTopics.size > 0) {
            this.sendRaw(buildSubscribePacket(this.nextPacketId(), Array.from(this.subscribedTopics)));
          }
          // Start MQTT keepalive ping every 20s
          if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
          this.pingTimer = window.setInterval(() => {
            if (!this.destroyed && seq === this.connectSeq && this.connected) {
              this.sendRaw(PINGREQ_PACKET);
            }
          }, 20000);
          this.callbacks.onConnect?.();
        }
      } else if (packetType === 3) {
        // PUBLISH
        if (body.length < 2) continue;
        const topicLen = (body[0] << 8) | body[1];
        if (2 + topicLen > body.length) continue;
        const topic = textDecoder.decode(body.subarray(2, 2 + topicLen));
        const qos = (headerByte >> 1) & 0x03;
        const payloadStart = 2 + topicLen + (qos > 0 ? 2 : 0);
        if (payloadStart > body.length) continue;
        const payload = textDecoder.decode(body.subarray(payloadStart));
        try {
          this.callbacks.onMessage(topic, payload);
        } catch {
          // isolate listener errors
        }
      }
      // Packet types 9 (SUBACK), 13 (PINGRESP), etc. are safely consumed
    }
  }
}
