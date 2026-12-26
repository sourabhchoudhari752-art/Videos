import React from 'react';
import type { GameItem } from '../types/hub';

interface GameThumbnailProps {
  game: GameItem;
  className?: string;
}

export const GameThumbnail: React.FC<GameThumbnailProps> = React.memo(({ game, className = '' }) => {
  const { engine, accent, bgDark, motif, title, isImported } = game;
  const shift = (motif % 5) * 14;
  const gradId = `gt-${game.id}`;

  const renderArtwork = () => {
    switch (engine) {
      case 'grid_runner':
      case 'drift_circuit':
        return (
          <g>
            <polygon points="100,180 148,55 172,55 220,180" fill="rgba(255,255,255,0.06)" />
            <line x1="160" y1="55" x2="160" y2="180" stroke={accent} strokeWidth="2.5" strokeDasharray="10 8" />
            <line x1="128" y1="180" x2="152" y2="55" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />
            <line x1="192" y1="180" x2="168" y2="55" stroke="rgba(255,255,255,0.22)" strokeWidth="2" />
            <rect x="138" y="122" width="44" height="22" rx="6" fill={accent} />
            <rect x="145" y="114" width="30" height="12" rx="4" fill="#f4f4f5" fillOpacity="0.9" />
            <circle cx="144" cy="144" r="4" fill="#fff" fillOpacity="0.7" />
            <circle cx="176" cy="144" r="4" fill="#fff" fillOpacity="0.7" />
            <path d={`M ${20 + shift} 42 Q 160 12 ${295 - shift} 46`} stroke={accent} strokeOpacity="0.45" strokeWidth="2" fill="none" />
          </g>
        );
      case 'bike_stunt':
        return (
          <g>
            <path d={`M 0 155 Q 75 ${108 + shift * 0.4} 150 138 T 320 122 L 320 180 L 0 180 Z`} fill="rgba(255,255,255,0.07)" />
            <path d={`M 0 155 Q 75 ${108 + shift * 0.4} 150 138 T 320 122`} stroke={accent} strokeWidth="3" fill="none" />
            <g transform="translate(132,88) rotate(-14)">
              <circle cx="0" cy="24" r="14" stroke="#f4f4f5" strokeWidth="4" fill="none" />
              <circle cx="48" cy="24" r="14" stroke="#f4f4f5" strokeWidth="4" fill="none" />
              <path d="M 0 24 L 22 6 L 44 10 L 48 24 M 22 6 L 16 -8 L 32 -12" stroke={accent} strokeWidth="4" strokeLinecap="round" fill="none" />
              <circle cx="30" cy="-16" r="6" fill="#f4f4f5" />
            </g>
          </g>
        );
      case 'cricket_master':
        return (
          <g>
            <ellipse cx="160" cy="138" rx="135" ry="52" fill={accent} fillOpacity="0.16" />
            <polygon points="142,180 150,74 170,74 178,180" fill="#d4b483" fillOpacity="0.28" />
            <line x1="152" y1="68" x2="152" y2="86" stroke="#f4f4f5" strokeWidth="2.5" />
            <line x1="160" y1="68" x2="160" y2="86" stroke="#f4f4f5" strokeWidth="2.5" />
            <line x1="168" y1="68" x2="168" y2="86" stroke="#f4f4f5" strokeWidth="2.5" />
            <circle cx={198 - shift * 0.5} cy={88 + shift * 0.2} r="9" fill="#e11d48" />
            <path d="M 105 148 Q 142 104 198 88" stroke="#f4f4f5" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="4 5" fill="none" />
            <rect x="122" y="106" width="10" height="44" rx="2" transform="rotate(-32 122 106)" fill="#f4f4f5" fillOpacity="0.9" />
          </g>
        );
      case 'football_striker':
        return (
          <g>
            <rect x="64" y="42" width="192" height="82" stroke="#f4f4f5" strokeWidth="3" fill="rgba(255,255,255,0.03)" />
            <path d="M 96 42 V 124 M 128 42 V 124 M 160 42 V 124 M 192 42 V 124 M 224 42 V 124 M 64 69 H 256 M 64 96 H 256" stroke="rgba(255,255,255,0.12)" strokeWidth="1" />
            <circle cx="160" cy="144" r="14" fill="#f4f4f5" />
            <path d="M 160 130 L 168 138 L 165 149 H 155 L 152 138 Z" fill="#0b0d10" />
            <path d={`M 160 130 Q 120 82 ${92 + shift} 58`} stroke={accent} strokeWidth="2.5" strokeDasharray="6 4" fill="none" />
            <circle cx={92 + shift} cy="58" r="7" stroke={accent} strokeWidth="2" fill="none" />
          </g>
        );
      case 'sports_rally':
        return (
          <g>
            <rect x="34" y="28" width="252" height="124" rx="10" stroke="rgba(255,255,255,0.22)" strokeWidth="2" fill="rgba(255,255,255,0.03)" />
            <line x1="160" y1="28" x2="160" y2="152" stroke="rgba(255,255,255,0.18)" strokeWidth="2" strokeDasharray="6 6" />
            <circle cx="160" cy="90" r="22" stroke="rgba(255,255,255,0.16)" strokeWidth="2" fill="none" />
            <rect x="50" y="64" width="10" height="48" rx="4" fill={accent} />
            <rect x="260" y="72" width="10" height="48" rx="4" fill="#f4f4f5" />
            <circle cx={142 + shift * 0.8} cy={82 - shift * 0.25} r="8" fill="#f4f4f5" />
          </g>
        );
      case 'arena_shooter':
      case 'asteroid_vector':
      case 'survival_arena':
        return (
          <g>
            <circle cx="160" cy="90" r="56" stroke={accent} strokeOpacity="0.28" strokeWidth="1.5" fill="none" />
            <circle cx="160" cy="90" r="34" stroke="rgba(255,255,255,0.16)" strokeWidth="1" strokeDasharray="4 4" fill="none" />
            <line x1="160" y1="22" x2="160" y2="158" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            <line x1="92" y1="90" x2="228" y2="90" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            <polygon points="160,64 176,106 160,96 144,106" fill="#f4f4f5" />
            <circle cx="212" cy="54" r="11" stroke={accent} strokeWidth="2.5" fill={accent} fillOpacity="0.2" />
            <circle cx="102" cy="60" r="8" stroke="rgba(255,255,255,0.5)" strokeWidth="2" fill="none" />
            <line x1="168" y1="74" x2="202" y2="58" stroke={accent} strokeWidth="2.5" />
          </g>
        );
      case 'maze_escape':
        return (
          <g>
            <circle cx="160" cy="90" r="68" fill={accent} fillOpacity="0.12" />
            <path d="M 60 36 H 260 V 144 H 60 Z M 60 72 H 136 M 184 72 H 260 M 112 108 H 208 M 112 36 V 60 M 208 108 V 144" stroke="rgba(255,255,255,0.28)" strokeWidth="5" fill="none" strokeLinecap="square" />
            <circle cx="160" cy="90" r="9" fill={accent} />
            <rect x="228" y="48" width="14" height="14" rx="2" fill="#f59e0b" />
          </g>
        );
      case 'tile_match':
      case 'sliding_merge':
      case 'memory_matrix':
        return (
          <g transform="translate(88, 30)">
            {[0, 1, 2, 3].map((r) =>
              [0, 1, 2, 3].map((c) => {
                const active = (r + c + motif) % 4 === 0;
                const alt = (r * 2 + c + motif) % 5 === 0;
                return (
                  <rect
                    key={`${r}-${c}`}
                    x={c * 36}
                    y={r * 30}
                    width="30"
                    height="24"
                    rx="5"
                    fill={active ? accent : alt ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.07)'}
                  />
                );
              })
            )}
          </g>
        );
      case 'tower_defense':
      case 'city_sim':
        return (
          <g>
            <path d="M 0 120 H 92 V 56 H 214 V 132 H 320" stroke="rgba(255,255,255,0.16)" strokeWidth="26" fill="none" strokeLinejoin="round" />
            <path d="M 0 120 H 92 V 56 H 214 V 132 H 320" stroke={accent} strokeOpacity="0.35" strokeWidth="2" strokeDasharray="8 6" fill="none" />
            <rect x="128" y="92" width="28" height="28" rx="6" fill={accent} />
            <circle cx="142" cy="106" r="6" fill="#f4f4f5" />
            <rect x="180" y="18" width="24" height="24" rx="5" fill="#f4f4f5" fillOpacity="0.85" />
            <rect x="64" y="142" width="24" height="24" rx="5" fill="rgba(255,255,255,0.3)" />
          </g>
        );
      case 'brick_breaker':
        return (
          <g>
            {[0, 1, 2, 3, 4, 5].map((c) => (
              <rect key={`r1-${c}`} x={38 + c * 42} y="30" width="36" height="12" rx="3" fill={c % 2 === 0 ? accent : 'rgba(255,255,255,0.24)'} />
            ))}
            {[0, 1, 2, 3, 4, 5].map((c) => (
              <rect key={`r2-${c}`} x={38 + c * 42} y="48" width="36" height="12" rx="3" fill={c % 3 === 0 ? 'rgba(255,255,255,0.34)' : accent} fillOpacity="0.8" />
            ))}
            <circle cx={148 + shift * 0.6} cy="96" r="7" fill="#f4f4f5" />
            <rect x="118" y="140" width="84" height="10" rx="5" fill="#f4f4f5" />
          </g>
        );
      case 'snake_nibbler':
        return (
          <g>
            <path d="M 76 124 H 148 V 68 H 224 V 104" stroke={accent} strokeWidth="14" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="224" cy="104" r="7" fill="#0b0d10" />
            <circle cx="256" cy="54" r="9" fill="#f59e0b" />
          </g>
        );
      case 'board_strategy':
        return (
          <g transform="translate(88, 28)">
            <rect width="144" height="124" rx="10" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)" strokeWidth="2" />
            {[0, 1, 2].map((r) =>
              [0, 1, 2, 3].map((c) => {
                const v = (r * 4 + c + motif) % 5;
                return (
                  <circle
                    key={`${r}-${c}`}
                    cx={22 + c * 33}
                    cy={26 + r * 35}
                    r="11"
                    fill={v === 0 ? accent : v === 2 ? '#f4f4f5' : 'rgba(255,255,255,0.1)'}
                  />
                );
              })
            )}
          </g>
        );
      case 'logic_quiz':
        return (
          <g>
            <rect x="64" y="34" width="192" height="112" rx="12" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.16)" strokeWidth="1.5" />
            <text x="160" y="96" textAnchor="middle" fill={accent} fontSize="46" fontWeight="700" fontFamily="Outfit, sans-serif">
              {['?', 'Σ', 'π', '∑', '</>', 'Δ'][motif % 6]}
            </text>
            <rect x="92" y="114" width="136" height="8" rx="4" fill="rgba(255,255,255,0.16)" />
          </g>
        );
      case 'side_action':
        return (
          <g>
            <rect x="0" y="138" width="120" height="42" fill="rgba(255,255,255,0.08)" />
            <rect x="160" y="116" width="90" height="64" fill="rgba(255,255,255,0.08)" />
            <rect x="275" y="138" width="45" height="42" fill="rgba(255,255,255,0.08)" />
            <rect x="76" y="106" width="24" height="32" rx="6" fill={accent} />
            <circle cx="198" cy="86" r="9" fill="#f59e0b" />
            <path d="M 100 100 Q 145 58 188 84" stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeDasharray="5 5" fill="none" />
          </g>
        );
      default:
        return (
          <g>
            <rect x="96" y="42" width="128" height="96" rx="16" stroke={accent} strokeWidth="2.5" fill={accent} fillOpacity="0.14" />
            <text x="160" y="101" textAnchor="middle" fill="#f4f4f5" fontSize="34" fontWeight="700" fontFamily="Outfit, sans-serif">
              {title.slice(0, 2).toUpperCase()}
            </text>
          </g>
        );
    }
  };

  return (
    <div
      className={`relative overflow-hidden select-none ${className}`}
      style={{ backgroundColor: bgDark }}
    >
      <svg viewBox="0 0 320 180" className="w-full h-full block" aria-hidden="true">
        <defs>
          <radialGradient id={gradId} cx="50%" cy="22%" r="72%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={bgDark} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="320" height="180" fill={`url(#${gradId})`} />
        {renderArtwork()}
      </svg>
      {isImported && (
        <span className="absolute top-2.5 right-2.5 text-[10px] font-medium tracking-wide text-zinc-200 bg-black/70 px-2 py-0.5 rounded">
          Added
        </span>
      )}
    </div>
  );
});
