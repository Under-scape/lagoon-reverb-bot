import wrtc from "@roamhq/wrtc";
import { Device } from "mediasoup-client";
import type { Signaling } from "./signaling";
import { CHANNELS, SAMPLE_RATE, FRAMES_PER_CHUNK } from "./audio";

// mediasoup-client expects the browser's WebRTC globals.
Object.assign(globalThis, {
    RTCPeerConnection: wrtc.RTCPeerConnection,
    RTCSessionDescription: wrtc.RTCSessionDescription,
    RTCIceCandidate: wrtc.RTCIceCandidate,
    MediaStream: wrtc.MediaStream,
    MediaStreamTrack: wrtc.MediaStreamTrack,
    RTCRtpTransceiver: wrtc.RTCRtpTransceiver,
});

/** Publishes an audio track in the room and returns the function that feeds it PCM samples. */
export async function publishAudio(signaling: Signaling, onFailure: () => void) {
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
