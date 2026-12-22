import {
  BarChart3,
  Clock,
  HelpCircle,
  LogOut,
  Megaphone,
  Mic,
  MicOff,
  Pause,
  Play,
  Volume2,
  VolumeX,
  AlertTriangle,
} from 'lucide-react';
import { DishId, RECIPES, RoomSnapshot } from '../shared/types';
import { DishIcon } from './DishIcon';

const MINI_RECIPE: Record<DishId, string> = {
  soup: 'Tomate · Olla',
  salad: 'Lechuga · Tomate',
  pasta_dish: 'Pasta · Tomate',
  burger: 'Pan · Carne · Lech.',
};

interface PlayerHudProps {
  snap: RoomSnapshot;
  localPlayerId?: string | null;
  isAdmin: boolean;
  muted: boolean;
  micEnabled: boolean;
  micMuted: boolean;
  speaking: boolean;
  voiceError: string | null;
  peerCount: number;
  onToggleMute: () => void;
  onToggleMic: () => void;
  onTogglePause: () => void;
  onPing: () => void;
  onOpenEval: () => void;
  onOpenHelp: () => void;
  onChangeLevel: (idx: number) => void;
  onLeave: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, '0')}`;
}

export function PlayerHud({
  snap,
  localPlayerId,
  isAdmin,
  muted,
  micEnabled,
  micMuted,
  speaking,
  voiceError,
  peerCount,
  onToggleMute,
  onToggleMic,
  onTogglePause,
  onPing,
  onOpenEval,
  onOpenHelp,
  onChangeLevel,
  onLeave,
}: PlayerHudProps) {
  const curseActive = snap.curse.active;
  const cursedA = snap.players.find((p) => p.id === snap.curse.playerAId);
  const cursedB = snap.players.find((p) => p.id === snap.curse.playerBId);
  const localPlayer = localPlayerId ? snap.players.find((p) => p.id === localPlayerId) : null;
  const respawning = !isAdmin && !!localPlayer && localPlayer.respawnTimer > 0;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 md:p-4">
      {/* Top Row: Orders on Left, Score / Timer / Level Utility on Right */}
      <div className="flex items-start justify-between gap-3">
        {/* Order Tickets (Overcooked signature floating cards) */}
        <div className="flex items-start gap-2 overflow-x-auto max-w-[60vw]">
          {snap.orders.map((order) => {
            const recipe = RECIPES[order.dishId];
            const pct = Math.max(0, Math.min(1, order.timeLeft / Math.max(1, order.timeTotal)));
            const urgent = pct < 0.28;
            return (
              <div
                key={order.id}
                className={`flex flex-col items-center w-[76px] md:w-[86px] rounded-xl bg-[#fff7eb]/95 border-[3px] border-[#30180b] shadow-[0_4px_0_rgba(25,10,4,0.85)] overflow-hidden shrink-0 ${
                  urgent ? 'burn-shake' : ''
                }`}
              >
                <div className="w-full h-2 bg-[#2e1a10]">
                  <div
                    className="h-full transition-all duration-200"
                    style={{
                      width: `${pct * 100}%`,
                      backgroundColor: pct < 0.28 ? '#ef4444' : pct < 0.55 ? '#f59e0b' : '#4ade80',
                    }}
                  />
                </div>
                <div className="py-1.5 px-1 flex flex-col items-center gap-0.5 text-center">
                  <DishIcon dishId={order.dishId} className="w-9 h-9 md:w-10 md:h-10" />
                  <span className="text-[11px] font-display font-bold text-[#2f180b] leading-none">
                    {recipe.label}
                  </span>
                  <span className="text-[8.5px] font-bold text-[#754325] leading-tight">
                    {MINI_RECIPE[order.dishId]}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Right Cluster: Score + Timer + Compact Utility Buttons */}
        <div className="flex flex-col items-end gap-2 shrink-0">
          <div className="flex items-center gap-2 pointer-events-auto">
            {/* Level quick switch segmented pill (admin only) */}
            {isAdmin && (
              <div className="hidden sm:flex items-center gap-1 p-1 rounded-xl bg-[#2a140a]/90 border border-[#f5b867]/30">
                {[0, 1, 2].map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onChangeLevel(lvl);
                    }}
                    aria-label={`Nivel ${lvl + 1}`}
                    className={`px-2.5 py-1 rounded-lg text-xs font-display font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      snap.levelIndex === lvl
                        ? 'bg-[#f7b924] text-[#281406]'
                        : 'text-[#ffdcb0] hover:bg-[#422011]'
                    }`}
                  >
                    N{lvl + 1}
                  </button>
                ))}
              </div>
            )}

            {/* Score */}
            <div className="px-3 py-1.5 rounded-xl bg-[#2a140a]/92 border-2 border-[#f7b924]/70 text-center">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#ffd89e] leading-none">
                Pts
              </div>
              <div className="font-mono-num font-bold text-lg text-[#fff6ea] leading-tight">
                {snap.score}
              </div>
            </div>

            {/* Timer */}
            <div
              className={`px-3 py-1.5 rounded-xl border-2 flex items-center gap-1.5 ${
                snap.timeLeft <= 10
                  ? 'bg-[#6b1414]/95 border-[#ff5252] text-[#fff0f0]'
                  : 'bg-[#2a140a]/92 border-[#f5b867]/50 text-[#fff6ea]'
              }`}
            >
              <Clock className="w-4 h-4 text-[#f7b924]" />
              <span className="font-mono-num font-bold text-lg leading-none">
                {formatClock(snap.timeLeft)}
              </span>
            </div>

            {/* Utility icon buttons */}
            <button
              type="button"
              tabIndex={-1}
              aria-label={muted ? 'Activar sonido' : 'Silenciar sonido'}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleMute();
              }}
              className="w-10 h-10 rounded-xl bg-[#2a140a]/92 border-2 border-[#f5b867]/35 flex items-center justify-center text-[#ffe3bf] hover:bg-[#402011] cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              tabIndex={-1}
              aria-label="Cómo jugar"
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenHelp();
              }}
              className="w-10 h-10 rounded-xl bg-[#2a140a]/92 border-2 border-[#f7b924]/55 flex items-center justify-center text-[#f7b924] hover:bg-[#402011] cursor-pointer"
            >
              <HelpCircle className="w-5 h-5" />
            </button>
            {isAdmin && (
              <button
                type="button"
                tabIndex={-1}
                aria-label={snap.phase === 'paused' ? 'Reanudar' : 'Pausar'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                className="w-10 h-10 rounded-xl bg-[#2a140a]/92 border-2 border-[#f5b867]/35 flex items-center justify-center text-[#ffe3bf] hover:bg-[#402011] cursor-pointer"
              >
                {snap.phase === 'paused' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            )}
          </div>

          {/* Active No-Touch Conflict Warning Banner */}
          {curseActive && cursedA && cursedB && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#4a0e1d]/95 border-2 border-[#ff2e63] text-[#ffe8ee] shadow-lg">
              <AlertTriangle className="w-4 h-4 text-[#ff6188]" />
              <span className="text-xs font-display font-bold whitespace-nowrap">
                Sin tocar:
              </span>
              <span className="text-xs font-bold" style={{ color: cursedA.color }}>
                {cursedA.name}
              </span>
              <span className="text-xs text-[#ff8aa8]">×</span>
              <span className="text-xs font-bold" style={{ color: cursedB.color }}>
                {cursedB.name}
              </span>
              <span className="font-mono-num text-xs font-bold text-[#ff8aa8]">
                {Math.ceil(snap.curse.timeLeft)}s
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Center Respawn Countdown when fallen into lava */}
      {respawning && localPlayer && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-6 py-4 rounded-2xl bg-[#2a0f08]/95 border-[3px] border-[#ff6d1f] shadow-2xl flex flex-col items-center gap-1">
          <span className="font-display font-bold text-sm uppercase tracking-wider text-[#ffb580]">
            Caíste a la lava
          </span>
          <span className="font-mono-num font-bold text-4xl text-[#fff6ea] leading-none">
            {Math.ceil(localPlayer.respawnTimer)}
          </span>
          <span className="text-[11px] font-bold text-[#ffdcb0]/85">
            Reapareciendo…
          </span>
        </div>
      )}

      {/* Bottom Left: Voice Chat & Quick Actions (kept ultra-compact!) */}
      <div className="flex items-end justify-between gap-2">
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMic();
            }}
            aria-label={micMuted || !micEnabled ? 'Activar micrófono' : 'Silenciar micrófono'}
            className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border-2 font-display font-bold text-xs cursor-pointer transition-colors whitespace-nowrap ${
              !micMuted && micEnabled
                ? speaking
                  ? 'bg-[#22c55e] border-[#113d1c] text-[#09210e]'
                  : 'bg-[#1f4d2d]/95 border-[#4ade80] text-[#dcfce7]'
                : 'bg-[#2a140a]/92 border-[#f5b867]/35 text-[#ffe3bf] hover:bg-[#3f1f10]'
            }`}
          >
            {micMuted || !micEnabled ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            <span>{voiceError ? voiceError : micMuted || !micEnabled ? 'Voz' : `Hablando (${peerCount})`}</span>
          </button>

          {!isAdmin && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPing();
              }}
              aria-label="Enviar señal al equipo"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#2a140a]/92 border-2 border-[#f5b867]/35 text-[#ffe3bf] hover:bg-[#3f1f10] text-xs font-display font-bold cursor-pointer whitespace-nowrap"
            >
              <Megaphone className="w-4 h-4 text-[#f7b924]" />
              <span>¡Aquí!</span>
            </button>
          )}

          {isAdmin && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onOpenEval();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#f7b924] border-2 border-[#2a140a] text-[#261306] hover:bg-[#ffc63d] text-xs font-display font-bold cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4" />
              <span>Evaluar</span>
            </button>
          )}

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onLeave();
            }}
            aria-label="Salir de la partida"
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#2a140a]/92 border-2 border-[#f5b867]/35 text-[#ffe3bf] hover:bg-[#3f1f10] text-xs font-display font-bold cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 text-[#f7b924]" />
            <span>Salir</span>
          </button>
        </div>

        {/* Tiny level indicator on bottom right (only when not admin drawer open) */}
        {!isAdmin && (
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#2a140a]/75 text-[#ffdcb0]/85 text-xs font-bold">
            <span>{snap.levelName}</span>
          </div>
        )}
      </div>
    </div>
  );
}
