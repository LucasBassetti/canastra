import { useConvex } from "convex/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import { t } from "../../i18n/pt-BR";
import { getToken } from "../../lib/session";
import type { MicState } from "./Microphone";
import { connectPeer } from "./peer";

type Peer = ReturnType<typeof connectPeer> & { seat: number };
type Session = Id<"voiceSessions">;

export function useVoice(gameId: Id<"games">, code: string, seat: number, canTalk: boolean) {
  const client = useConvex();
  const [state, setState] = useState<MicState>("off");
  const [message, setMessage] = useState("");
  const [speaking, setSpeaking] = useState(new Set<number>());
  const [participants, setParticipants] = useState<number[]>([]);
  const [silenced, setSilenced] = useState<number[]>([]);
  const call = useRef<{
    stop: () => void;
    stream?: MediaStream;
    peers: Map<Session, Peer>;
    muted: Set<number>;
  } | null>(null);

  const leave = useCallback((notice = "") => {
    call.current?.stop();
    call.current = null;
    setState("off");
    setSpeaking(new Set());
    setParticipants([]);
    setSilenced([]);
    setMessage(notice);
  }, []);
  useEffect(() => {
    const stop = () => leave();
    window.addEventListener("pagehide", stop);
    return () => {
      window.removeEventListener("pagehide", stop);
      stop();
    };
  }, [leave]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 7000);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!canTalk) leave();
  }, [canTalk, leave]);

  const toggle = () => {
    if (!canTalk) return;
    const active = call.current;
    if (active) {
      const mic = active.stream?.getAudioTracks()[0];
      if (!mic || state === "joining") return;
      mic.enabled = !mic.enabled;
      for (const peer of active.peers.values()) peer.setMuted(!mic.enabled);
      setState(mic.enabled ? "live" : "muted");
      setMessage(mic.enabled ? t.voice.live : t.voice.muted);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection)
      return setMessage(t.voice.unavailable);
    const token = getToken();
    const peers = new Map<Session, Peer>();
    let stopped = false;
    let cleanup: (() => void) | undefined;
    let stream: MediaStream | undefined;
    let lastRetry = 0;
    const muted = new Set<number>();
    const release = (id: Session) => void client.mutation(api.voice.leave, { token, id }).catch(() => {});
    call.current = {
      peers,
      muted,
      stop() {
        stopped = true;
        cleanup?.();
        for (const track of stream?.getTracks() ?? []) track.stop();
      },
    };
    const start = async () => {
      setState("joining");
      const result = await client.action(api.voice.join, { token, gameId, code });
      if (result.status !== "ok") {
        if (!stopped) leave(result.status === "limit" ? t.voice.limit : t.voice.unavailable);
        return;
      }
      const { id, iceServers } = result;
      if (stopped) return release(id);
      cleanup = () => release(id);
      if (!stream) {
        try {
          const input = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          if (stopped) {
            for (const track of input.getTracks()) track.stop();
            return;
          }
          stream = input;
          call.current!.stream = input;
          input.getAudioTracks()[0]!.onended = () => {
            if (!stopped) leave(t.voice.permission);
          };
        } catch {
          if (!stopped) leave(t.voice.permission);
          return;
        }
      }
      // Peers may start negotiation only after microphone permission is granted.
      const ready = await client.mutation(api.voice.renew, { token, id });
      if (stopped) return;
      if (ready !== "ok") return leave(ready === "limit" ? t.voice.limit : t.voice.failed);
      const local = stream;
      const live = local.getAudioTracks()[0]!.enabled;
      setState(live ? "live" : "muted");
      setMessage(live ? t.voice.live : t.voice.muted);
      let disposed = false;
      const retry = () => {
        if (disposed) return;
        if (Date.now() - lastRetry < 60_000) return leave(t.voice.failed);
        lastRetry = Date.now();

        cleanup?.();
        cleanup = undefined;
        setMessage(t.voice.reconnect);
        void start().catch(error);
      };
      const received = new Set<Session>();
      const watch = client.watchQuery(api.voice.listen, { token, id });
      const update = () => {
        if (disposed) return;
        try {
          const list = watch.localQueryResult();
          if (!list) return;
          if (typeof list === "string") return leave(list === "limit" ? t.voice.limit : t.voice.failed);
          for (const [key, peer] of peers) {
            if (!list.some((p) => p.id === key)) {
              peer.close();
              peers.delete(key);
            }
          }
          for (const p of list) {
            let peer = peers.get(p.id);
            if (!peer) {
              const connection = connectPeer(
                local,
                iceServers,
                seat < p.seat,
                (sdp) => client.mutation(api.voice.signal, { token, id, to: p.id, sdp }),
                retry,
              );
              peer = { ...connection, seat: p.seat };
              peer.audio.muted = muted.has(p.seat);
              peers.set(p.id, peer);
            }
            if (p.sdp) {
              peer.receive(p.sdp);
              received.add(p.id);
            }
          }
          setParticipants(list.map((p) => p.seat));
        } catch {
          retry();
        }
      };
      const unsubscribe = watch.onUpdate(update);
      let lastBeat = Date.now();
      const beat = setInterval(() => {
        if (Date.now() - lastBeat > 90_000) return leave(t.voice.failed);
        const ack = [...received];
        received.clear();
        void client
          .mutation(api.voice.renew, { token, id, ack })
          .then((status) => {
            if (disposed) return;
            if (status !== "ok") return leave(status === "limit" ? t.voice.limit : t.voice.failed);
            lastBeat = Date.now();
          })
          .catch(retry);
      }, 40_000);
      // Bridge brief pauses between syllables so the avatar doesn't blink.
      let previousSample = new Set<number>();
      const meter = setInterval(async () => {
        const next = new Set<number>();
        await Promise.all(
          Array.from(peers.values(), async (peer) => {
            const stats = await peer.pc.getStats().catch(() => null);
            stats?.forEach((row) => {
              if (row.audioLevel > 0.03) {
                if (row.type === "inbound-rtp" && !peer.audio.muted) next.add(peer.seat);
                if (row.type === "media-source" && local.getAudioTracks()[0]?.enabled) next.add(seat);
              }
            });
          }),
        );
        if (disposed) return;
        const visible = new Set([...previousSample, ...next]);
        previousSample = next;
        setSpeaking((old) =>
          old.size === visible.size && [...visible].every((n) => old.has(n)) ? old : visible,
        );
      }, 250);
      cleanup = () => {
        disposed = true;
        clearInterval(meter);
        clearInterval(beat);
        unsubscribe();
        for (const peer of peers.values()) peer.close();
        peers.clear();
        release(id);
      };
      update();
    };
    const error = () => {
      if (!stopped) leave(t.voice.failed);
    };
    setMessage("");
    void start().catch(error);
  };

  function listen(other: number, on: boolean) {
    if (on) call.current?.muted.delete(other);
    else call.current?.muted.add(other);
    for (const peer of call.current?.peers.values() ?? []) if (peer.seat === other) peer.audio.muted = !on;
    setSilenced((old) => (on ? old.filter((n) => n !== other) : [...old, other]));
  }
  return {
    state,
    toggle,
    message,
    dismiss: () => setMessage(""),
    leave,
    participants,
    silenced,
    listen,
    speaking,
  };
}
