import { randomUUID } from "node:crypto";

// The server drops a connection that stays silent for 30 seconds.
const PING_INTERVAL_MS = 20_000;
const REQUEST_TIMEOUT_MS = 10_000;

/** The part of the standard WebSocket used here, so tests can fake it. */
export type Socket = {
    send(data: string): void;
    close(): void;
    addEventListener(type: "message" | "close", listener: (event: any) => void): void;
};

type PendingRequest = { resolve: (data: any) => void; reject: (error: Error) => void; timer: NodeJS.Timeout };

export class Signaling {

    private pending = new Map<string, PendingRequest>();
    private ping: NodeJS.Timeout;
    private listeners = new Map<string, (data: any) => void>();

    constructor(private socket: Socket, onClose: () => void = () => {}) {
        socket.addEventListener("message", (event) => this.receive(String(event.data)));
        socket.addEventListener("close", () => {
            this.dispose();
            onClose();
        });
        this.ping = setInterval(() => this.send("ping"), PING_INTERVAL_MS);
    }

    static async open(url: string, onClose: () => void): Promise<Signaling> {
        const socket = new WebSocket(url);
        await new Promise<void>((resolve, reject) => {
            socket.addEventListener("open", () => resolve());
            socket.addEventListener("error", () => reject(new Error(`Cannot connect to ${url}`)));
        });
        return new Signaling(socket, onClose);
    }

    /** Listens to what the server sends on its own, as opposed to answers to requests. */
    on(kind: string, listener: (data: any) => void) {
        this.listeners.set(kind, listener);
    }

    send(kind: string, data: object = {}, transactionUuid: string = randomUUID()) {
        this.socket.send(JSON.stringify({ kind, data, transaction_uuid: transactionUuid }));
    }

    request(kind: string, data: object = {}): Promise<any> {
        const transactionUuid = randomUUID();
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pending.delete(transactionUuid);
                reject(new Error(`No answer to "${kind}".`));
            }, REQUEST_TIMEOUT_MS);
            this.pending.set(transactionUuid, { resolve, reject, timer });
            this.send(kind, data, transactionUuid);
        });
    }

    close() {
        this.dispose();
        this.socket.close();
    }

    private receive(raw: string) {
        const message = JSON.parse(raw);
        const request = this.pending.get(message.transaction_uuid);
        if (!request) {
            this.listeners.get(message.kind)?.(message.data);
            return;
        }

        this.pending.delete(message.transaction_uuid);
        clearTimeout(request.timer);
        request.resolve(message.data);
    }

    private dispose() {
        clearInterval(this.ping);
        for (const request of this.pending.values()) {
            clearTimeout(request.timer);
            request.reject(new Error("The connection was closed."));
        }
        this.pending.clear();
    }
}
