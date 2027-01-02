// Opus voice profile. 60 ms cuts packet frequency by two thirds compared to the usual
// 20 ms. Keep in-band FEC, and let DTX skip silence instead of gating quiet speech.
export function voiceSdp(sdp: string) {
  const opus = /^a=rtpmap:(\d+) opus\/48000/im.exec(sdp)?.[1];
  if (!opus) return sdp;
  const lines = sdp.split("\r\n");
  const prefix = `a=fmtp:${opus} `;
  const index = lines.findIndex((line) => line.startsWith(prefix));
  const params =
    index < 0
      ? []
      : lines[index]!.slice(prefix.length)
          .split(";")
          .filter((p) => p && !/^\s*(usedtx|maxaveragebitrate|stereo)=/i.test(p));
  params.push("usedtx=1", "maxaveragebitrate=12000", "stereo=0");
  const fmtp = prefix + params.join(";");
  if (index < 0) lines.splice(lines.length - 1, 0, fmtp);
  else lines[index] = fmtp;
  const ptime = lines.findIndex((line) => line.startsWith("a=ptime:"));
  const max = Number(/^a=maxptime:(\d+)/m.exec(sdp)?.[1] ?? 60);
  // 60 ms is the largest native Opus frame. Respect shorter peer limits.
  const duration = max >= 60 ? 60 : max >= 40 ? 40 : null;
  if (duration) {
    if (ptime < 0) lines.splice(lines.length - 1, 0, `a=ptime:${duration}`);
    else lines[ptime] = `a=ptime:${duration}`;
  }
  return lines.join("\r\n");
}

// Gather ICE candidates before sending the description, so Convex only carries two
// short-lived messages per pair. A new session ID starts a fresh negotiation.
export function connectPeer(
  stream: MediaStream | undefined,
  iceServers: RTCIceServer[],
  offerer: boolean,
  send: (sdp: string) => Promise<unknown>,
  failed: () => void,
  playbackChanged: () => void,
) {
  const pc = new RTCPeerConnection({ iceServers, iceTransportPolicy: iceServers.length ? "relay" : "all" });
  const audio = new Audio();
  let closed = false;
  let received = false;
  let timeout = setTimeout(failed, 30_000);
  pc.onconnectionstatechange = () => {
    if (closed) return;
    if (pc.connectionState === "connected") clearTimeout(timeout);
    if (pc.connectionState === "failed") failed();
    if (pc.connectionState === "disconnected") {
      clearTimeout(timeout);
      timeout = setTimeout(failed, 8000);
    }
  };
  let blocked = false;
  const play = async () => {
    if (closed || !audio.srcObject) return;
    try {
      await audio.play();
      blocked = false;
    } catch (error) {
      if (closed) return;
      if (!(error instanceof DOMException && error.name === "NotAllowedError")) return failed();
      blocked = true;
    }
    if (!closed) playbackChanged();
  };
  pc.ontrack = ({ track }) => {
    if (closed || track.kind !== "audio") return;
    audio.srcObject = new MediaStream([track]);
    void play();
  };
  // Reserve a sender without requesting a microphone. A listener can then
  // start speaking on the same connection without a second SDP exchange.
  let track = stream?.getAudioTracks()[0] ?? null;
  let sender: RTCRtpSender | undefined;
  if (track && stream) sender = pc.addTrack(track, stream);
  else if (offerer) sender = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
  const setTrack = (next: MediaStreamTrack | null) => {
    track = next;
    void sender?.replaceTrack(track).catch(() => {
      if (!closed) failed();
    });
  };
  if (track && !track.enabled) setTrack(null);
  const negotiate = async (sdp?: string) => {
    if (sdp) await pc.setRemoteDescription({ type: offerer ? "answer" : "offer", sdp });
    if (closed || (offerer && sdp)) return;
    if (!sender) {
      // Reuse the transceiver created by the remote offer.
      const audioChannel = pc.getTransceivers().find((t) => t.receiver.track.kind === "audio");
      if (!audioChannel) return failed();
      audioChannel.direction = "sendrecv";
      sender = audioChannel.sender;
      if (track) await sender.replaceTrack(track);
    }
    await pc.setLocalDescription();
    if (pc.iceGatheringState !== "complete") {
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 4500);
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") {
            clearTimeout(timer);
            resolve();
          }
        };
      });
    }
    if (!closed && pc.localDescription) await send(voiceSdp(pc.localDescription.sdp));
  };
  const error = () => {
    if (!closed) failed();
  };
  if (offerer) void negotiate().catch(error);
  return {
    audio,
    pc,
    setTrack,
    play,
    isBlocked: () => blocked && !audio.muted,
    receive(sdp: string) {
      if (received) return;
      received = true;
      void negotiate(sdp).catch(error);
    },
    close() {
      closed = true;
      clearTimeout(timeout);
      pc.close();
      audio.pause();
      audio.srcObject = null;
    },
  };
}
