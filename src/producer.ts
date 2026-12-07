import wrtc from "@roamhq/wrtc";
import { Device } from "mediasoup-client";
import type { Transport } from "mediasoup-client/types";
import type { Signaling } from "./signaling";
import { CHANNELS, SAMPLE_RATE, FRAMES_PER_CHUNK } from "./audio";
import { CARD_HEIGHT, CARD_WIDTH } from "./card";
import type { VideoStream } from "./cover-share";

// A still picture needs few frames, but late viewers need some to see anything.
const FRAME_INTERVAL_MS = 200;

// mediasoup-client expects the browser's WebRTC globals.
Object.assign(globalThis, {
    RTCPeerConnection: wrtc.RTCPeerConnection,
    RTCSessionDescription: wrtc.RTCSessionDescription,
    RTCIceCandidate: wrtc.RTCIceCandidate,
    MediaStream: wrtc.MediaStream,
    MediaStreamTrack: wrtc.MediaStreamTrack,
    RTCRtpTransceiver: wrtc.RTCRtpTransceiver,
});

/** Opens the transport carrying everything the bot publishes in the room. */
export async function createSender(signaling: Signaling, onFailure: () => void) {
    const { rtp_capabilities } = await signaling.request("rtp_capabilities");
    // The handler cannot be detected without a browser user agent.
    const device = new Device({ handlerName: "Chrome111" });
    await device.load({ routerRtpCapabilities: rtp_capabilities });

    const options = await signaling.request("create_transport", { is_producer: true });
    const transport = device.createSendTransport({
        id: options.id,
        iceParameters: options.ice_parameters,
        iceCandidates: options.ice_candidates,
        dtlsParameters: options.dtls_parameters,
    });

    transport.on("connect", ({ dtlsParameters }, callback, errback) => {
        signaling.request("connect_transport", { is_producer: true, dtls_parameters: dtlsParameters })
            .then(() => callback(), errback);
    });
    transport.on("produce", ({ kind, rtpParameters }, callback, errback) => {
        signaling.request("produce", { kind, rtp_parameters: rtpParameters })
            .then(({ id }) => callback({ id }), errback);
    });
    transport.on("connectionstatechange", (state) => {
        console.log(`webrtc::connection > ${state}`);
        if (state === "failed") { onFailure(); }
    });

    return {
        publishAudio: () => publishAudio(transport),
        publishVideo: (frame: Uint8Array) => publishStill(transport, frame),
    };
}

/** Publishes an audio track and returns the function that feeds it PCM samples. */
async function publishAudio(transport: Transport) {
    const source = new wrtc.nonstandard.RTCAudioSource();
    await transport.produce({
        track: source.createTrack() as any,
        codecOptions: { opusStereo: true, opusMaxAverageBitrate: 128_000 },
    });

    return (samples: Int16Array) => source.onData({
        samples,
        sampleRate: SAMPLE_RATE,
        bitsPerSample: 16,
        channelCount: CHANNELS,
        numberOfFrames: FRAMES_PER_CHUNK,
    });
}

/** Publishes a video that keeps showing the latest picture until closed. */
async function publishStill(transport: Transport, data: Uint8Array): Promise<VideoStream> {
    const source = new wrtc.nonstandard.RTCVideoSource();
    const producer = await transport.produce({
        track: source.createTrack() as any,
        encodings: [{ maxBitrate: 1_000_000 }],
    });
    const frame = { width: CARD_WIDTH, height: CARD_HEIGHT, data };
    source.onFrame(frame);
    const timer = setInterval(() => source.onFrame(frame), FRAME_INTERVAL_MS);

    return {
        update(picture: Uint8Array) {
            frame.data = picture;
        },
        close() {
            clearInterval(timer);
            producer.close();
        },
    };
}
