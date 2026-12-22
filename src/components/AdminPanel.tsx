import { useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flame,
  Mic,
  ShieldAlert,
  Sparkles,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { MetricKey, RoomSnapshot } from '../shared/types';

interface AdminPanelProps {
  snap: RoomSnapshot;
  followPlayerId: string | null;
  onSetFollow: (playerId: string | null) => void;
  onSetScore: (playerId: string, metric: MetricKey, value: number) => void;
  onApplySuggestion: (suggestionId: string, accept: boolean) => void;
  onTriggerCurse: () => void;
  onSetBotCount: (count: number) => void;
  onOpenAnalytics: () => void;
}

const METRIC_META: Record<MetricKey, { label: string; color: string; bg: string }> = {
  leadership: { label: 'Liderazgo', color: '#4ade80', bg: 'rgba(74,222,128,0.22)' },
  stress: { label: 'Estrés', color: '#fbbf24', bg: 'rgba(251,191,36,0.22)' },
  conflict: { label: 'Conflictos', color: '#ff4d6d', bg: 'rgba(255,77,109,0.22)' },
};

export function AdminPanel({
  snap,
  followPlayerId,
  onSetFollow,
  onSetScore,
  onApplySuggestion,
  onTriggerCurse,
  onSetBotCount,
  onOpenAnalytics,
}: AdminPanelProps) {
  const [open, setOpen] = useState(true);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir panel de administrador"
        className="fixed right-4 top-1/2 -translate-y-1/2 z-20 inline-flex items-center gap-1.5 px-3 py-3 rounded-xl bg-[#2a140a]/95 border-2 border-[#f7b924] text-[#ffe5b4] font-display font-bold text-xs shadow-xl hover:bg-[#3f1f10] cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4 text-[#f7b924]" />
        <span className="hidden sm:inline">Admin</span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Panel de evaluación del administrador"
      className="fixed right-3 top-16 bottom-14 w-[318px] max-w-[92vw] z-20 flex flex-col rounded-2xl bg-[#241108]/95 border-2 border-[#f5b867]/45 shadow-[0_12px_36px_rgba(0,0,0,0.65)] overflow-hidden"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-[#33180b] border-b border-[#f5b867]/25">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-[#f7b924]" />
          <h2 className="font-display font-bold text-sm text-[#fff4e3]">Evaluación en Vivo</h2>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onTriggerCurse}
            title="Activar toque prohibido"
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#6b142a] hover:bg-[#8a1b36] border border-[#ff4d6d]/60 text-[11px] font-bold text-[#ffd6e0] cursor-pointer whitespace-nowrap"
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Sin tocar</span>
          </button>
          <button
            type="button"
            aria-label="Ocultar panel"
            onClick={() => setOpen(false)}
            className="w-7 h-7 rounded-lg bg-[#1d0d06] text-[#ffdcb0] hover:bg-[#472312] flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Compact Bots & Curse Status Row (no duplicate level selector) */}
      <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-[#f5b867]/15 bg-[#1e0e07]">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#ffdcb0]">
          <Users className="w-3.5 h-3.5 text-[#f7b924]" />
          <span>Bots</span>
          <div className="flex items-center gap-1 ml-1">
            {[0, 1, 2, 3].map((cnt) => (
              <button
                key={cnt}
                type="button"
                aria-label={`${cnt} bots`}
                onClick={() => onSetBotCount(cnt)}
                className={`w-6 h-5 rounded text-[11px] font-mono-num font-bold cursor-pointer ${
                  snap.botCount === cnt
                    ? 'bg-[#65c42e] text-[#142609]'
                    : 'bg-[#361b0e] text-[#ffdcb0] hover:bg-[#4a2514]'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>
        </div>
        <span className="text-[10px] font-mono-num font-bold text-[#ffd89e]/70">
          {snap.players.length} activos
        </span>
      </div>

      {/* Temporary Suggestions Feed (clean scrollable chips, no clipping) */}
      {snap.suggestions.length > 0 && (
        <div className="px-2.5 py-2 border-b border-[#f5b867]/20 bg-[#2d140a] flex flex-col gap-1.5 shrink-0">
          <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#ffd89e] px-0.5">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-[#f7b924]" />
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
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#1c0c06] border text-[11px] font-bold"
                  style={{ borderColor: `${meta.color}66` }}
                >
                  <div className="min-w-0 truncate">
                    <span className="text-[#fff6ea]">{sg.playerName}</span>
                    <span className="mx-1 text-[#ffdcb0]/50">·</span>
                    <span style={{ color: meta.color }}>{sg.label}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Aplicar sugerencia a ${sg.playerName}`}
                      onClick={() => onApplySuggestion(sg.id, true)}
                      className="w-6 h-6 rounded bg-[#22c55e]/25 hover:bg-[#22c55e]/45 text-[#86efac] flex items-center justify-center cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Ignorar sugerencia a ${sg.playerName}`}
                      onClick={() => onApplySuggestion(sg.id, false)}
                      className="w-6 h-6 rounded bg-[#ef4444]/20 hover:bg-[#ef4444]/40 text-[#fca5a5] flex items-center justify-center cursor-pointer"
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
          <div className="text-center py-8 text-xs text-[#ffdcb0]/70 font-bold">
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
              className={`rounded-xl p-2.5 border transition-colors ${
                isCursed
                  ? 'bg-[#3b111b] border-[#ff2e63]'
                  : 'bg-[#32190d] border-[#f5b867]/25'
              }`}
            >
              {/* Player Header & Live Counters */}
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3.5 h-3.5 rounded-full border-2 border-[#1a0b05] shrink-0"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-display font-bold text-sm text-[#fff6ea] truncate">
                    {p.name}
                  </span>
                  {p.speaking && !p.micMuted && (
                    <Mic className="w-3.5 h-3.5 text-[#4ade80] shrink-0" aria-label="Hablando" />
                  )}
                  {p.stunTimer > 0 && (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#ff4d6d] shrink-0" aria-label="Aturdido" />
                  )}
                  {isCursed && (
                    <Flame className="w-3.5 h-3.5 text-[#ff6188] shrink-0" aria-label="Sin tocar" />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onSetFollow(isFollowing ? null : p.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold cursor-pointer whitespace-nowrap ${
                    isFollowing
                      ? 'bg-[#f7b924] text-[#261206]'
                      : 'bg-[#1f0f08] text-[#ffdcb0] hover:bg-[#422011]'
                  }`}
                >
                  {isFollowing ? 'General' : 'Seguir'}
                </button>
              </div>

              {/* Compact Objective Telemetry Row */}
              <div className="grid grid-cols-4 gap-1 mb-2.5 text-center">
                <div className="rounded bg-[#1e0e07] py-1">
                  <div className="text-[9px] text-[#ffd89e]/70 leading-none">Platos</div>
                  <div className="font-mono-num text-xs font-bold text-[#4ade80]">
                    {p.counters.dishesServed}
                  </div>
                </div>
                <div className="rounded bg-[#1e0e07] py-1">
                  <div className="text-[9px] text-[#ffd89e]/70 leading-none">Pases</div>
                  <div className="font-mono-num text-xs font-bold text-[#38bdf8]">
                    {p.counters.coopHandoffs}
                  </div>
                </div>
                <div className="rounded bg-[#1e0e07] py-1">
                  <div className="text-[9px] text-[#ffd89e]/70 leading-none">Choques</div>
                  <div className="font-mono-num text-xs font-bold text-[#ff4d6d]">
                    {p.counters.curseCollisions + p.counters.bumpsGiven}
                  </div>
                </div>
                <div className="rounded bg-[#1e0e07] py-1">
                  <div className="text-[9px] text-[#ffd89e]/70 leading-none">Quieto</div>
                  <div className="font-mono-num text-xs font-bold text-[#fbbf24]">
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
                        <span className="font-mono-num text-[#fff6ea]">
                          {val}
                          <span className="text-[9px] text-[#ffdcb0]/55 ml-1">({tel})</span>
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

      {/* Footer primary action */}
      <div className="p-2.5 bg-[#33180b] border-t border-[#f5b867]/25">
        <button
          type="button"
          onClick={onOpenAnalytics}
          className="w-full py-2.5 rounded-xl bg-[#f7b924] hover:bg-[#ffc63d] text-[#281406] font-display font-bold text-sm border-2 border-[#1a0b05] shadow-[0_3px_0_#1a0b05] cursor-pointer"
        >
          Ver Tabla Analítica
        </button>
      </div>
    </aside>
  );
}
