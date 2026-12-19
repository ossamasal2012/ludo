import { useMemo } from 'react';
import {
  COLOR_HEX,
  HOME_COLUMN_COORDS,
  OUTER_TRACK_COORDS,
  START_SQUARES,
  STAR_SQUARES,
  YARD_TOKEN_COORDS,
  getTokenGridCoord,
} from '../game/board.ts';
import type { GameState, LegalMove, PlayerColor } from '../game/types.ts';

interface BoardThemePalette {
  frame: string;
  frameRim: string;
  cellLight: string;
  cellBorder: string;
  yardInner: string;
  centerBg: string;
  starFill: string;
}

const BOARD_THEMES: Record<string, BoardThemePalette> = {
  royal_walnut: {
    frame: '#2C1E16',
    frameRim: '#B8893D',
    cellLight: '#F7F3EA',
    cellBorder: '#D4C8B4',
    yardInner: '#F9F5ED',
    centerBg: '#1F1611',
    starFill: '#B8893D',
  },
  ivory_marble: {
    frame: '#E5E0D5',
    frameRim: '#9E9480',
    cellLight: '#FFFFFF',
    cellBorder: '#DDD7CB',
    yardInner: '#FBFAF7',
    centerBg: '#D8D2C5',
    starFill: '#8C7A5B',
  },
  emerald_felt: {
    frame: '#0E3F30',
    frameRim: '#C9A255',
    cellLight: '#EEF4F0',
    cellBorder: '#C0D4C8',
    yardInner: '#F3F8F5',
    centerBg: '#0B2F24',
    starFill: '#B68A35',
  },
  slate_obsidian: {
    frame: '#151922',
    frameRim: '#475569',
    cellLight: '#E8EDF3',
    cellBorder: '#CBD5E1',
    yardInner: '#F1F5F9',
    centerBg: '#0F131A',
    starFill: '#64748B',
  },
};

function StarGlyph({ x, y, fill }: { x: number; y: number; fill: string }) {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.34 : 0.14;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${x + 0.5 + r * Math.cos(angle)},${y + 0.5 + r * Math.sin(angle)}`);
  }
  return <polygon points={pts.join(' ')} fill={fill} opacity={0.92} />;
}

function TokenShape({
  cx,
  cy,
  color,
  style,
  isMovable,
  shortcutLabel,
}: {
  cx: number;
  cy: number;
  color: PlayerColor;
  style: string;
  isMovable: boolean;
  shortcutLabel?: number;
}) {
  const pal = COLOR_HEX[color];
  return (
    <g>
      {isMovable && (
        <circle
          cx={cx}
          cy={cy}
          r={0.44}
          fill="none"
          stroke={pal.light}
          strokeWidth={0.07}
          className="animate-token-ring"
        />
      )}
      {/* Ground shadow */}
      <ellipse cx={cx} cy={cy + 0.12} rx={0.33} ry={0.27} fill="rgba(0,0,0,0.28)" />

      {style === 'crown_jewel' ? (
        <g>
          <polygon
            points={`${cx},${cy - 0.34} ${cx + 0.31},${cy - 0.08} ${cx + 0.22},${cy + 0.28} ${cx - 0.22},${cy + 0.28} ${cx - 0.31},${cy - 0.08}`}
            fill={pal.main}
            stroke="#FFFFFF"
            strokeWidth={0.05}
          />
          <polygon
            points={`${cx},${cy - 0.22} ${cx + 0.16},${cy - 0.04} ${cx},${cy + 0.16} ${cx - 0.16},${cy - 0.04}`}
            fill={pal.light}
            opacity={0.7}
          />
        </g>
      ) : style === 'hex_totem' ? (
        <g>
          <polygon
            points={`${cx},${cy - 0.34} ${cx + 0.3},${cy - 0.17} ${cx + 0.3},${cy + 0.17} ${cx},${cy + 0.34} ${cx - 0.3},${cy + 0.17} ${cx - 0.3},${cy - 0.17}`}
            fill={pal.main}
            stroke="#FFFFFF"
            strokeWidth={0.05}
          />
          <circle cx={cx} cy={cy} r={0.14} fill={pal.light} />
        </g>
      ) : (
        /* Classic 3D-shaded heirloom pawn */
        <g>
          <circle cx={cx} cy={cy} r={0.33} fill={pal.dark} stroke="#FFFFFF" strokeWidth={0.045} />
          <circle cx={cx} cy={cy - 0.05} r={0.28} fill={pal.main} />
          <ellipse cx={cx - 0.07} cy={cy - 0.15} rx={0.1} ry={0.07} fill="#FFFFFF" opacity={0.48} />
          <circle cx={cx} cy={cy - 0.05} r={0.12} fill="none" stroke={pal.light} strokeWidth={0.03} opacity={0.85} />
        </g>
      )}

      {isMovable && shortcutLabel !== undefined && (
        <g>
          <circle cx={cx + 0.24} cy={cy - 0.24} r={0.16} fill="#111827" stroke="#FFFFFF" strokeWidth={0.03} />
          <text
            x={cx + 0.24}
            y={cy - 0.185}
            textAnchor="middle"
            fontSize="0.21"
            fontWeight="700"
            fill="#FFFFFF"
            fontFamily="JetBrains Mono, monospace"
          >
            {shortcutLabel}
          </text>
        </g>
      )}
    </g>
  );
}

export function LudoBoard({
  gameState,
  boardTheme = 'royal_walnut',
  tokenStyle = 'classic_pawn',
  canAct,
  onSelectMove,
  animationsEnabled = true,
}: {
  gameState: GameState;
  boardTheme?: string;
  tokenStyle?: string;
  canAct: boolean;
  onSelectMove: (move: LegalMove) => void;
  animationsEnabled?: boolean;
}) {
  const pal = BOARD_THEMES[boardTheme] ?? BOARD_THEMES.royal_walnut;

  const legalMap = useMemo(() => {
    const map = new Map<string, { move: LegalMove; idx: number }>();
    if (!canAct || gameState.phase !== 'await_move') return map;
    gameState.legalMoves.forEach((move, idx) => {
      map.set(`${move.ownerSeat}:${move.tokenIndex}`, { move, idx: idx + 1 });
    });
    return map;
  }, [canAct, gameState.phase, gameState.legalMoves]);

  // Group tokens occupying the exact same visual cell so stacked pieces fan out cleanly
  const renderedTokens = useMemo(() => {
    const byCell = new Map<
      string,
      Array<{
        seatIndex: number;
        tokenIndex: number;
        color: PlayerColor;
        progress: number;
        col: number;
        row: number;
      }>
    >();

    for (const player of gameState.players) {
      if (player.forfeited) continue;
      for (const token of player.tokens) {
        const coord = getTokenGridCoord(player.color, token.progress, token.index);
        const key = `${coord.col.toFixed(2)},${coord.row.toFixed(2)}`;
        const arr = byCell.get(key) ?? [];
        arr.push({
          seatIndex: player.seatIndex,
          tokenIndex: token.index,
          color: player.color,
          progress: token.progress,
          col: coord.col,
          row: coord.row,
        });
        byCell.set(key, arr);
      }
    }

    const items: Array<{
      seatIndex: number;
      tokenIndex: number;
      color: PlayerColor;
      cx: number;
      cy: number;
      scale: number;
    }> = [];

    for (const group of byCell.values()) {
      const len = group.length;
      group.forEach((g, idx) => {
        const baseCx = g.col + 0.5;
        const baseCy = g.row + 0.5;
        if (len === 1 || g.progress < 0 || g.progress >= 56) {
          items.push({
            seatIndex: g.seatIndex,
            tokenIndex: g.tokenIndex,
            color: g.color,
            cx: g.progress < 0 || g.progress >= 56 ? g.col + 0.5 : baseCx,
            cy: g.progress < 0 || g.progress >= 56 ? g.row + 0.5 : baseCy,
            scale: 1,
          });
        } else {
          // Neat diagonal/grid fan-out for stacked tokens on same track square
          const offsets: Array<[number, number]> =
            len === 2
              ? [[-0.17, -0.1], [0.17, 0.1]]
              : len === 3
                ? [[-0.19, -0.15], [0.19, -0.15], [0, 0.18]]
                : [[-0.19, -0.17], [0.19, -0.17], [-0.19, 0.17], [0.19, 0.17]];
          const [ox, oy] = offsets[idx % offsets.length];
          items.push({
            seatIndex: g.seatIndex,
            tokenIndex: g.tokenIndex,
            color: g.color,
            cx: baseCx + ox,
            cy: baseCy + oy,
            scale: len === 2 ? 0.8 : 0.72,
          });
        }
      });
    }

    // Draw movable tokens last so they sit above others for crisp tapping/clicking
    items.sort((a, b) => {
      const am = legalMap.has(`${a.seatIndex}:${a.tokenIndex}`) ? 1 : 0;
      const bm = legalMap.has(`${b.seatIndex}:${b.tokenIndex}`) ? 1 : 0;
      return am - bm;
    });
    return items;
  }, [gameState.players, legalMap]);

  const currentColor = gameState.players[gameState.currentTurnSeat]?.color;
  const captureBurstCoord =
    gameState.lastCaptureAt && OUTER_TRACK_COORDS[gameState.lastCaptureAt.squareIndex]
      ? OUTER_TRACK_COORDS[gameState.lastCaptureAt.squareIndex]
      : null;

  return (
    <div
      className="relative w-full aspect-square max-w-[640px] mx-auto select-none rounded-2xl p-2 shadow-2xl"
      style={{
        background: pal.frame,
        border: `2px solid ${pal.frameRim}`,
      }}
      data-testid="ludo-board"
    >
      <svg
        viewBox="0 0 15 15"
        className="w-full h-full rounded-xl overflow-hidden block"
        role="img"
        aria-label="LUDO Board"
      >
        {/* Board neutral canvas */}
        <rect x={0} y={0} width={15} height={15} fill={pal.cellLight} />

        {/* 4 Corner Quadrants */}
        {(
          [
            { color: 'red' as PlayerColor, x: 0, y: 0 },
            { color: 'green' as PlayerColor, x: 9, y: 0 },
            { color: 'yellow' as PlayerColor, x: 9, y: 9 },
            { color: 'blue' as PlayerColor, x: 0, y: 9 },
          ]
        ).map(({ color, x, y }) => {
          const isTurn = currentColor === color && gameState.status === 'active';
          return (
            <g key={color}>
              <rect
                x={x}
                y={y}
                width={6}
                height={6}
                fill={COLOR_HEX[color].main}
                stroke={isTurn ? '#FFFFFF' : pal.frameRim}
                strokeWidth={isTurn ? 0.14 : 0.04}
              />
              <rect
                x={x + 0.85}
                y={y + 0.85}
                width={4.3}
                height={4.3}
                rx={0.55}
                fill={pal.yardInner}
                stroke="rgba(0,0,0,0.08)"
                strokeWidth={0.04}
              />
              {/* 4 empty yard sockets */}
              {YARD_TOKEN_COORDS[color].map((yc, idx) => (
                <circle
                  key={idx}
                  cx={yc.col + 0.5}
                  cy={yc.row + 0.5}
                  r={0.48}
                  fill={COLOR_HEX[color].softBg}
                  stroke={COLOR_HEX[color].main}
                  strokeWidth={0.06}
                  opacity={0.9}
                />
              ))}
            </g>
          );
        })}

        {/* 52 Shared Outer Track Squares */}
        {OUTER_TRACK_COORDS.map((coord, idx) => {
          let fill = pal.cellLight;
          if (START_SQUARES.includes(idx)) {
            if (idx === 0) fill = COLOR_HEX.red.main;
            else if (idx === 13) fill = COLOR_HEX.green.main;
            else if (idx === 26) fill = COLOR_HEX.yellow.main;
            else if (idx === 39) fill = COLOR_HEX.blue.main;
          }
          const isStar = gameState.rules.enableSafeSquares && STAR_SQUARES.includes(idx);
          const isStart = gameState.rules.safeStartSquares && START_SQUARES.includes(idx);
          return (
            <g key={idx}>
              <rect
                x={coord.col}
                y={coord.row}
                width={1}
                height={1}
                fill={fill}
                stroke={pal.cellBorder}
                strokeWidth={0.035}
              />
              {isStar && <StarGlyph x={coord.col} y={coord.row} fill={pal.starFill} />}
              {isStart && <StarGlyph x={coord.col} y={coord.row} fill="rgba(255,255,255,0.78)" />}
            </g>
          );
        })}

        {/* 4 Colored Home Columns */}
        {(['red', 'green', 'yellow', 'blue'] as PlayerColor[]).map((color) =>
          HOME_COLUMN_COORDS[color].map((coord, i) => (
            <rect
              key={`${color}-${i}`}
              x={coord.col}
              y={coord.row}
              width={1}
              height={1}
              fill={COLOR_HEX[color].main}
              stroke="rgba(255,255,255,0.45)"
              strokeWidth={0.035}
            />
          ))
        )}

        {/* Center Finish Triangles */}
        <g>
          <rect x={6} y={6} width={3} height={3} fill={pal.centerBg} />
          <polygon points="6,6 7.5,7.5 6,9" fill={COLOR_HEX.red.main} stroke="rgba(255,255,255,0.35)" strokeWidth={0.04} />
          <polygon points="6,6 9,6 7.5,7.5" fill={COLOR_HEX.green.main} stroke="rgba(255,255,255,0.35)" strokeWidth={0.04} />
          <polygon points="9,6 9,9 7.5,7.5" fill={COLOR_HEX.yellow.main} stroke="rgba(255,255,255,0.35)" strokeWidth={0.04} />
          <polygon points="6,9 9,9 7.5,7.5" fill={COLOR_HEX.blue.main} stroke="rgba(255,255,255,0.35)" strokeWidth={0.04} />
          <circle cx={7.5} cy={7.5} r={0.28} fill={pal.frameRim} opacity={0.95} />
        </g>

        {/* Capture Burst Effect */}
        {captureBurstCoord && gameState.lastCaptureAt && animationsEnabled && (
          <circle
            key={`cap-${gameState.lastCaptureAt.seq}`}
            cx={captureBurstCoord.col + 0.5}
            cy={captureBurstCoord.row + 0.5}
            r={0.45}
            fill="none"
            stroke={COLOR_HEX[gameState.lastCaptureAt.color].main}
            strokeWidth={0.14}
            className="animate-capture-burst pointer-events-none"
          />
        )}

        {/* Active Tokens */}
        {renderedTokens.map((t) => {
          const entry = legalMap.get(`${t.seatIndex}:${t.tokenIndex}`);
          const isMovable = Boolean(entry);
          return (
            <g
              key={`tok-${t.seatIndex}-${t.tokenIndex}`}
              transform={`translate(${t.cx}, ${t.cy}) scale(${t.scale})`}
              style={{
                transition: animationsEnabled ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)' : undefined,
                cursor: isMovable ? 'pointer' : 'default',
              }}
              role={isMovable ? 'button' : undefined}
              tabIndex={isMovable ? 0 : undefined}
              aria-label={
                isMovable
                  ? `Move ${t.color} token ${t.tokenIndex + 1}`
                  : `${t.color} token ${t.tokenIndex + 1}`
              }
              onClick={() => {
                if (entry) onSelectMove(entry.move);
              }}
              onKeyDown={(e) => {
                if (entry && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onSelectMove(entry.move);
                }
              }}
            >
              <TokenShape
                cx={0}
                cy={0}
                color={t.color}
                style={tokenStyle}
                isMovable={isMovable}
                shortcutLabel={entry?.idx}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
