import { Download, LogOut, Play, RotateCcw } from 'lucide-react';
import { buildAnalyticsRows } from '../shared/gameRules';
import { MetricScores, RoomSnapshot } from '../shared/types';
import { LEVELS } from '../shared/levels';

interface AnalyticsModalProps {
  snap: RoomSnapshot;
  isAdmin: boolean;
  onNextLevel: (levelIdx: number) => void;
  onResetAll: () => void;
  onResume: () => void;
  onLeave: () => void;
}

function MiniRadar({ scores, color }: { scores: MetricScores; color: string }) {
  const cx = 56;
  const cy = 54;
  const r = 36;
  // 3 axes: Top = Liderazgo, Bottom-Right = Estrés, Bottom-Left = Conflictos
  const pt = (val: number, angleDeg: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const d = (Math.max(8, val) / 100) * r;
    return `${cx + Math.cos(rad) * d},${cy + Math.sin(rad) * d}`;
  };
  const outer = [pt(100, 0), pt(100, 120), pt(100, 240)].join(' ');
  const mid = [pt(50, 0), pt(50, 120), pt(50, 240)].join(' ');
  const data = [pt(scores.leadership, 0), pt(scores.stress, 120), pt(scores.conflict, 240)].join(' ');

  return (
    <svg viewBox="0 0 112 104" className="w-24 h-24 shrink-0" aria-hidden="true">
      <polygon points={outer} fill="rgba(255,255,255,0.06)" stroke="rgba(255,216,158,0.28)" strokeWidth="1.5" />
      <polygon points={mid} fill="none" stroke="rgba(255,216,158,0.16)" strokeWidth="1" strokeDasharray="2 2" />
      <polygon points={data} fill={`${color}44`} stroke={color} strokeWidth="2.5" />
      <text x="56" y="12" textAnchor="middle" fill="#4ade80" fontSize="9" fontWeight="700">LID</text>
      <text x="98" y="88" textAnchor="middle" fill="#fbbf24" fontSize="9" fontWeight="700">EST</text>
      <text x="14" y="88" textAnchor="middle" fill="#ff4d6d" fontSize="9" fontWeight="700">CON</text>
    </svg>
  );
}

export function AnalyticsModal({ snap, isAdmin, onNextLevel, onResetAll, onResume, onLeave }: AnalyticsModalProps) {
  const countsByPlayer: Record<string, number> = {};
  for (const s of snap.suggestions) {
    countsByPlayer[s.playerId] = (countsByPlayer[s.playerId] || 0) + 1;
  }
  const rows = buildAnalyticsRows(snap.players, countsByPlayer);
  const nextLevel = snap.levelIndex + 1 < LEVELS.length ? snap.levelIndex + 1 : 0;

  const exportCsv = () => {
    const header = [
      'Jugador',
      'Perfil',
      'Liderazgo_Final',
      'Estres_Final',
      'Conflictos_Final',
      'Admin_Lid',
      'Admin_Est',
      'Admin_Con',
      'Equipo_Lid',
      'Equipo_Est',
      'Equipo_Con',
      'Telemetria_Lid',
      'Telemetria_Est',
      'Telemetria_Con',
      'Platos',
      'Pases',
      'Choques',
      'Quieto_s',
    ];
    const lines = rows.map((r) => [
      r.name,
      r.profileTag,
      r.compositeScores.leadership,
      r.compositeScores.stress,
      r.compositeScores.conflict,
      r.adminScores.leadership,
      r.adminScores.stress,
      r.adminScores.conflict,
      r.peerAverage.leadership,
      r.peerAverage.stress,
      r.peerAverage.conflict,
      r.telemetryScores.leadership,
      r.telemetryScores.stress,
      r.telemetryScores.conflict,
      r.counters.dishesServed,
      r.counters.coopHandoffs,
      r.counters.curseCollisions + r.counters.bumpsGiven,
      Math.round(r.counters.idleSeconds),
    ].join(','));
    const blob = new Blob([[header.join(','), ...lines].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kaos-chef-${snap.roomCode}-evaluacion.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#160904]/88">
      <div className="w-full max-w-5xl max-h-[90vh] flex flex-col rounded-3xl bg-[#2a140a] border-[3px] border-[#f7b924] shadow-[0_24px_70px_rgba(0,0,0,0.8)] overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-[#381b0d] border-b border-[#f5b867]/30 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-2xl text-[#fff5e6]">
              Tabla Analítica del Equipo
            </h2>
            <p className="text-xs font-bold text-[#ffdcb0]/80">
              {snap.levelName} · {snap.score} pts · {snap.ordersCompleted} entregados · {snap.ordersFailed} perdidos
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1f0e07] hover:bg-[#492514] border border-[#f5b867]/35 text-xs font-bold text-[#ffe3bf] cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#f7b924]" />
              CSV
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={onResume}
                className="px-3.5 py-2 rounded-xl bg-[#1f0e07] hover:bg-[#492514] text-xs font-bold text-[#ffdcb0] cursor-pointer"
              >
                Volver
              </button>
            )}
          </div>
        </div>

        {/* Analytics Table & Radar Grid */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {rows.map((r) => (
              <div
                key={r.playerId}
                className="flex items-center gap-3 p-3.5 rounded-2xl bg-[#361a0e] border border-[#f5b867]/25"
              >
                <MiniRadar scores={r.compositeScores} color={r.color} />
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-full border border-[#1a0b05] shrink-0"
                        style={{ backgroundColor: r.color }}
                      />
                      <span className="font-display font-bold text-lg text-[#fff6ea] truncate">
                        {r.name}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[#ffd89e] whitespace-nowrap">
                      {r.profileTag}
                    </span>
                  </div>

                  {/* Three bars: Liderazgo / Estrés / Conflictos */}
                  <div className="flex flex-col gap-1">
                    {[
                      { label: 'LID', val: r.compositeScores.leadership, col: '#4ade80' },
                      { label: 'EST', val: r.compositeScores.stress, col: '#fbbf24' },
                      { label: 'CON', val: r.compositeScores.conflict, col: '#ff4d6d' },
                    ].map((m) => (
                      <div key={m.label} className="flex items-center gap-2">
                        <span className="w-7 text-[10px] font-bold" style={{ color: m.col }}>
                          {m.label}
                        </span>
                        <div className="flex-1 h-2.5 rounded-full bg-[#1a0b05] overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{ width: `${m.val}%`, backgroundColor: m.col }}
                          />
                        </div>
                        <span className="w-7 text-right font-mono-num text-xs font-bold text-[#fff6ea]">
                          {m.val}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Detailed breakdown table */}
          <div className="overflow-x-auto rounded-2xl border border-[#f5b867]/25 bg-[#1e0e07]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#33180b] text-[#ffd89e] font-display">
                <tr>
                  <th className="py-2.5 px-3">Chef</th>
                  <th className="py-2.5 px-2 text-center">Admin (L/E/C)</th>
                  <th className="py-2.5 px-2 text-center">Equipo (L/E/C)</th>
                  <th className="py-2.5 px-2 text-center">Juego (L/E/C)</th>
                  <th className="py-2.5 px-2 text-center">Platos</th>
                  <th className="py-2.5 px-2 text-center">Pases</th>
                  <th className="py-2.5 px-2 text-center">Choques</th>
                  <th className="py-2.5 px-2 text-center">Quieto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f5b867]/12 font-mono-num">
                {rows.map((r) => (
                  <tr key={r.playerId} className="hover:bg-[#2c150b]">
                    <td className="py-2.5 px-3 font-sans font-bold text-[#fff6ea] whitespace-nowrap">
                      {r.name}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#ffe3bf]">
                      {r.adminScores.leadership} / {r.adminScores.stress} / {r.adminScores.conflict}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#ffe3bf]">
                      {r.peerAverage.leadership} / {r.peerAverage.stress} / {r.peerAverage.conflict}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#ffd89e]/80">
                      {r.telemetryScores.leadership} / {r.telemetryScores.stress} / {r.telemetryScores.conflict}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#4ade80] font-bold">
                      {r.counters.dishesServed}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#38bdf8] font-bold">
                      {r.counters.coopHandoffs}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#ff4d6d] font-bold">
                      {r.counters.curseCollisions + r.counters.bumpsGiven}
                    </td>
                    <td className="py-2.5 px-2 text-center text-[#fbbf24]">
                      {Math.round(r.counters.idleSeconds)}s
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer actions (admin controls the next level) */}
        <div className="px-6 py-4 bg-[#381b0d] border-t border-[#f5b867]/30 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={onResetAll}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1f0e07] hover:bg-[#492514] text-[#ffdcb0] font-display font-bold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Reiniciar Todo
              </button>
            )}

            <button
              type="button"
              onClick={onLeave}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1f0e07] hover:bg-[#492514] text-[#ffdcb0] font-display font-bold text-sm cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Salir al inicio
            </button>
          </div>

          {isAdmin ? (
            <button
              type="button"
              data-start="true"
              onClick={() => onNextLevel(nextLevel)}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-[#65c42e] hover:bg-[#72d637] text-[#17280a] font-display font-bold text-base border-2 border-[#1a0b05] shadow-[0_4px_0_#1a0b05] cursor-pointer"
            >
              <Play className="w-5 h-5 fill-current" />
              {snap.levelIndex + 1 < LEVELS.length ? `Siguiente: Nivel ${nextLevel + 1}` : 'Volver a Jugar'}
            </button>
          ) : (
            <span className="text-xs font-bold text-[#ffdcb0]/80">
              Esperando que el admin inicie el siguiente nivel…
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
