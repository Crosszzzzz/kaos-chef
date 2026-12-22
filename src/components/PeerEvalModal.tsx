import { useState } from 'react';
import { LogOut, Send } from 'lucide-react';
import { MetricKey, MetricScores, RoomSnapshot } from '../shared/types';

interface PeerEvalModalProps {
  snap: RoomSnapshot;
  localPlayerId: string | null;
  isAdmin: boolean;
  onSubmit: (ratings: Record<string, MetricScores>) => void;
  onSkip: () => void;
  onLeave: () => void;
}

const LABELS: Record<MetricKey, { name: string; color: string }> = {
  leadership: { name: 'Liderazgo', color: '#4ade80' },
  stress: { name: 'Estrés', color: '#fbbf24' },
  conflict: { name: 'Conflictos', color: '#ff4d6d' },
};

export function PeerEvalModal({ snap, localPlayerId, isAdmin, onSubmit, onSkip, onLeave }: PeerEvalModalProps) {
  const teammates = snap.players.filter((p) => p.id !== localPlayerId);
  const [ratings, setRatings] = useState<Record<string, MetricScores>>(() => {
    const init: Record<string, MetricScores> = {};
    for (const p of teammates) {
      init[p.id] = { leadership: 60, stress: 40, conflict: 30 };
    }
    return init;
  });

  const update = (id: string, metric: MetricKey, val: number) => {
    setRatings((prev) => ({
      ...prev,
      [id]: { ...(prev[id] || { leadership: 50, stress: 50, conflict: 50 }), [metric]: val },
    }));
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#180a05]/85">
      <div className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-3xl bg-[#2c150b] border-[3px] border-[#f7b924] shadow-[0_20px_60px_rgba(0,0,0,0.75)] overflow-hidden">
        <div className="px-6 py-4 bg-[#3a1c0e] border-b border-[#f5b867]/30 flex items-center justify-between">
          <div>
            <h2 className="font-display font-bold text-2xl text-[#fff5e6]">Evaluación del Equipo</h2>
            <p className="text-xs font-bold text-[#ffdcb0]/80">
              {snap.levelName} · {snap.score} pts · {snap.ordersCompleted} entregados
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={onSkip}
              className="px-3 py-1.5 rounded-xl bg-[#1f0e07] text-[#ffdcb0] text-xs font-bold hover:bg-[#492514] cursor-pointer"
            >
              Saltar
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto thin-scroll p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {teammates.map((p) => {
            const sc = ratings[p.id] || { leadership: 60, stress: 40, conflict: 30 };
            return (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-[#381b0e] border border-[#f5b867]/30 flex flex-col gap-3"
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="w-5 h-5 rounded-full border-2 border-[#1b0b05]"
                    style={{ backgroundColor: p.color }}
                  />
                  <span className="font-display font-bold text-lg text-[#fff6ea]">{p.name}</span>
                </div>

                {(['leadership', 'stress', 'conflict'] as MetricKey[]).map((mk) => {
                  const meta = LABELS[mk];
                  return (
                    <div key={mk} className="flex flex-col gap-1">
                      <div className="flex items-center justify-between text-xs font-bold">
                        <span style={{ color: meta.color }}>{meta.name}</span>
                        <span className="font-mono-num text-[#fff6ea]">{sc[mk]}</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={sc[mk]}
                        aria-label={`${meta.name} para ${p.name}`}
                        onChange={(e) => update(p.id, mk, Number(e.target.value))}
                        className="eval-slider w-full"
                        style={{
                          background: `linear-gradient(to right, ${meta.color} ${sc[mk]}%, rgba(255,255,255,0.12) ${sc[mk]}%)`,
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>

        <div className="px-6 py-4 bg-[#3a1c0e] border-t border-[#f5b867]/30 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1f0e07] hover:bg-[#492514] text-[#ffdcb0] font-display font-bold text-sm cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Salir al inicio
          </button>
          <button
            type="button"
            onClick={() => onSubmit(ratings)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#65c42e] hover:bg-[#72d637] text-[#17280a] font-display font-bold text-base border-2 border-[#1a0b05] shadow-[0_4px_0_#1a0b05] cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Guardar y Ver Tabla
          </button>
        </div>
      </div>
    </div>
  );
}
