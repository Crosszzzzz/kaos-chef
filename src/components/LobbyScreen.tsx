import { LogOut, Mic, MicOff, Users } from 'lucide-react';
import { RoomSnapshot } from '../shared/types';

interface LobbyScreenProps {
  snap: RoomSnapshot;
  localPlayerId: string | null;
  micEnabled: boolean;
  micMuted: boolean;
  speaking: boolean;
  voiceError: string | null;
  peerCount: number;
  onToggleMic: () => void;
  onLeave: () => void;
}

export function LobbyScreen({
  snap,
  localPlayerId,
  micEnabled,
  micMuted,
  speaking,
  voiceError,
  peerCount,
  onToggleMic,
  onLeave,
}: LobbyScreenProps) {
  return (
    <div
      data-testid="player-lobby"
      className="fixed inset-0 z-10 pointer-events-none flex items-center justify-center p-4"
    >
      <div className="pointer-events-auto w-full max-w-md rounded-3xl glass-panel p-5 flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-200/90">
              Sala de espera
            </div>
            <h2 className="font-display font-bold text-2xl text-white leading-tight">
              Esperando al anfitrión…
            </h2>
          </div>
          <div className="px-3 py-1.5 rounded-xl glass-subpanel text-center shrink-0">
            <div className="text-[9px] font-bold uppercase tracking-wider text-white/60 leading-none">
              Sala
            </div>
            <div className="font-mono-num font-bold text-lg text-white leading-tight">
              {snap.roomCode}
            </div>
          </div>
        </div>

        <p className="text-xs font-bold text-white/70 leading-snug">
          El admin inicia la partida y termina cada nivel. Mientras tanto podés probar el micrófono
          con tu equipo.
        </p>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/75 px-0.5">
            <span className="inline-flex items-center gap-1">
              <Users className="w-3 h-3 text-sky-200" />
              Chefs en la sala
            </span>
            <span className="font-mono-num">{snap.players.length}</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {snap.players.length === 0 && (
              <span className="text-[11px] font-bold text-white/55">Conectando chef…</span>
            )}
            {snap.players.map((p) => (
              <span
                key={p.id}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-subpanel text-xs font-bold text-white"
              >
                <span
                  className="w-3 h-3 rounded-full border-2 border-white/70"
                  style={{ backgroundColor: p.color }}
                />
                <span className="max-w-[120px] truncate">{p.name}</span>
                {p.id === localPlayerId && (
                  <span className="text-[9px] font-bold uppercase tracking-wide text-sky-200">
                    Tú
                  </span>
                )}
                {p.speaking && !p.micMuted && (
                  <Mic className="w-3 h-3 text-emerald-300" aria-label="Hablando" />
                )}
              </span>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMic}
            aria-label={micMuted || !micEnabled ? 'Activar micrófono' : 'Silenciar micrófono'}
            className={`flex-1 inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl border-2 font-display font-bold text-xs cursor-pointer transition-colors whitespace-nowrap ${
              !micMuted && micEnabled
                ? speaking
                  ? 'bg-[#22c55e] border-[#113d1c] text-[#09210e]'
                  : 'bg-[#1f4d2d]/95 border-[#4ade80] text-[#dcfce7]'
                : 'glass-btn'
            }`}
          >
            {micMuted || !micEnabled ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>
              {voiceError
                ? voiceError
                : micMuted || !micEnabled
                  ? 'Activar voz'
                  : speaking
                    ? `Hablando (${peerCount})`
                    : `Voz activa (${peerCount})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl glass-btn font-display font-bold text-xs cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Salir
          </button>
        </div>
      </div>
    </div>
  );
}
