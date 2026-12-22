import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ClientMessage,
  MetricKey,
  MetricScores,
  Role,
  RoomSnapshot,
  ServerMessage,
} from './shared/types';
import { KitchenEngine } from './game/KitchenEngine';
import { gameAudio } from './game/audio';
import { useVoiceChat } from './game/useVoiceChat';
import { TitleScreen } from './components/TitleScreen';
import { PlayerHud } from './components/PlayerHud';
import { AdminPanel } from './components/AdminPanel';
import { PeerEvalModal } from './components/PeerEvalModal';
import { AnalyticsModal } from './components/AnalyticsModal';
import { HowToPlayModal } from './components/HowToPlayModal';
import { LobbyScreen } from './components/LobbyScreen';
import { Play, RotateCcw } from 'lucide-react';

interface CalloutView {
  id: string;
  text: string;
  color: string;
  sx: number;
  sy: number;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KitchenEngine | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const [snap, setSnap] = useState<RoomSnapshot | null>(null);
  const [clientId, setClientId] = useState<string | null>(null);
  const [playerId, setPlayerId] = useState<string | null>(null);
  const [role, setRole] = useState<Role>('player');
  const [joined, setJoined] = useState(false);
  const [roomCode, setRoomCode] = useState('KAOS1');
  const [playerName, setPlayerName] = useState('Chef');
  const [muted, setMuted] = useState(false);
  const [followPlayerId, setFollowPlayerId] = useState<string | null>(null);
  const [callouts, setCallouts] = useState<CalloutView[]>([]);
  const [connError, setConnError] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);

  const localPlayerIdRef = useRef<string | null>(null);
  const isAdminRef = useRef(false);
  const followPlayerIdRef = useRef<string | null>(null);
  const localInputRef = useRef<{ mx: number; mz: number; seq: number }>({ mx: 0, mz: 0, seq: 0 });
  const inputSeqRef = useRef(0);
  const keysRef = useRef<Set<string>>(new Set());
  const pendingJoinRef = useRef<{ role: Role; name: string; roomCode: string } | null>(null);
  const autoStartRef = useRef<'none' | 'play' | 'admin'>('none');

  localPlayerIdRef.current = playerId;
  isAdminRef.current = role === 'admin';
  followPlayerIdRef.current = followPlayerId;

  const sendMessage = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const voice = useVoiceChat(sendMessage, clientId);
  const voiceHandlersRef = useRef(voice);
  voiceHandlersRef.current = voice;

  // Detect URL query params for room code and ?autostart=1|admin
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) setRoomCode(room.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'KAOS1');
    const auto = params.get('autostart');
    if (auto === '1') autoStartRef.current = 'play';
    else if (auto === 'admin') autoStartRef.current = 'admin';
  }, []);

  // Mount Three.js KitchenEngine once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const engine = new KitchenEngine({
      container,
      localPlayerIdRef,
      isAdminRef,
      followPlayerIdRef,
      localInputRef,
      onCalloutsChange: setCallouts,
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Connect WebSocket with auto-reconnect
  useEffect(() => {
    let closedByUnmount = false;
    let retryTimer = 0;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const url = `${proto}://${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        setConnError(null);
        const params = new URLSearchParams(window.location.search);
        const autoRoom =
          (params.get('room') || 'KAOS1').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) ||
          'KAOS1';
        const pending = pendingJoinRef.current;
        if (pending) {
          ws.send(
            JSON.stringify({
              type: 'join',
              roomCode: pending.roomCode,
              name: pending.name,
              role: pending.role,
            } satisfies ClientMessage)
          );
        } else if (autoStartRef.current === 'admin') {
          setRole('admin');
          setJoined(true);
          ws.send(JSON.stringify({ type: 'join', roomCode: autoRoom, name: 'Admin', role: 'admin' } satisfies ClientMessage));
          ws.send(JSON.stringify({ type: 'start_game', levelIndex: 0 } satisfies ClientMessage));
          autoStartRef.current = 'none';
        } else if (autoStartRef.current === 'play') {
          setRole('player');
          setJoined(true);
          ws.send(JSON.stringify({ type: 'join', roomCode: autoRoom, name: 'Lima', role: 'player' } satisfies ClientMessage));
          autoStartRef.current = 'none';
        } else {
          // Join the room in title phase so the live 3D kitchen renders behind the title screen.
          ws.send(JSON.stringify({ type: 'join', roomCode: autoRoom, name: 'Invitado', role: 'admin' } satisfies ClientMessage));
        }
      };

      ws.onmessage = (ev) => {
        let msg: ServerMessage;
        try {
          msg = JSON.parse(ev.data) as ServerMessage;
        } catch {
          return;
        }
        if (msg.type === 'welcome') {
          setClientId(msg.clientId);
          setPlayerId(msg.playerId);
          setRole(msg.role);
          setRoomCode(msg.roomCode);
        } else if (msg.type === 'snapshot') {
          setSnap(msg.state);
          engineRef.current?.updateSnapshot(msg.state);
        } else if (msg.type === 'rtc_peers') {
          voiceHandlersRef.current.handlePeersUpdate(msg.peers);
        } else if (msg.type === 'rtc_signal') {
          voiceHandlersRef.current.handleRtcSignal(msg.fromId, msg.signal);
        } else if (msg.type === 'error') {
          setConnError(msg.message);
        }
      };

      ws.onerror = () => {
        setConnError('Reconectando...');
      };

      ws.onclose = () => {
        if (!closedByUnmount) {
          retryTimer = window.setTimeout(connect, 1400);
        }
      };
    };

    connect();
    return () => {
      closedByUnmount = true;
      clearTimeout(retryTimer);
      wsRef.current?.close();
    };
  }, []);

  // Mirror phase state to <body data-state="...">
  useEffect(() => {
    if (!joined || !snap || snap.phase === 'title') {
      document.body.dataset.state = 'title';
    } else if (snap.phase === 'paused') {
      document.body.dataset.state = 'paused';
    } else if (snap.phase === 'peer_eval' || snap.phase === 'analytics') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [joined, snap]);

  const handleEnter = useCallback(
    (selectedRole: Role, name: string, code: string) => {
      gameAudio.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      keysRef.current.clear();
      pendingJoinRef.current = { role: selectedRole, name, roomCode: code };
      setRole(selectedRole);
      setPlayerName(name);
      setRoomCode(code);
      setJoined(true);
      setFollowPlayerId(null);
      sendMessage({ type: 'join', roomCode: code, name, role: selectedRole });
    },
    [sendMessage]
  );

  const handleLeave = useCallback(() => {
    pendingJoinRef.current = null;
    keysRef.current.clear();
    sendMessage({ type: 'leave' });
    voice.resetVoice();
    setPlayerId(null);
    setJoined(false);
    setFollowPlayerId(null);
    setShowHelp(false);
  }, [sendMessage, voice.resetVoice]);

  // Instant movement input dispatch on keydown/keyup + fast 35ms sync heartbeat
  useEffect(() => {
    const computeAxes = () => {
      const k = keysRef.current;
      let mx = 0;
      let mz = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) mx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) mx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) mz -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) mz += 1;
      localInputRef.current.mx = mx;
      localInputRef.current.mz = mz;
      return { mx, mz };
    };

    const sendAxes = (interact = false, dash = false, ping?: string) => {
      const { mx, mz } = computeAxes();
      inputSeqRef.current += 1;
      const seq = inputSeqRef.current;
      localInputRef.current.seq = seq;
      sendMessage({ type: 'input', moveX: mx, moveZ: mz, seq, interact, dash, ping });
    };

    const isMoveKey = (code: string) =>
      code === 'KeyW' || code === 'KeyA' || code === 'KeyS' || code === 'KeyD' ||
      code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      // Start from title screen via Enter/Space
      if (!joined && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleEnter('player', playerName || 'Chef', roomCode || 'KAOS1');
        return;
      }

      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (joined && role === 'admin') sendMessage({ type: 'pause_toggle' });
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        if (joined) voiceHandlersRef.current.toggleMic();
        return;
      }

      const wasDown = keysRef.current.has(e.code);
      keysRef.current.add(e.code);

      if (!e.repeat && (e.code === 'Space' || e.code === 'KeyE')) {
        e.preventDefault();
        gameAudio.unlock();
        sendAxes(true, false);
      } else if (!e.repeat && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
        sendAxes(false, true);
      } else if (!e.repeat && e.code === 'KeyC') {
        sendAxes(false, false, '¡Aquí!');
      } else if (!wasDown && isMoveKey(e.code)) {
        e.preventDefault();
        sendAxes(false, false);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
      if (isMoveKey(e.code)) {
        sendAxes(false, false);
      }
    };

    const clearAll = () => {
      keysRef.current.clear();
      localInputRef.current.mx = 0;
      localInputRef.current.mz = 0;
      inputSeqRef.current += 1;
      localInputRef.current.seq = inputSeqRef.current;
      sendMessage({ type: 'input', moveX: 0, moveZ: 0, seq: inputSeqRef.current });
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', clearAll);
    document.addEventListener('visibilitychange', clearAll);

    const interval = window.setInterval(() => {
      if (joined && role === 'player' && snap?.phase === 'playing') {
        if (localInputRef.current.mx !== 0 || localInputRef.current.mz !== 0) {
          sendAxes(false, false);
        }
      }
    }, 50);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', clearAll);
      document.removeEventListener('visibilitychange', clearAll);
      clearInterval(interval);
    };
  }, [handleEnter, joined, playerName, role, roomCode, sendMessage, snap?.phase]);

  const isAdmin = role === 'admin';

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    gameAudio.setMuted(next);
  };

  const handleSetScore = (targetId: string, metric: MetricKey, value: number) => {
    sendMessage({ type: 'admin_set_score', playerId: targetId, metric, value });
  };

  const handleApplySuggestion = (suggestionId: string, accept: boolean) => {
    sendMessage({ type: 'admin_apply_suggestion', suggestionId, accept });
  };

  const handleSubmitPeerEval = (ratings: Record<string, MetricScores>) => {
    sendMessage({ type: 'submit_peer_eval', ratings });
  };

  const showTitle = !joined || !snap;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#1b0e08]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={mountRef}
        data-testid="kitchen-canvas"
        className="fixed inset-0 w-full h-full z-0"
      />

      {/* World-projected floating callouts (+115, ¡Choque!, ¡Sin tocar!) */}
      {joined && snap?.phase === 'playing' && callouts.length > 0 && (
        <div className="fixed inset-0 z-[5] pointer-events-none overflow-hidden">
          {callouts.map((c) => (
            <div
              key={c.id}
              className="absolute -translate-x-1/2 -translate-y-1/2 font-display font-bold text-sm md:text-base whitespace-nowrap drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
              style={{
                left: `${c.sx}px`,
                top: `${c.sy}px`,
                color: c.color,
              }}
            >
              {c.text}
            </div>
          ))}
        </div>
      )}

      {/* Subtle connection warning */}
      {connError && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-40 px-3 py-1 rounded-lg bg-[#6b1414]/95 text-[#ffe8e8] text-xs font-bold">
          {connError}
        </div>
      )}

      {/* Title Screen */}
      {showTitle && (
        <TitleScreen
          defaultName={playerName}
          defaultRoom={roomCode}
          onEnter={handleEnter}
        />
      )}

      {/* Player waiting lobby (admin starts the match) */}
      {!showTitle && snap && snap.phase === 'title' && !isAdmin && (
        <LobbyScreen
          snap={snap}
          localPlayerId={playerId}
          micEnabled={voice.micEnabled}
          micMuted={voice.micMuted}
          speaking={voice.speaking}
          voiceError={voice.voiceError}
          peerCount={voice.peerCount}
          onToggleMic={voice.toggleMic}
          onLeave={handleLeave}
        />
      )}

      {/* Active Gameplay / Admin Spectator HUD */}
      {!showTitle && snap && snap.phase !== 'title' && (
        <>
          <PlayerHud
            snap={snap}
            localPlayerId={playerId}
            isAdmin={isAdmin}
            muted={muted}
            micEnabled={voice.micEnabled}
            micMuted={voice.micMuted}
            speaking={voice.speaking}
            voiceError={voice.voiceError}
            peerCount={voice.peerCount}
            onToggleMute={handleToggleMute}
            onToggleMic={voice.toggleMic}
            onTogglePause={() => sendMessage({ type: 'pause_toggle' })}
            onPing={() => sendMessage({ type: 'input', moveX: 0, moveZ: 0, ping: '¡Aquí!' })}
            onOpenEval={() => sendMessage({ type: 'open_peer_eval' })}
            onOpenHelp={() => setShowHelp(true)}
            onChangeLevel={(idx) => sendMessage({ type: 'change_level', levelIndex: idx })}
            onLeave={handleLeave}
          />

          {showHelp && <HowToPlayModal onClose={() => setShowHelp(false)} />}

          {/* Pause Modal */}
          {snap.phase === 'paused' && (
            <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#170904]/80">
              <div className="w-full max-w-xs p-6 rounded-3xl bg-[#2c150b] border-[3px] border-[#f7b924] shadow-2xl flex flex-col items-center gap-4">
                <h2 className="font-display font-bold text-3xl text-[#fff5e6]">Pausa</h2>
                {isAdmin ? (
                  <>
                    <button
                      type="button"
                      onClick={() => sendMessage({ type: 'pause_toggle' })}
                      className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-2xl bg-[#65c42e] text-[#17280a] font-display font-bold text-lg border-2 border-[#1a0b05] shadow-[0_4px_0_#1a0b05] cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      Continuar
                    </button>
                    <button
                      type="button"
                      onClick={() => sendMessage({ type: 'reset_room' })}
                      className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-[#3d1f11] text-[#ffe3bf] font-display font-bold text-sm cursor-pointer hover:bg-[#522a17]"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Reiniciar
                    </button>
                  </>
                ) : (
                  <p className="text-center text-xs font-bold text-[#ffdcb0]/85 leading-relaxed">
                    El admin pausó la partida. Esperá a que la reanude.
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleLeave}
                  className="text-xs font-bold text-[#ffd89e]/80 hover:text-[#fff6ea] cursor-pointer"
                >
                  Salir al inicio
                </button>
              </div>
            </div>
          )}

          {/* Peer Evaluation Modal */}
          {snap.phase === 'peer_eval' && (
            <PeerEvalModal
              snap={snap}
              localPlayerId={playerId}
              isAdmin={isAdmin}
              onSubmit={handleSubmitPeerEval}
              onSkip={() => sendMessage({ type: 'open_analytics' })}
              onLeave={handleLeave}
            />
          )}

          {/* Final Analytics Table */}
          {snap.phase === 'analytics' && (
            <AnalyticsModal
              snap={snap}
              isAdmin={isAdmin}
              onNextLevel={(lvl) => sendMessage({ type: 'change_level', levelIndex: lvl })}
              onResetAll={() => sendMessage({ type: 'reset_room' })}
              onResume={() => sendMessage({ type: 'start_game' })}
              onLeave={handleLeave}
            />
          )}
        </>
      )}

      {/* Admin Panel: lobby (title), live evaluation, and pause phases */}
      {!showTitle && snap && isAdmin && snap.phase !== 'peer_eval' && snap.phase !== 'analytics' && (
        <AdminPanel
          snap={snap}
          followPlayerId={followPlayerId}
          micEnabled={voice.micEnabled}
          micMuted={voice.micMuted}
          speaking={voice.speaking}
          voiceError={voice.voiceError}
          peerCount={voice.peerCount}
          onToggleMic={voice.toggleMic}
          onSetFollow={setFollowPlayerId}
          onSetScore={handleSetScore}
          onApplySuggestion={handleApplySuggestion}
          onTriggerCurse={() => sendMessage({ type: 'trigger_curse' })}
          onStartGame={(levelIndex) => sendMessage({ type: 'start_game', levelIndex })}
          onEndLevel={() => sendMessage({ type: 'end_level' })}
          onOpenAnalytics={() => sendMessage({ type: 'open_analytics' })}
          onLeave={handleLeave}
        />
      )}
    </main>
  );
}
