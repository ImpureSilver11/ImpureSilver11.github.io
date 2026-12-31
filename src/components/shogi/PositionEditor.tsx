'use client'

import { useMemo, useState } from 'react'
import { Koma, ShogiBoard } from './Board'
import {
  FU, KY, KE, GI, KI, KA, HI, OU, TO, NY, NK, NG, UM, RY,
  GOTE,
  HAND_TYPES,
  PIECE_KANJI,
  SENTE,
  canPlaceInEditor,
  clonePosition,
  emptyPosition,
  handOf,
  initialPosition,
  pieceCounts,
  validatePosition,
  type Position,
  type Side,
} from '@/lib/shogi/rules'

const PALETTE = [OU, HI, KA, KI, GI, KE, KY, FU, RY, UM, NG, NK, NY, TO]
const ERASE = 0
/** 持ち駒の枚数の上限（表示が崩れない程度） */
const MAX_HAND = 99

type Props = {
  initial: Position
  /** 手前に置く側（対局でのあなたの手番） */
  viewer: Side
  onStart: (pos: Position) => void
  onCancel: () => void
}

export default function PositionEditor({ initial, viewer, onStart, onCancel }: Props) {
  const [pos, setPos] = useState<Position>(() => clonePosition(initial))
  const [tool, setTool] = useState<number>(FU)
  const [owner, setOwner] = useState<Side>(SENTE)
  const [notice, setNotice] = useState('')

  const errors = useMemo(() => validatePosition(pos), [pos])
  const { counts } = useMemo(() => pieceCounts(pos), [pos])

  const update = (fn: (next: Position) => void) => {
    setPos((p) => {
      const next = clonePosition(p)
      fn(next)
      return next
    })
  }

  // 駒を置くときは、選んでいる持ち主が置けないマスを暗くする
  const shaded = useMemo(
    () => (tool === ERASE ? new Set<number>() : new Set(Array.from({ length: 81 }, (_, i) => i).filter((sq) => !canPlaceInEditor(sq, owner)))),
    [tool, owner],
  )

  const onSquare = (sq: number) => {
    if (tool !== ERASE && !canPlaceInEditor(sq, owner)) {
      setNotice(owner === SENTE ? '先手の駒は七〜九段目にだけ置けます' : '後手の駒は一〜三段目にだけ置けます')
      return
    }
    setNotice('')
    update((next) => {
      const value = tool === ERASE ? 0 : tool * owner
      // 同じ駒をもう一度押したら取り除く
      next.board[sq] = next.board[sq] === value ? 0 : value
    })
  }

  const changeHand = (s: Side, t: number, delta: number) => {
    update((next) => {
      const hand = handOf(next, s)
      hand[t] = Math.max(0, Math.min(MAX_HAND, hand[t] + delta))
    })
  }

  const renderHandEditor = (s: Side) => {
    const hand = handOf(pos, s)
    return (
      <div className="flex items-center gap-3">
        <span className="wa-muted shrink-0" style={{ fontSize: '12px', writingMode: 'vertical-rl', letterSpacing: '0.2em' }}>
          {s === SENTE ? '先手' : '後手'}
        </span>
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 flex-1 px-2 py-1"
          style={{ background: 'linear-gradient(135deg, #c99a55, #b8873f)', border: '2px solid #7a4f24' }}
        >
          {HAND_TYPES.map((t) => (
            <div key={t} className="flex items-center gap-1">
              <span className="flex items-center justify-center" style={{ width: '1.9rem', height: '2.1rem' }}>
                <Koma text={PIECE_KANJI[t]} upright={s === viewer} fontSize="15px" />
              </span>
              <button type="button" className="wa-btn" style={{ padding: '0 0.4rem' }} onClick={() => changeHand(s, t, -1)} aria-label={`${PIECE_KANJI[t]}を減らす`}>
                −
              </button>
              <span style={{ minWidth: '1.2rem', textAlign: 'center', fontWeight: 700, color: '#2b2118' }}>{hand[t]}</span>
              <button type="button" className="wa-btn" style={{ padding: '0 0.4rem' }} onClick={() => changeHand(s, t, 1)} aria-label={`${PIECE_KANJI[t]}を増やす`}>
                ＋
              </button>
            </div>
          ))}
        </div>
      </div>
    )
  }

  const toolButton = (t: number) => {
    const active = tool === t
    return (
      <button
        key={t}
        type="button"
        onClick={() => setTool(t)}
        className="flex items-center justify-center"
        style={{
          width: '2.4rem',
          height: '2.6rem',
          outline: active ? '2px solid #b7282e' : '1px solid #c9b38a',
          backgroundColor: active ? 'rgba(183,40,46,0.15)' : '#fffdf7',
        }}
        aria-label={PIECE_KANJI[t]}
      >
        <Koma text={t === OU ? (owner === SENTE ? '玉' : '王') : PIECE_KANJI[t]} promoted={t > OU} upright={owner === viewer} fontSize="17px" />
      </button>
    )
  }

  return (
    <section className="wa-panel space-y-4">
      <h2 className="wa-subtitle">局面の編集</h2>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-4">
          <span>置く駒の持ち主</span>
          {([SENTE, GOTE] as Side[]).map((s) => (
            <label key={s} className="flex items-center gap-1">
              <input type="radio" name="owner" checked={owner === s} onChange={() => setOwner(s)} />
              {s === SENTE ? '先手（▲）' : '後手（△）'}
            </label>
          ))}
        </div>
        <div className="flex flex-wrap gap-1">
          {PALETTE.map(toolButton)}
          <button
            type="button"
            onClick={() => setTool(ERASE)}
            className="px-3"
            style={{
              height: '2.6rem',
              outline: tool === ERASE ? '2px solid #b7282e' : '1px solid #c9b38a',
              backgroundColor: tool === ERASE ? 'rgba(183,40,46,0.15)' : '#fffdf7',
            }}
          >
            消す
          </button>
        </div>
        <p className="wa-muted" style={{ fontSize: '12px' }}>
          駒を選んでから盤のマスを押すと置けます。同じ駒をもう一度押すと取り除きます。先手の駒は七〜九段目、後手の駒は一〜三段目にだけ置けます
        </p>
      </div>

      {renderHandEditor(-viewer as Side)}
      <ShogiBoard board={pos.board} viewer={viewer} onSquare={onSquare} shaded={shaded} />
      {notice && (
        <p className="wa-accent text-center" style={{ fontSize: '12px' }}>
          {notice}
        </p>
      )}
      {renderHandEditor(viewer)}

      <div className="flex flex-wrap items-center gap-4">
        <span>最初に指す側</span>
        {([SENTE, GOTE] as Side[]).map((s) => (
          <label key={s} className="flex items-center gap-1">
            <input type="radio" name="turn" checked={pos.turn === s} onChange={() => update((next) => { next.turn = s })} />
            {s === SENTE ? '先手' : '後手'}
          </label>
        ))}
        <span className="wa-muted ml-auto" style={{ fontSize: '12px' }}>
          使った駒: {HAND_TYPES.map((t) => `${PIECE_KANJI[t]}${counts[t]}`).join('　')}
        </span>
      </div>

      {errors.length > 0 && (
        <ul className="wa-accent list-disc pl-5 space-y-0.5" style={{ fontSize: '12px' }}>
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="button" className="wa-btn-primary" disabled={errors.length > 0} style={{ opacity: errors.length > 0 ? 0.45 : 1 }} onClick={() => onStart(pos)}>
          この局面で対局を始める
        </button>
        <button type="button" className="wa-btn" onClick={() => setPos(initialPosition())}>
          平手の初期配置にする
        </button>
        <button type="button" className="wa-btn" onClick={() => setPos(emptyPosition())}>
          盤を空にする
        </button>
        <button type="button" className="wa-btn ml-auto" onClick={onCancel}>
          編集をやめる
        </button>
      </div>
    </section>
  )
}

