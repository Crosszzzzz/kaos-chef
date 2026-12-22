import { ArrowRight, X } from 'lucide-react';
import { DishIcon } from './DishIcon';
import { DishId } from '../shared/types';

interface HowToPlayModalProps {
  onClose: () => void;
}

const RECIPE_GUIDES: Array<{ dish: DishId; name: string; steps: string[] }> = [
  { dish: 'soup', name: 'Sopa', steps: ['Tomate', 'Picar', 'Olla', 'Plato'] },
  { dish: 'salad', name: 'Ensalada', steps: ['Lechuga + Tomate', 'Picar ambos', 'Plato'] },
  { dish: 'pasta_dish', name: 'Pasta', steps: ['Pasta en Olla', 'Tomate picado', 'Plato'] },
  { dish: 'burger', name: 'Burger', steps: ['Carne en Olla', 'Pan + Lechuga picada', 'Plato'] },
];

export function HowToPlayModal({ onClose }: HowToPlayModalProps) {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#160904]/85">
      <div className="w-full max-w-xl rounded-3xl bg-[#2c150b] border-[3px] border-[#f7b924] shadow-[0_20px_60px_rgba(0,0,0,0.8)] overflow-hidden">
        <div className="px-5 py-3.5 bg-[#3a1c0e] border-b border-[#f5b867]/30 flex items-center justify-between">
          <h2 className="font-display font-bold text-xl text-[#fff5e6]">¿Cómo se juega?</h2>
          <button
            type="button"
            aria-label="Cerrar guía"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-[#1f0e07] text-[#ffdcb0] hover:bg-[#4d2715] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* 4 visual steps */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              { n: '1', t: 'Toma', sub: 'Cajas de color', col: '#ef5350' },
              { n: '2', t: 'Prepara', sub: 'PICAR / OLLA', col: '#4ade80' },
              { n: '3', t: 'Sirve', sub: 'En PLATOS', col: '#fff4e3' },
              { n: '4', t: 'Entrega', sub: '▼ ENTREGAR', col: '#f7b924' },
            ].map((s) => (
              <div
                key={s.n}
                className="p-3 rounded-2xl bg-[#381b0e] border border-[#f5b867]/25 flex flex-col items-center gap-1"
              >
                <span
                  className="w-7 h-7 rounded-full font-display font-bold text-sm flex items-center justify-center text-[#1a0b05]"
                  style={{ backgroundColor: s.col }}
                >
                  {s.n}
                </span>
                <div className="font-display font-bold text-sm text-[#fff6ea]">{s.t}</div>
                <div className="text-[11px] font-bold text-[#ffdcb0]/80">{s.sub}</div>
              </div>
            ))}
          </div>

          <div className="px-3.5 py-2.5 rounded-xl bg-[#1e0e07] border border-[#f7b924]/35 text-xs font-bold text-[#ffe3bf] text-center">
            No se entrega solo: lleva el <span className="text-[#fff6ea]">plato terminado</span> a la ventanilla amarilla{' '}
            <span className="text-[#f7b924]">▼ ENTREGAR</span> y pulsa{' '}
            <span className="px-1.5 py-0.5 rounded bg-[#3b1f10] font-mono-num">E</span> o{' '}
            <span className="px-1.5 py-0.5 rounded bg-[#3b1f10] font-mono-num">Espacio</span>.
          </div>

          {/* Visual Recipe Chart */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {RECIPE_GUIDES.map((r) => (
              <div
                key={r.dish}
                className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-[#361a0e] border border-[#f5b867]/20"
              >
                <DishIcon dishId={r.dish} className="w-10 h-10 shrink-0" />
                <div className="min-w-0">
                  <div className="font-display font-bold text-sm text-[#fff6ea]">{r.name}</div>
                  <div className="flex flex-wrap items-center gap-1 text-[10px] font-bold text-[#ffdcb0]/85">
                    {r.steps.map((st, i) => (
                      <span key={st} className="inline-flex items-center gap-0.5">
                        {i > 0 && <ArrowRight className="w-2.5 h-2.5 text-[#f7b924]" />}
                        <span>{st}</span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Controls row */}
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs font-bold text-[#ffdcb0]/85">
            <span><strong className="text-[#f7b924]">WASD / Flechas</strong> Mover</span>
            <span><strong className="text-[#f7b924]">E / Espacio</strong> Agarrar / Picar / Entregar</span>
            <span><strong className="text-[#f7b924]">Shift</strong> Dash</span>
            <span><strong className="text-[#f7b924]">C</strong> Pedir ayuda</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 rounded-2xl bg-[#65c42e] hover:bg-[#72d637] text-[#17280a] font-display font-bold text-base border-2 border-[#1a0b05] shadow-[0_4px_0_#1a0b05] cursor-pointer"
          >
            ¡Entendido!
          </button>
        </div>
      </div>
    </div>
  );
}
