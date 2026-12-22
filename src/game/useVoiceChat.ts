import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientMessage, Role } from '../shared/types';

export interface VoicePeer {
  id: string;
  name: string;
  role: Role;
}

/**
 * Public STUN servers used for NAT traversal. Most home/mobile networks connect
 * directly peer-to-peer; WebRTC mesh keeps latency low for up to 4 chefs.
 */
const ICE_SERVERS: RTCIceServer[] = [
  {
    urls: [
      'stun:stun.l.google.com:19302',
      'stun:stun1.l.google.com:19302',
      'stun:stun2.l.google.com:19302',
      'stun:global.stun.twilio.com:3478',
    ],
  },
];

interface PeerEntry {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement | null;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  remoteDescriptionSet: boolean;
  pendingCandidates: RTCIceCandidateInit[];
}

/**
 * Real WebRTC mesh voice chat signaled over the room WebSocket server.
 * Uses the "perfect negotiation" pattern so microphones can be enabled at any
 * time (before or after peers join) without glare or lost audio tracks.
 * Gracefully degrades when the browser has no microphone hardware or permission is denied.
 */
export function useVoiceChat(
  sendMessage: (msg: ClientMessage) => void,
  clientId: string | null
) {
  const [micEnabled, setMicEnabled] = useState(false);
  const [micMuted, setMicMuted] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [peers, setPeers] = useState<VoicePeer[]>([]);

  const localStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const peersMapRef = useRef<Map<string, PeerEntry>>(new Map());
  const peersListRef = useRef<VoicePeer[]>([]);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micMutedRef = useRef(true);
  const speakingRef = useRef(false);
  const micEnabledRef = useRef(false);
  const clientIdRef = useRef<string | null>(clientId);
  const sendMessageRef = useRef(sendMessage);

  clientIdRef.current = clientId;
  sendMessageRef.current = sendMessage;

  const signal = useCallback((targetId: string, payload: unknown) => {
    sendMessageRef.current({ type: 'rtc_signal', targetId, signal: payload });
  }, []);

  const playAudio = useCallback((audio: HTMLAudioElement) => {
    const attempt = audio.play();
    if (attempt && typeof attempt.catch === 'function') {
      attempt.catch(() => {
        // Autoplay can still be blocked before the first gesture; retried on pointerdown.
      });
    }
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const entry = peersMapRef.current.get(peerId);
    if (entry) {
      entry.pc.onnegotiationneeded = null;
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
      peersMapRef.current.delete(peerId);
      if (entry.audio) {
        entry.audio.srcObject = null;
        entry.audio.remove();
      }
    }
  }, []);

  const attachLocalTracks = useCallback((entry: PeerEntry, peerId: string) => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const senders = entry.pc.getSenders();
    for (const track of stream.getAudioTracks()) {
      if (!senders.some((sender) => sender.track === track)) {
        entry.pc.addTrack(track, stream);
      }
    }
  }, []);

  const ensurePeer = useCallback(
    (peerId: string): PeerEntry | null => {
      if (!peerId || peerId === clientIdRef.current) return null;
      const existing = peersMapRef.current.get(peerId);
      if (existing) return existing;

      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      const entry: PeerEntry = {
        pc,
        audio: null,
        polite: (clientIdRef.current || '') > peerId,
        makingOffer: false,
        ignoreOffer: false,
        remoteDescriptionSet: false,
        pendingCandidates: [],
      };
      peersMapRef.current.set(peerId, entry);

      attachLocalTracks(entry, peerId);

      pc.onnegotiationneeded = async () => {
        try {
          entry.makingOffer = true;
          const offer = await pc.createOffer();
          if (pc.signalingState !== 'stable') return;
          await pc.setLocalDescription(offer);
          signal(peerId, { sdp: pc.localDescription });
        } catch {
          // Negotiation can be superseded by a simultaneous remote offer.
        } finally {
          entry.makingOffer = false;
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          signal(peerId, { candidate: event.candidate });
        }
      };

      pc.ontrack = (event) => {
        let audio = entry.audio;
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.dataset.voicePeer = peerId;
          audio.style.display = 'none';
          document.body.appendChild(audio);
          entry.audio = audio;
        }
        const remoteStream = event.streams[0] || new MediaStream([event.track]);
        audio.srcObject = remoteStream;
        playAudio(audio);
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed') {
          // Drop the broken transport; a mic toggle or peer update recreates it cleanly.
          closePeer(peerId);
          if (micEnabledRef.current) {
            window.setTimeout(() => {
              if (micEnabledRef.current && peersListRef.current.some((p) => p.id === peerId)) {
                ensurePeer(peerId);
              }
            }, 900);
          }
        }
      };

      return entry;
    },
    [attachLocalTracks, closePeer, playAudio, signal]
  );

  const syncPeersWithConnections = useCallback(
    (peerList: VoicePeer[]) => {
      peersListRef.current = peerList;
      if (!clientIdRef.current) return;
      const alive = new Set(peerList.map((p) => p.id));
      for (const existing of Array.from(peersMapRef.current.keys())) {
        if (!alive.has(existing)) closePeer(existing);
      }
      for (const p of peerList) {
        if (p.id !== clientIdRef.current && !peersMapRef.current.has(p.id)) {
          // Establish the transport eagerly so late microphone activation only needs renegotiation.
          ensurePeer(p.id);
        }
      }
    },
    [closePeer, ensurePeer]
  );

  const handlePeersUpdate = useCallback(
    (peerList: VoicePeer[]) => {
      setPeers(peerList);
      syncPeersWithConnections(peerList);
    },
    [syncPeersWithConnections]
  );

  const flushPendingCandidates = useCallback(async (entry: PeerEntry) => {
    const queued = entry.pendingCandidates.splice(0);
    for (const candidate of queued) {
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Stale candidate for a previous negotiation; safe to ignore.
      }
    }
  }, []);

  const handleRtcSignal = useCallback(
    async (fromId: string, rawSignal: unknown) => {
      const s = rawSignal as {
        sdp?: RTCSessionDescriptionInit;
        candidate?: RTCIceCandidateInit;
      };
      const entry = ensurePeer(fromId);
      if (!entry) return;
      const pc = entry.pc;

      try {
        if (s.sdp) {
          const description = new RTCSessionDescription(s.sdp);
          const offerCollision =
            description.type === 'offer' &&
            (entry.makingOffer || pc.signalingState !== 'stable');

          entry.ignoreOffer = !entry.polite && offerCollision;
          if (entry.ignoreOffer) return;

          if (offerCollision && entry.polite) {
            // Polite peer rolls back its own offer and accepts the remote one.
            await pc.setLocalDescription({ type: 'rollback' });
          }

          await pc.setRemoteDescription(description);
          entry.remoteDescriptionSet = true;
          await flushPendingCandidates(entry);

          if (description.type === 'offer') {
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            signal(fromId, { sdp: pc.localDescription });
          }
        } else if (s.candidate) {
          if (entry.remoteDescriptionSet) {
            await pc.addIceCandidate(new RTCIceCandidate(s.candidate));
          } else {
            entry.pendingCandidates.push(s.candidate);
          }
        }
      } catch {
        // Ignore negotiation races; the next offer/answer exchange recovers.
      }
    },
    [ensurePeer, flushPendingCandidates, signal]
  );

  const applyMicState = useCallback(() => {
    const nextMuted = !micEnabledRef.current ? true : micMutedRef.current;
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getAudioTracks()) {
        track.enabled = micEnabledRef.current && !nextMuted;
      }
    }
  }, []);

  const toggleMic = useCallback(async () => {
    setVoiceError(null);

    if (!micEnabledRef.current) {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setVoiceError('Micrófono no disponible');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        localStreamRef.current = stream;
        micEnabledRef.current = true;
        micMutedRef.current = false;
        setMicEnabled(true);
        setMicMuted(false);
        applyMicState();
        sendMessageRef.current({ type: 'voice_state', micMuted: false, speaking: false });

        // Speaking level meter
        const AC =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          try {
            const ctx = new AC();
            audioCtxRef.current = ctx;
            const src = ctx.createMediaStreamSource(stream);
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 256;
            src.connect(analyser);
            analyserRef.current = analyser;
          } catch {
            analyserRef.current = null;
          }
        }

        // Attach tracks to every known peer; onnegotiationneeded renegotiates automatically.
        for (const p of peersListRef.current) {
          if (p.id === clientIdRef.current) continue;
          const entry = ensurePeer(p.id);
          if (entry) attachLocalTracks(entry, p.id);
        }
      } catch {
        setVoiceError('Sin permiso de mic');
      }
      return;
    }

    const nextMuted = !micMutedRef.current;
    micMutedRef.current = nextMuted;
    setMicMuted(nextMuted);
    applyMicState();
    if (nextMuted) {
      speakingRef.current = false;
      setSpeaking(false);
    }
    sendMessageRef.current({ type: 'voice_state', micMuted: nextMuted, speaking: false });
  }, [applyMicState, attachLocalTracks, ensurePeer]);

  // Keep the client id in sync: once welcome arrives, prepare connections for known peers.
  useEffect(() => {
    clientIdRef.current = clientId;
    if (clientId) {
      syncPeersWithConnections(peersListRef.current);
    }
  }, [clientId, syncPeersWithConnections]);

  // Unlock remote audio playback on the first user interaction (autoplay policies).
  useEffect(() => {
    const unlock = () => {
      for (const entry of peersMapRef.current.values()) {
        if (entry.audio) playAudio(entry.audio);
      }
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [playAudio]);

  // Monitor speaking activity cleanly
  useEffect(() => {
    if (!micEnabled) return;
    const data = new Uint8Array(64);
    const id = window.setInterval(() => {
      if (!analyserRef.current || micMutedRef.current) return;
      analyserRef.current.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      const avg = sum / data.length;
      const nowSpeaking = avg > 24;
      if (nowSpeaking !== speakingRef.current) {
        speakingRef.current = nowSpeaking;
        setSpeaking(nowSpeaking);
        sendMessageRef.current({
          type: 'voice_state',
          micMuted: micMutedRef.current,
          speaking: nowSpeaking,
        });
      }
    }, 180);
    return () => clearInterval(id);
  }, [micEnabled]);

  const resetVoice = useCallback(() => {
    micEnabledRef.current = false;
    micMutedRef.current = true;
    speakingRef.current = false;
    setMicEnabled(false);
    setMicMuted(true);
    setSpeaking(false);
    setVoiceError(null);
    setPeers([]);
    peersListRef.current = [];
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
    }
    for (const id of Array.from(peersMapRef.current.keys())) closePeer(id);
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
  }, [closePeer]);

  useEffect(() => {
    return () => {
      micEnabledRef.current = false;
      if (localStreamRef.current) {
        for (const t of localStreamRef.current.getTracks()) t.stop();
        localStreamRef.current = null;
      }
      for (const id of Array.from(peersMapRef.current.keys())) closePeer(id);
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [closePeer]);

  return {
    micEnabled,
    micMuted,
    speaking,
    voiceError,
    peerCount: Math.max(0, peers.length - 1),
    toggleMic,
    resetVoice,
    handlePeersUpdate,
    handleRtcSignal,
  };
}
