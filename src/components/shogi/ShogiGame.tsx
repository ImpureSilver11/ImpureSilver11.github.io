'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Level } from '@/lib/shogi/ai'
import {
  GOTE,
  HAND_TYPES,
  OU,
  PIECE_KANJI,
  SENTE,
  applyMove,
  fileLabel,
  handOf,
  inCheck,
  initialPosition,
  legalMoves,
  moveToText,
  positionKey,
  rankLabel,
  type Move,
  type Position,
  type Side,
} from '@/lib/shogi/rules'

type Settings = { level: Level; human: Side }
type Selection = { from: number } | { drop: number } | null

type Game = {
  pos: Position
  /** 開始局面からの局面キー（千日手の判定用） */
  keys: string[]
  /** 各手が王手だったか */
  checks: boolean[]
  kifu: string[]
  lastMove: Move | null
  result: string | null
}

const LEVEL_LABELS: Record<Level, string> = { easy: '弱い', normal: '普通', hard: '強い' }
const sideName = (s: Side) => (s === SENTE ? '先手' : '後手')
const selectStyle = 'bg-black border border-green-700 text-green-300 px-2 py-1'
const pieceFont = "'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif JP', serif"

function newGame(): Game {
  const pos = initialPosition()
  return { pos, keys: [positionKey(pos)], checks: [], kifu: [], lastMove: null, result: null }
}

/** 指し手を適用し、詰み・千日手を判定した新しい状態を返す */
function play(game: Game, m: Move): Game {
  const mover = game.pos.turn
  const prevTo = game.lastMove ? game.lastMove.to : null
  const text = moveToText(game.pos, m, prevTo)
  const pos = applyMove(game.pos, m)
  const key = positionKey(pos)
  const check = inCheck(pos)
  const next: Game = {
    pos,
    keys: [...game.keys, key],
    checks: [...game.checks, check],
    kifu: [...game.kifu, text],
    lastMove: m,
    result: null,
  }
  if (legalMoves(pos).length === 0) {
    next.result = `まで${next.kifu.length}手で${sideName(mover)}の勝ち（詰み）`
    return next
  }
  // 千日手: 同じ局面が 4 回出たら引き分け。ただし片方が王手をかけ続けていたらその側の負け
  const occurrences = next.keys.filter((k) => k === key).length
  if (occurrences >= 4) {
    const first = next.keys.indexOf(key)
    // keys[i] は i 手目の後の局面、checks[j] は j+1 手目が王手だったか。
    // first+1 手目から今の手までが 1 周分で、span の最後の要素が今指した側の手
    const span = next.checks.slice(first)
    const moverParity = (span.length - 1) % 2
    const moverChecks = span.filter((_, i) => i % 2 === moverParity)
    const opponentChecks = span.filter((_, i) => i % 2 !== moverParity)
    if (moverChecks.length > 0 && moverChecks.every(Boolean)) {
      next.result = `連続王手の千日手で${sideName(-mover as Side)}の勝ち`
    } else if (opponentChecks.length > 0 && opponentChecks.every(Boolean)) {
      next.result = `連続王手の千日手で${sideName(mover)}の勝ち`
    } else {
      next.result = '千日手で引き分け'
    }
  }
  return next
}

export default function ShogiGame() {
  const [settings, setSettings] = useState<Settings>({ level: 'normal', human: SENTE })
  const [game, setGame] = useState<Game>(newGame)
  const [selected, setSelected] = useState<Selection>(null)
  const [promoChoice, setPromoChoice] = useState<{ from: number; to: number } | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const requestId = useRef(0)

  const cpu = -settings.human as Side
  const { pos } = game

  useEffect(() => {
    const worker = new Worker(new URL('../../lib/shogi/worker.ts', import.meta.url))
    workerRef.current = worker
    return () => worker.terminate()
  }, [])

  const restart = useCallback((s: Settings) => {
    requestId.current++
    setSettings(s)
    setGame(newGame())
    setSelected(null)
    setPromoChoice(null)
  }, [])

  // CPU の手番
  useEffect(() => {
    const worker = workerRef.current
    if (!worker || game.result || pos.turn !== cpu) return
    const id = ++requestId.current
    const onMessage = (e: MessageEvent<{ id: number; move: Move | null }>) => {
      if (e.data.id !== id || !e.data.move) return
      const move = e.data.move
      setGame((g) => (g.pos === pos ? play(g, move) : g))
    }
    worker.addEventListener('message', onMessage)
    const timer = setTimeout(() => worker.postMessage({ id, pos, level: settings.level }), 300)
    return () => {
      clearTimeout(timer)
      worker.removeEventListener('message', onMessage)
    }
  }, [pos, cpu, game.result, settings.level])

  const humanTurn = !game.result && pos.turn === settings.human
  const moves = useMemo(() => (humanTurn ? legalMoves(pos) : []), [pos, humanTurn])

  const targets = useMemo(() => {
    if (!selected) return new Set<number>()
    return new Set(
      moves
        .filter((m) => ('from' in selected ? m.from === selected.from : m.from < 0 && m.drop === selected.drop))
        .map((m) => m.to),
    )
  }, [moves, selected])

  const onSquare = (sq: number) => {
    if (!humanTurn || promoChoice) return
    const piece = pos.board[sq]
    if (selected && targets.has(sq)) {
      if ('drop' in selected) {
        const m = moves.find((x) => x.from < 0 && x.drop === selected.drop && x.to === sq)
        if (m) setGame((g) => play(g, m))
      } else {
        const options = moves.filter((x) => x.from === selected.from && x.to === sq)
        if (options.length === 2) {
          setPromoChoice({ from: selected.from, to: sq })
          return
        }
        setGame((g) => play(g, options[0]))
      }
      setSelected(null)
      return
    }
    if (piece !== 0 && Math.sign(piece) === settings.human && moves.some((m) => m.from === sq)) {
      setSelected({ from: sq })
    } else {
      setSelected(null)
    }
  }

  const choosePromotion = (promote: boolean) => {
    if (!promoChoice) return
    const m = moves.find((x) => x.from === promoChoice.from && x.to === promoChoice.to && x.promote === promote)
    if (m) setGame((g) => play(g, m))
    setPromoChoice(null)
    setSelected(null)
  }

  const onHand = (type: number) => {
    if (!humanTurn || promoChoice) return
    if (!moves.some((m) => m.from < 0 && m.drop === type)) return
    setSelected(selected && 'drop' in selected && selected.drop === type ? null : { drop: type })
  }

  const resign = () => {
    if (game.result) return
    setGame((g) => ({ ...g, result: `${sideName(settings.human)}の投了で${sideName(cpu)}の勝ち` }))
  }

  // 後手を持ったときは盤を 180 度回して表示する
  const flipped = settings.human === GOTE
  const displayOrder = Array.from({ length: 81 }, (_, i) => (flipped ? 80 - i : i))

  let status: string
  if (game.result) status = game.result
  else if (pos.turn === settings.human) status = inCheck(pos) ? 'あなたの番（王手）' : 'あなたの番'
  else status = 'CPU が考え中…'

  const renderHand = (s: Side) => {
    const hand = handOf(pos, s)
    const mine = s === settings.human
    return (
      <div className="flex flex-wrap items-center gap-1 min-h-[2.25rem]" style={{ fontSize: '8px' }}>
        <span className="text-green-500 mr-1">{mine ? 'あなたの持ち駒' : 'CPU の持ち駒'}</span>
        {HAND_TYPES.filter((t) => hand[t] > 0).map((t) => {
          const active = mine && selected && 'drop' in selected && selected.drop === t
          return (
            <button
              key={t}
              type="button"
              onClick={() => mine && onHand(t)}
              disabled={!mine}
              className="px-2 py-1 border"
              style={{
                fontFamily: pieceFont,
                fontSize: '14px',
                borderColor: active ? '#fbbf24' : '#166534',
                color: '#dcfce7',
                transform: mine ? undefined : 'rotate(180deg)',
                cursor: mine ? 'pointer' : 'default',
              }}
            >
              {PIECE_KANJI[t]}
              {hand[t] > 1 && <span style={{ fontSize: '10px' }}>{hand[t]}</span>}
            </button>
          )
        })}
      </div>
    )
  }

  const fileHeaders = Array.from({ length: 9 }, (_, i) => (flipped ? 8 - i : i))

  return (
    <div className="space-y-6">
      <section className="pixel-panel">
        <h1 className="section-title">▶ SHOGI</h1>
        <div className="flex flex-wrap gap-4 text-green-300" style={{ fontSize: '9px' }}>
          <label className="flex items-center gap-2">
            CPU
            <select
              className={selectStyle}
              value={settings.level}
              onChange={(e) => restart({ ...settings, level: e.target.value as Level })}
            >
              {(Object.keys(LEVEL_LABELS) as Level[]).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABELS[l]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            あなた
            <select
              className={selectStyle}
              value={settings.human}
              onChange={(e) => restart({ ...settings, human: Number(e.target.value) as Side })}
            >
              <option value={SENTE}>先手</option>
              <option value={GOTE}>後手</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => restart(settings)}
            className="border-2 border-yellow-400 px-3 py-1 text-yellow-400 hover:text-yellow-200"
          >
            NEW GAME
          </button>
          <button
            type="button"
            onClick={resign}
            disabled={!!game.result}
            className="border border-green-700 px-3 py-1 text-green-400 hover:text-green-200 disabled:opacity-40"
          >
            投了
          </button>
        </div>
      </section>

      <section className="pixel-panel space-y-2">
        <div className="flex justify-between items-center text-green-300" style={{ fontSize: '9px' }}>
          <span>{game.kifu.length > 0 ? game.kifu[game.kifu.length - 1] : '対局開始'}</span>
          <span className={game.result ? 'glow-amber' : ''}>{status}</span>
        </div>

        {renderHand(cpu)}

        <div className="mx-auto w-full" style={{ maxWidth: '520px' }}>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(9, minmax(0, 1fr)) 1.2rem', fontSize: '8px' }}>
            {fileHeaders.map((c) => (
              <div key={c} className="text-center text-green-600" style={{ fontFamily: pieceFont, fontSize: '11px' }}>
                {fileLabel(c)}
              </div>
            ))}
            <div />
          </div>
          <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) 1.2rem' }}>
            <div
              className="grid"
              style={{
                gridTemplateColumns: 'repeat(9, minmax(0, 1fr))',
                gap: '1px',
                backgroundColor: '#14532d',
                border: '2px solid #4ade80',
              }}
            >
              {displayOrder.map((sq) => {
                const piece = pos.board[sq]
                const isTarget = targets.has(sq)
                const isSelected = selected !== null && 'from' in selected && selected.from === sq
                const isLast = game.lastMove?.to === sq
                const upright = piece !== 0 && Math.sign(piece) === settings.human
                const type = Math.abs(piece)
                return (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => onSquare(sq)}
                    aria-label={`${fileLabel(sq % 9)}${rankLabel(Math.floor(sq / 9))}`}
                    className="relative aspect-square flex items-center justify-center"
                    style={{ backgroundColor: isSelected ? '#3f3a10' : isLast ? '#1f6b38' : '#0f3d1f' }}
                  >
                    {piece !== 0 && (
                      <span
                        className="flex items-center justify-center"
                        style={{
                          width: '86%',
                          height: '92%',
                          clipPath: 'polygon(50% 0, 88% 18%, 100% 100%, 0 100%, 12% 18%)',
                          backgroundColor: '#bbf7d0',
                          color: type > OU ? '#b91c1c' : '#052e16',
                          fontFamily: pieceFont,
                          fontSize: 'clamp(12px, 3.6vw, 22px)',
                          fontWeight: 700,
                          lineHeight: 1,
                          paddingTop: '12%',
                          transform: upright ? undefined : 'rotate(180deg)',
                        }}
                      >
                        {PIECE_KANJI[type]}
                      </span>
                    )}
                    {isTarget && (
                      <span
                        className="absolute rounded-full"
                        style={{ width: '26%', height: '26%', backgroundColor: '#fbbf24', opacity: 0.8 }}
                      />
                    )}
                  </button>
                )
              })}
            </div>
            <div className="grid" style={{ gridTemplateRows: 'repeat(9, minmax(0, 1fr))' }}>
              {Array.from({ length: 9 }, (_, i) => (flipped ? 8 - i : i)).map((r) => (
                <div
                  key={r}
                  className="flex items-center justify-center text-green-600"
                  style={{ fontFamily: pieceFont, fontSize: '11px' }}
                >
                  {rankLabel(r)}
                </div>
              ))}
            </div>
          </div>
        </div>

        {promoChoice && (
          <div className="flex items-center justify-center gap-3 py-1" style={{ fontSize: '9px' }}>
            <span className="text-yellow-400">成りますか？</span>
            <button type="button" onClick={() => choosePromotion(true)} className="border-2 border-yellow-400 px-3 py-1 text-yellow-400">
              成る
            </button>
            <button type="button" onClick={() => choosePromotion(false)} className="border border-green-700 px-3 py-1 text-green-300">
              成らない
            </button>
          </div>
        )}

        {renderHand(settings.human)}
      </section>

      <section className="pixel-panel">
        <h2 className="section-title">▶ 棋譜</h2>
        <ol
          className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 max-h-40 overflow-y-auto text-green-300"
          style={{ fontFamily: pieceFont, fontSize: '12px' }}
        >
          {game.kifu.map((k, i) => (
            <li key={i}>
              <span className="text-green-700 mr-1">{i + 1}</span>
              {k}
            </li>
          ))}
        </ol>
      </section>

      <section className="pixel-panel text-green-400" style={{ fontSize: '8px' }}>
        <ul className="list-disc pl-5 space-y-1">
          <li>動かしたい駒か持ち駒を選ぶと、黄色い点のマスに指せます</li>
          <li>二歩、打ち歩詰め、行き所のない駒、王手の放置は指せないようにしてあります</li>
          <li>同じ局面が4回出たら千日手で引き分けです。王手をかけ続けての千日手は、かけた側の負けになります</li>
          <li>設定を変えると最初からやり直しになります</li>
        </ul>
      </section>
    </div>
  )
}
