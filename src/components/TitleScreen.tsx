import { useEffect, useState } from 'react';
import { Eye, Play, Users } from 'lucide-react';
import { Role } from '../shared/types';

interface TitleScreenProps {
  defaultName: string;
  defaultRoom: string;
  onEnter: (role: Role, name: string, roomCode: string) => void;
}

export function TitleScreen({ defaultName, defaultRoom, onEnter }: TitleScreenProps) {
  const [name, setName] = useState(defaultName);
  const [roomCode, setRoomCode] = useState(defaultRoom);
  const [showRoomOpts, setShowRoomOpts] = useState(false);

  // Keep inputs in sync when the room code arrives from URL params or after leaving a room.
  useEffect(() => {
    setRoomCode(defaultRoom);
  }, [defaultRoom]);
  useEffect(() => {
    setName(defaultName);
  }, [defaultName]);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-6 md:p-10">
      {/* Subtle left-side scrim so the title pops over the live 3D scene while leaving the boss & chef visible */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 22% 45%, rgba(28,12,6,0.72) 0%, rgba(28,12,6,0.18) 46%, rgba(28,12,6,0.32) 100%)',
        }}
      />

      <div className="relative z-10 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setShowRoomOpts((v) => !v)}
          aria-label="Configurar sala"
          className="pointer-events-auto inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#2a140a]/90 border border-[#f5b867]/35 text-[#ffdfb3] hover:bg-[#3d1e10] transition-colors cursor-pointer"
        >
          <Users className="w-4 h-4 text-[#f7b924]" />
        </button>
      </div>

      {/* Main Title Emblem & Primary Actions anchored on the left negative space */}
      <div className="relative z-10 max-w-md flex flex-col items-start gap-5">
        <svg
          viewBox="0 0 380 128"
          className="w-[310px] md:w-[370px] h-auto drop-shadow-[0_10px_24px_rgba(0,0,0,0.65)]"
          aria-label="Kaos Chef"
        >
          <defs>
            <filter id="titleShadow" x="-10%" y="-10%" width="120%" height="130%">
              <feDropShadow dx="0" dy="6" stdDeviation="0" floodColor="#2d1206" floodOpacity="0.95" />
            </filter>
          </defs>
          {/* Cute Chef Hat Crest */}
          <g transform="translate(8, 12)">
            <circle cx="28" cy="24" r="15" fill="#fff8ee" stroke="#2d1206" strokeWidth="5" />
            <circle cx="48" cy="18" r="17" fill="#fff8ee" stroke="#2d1206" strokeWidth="5" />
            <circle cx="67" cy="25" r="14" fill="#fff8ee" stroke="#2d1206" strokeWidth="5" />
            <rect x="20" y="32" width="54" height="18" rx="6" fill="#fff4e3" stroke="#2d1206" strokeWidth="5" />
          </g>
          <text
            x="92"
            y="72"
            fontFamily="Fredoka, system-ui, sans-serif"
            fontWeight="700"
            fontSize="68"
            fill="#ffbe3b"
            stroke="#2d1206"
            strokeWidth="12"
            paintOrder="stroke fill"
            filter="url(#titleShadow)"
          >
            KAOS
          </text>
          <text
            x="48"
            y="114"
            fontFamily="Fredoka, system-ui, sans-serif"
            fontWeight="700"
            fontSize="50"
            fill="#fff5e6"
            stroke="#2d1206"
            strokeWidth="10"
            paintOrder="stroke fill"
            letterSpacing="6"
          >
            CHEF
          </text>
        </svg>

        {showRoomOpts && (
          <div className="pointer-events-auto w-full max-w-xs p-3.5 rounded-2xl bg-[#2a140a]/95 border border-[#f5b867]/35 shadow-xl flex flex-col gap-2.5">
            <label className="flex flex-col gap-1 text-xs font-bold text-[#ffdcb0]">
              Nombre
              <input
                type="text"
                maxLength={14}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Tu chef"
                className="px-3 py-2 rounded-lg bg-[#1a0b05] border border-[#f5b867]/30 text-[#fff6ea] text-sm focus:outline-none focus:border-[#f7b924]"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-bold text-[#ffdcb0]">
              Sala
              <input
                type="text"
                maxLength={8}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="KAOS1"
                className="px-3 py-2 rounded-lg bg-[#1a0b05] border border-[#f5b867]/30 text-[#fff6ea] text-sm font-mono-num uppercase focus:outline-none focus:border-[#f7b924]"
              />
            </label>
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={() => onEnter('player', name || 'Chef', roomCode || 'KAOS1')}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-2xl bg-[#65c42e] hover:bg-[#72d637] active:translate-y-0.5 text-[#17280a] font-display font-bold text-xl border-[3px] border-[#1f1008] shadow-[0_5px_0_#1f1008] transition-transform cursor-pointer whitespace-nowrap"
          >
            <Play className="w-6 h-6 fill-current" />
            Jugar
          </button>

          <button
            type="button"
            onClick={() => onEnter('admin', 'Admin', roomCode || 'KAOS1')}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-[#f7b924] hover:bg-[#ffc63d] active:translate-y-0.5 text-[#2b1506] font-display font-bold text-lg border-[3px] border-[#1f1008] shadow-[0_5px_0_#1f1008] transition-transform cursor-pointer whitespace-nowrap"
          >
            <Eye className="w-5 h-5" />
            Espectar (Admin)
          </button>
        </div>

        <p className="text-[#ffe3bf]/80 text-xs font-bold max-w-xs leading-snug">
          El admin inicia y termina cada nivel · rondas de 60 segundos · 4 chefs por sala
        </p>
      </div>

      {/* Flat borderless single-line key hint */}
      <div className="relative z-10 text-[#ffe3bf]/80 text-xs md:text-sm font-bold tracking-wide">
        WASD Mover · E / Espacio Usar · Shift Dash · C Ping · M Micrófono
      </div>
    </div>
  );
}
