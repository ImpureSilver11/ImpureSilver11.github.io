'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Level } from '@/lib/shogi/ai'
import { Koma, ShogiBoard } from './Board'
import PositionEditor from './PositionEditor'
import {
  GOTE,
  HAND_TYPES,
  PIECE_KANJI,
  SENTE,
  applyMove,
  handOf,
  inCheck,
  initialPosition,
  legalMoves,
  moveToText,
  positionKey,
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

function newGame(start: Position): Game {
  const pos = start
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
  // 対局の開始局面（局面編集で変えられる）
  const [startPos, setStartPos] = useState<Position>(initialPosition)
  const [game, setGame] = useState<Game>(() => newGame(startPos))
  const [editing, setEditing] = useState(false)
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

  const restart = useCallback((s: Settings, start: Position) => {
    requestId.current++
    setSettings(s)
    setGame(newGame(start))
    setSelected(null)
    setPromoChoice(null)
  }, [])

  const startFromEdited = (p: Position) => {
    setStartPos(p)
    setEditing(false)
    restart(settings, p)
  }

  // CPU の手番
  useEffect(() => {
    const worker = workerRef.current
    if (!worker || editing || game.result || pos.turn !== cpu) return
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
  }, [pos, cpu, game.result, settings.level, editing])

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

  let status: string
  if (game.result) status = game.result
  else if (pos.turn === settings.human) status = inCheck(pos) ? 'あなたの番（王手）' : 'あなたの番'
  else status = 'CPU が考え中…'

  const renderHand = (s: Side) => {
    const hand = handOf(pos, s)
    const mine = s === settings.human
    return (
      <div className="flex items-center gap-3">
        <span className="wa-muted shrink-0" style={{ fontSize: '12px', writingMode: 'vertical-rl', letterSpacing: '0.2em' }}>
          {mine ? 'あなた' : 'ＣＰＵ'}
        </span>
        <div
          className="flex flex-wrap items-center gap-1 flex-1 px-2 py-1"
          style={{
            minHeight: '3rem',
            background: 'linear-gradient(135deg, #c99a55, #b8873f)',
            border: '2px solid #7a4f24',
            boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.25)',
          }}
        >
          {HAND_TYPES.filter((t) => hand[t] > 0).map((t) => {
            const active = mine && selected && 'drop' in selected && selected.drop === t
            return (
              <button
                key={t}
                type="button"
                onClick={() => mine && onHand(t)}
                disabled={!mine}
                className="relative flex items-center justify-center"
                style={{
                  width: '2.4rem',
                  height: '2.6rem',
                  cursor: mine ? 'pointer' : 'default',
                  outline: active ? '2px solid #b7282e' : 'none',
                  backgroundColor: active ? 'rgba(183,40,46,0.2)' : 'transparent',
                }}
              >
                <Koma text={PIECE_KANJI[t]} upright={mine} fontSize="18px" />
                {hand[t] > 1 && (
                  <span
                    className="absolute"
                    style={{ right: '-2px', bottom: '-4px', fontSize: '12px', fontWeight: 700, color: '#2b2118' }}
                  >
                    {hand[t]}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="wa-page space-y-5">
      <section className="wa-panel">
        <h1 className="wa-title">将棋</h1>
        <div className="flex flex-wrap gap-4 items-center">
          <label className="flex items-center gap-2">
            相手の強さ
            <select
              className="wa-select"
              value={settings.level}
              onChange={(e) => restart({ ...settings, level: e.target.value as Level }, startPos)}
            >
              {(Object.keys(LEVEL_LABELS) as Level[]).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABELS[l]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2">
            手番
            <select
              className="wa-select"
              value={settings.human}
              onChange={(e) => restart({ ...settings, human: Number(e.target.value) as Side }, startPos)}
            >
              <option value={SENTE}>先手（▲）</option>
              <option value={GOTE}>後手（△）</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-2 ml-auto">
            <button type="button" onClick={() => restart(settings, startPos)} className="wa-btn-primary" disabled={editing}>
              新しく指す
            </button>
            <button type="button" onClick={resign} disabled={editing || !!game.result} className="wa-btn">
              投了
            </button>
            <button type="button" onClick={() => setEditing(true)} disabled={editing} className="wa-btn">
              局面を編集
            </button>
          </div>
        </div>
      </section>

      {editing && (
        <PositionEditor initial={game.pos} viewer={settings.human} onStart={startFromEdited} onCancel={() => setEditing(false)} />
      )}

      {!editing && (
      <>
      <section className="wa-panel space-y-3">
        <div className="flex justify-between items-baseline gap-2">
          <span className="wa-muted">{game.kifu.length > 0 ? `${game.kifu.length}手目　${game.kifu[game.kifu.length - 1]}` : '対局開始'}</span>
          <span className={game.result || inCheck(pos) ? 'wa-accent font-bold' : ''}>{status}</span>
        </div>

        {renderHand(cpu)}

        <ShogiBoard
          board={pos.board}
          viewer={settings.human}
          onSquare={onSquare}
          selected={selected !== null && 'from' in selected ? selected.from : null}
          lastTo={game.lastMove?.to ?? null}
          targets={targets}
        />

        {promoChoice && (
          <div className="flex items-center justify-center gap-3 py-2 border-y" style={{ borderColor: '#c9b38a' }}>
            <span>成りますか</span>
            <button type="button" onClick={() => choosePromotion(true)} className="wa-btn-primary">
              成る
            </button>
            <button type="button" onClick={() => choosePromotion(false)} className="wa-btn">
              成らない
            </button>
          </div>
        )}

        {renderHand(settings.human)}
      </section>

      <section className="wa-panel">
        <h2 className="wa-subtitle">棋譜</h2>
        {game.kifu.length === 0 ? (
          <p className="wa-muted">まだ指されていません</p>
        ) : (
          <ol className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 max-h-44 overflow-y-auto" style={{ fontSize: '14px' }}>
            {game.kifu.map((k, i) => (
              <li key={i}>
                <span className="wa-muted mr-2" style={{ fontSize: '11px' }}>
                  {i + 1}
                </span>
                {k}
              </li>
            ))}
          </ol>
        )}
      </section>
      </>
      )}

      <section className="wa-panel wa-muted" style={{ fontSize: '12px' }}>
        <ul className="list-disc pl-5 space-y-1">
          <li>動かしたい駒か持ち駒を選ぶと、朱色の点のマスに指せます</li>
          <li>二歩、打ち歩詰め、行き所のない駒、王手の放置は指せないようにしてあります</li>
          <li>同じ局面が4回出たら千日手で引き分けです。王手をかけ続けての千日手は、かけた側の負けになります</li>
          <li>設定を変えると、開始局面から指し直しになります</li>
          <li>「局面を編集」で駒を自由に並べて、その局面から対局できます。編集は今の盤面から始まります</li>
        </ul>
      </section>
    </div>
  )
}

