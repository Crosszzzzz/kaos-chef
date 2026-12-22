import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  LogOut,
  Mic,
  MicOff,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { MetricKey, RoomSnapshot } from '../shared/types';
import { LEVELS } from '../shared/levels';

interface AdminPanelProps {
  snap: RoomSnapshot;
  followPlayerId: string | null;
  micEnabled: boolean;
  micMuted: boolean;
  speaking: boolean;
  voiceError: string | null;
  peerCount: number;
  onToggleMic: () => void;
  onSetFollow: (playerId: string | null) => void;
  onSetScore: (playerId: string, metric: MetricKey, value: number) => void;
  onApplySuggestion: (suggestionId: string, accept: boolean) => void;
  onTriggerCurse: () => void;
  onStartGame: (levelIndex: number) => void;
  onEndLevel: () => void;
  onOpenAnalytics: () => void;
  onLeave: () => void;
}

const METRIC_META: Record<MetricKey, { label: string; color: string; bg: string }> = {
  leadership: { label: 'Liderazgo', color: '#86efac', bg: 'rgba(134,239,172,0.24)' },
  stress: { label: 'Estrés', color: '#fde68a', bg: 'rgba(253,230,138,0.24)' },
  conflict: { label: 'Conflictos', color: '#fda4af', bg: 'rgba(253,164,175,0.26)' },
};

export function AdminPanel({
  snap,
  followPlayerId,
  micEnabled,
  micMuted,
  speaking,
  voiceError,
  peerCount,
  onToggleMic,
  onSetFollow,
  onSetScore,
  onApplySuggestion,
  onTriggerCurse,
  onStartGame,
  onEndLevel,
  onOpenAnalytics,
  onLeave,
}: AdminPanelProps) {
  const [open, setOpen] = useState(true);
  const [lobbyLevel, setLobbyLevel] = useState(snap.levelIndex);
  const isLobby = snap.phase === 'title';

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir panel de administrador"
        className="fixed right-4 top-1/2 -translate-y-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-3 rounded-2xl glass-panel font-display font-bold text-xs hover:brightness-110 cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4 text-sky-200" />
        <span className="hidden sm:inline">Admin</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Panel de evaluación del administrador"
      className="fixed right-3 top-16 bottom-14 w-[318px] max-w-[92vw] z-20 flex flex-col rounded-3xl glass-panel overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-white/[0.06] border-b border-white/15">
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center justify-center w-6 h-6 rounded-lg glass-subpanel shrink-0">
            <Eye className="w-3.5 h-3.5 text-sky-200" />
          </span>
          <h2 className="font-display font-bold text-sm text-white truncate">
            {isLobby ? `Lobby · ${snap.roomCode}` : 'Evaluación en Vivo'}
          </h2>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isLobby && (
            <button
              type="button"
              onClick={onTriggerCurse}
              title="Activar toque prohibido"
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg glass-btn glass-btn-danger text-[11px] font-bold cursor-pointer whitespace-nowrap"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Sin tocar</span>
            </button>
          )}
          <button
            type="button"
            aria-label="Ocultar panel"
            onClick={() => setOpen(false)}
            className="w-7 h-7 rounded-lg glass-btn flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isLobby ? (
        <>
          {/* Admin Lobby: level picker + roster + lifecycle controls */}
          <div className="flex-1 overflow-y-auto thin-scroll p-3 flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-white/75 px-0.5">
                Nivel inicial
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {LEVELS.map((lv, idx) => (
                  <button
                    key={lv.id}
                    type="button"
                    onClick={() => setLobbyLevel(idx)}
                    aria-label={`Elegir nivel ${idx + 1}`}
                    className={`flex flex-col items-center gap-0.5 px-1.5 py-2 rounded-xl text-center cursor-pointer transition-colors ${
                      lobbyLevel === idx ? 'glass-pill-active' : 'glass-btn'
                    }`}
                  >
                    <span className="font-display font-bold text-xs leading-none">N{idx + 1}</span>
                    <span className="text-[9px] font-bold leading-tight opacity-85 line-clamp-2">
                      {lv.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/75 px-0.5">
                <span className="inline-flex items-center gap-1">
                  <Users className="w-3 h-3 text-sky-200" />
                  Jugadores
                </span>
                <span className="font-mono-num">{snap.players.length}</span>
              </div>
              {snap.players.length === 0 ? (
                <div className="rounded-xl glass-subpanel px-3 py-4 text-center text-[11px] font-bold text-white/65 leading-relaxed">
                  Esperando chefs…
                  <br />
                  Compartí el código <span className="font-mono-num text-white">{snap.roomCode}</span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {snap.players.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-xl glass-subpanel text-xs font-bold"
                    >
                      <span
                        className="w-3 h-3 rounded-full border-2 border-white/70 shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="text-white truncate">{p.name}</span>
                      {p.speaking && !p.micMuted && (
                        <Mic className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-label="Hablando" />
                      )}
                      <span className="ml-auto text-[10px] font-mono-num text-emerald-200/80">
                        Listo
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <p className="text-[10px] font-bold text-white/55 leading-snug px-0.5">
              Los chefs entran desde la pantalla de inicio con el código{' '}
              <span className="font-mono-num text-white/80">{snap.roomCode}</span>. Vos iniciás y
              terminás cada nivel.
            </p>
          </div>

          {/* Lobby footer: start match + voice toggle */}
          <div className="p-2.5 bg-white/[0.05] border-t border-white/15 flex flex-col gap-2">
            <button
              type="button"
              data-testid="start-match"
              onClick={() => onStartGame(lobbyLevel)}
              className="w-full py-2.5 rounded-xl glass-cta font-display font-bold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <Play className="w-4 h-4 fill-current" />
              Iniciar partida
            </button>
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micMuted || !micEnabled ? 'Activar micrófono' : 'Silenciar micrófono'}
              className={`w-full py-2 rounded-xl font-display font-bold text-xs cursor-pointer inline-flex items-center justify-center gap-2 transition-colors ${
                !micMuted && micEnabled
                  ? 'glass-pill-active'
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
              className="w-full py-1.5 rounded-xl text-[11px] font-bold text-white/70 hover:text-white hover:bg-white/10 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              Salir al inicio
            </button>
          </div>
        </>
      ) : (
        <>
          {/* Compact roster & level status row */}
          <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-white/15 bg-white/[0.035]">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-white/90">
              <Users className="w-3.5 h-3.5 text-sky-200" />
              <span>
                {snap.players.length} {snap.players.length === 1 ? 'chef' : 'chefs'}
              </span>
            </div>
            <span className="text-[10px] font-mono-num font-bold text-white/60 truncate">
              {snap.levelName}
            </span>
          </div>

          {/* Temporary Suggestions Feed (clean scrollable chips, no clipping) */}
          {snap.suggestions.length > 0 && (
            <div className="px-2.5 py-2 border-b border-white/15 bg-white/[0.04] flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-white/75 px-0.5">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-sky-200" />
                  Sugerencias temporales
                </span>
                <span className="font-mono-num">{snap.suggestions.length}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {snap.suggestions.slice(-2).reverse().map((sg) => {
                  const meta = METRIC_META[sg.metric];
                  return (
                    <div
                      key={sg.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl glass-subpanel text-[11px] font-bold"
                      style={{ borderColor: `${meta.color}77` }}
                    >
                      <div className="min-w-0 truncate">
                        <span className="text-white">{sg.playerName}</span>
                        <span className="mx-1 text-white/40">·</span>
                        <span style={{ color: meta.color }}>{sg.label}</span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Aplicar sugerencia a ${sg.playerName}`}
                          onClick={() => onApplySuggestion(sg.id, true)}
                          className="w-6 h-6 rounded-lg bg-emerald-300/20 hover:bg-emerald-300/35 border border-emerald-200/35 text-emerald-100 flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Ignorar sugerencia a ${sg.playerName}`}
                          onClick={() => onApplySuggestion(sg.id, false)}
                          className="w-6 h-6 rounded-lg bg-rose-300/15 hover:bg-rose-300/30 border border-rose-200/30 text-rose-100 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Player Cards + Manual Evaluation Bars */}
          <div className="flex-1 overflow-y-auto thin-scroll p-2.5 flex flex-col gap-2.5">
            {snap.players.length === 0 && (
              <div className="text-center py-8 text-xs text-white/60 font-bold">
                Esperando jugadores...
              </div>
            )}

            {snap.players.map((p) => {
              const isFollowing = followPlayerId === p.id;
              const isCursed =
                snap.curse.active && (snap.curse.playerAId === p.id || snap.curse.playerBId === p.id);

              return (
                <div
                  key={p.id}
                  className={`rounded-2xl p-2.5 transition-colors ${
                    isCursed ? 'glass-card glass-card-cursed' : 'glass-card'
                  }`}
                >
                  {/* Player Header & Live Counters */}
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border-2 border-white/70 shadow-[0_0_8px_rgba(255,255,255,0.35)] shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-display font-bold text-sm text-white truncate">
                        {p.name}
                      </span>
                      {p.speaking && !p.micMuted && (
                        <Mic className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-label="Hablando" />
                      )}
                      {p.stunTimer > 0 && (
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-300 shrink-0" aria-label="Aturdido" />
                      )}
                      {isCursed && (
                        <Flame className="w-3.5 h-3.5 text-rose-200 shrink-0" aria-label="Sin tocar" />
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onSetFollow(isFollowing ? null : p.id)}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer whitespace-nowrap transition-colors ${
                        isFollowing ? 'glass-pill-active' : 'glass-btn'
                      }`}
                    >
                      {isFollowing ? 'General' : 'Seguir'}
                    </button>
                  </div>

                  {/* Compact Objective Telemetry Row */}
                  <div className="grid grid-cols-4 gap-1 mb-2.5 text-center">
                    <div className="rounded-lg glass-subpanel py-1">
                      <div className="text-[9px] text-white/55 leading-none">Platos</div>
                      <div className="font-mono-num text-xs font-bold text-emerald-300">
                        {p.counters.dishesServed}
                      </div>
                    </div>
                    <div className="rounded-lg glass-subpanel py-1">
                      <div className="text-[9px] text-white/55 leading-none">Pases</div>
                      <div className="font-mono-num text-xs font-bold text-sky-300">
                        {p.counters.coopHandoffs}
                      </div>
                    </div>
                    <div className="rounded-lg glass-subpanel py-1">
                      <div className="text-[9px] text-white/55 leading-none">Choques</div>
                      <div className="font-mono-num text-xs font-bold text-rose-300">
                        {p.counters.curseCollisions + p.counters.bumpsGiven}
                      </div>
                    </div>
                    <div className="rounded-lg glass-subpanel py-1">
                      <div className="text-[9px] text-white/55 leading-none">Quieto</div>
                      <div className="font-mono-num text-xs font-bold text-amber-200">
                        {Math.round(p.counters.idleSeconds)}s
                      </div>
                    </div>
                  </div>

                  {/* Manual Evaluation Sliders (Admin Decides!) */}
                  <div className="flex flex-col gap-1.5">
                    {(['leadership', 'stress', 'conflict'] as MetricKey[]).map((mk) => {
                      const meta = METRIC_META[mk];
                      const val = p.adminScores[mk];
                      const tel = p.telemetryScores[mk];
                      return (
                        <div key={mk} className="flex flex-col gap-0.5">
                          <div className="flex items-center justify-between text-[11px] font-bold">
                            <span style={{ color: meta.color }}>{meta.label}</span>
                            <span className="font-mono-num text-white">
                              {val}
                              <span className="text-[9px] text-white/50 ml-1">({tel})</span>
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            value={val}
                            aria-label={`${meta.label} de ${p.name}`}
                            onChange={(e) => onSetScore(p.id, mk, Number(e.target.value))}
                            className="eval-slider w-full"
                            style={{
                              background: `linear-gradient(to right, ${meta.color} ${val}%, ${meta.bg} ${val}%)`,
                              boxShadow: 'inset 0 1px 2px rgba(8,10,26,0.45), inset 0 0 0 1px rgba(255,255,255,0.14)',
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Footer: admin lifecycle + analytics */}
          <div className="p-2.5 bg-white/[0.05] border-t border-white/15 flex flex-col gap-2">
            <button
              type="button"
              data-testid="end-level"
              onClick={onEndLevel}
              className="w-full py-2.5 rounded-xl glass-btn glass-btn-danger font-display font-bold text-sm cursor-pointer inline-flex items-center justify-center gap-2"
            >
              <Square className="w-4 h-4 fill-current" />
              Terminar nivel
            </button>
            <button
              type="button"
              onClick={onOpenAnalytics}
              className="w-full py-2.5 rounded-xl glass-cta font-display font-bold text-sm cursor-pointer"
            >
              Ver Tabla Analítica
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
