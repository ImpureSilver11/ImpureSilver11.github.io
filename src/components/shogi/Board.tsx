'use client'

import { GOTE, OU, fileLabel, pieceKanji, rankLabel, type Side } from '@/lib/shogi/rules'

const MINCHO = "'Hiragino Mincho ProN', 'Yu Mincho', 'YuMincho', 'Noto Serif JP', serif"

/** 木の駒。五角形に切り抜き、相手の駒は逆さに表示する */
export function Koma({ text, promoted = false, upright, fontSize }: { text: string; promoted?: boolean; upright: boolean; fontSize: string }) {
  return (
    <span
      className="flex"
      style={{
        width: '84%',
        height: '90%',
        filter: 'drop-shadow(0 1px 1.5px rgba(40, 25, 10, 0.55))',
        transform: upright ? undefined : 'rotate(180deg)',
      }}
    >
      <span
        className="flex flex-1 items-center justify-center"
        style={{
          clipPath: 'polygon(50% 0, 85% 15%, 100% 100%, 0 100%, 15% 15%)',
          background: 'linear-gradient(165deg, #fbecc4 0%, #efd398 55%, #dfb873 100%)',
          color: promoted ? '#b7282e' : '#1a1410',
          fontFamily: MINCHO,
          fontWeight: 700,
          fontSize,
          lineHeight: 1,
          paddingTop: '16%',
        }}
      >
        {text}
      </span>
    </span>
  )
}

type BoardProps = {
  board: Int8Array
  /** 手前に置く側。後手なら盤を 180 度回して表示する */
  viewer: Side
  onSquare: (sq: number) => void
  selected?: number | null
  lastTo?: number | null
  targets?: ReadonlySet<number>
  /** 暗く表示するマス（局面編集で置けない場所など） */
  shaded?: ReadonlySet<number>
}

const LINE = 'rgba(55, 35, 15, 0.85)'
// 星（3段目・6段目と3筋・6筋の交点）。表示上の位置で決まり、盤を回しても同じ
const STAR_CELLS = new Set([2 * 9 + 2, 2 * 9 + 5, 5 * 9 + 2, 5 * 9 + 5])

/** 将棋盤。筋・段の目盛り付き */
export function ShogiBoard({ board, viewer, onSquare, selected = null, lastTo = null, targets, shaded }: BoardProps) {
  const flipped = viewer === GOTE
  const order = Array.from({ length: 81 }, (_, i) => (flipped ? 80 - i : i))
  const headers = Array.from({ length: 9 }, (_, i) => (flipped ? 8 - i : i))
  return (
    <div className="mx-auto w-full" style={{ maxWidth: '500px' }}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(9, minmax(0, 1fr)) 1.4rem', marginLeft: '10px' }}>
        {headers.map((c) => (
          <div key={c} className="text-center wa-muted" style={{ fontSize: '12px' }}>
            {fileLabel(c)}
          </div>
        ))}
        <div />
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 1.4rem' }}>
        <div
          style={{
            padding: '10px',
            background: 'linear-gradient(135deg, #ecc983 0%, #e0b467 50%, #d6a656 100%)',
            border: '3px solid #7a4f24',
            boxShadow: '0 4px 10px rgba(60, 40, 20, 0.35)',
          }}
        >
          <div
            className="grid"
            style={{ gridTemplateColumns: 'repeat(9, minmax(0, 1fr))', borderTop: `1px solid ${LINE}`, borderLeft: `1px solid ${LINE}` }}
          >
            {order.map((sq, displayIndex) => {
              const piece = board[sq]
              const type = Math.abs(piece)
              return (
                <button
                  key={sq}
                  type="button"
                  onClick={() => onSquare(sq)}
                  aria-label={`${fileLabel(sq % 9)}${rankLabel(Math.floor(sq / 9))}`}
                  className="relative flex items-center justify-center"
                  style={{
                    aspectRatio: '1 / 1.08',
                    borderRight: `1px solid ${LINE}`,
                    borderBottom: `1px solid ${LINE}`,
                    backgroundColor:
                      selected === sq
                        ? 'rgba(183, 40, 46, 0.25)'
                        : lastTo === sq
                          ? 'rgba(255, 248, 220, 0.55)'
                          : shaded?.has(sq)
                            ? 'rgba(60, 40, 20, 0.28)'
                            : 'transparent',
                  }}
                >
                  {piece !== 0 && (
                    <Koma
                      text={pieceKanji(piece)}
                      promoted={type > OU}
                      upright={Math.sign(piece) === viewer}
                      fontSize="clamp(13px, 3.4vw, 22px)"
                    />
                  )}
                  {targets?.has(sq) && (
                    <span className="absolute rounded-full" style={{ width: '24%', height: '22%', backgroundColor: '#b7282e', opacity: 0.55 }} />
                  )}
                  {STAR_CELLS.has(displayIndex) && (
                    <span
                      className="absolute rounded-full"
                      style={{ width: '5px', height: '5px', right: '-3px', bottom: '-3px', backgroundColor: '#37230f', zIndex: 1 }}
                    />
                  )}
                </button>
              )
            })}
          </div>
        </div>
        <div className="grid" style={{ gridTemplateRows: 'repeat(9, minmax(0, 1fr))', paddingTop: '13px', paddingBottom: '13px' }}>
          {headers.map((r) => (
            <div key={r} className="flex items-center justify-center wa-muted" style={{ fontSize: '12px' }}>
              {rankLabel(r)}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
