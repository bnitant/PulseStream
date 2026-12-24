import { useCallback, useEffect, useRef, useState } from "react";
import { connectSignalingRoom } from "../utils/signaling";

export type HouseRole = "N" | "R";
export type SocialAction = "hold-hands" | "hug" | "sit-sofa" | "sit-jhula" | "hi" | "bye" | "love-you";
type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export interface HousePresence {
  [key: string]: JsonValue;
  role: HouseRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pose: "walk" | "sofa" | "jhula" | "stand";
  action: SocialAction | null;
  sentAt: number;
}
type Packet =
  | ({ [key: string]: JsonValue } & { kind: "presence"; value: HousePresence })
  | ({ [key: string]: JsonValue } & { kind: "request"; action: SocialAction })
  | ({ [key: string]: JsonValue } & { kind: "accept"; action: SocialAction })
  | ({ [key: string]: JsonValue } & { kind: "emote"; action: SocialAction })
  | ({ [key: string]: JsonValue } & { kind: "release"; action: null });

// Deliberately one shared, public N/R room as requested (not a private room code).
const HOUSE_ROOM = "pulsestream-house-n-r-open-v1";

export function useHouseRoom(role: HouseRole | null) {
  const [connected, setConnected] = useState(false);
  const [remote, setRemote] = useState<HousePresence | null>(null);
  const [pending, setPending] = useState<SocialAction | null>(null);
  const [activeAction, setActiveAction] = useState<SocialAction | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const roomRef = useRef<ReturnType<typeof connectSignalingRoom> | null>(null);
  const sendRef = useRef<((packet: Packet, peerId?: string) => Promise<unknown>) | null>(null);
  const peerRef = useRef<string | null>(null);
  const presenceRef = useRef<HousePresence | null>(null);
  const micRef = useRef<MediaStream | null>(null);
  const audioRefs = useRef(new Map<string, HTMLAudioElement>());

  useEffect(() => {
    if (!role) return;
    const room = connectSignalingRoom(HOUSE_ROOM, "nostr");
    roomRef.current = room;
    const [send, receive] = room.makeAction<Packet>("hpresence");
    sendRef.current = send;
    receive((packet, peerId) => {
      if (packet.kind === "presence" && packet.value.role !== role) {
        peerRef.current = peerId;
        setRemote(packet.value);
        setConnected(true);
      } else if (packet.kind === "request" && peerId !== peerRef.current) {
        setPending(packet.action);
      } else if (packet.kind === "accept") {
        setActiveAction(packet.action);
        setPending(null);
      } else if (packet.kind === "release") {
        setActiveAction(null);
      } else if (packet.kind === "emote" && packet.action !== "hold-hands" && packet.action !== "hug" && packet.action !== "sit-sofa" && packet.action !== "sit-jhula") {
        setActiveAction(packet.action);
        window.setTimeout(() => setActiveAction(null), packet.action === "love-you" ? 3600 : 1800);
      }
    });
    room.onPeerJoin((peerId) => {
      if (presenceRef.current) void send({ kind: "presence", value: presenceRef.current }, peerId);
      if (micRef.current) room.addStream(micRef.current, peerId, { kind: "house-mic" });
    });
    room.onPeerLeave((peerId) => {
      if (peerRef.current === peerId) {
        peerRef.current = null;
        setRemote(null);
        setConnected(false);
        setActiveAction(null);
      }
      const audio = audioRefs.current.get(peerId);
      if (audio) { audio.pause(); audio.srcObject = null; audioRefs.current.delete(peerId); }
    });
    room.onPeerStream((stream, peerId) => {
      const audio = audioRefs.current.get(peerId) ?? new Audio();
      audio.autoplay = true;
      audio.srcObject = stream;
      audio.play().catch(() => undefined);
      audioRefs.current.set(peerId, audio);
    });
    return () => {
      micRef.current?.getTracks().forEach((track) => track.stop());
      micRef.current = null;
      audioRefs.current.forEach((audio) => { audio.pause(); audio.srcObject = null; });
      audioRefs.current.clear();
      room.leave();
      roomRef.current = null;
      sendRef.current = null;
      peerRef.current = null;
      setConnected(false);
      setRemote(null);
      setMicEnabled(false);
    };
  }, [role]);

  const sendPresence = useCallback((value: HousePresence) => {
    presenceRef.current = value;
    if (sendRef.current) void sendRef.current({ kind: "presence", value }, peerRef.current ?? undefined);
  }, []);
  const requestAction = useCallback((action: SocialAction) => {
    if (sendRef.current && peerRef.current) void sendRef.current({ kind: "request", action }, peerRef.current);
  }, []);
  const acceptAction = useCallback(() => {
    if (!pending || !sendRef.current || !peerRef.current) return;
    setActiveAction(pending);
    void sendRef.current({ kind: "accept", action: pending }, peerRef.current);
    setPending(null);
    if (pending === "hi" || pending === "bye" || pending === "love-you") window.setTimeout(() => setActiveAction(null), 1800);
  }, [pending]);
  const dismissRequest = useCallback(() => setPending(null), []);
  const releaseAction = useCallback(() => {
    setActiveAction(null);
    if (sendRef.current && peerRef.current) void sendRef.current({ kind: "release", action: null }, peerRef.current);
  }, []);
  const emote = useCallback((action: "hi" | "bye" | "love-you") => {
    setActiveAction(action);
    if (sendRef.current && peerRef.current) void sendRef.current({ kind: "emote", action }, peerRef.current);
    window.setTimeout(() => setActiveAction(null), action === "love-you" ? 3600 : 1800);
  }, []);
  const toggleMic = useCallback(async () => {
    if (micRef.current) {
      micRef.current.getTracks().forEach((track) => track.stop());
      micRef.current = null;
      setMicEnabled(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !roomRef.current) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false });
    micRef.current = stream;
    roomRef.current.addStream(stream, peerRef.current, { kind: "house-mic" });
    setMicEnabled(true);
  }, []);
  return { connected, remote, pending, activeAction, micEnabled, sendPresence, requestAction, acceptAction, dismissRequest, releaseAction, emote, toggleMic };
}
