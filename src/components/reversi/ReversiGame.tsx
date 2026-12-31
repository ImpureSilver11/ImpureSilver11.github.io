'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BLACK,
  EMPTY,
  MAX_SIZE,
  MIN_SIZE,
  WHITE,
  applyMove,
  chooseMove,
  countStones,
  initialBoard,
  legalMoves,
  opponent,
  type Board,
  type Level,
  type Player,
} from '@/lib/reversi'

type Settings = { size: number; level: Level; human: Player }

type GameState = {
  board: Board
  turn: Player
  over: boolean
  lastMove: number | null
  message: string
}

const LEVEL_LABELS: Record<Level, string> = { easy: '弱い', normal: '普通', hard: '強い' }
const SIZES = Array.from({ length: MAX_SIZE - MIN_SIZE + 1 }, (_, i) => MIN_SIZE + i)
const CPU_DELAY_MS = 400

const colorName = (p: Player) => (p === BLACK ? '黒' : '白')

function newGame(size: number): GameState {
  return { board: initialBoard(size), turn: BLACK, over: false, lastMove: null, message: '' }
}

/** 着手後の盤面から、次の手番・パス・終局を決める */
function advance(board: Board, n: number, mover: Player, move: number): GameState {
  const next = opponent(mover)
  if (legalMoves(board, n, next).length > 0) {
    return { board, turn: next, over: false, lastMove: move, message: '' }
  }
  if (legalMoves(board, n, mover).length > 0) {
    return { board, turn: mover, over: false, lastMove: move, message: `${colorName(next)}は置ける場所がないのでパス` }
  }
  return { board, turn: next, over: true, lastMove: move, message: '' }
}

const selectStyle = 'bg-black border border-green-700 text-green-300 px-2 py-1'

export default function ReversiGame() {
  const [settings, setSettings] = useState<Settings>({ size: 8, level: 'normal', human: BLACK })
  const [game, setGame] = useState<GameState>(() => newGame(8))
  const n = settings.size
  const cpu = opponent(settings.human)

  const restart = useCallback((s: Settings) => {
    setSettings(s)
    setGame(newGame(s.size))
  }, [])

  // 開始直後に両者とも置けない盤面（3x3 など）は即終局にする
  useEffect(() => {
    if (game.over || game.lastMove !== null) return
    if (legalMoves(game.board, n, BLACK).length === 0 && legalMoves(game.board, n, WHITE).length === 0) {
      setGame((g) => ({ ...g, over: true }))
    }
  }, [game, n])

  // CPU の手番
  useEffect(() => {
    if (game.over || game.turn !== cpu) return
    const timer = setTimeout(() => {
      const move = chooseMove(game.board, n, cpu, settings.level)
      if (move === null) return
      const board = applyMove(game.board, n, move, cpu)
      if (board) setGame(advance(board, n, cpu, move))
    }, CPU_DELAY_MS)
    return () => clearTimeout(timer)
  }, [game, cpu, n, settings.level])

  const humanMoves = useMemo(
    () => (!game.over && game.turn === settings.human ? new Set(legalMoves(game.board, n, settings.human)) : new Set<number>()),
    [game, n, settings.human],
  )

  const onCellClick = (idx: number) => {
    if (!humanMoves.has(idx)) return
    const board = applyMove(game.board, n, idx, settings.human)
    if (board) setGame(advance(board, n, settings.human, idx))
  }

  const { black, white } = countStones(game.board)
  const humanCount = settings.human === BLACK ? black : white
  const cpuCount = settings.human === BLACK ? white : black

  let status: string
  if (game.over) {
    status =
      humanCount > cpuCount
        ? `あなたの勝ち（${humanCount} - ${cpuCount}）`
        : humanCount < cpuCount
          ? `CPU の勝ち（${humanCount} - ${cpuCount}）`
          : `引き分け（${humanCount} - ${cpuCount}）`
  } else {
    status = game.turn === settings.human ? 'あなたの番' : 'CPU が考え中…'
  }

  return (
    <div className="space-y-6">
      <section className="pixel-panel">
        <h1 className="section-title">▶ REVERSI</h1>
        <div className="flex flex-wrap gap-4 text-green-300" style={{ fontSize: '9px' }}>
          <label className="flex items-center gap-2">
            盤面
            <select
              className={selectStyle}
              value={settings.size}
              onChange={(e) => restart({ ...settings, size: Number(e.target.value) })}
            >
              {SIZES.map((s) => (
                <option key={s} value={s}>
                  {s} x {s}
                </option>
              ))}
            </select>
          </label>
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
              onChange={(e) => restart({ ...settings, human: Number(e.target.value) as Player })}
            >
              <option value={BLACK}>黒（先手）</option>
              <option value={WHITE}>白（後手）</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => restart(settings)}
            className="border-2 border-yellow-400 px-3 py-1 text-yellow-400 hover:text-yellow-200"
          >
            NEW GAME
          </button>
        </div>
      </section>

      <section className="pixel-panel">
        <div className="flex justify-between items-center mb-3 text-green-300" style={{ fontSize: '9px' }}>
          <span>
            ● 黒 {black}　○ 白 {white}
          </span>
          <span className={game.over ? 'glow-amber' : ''}>{status}</span>
        </div>
        {game.message && (
          <p className="mb-2 text-yellow-400" style={{ fontSize: '9px' }}>
            {game.message}
          </p>
        )}
        <div
          className="grid mx-auto w-full"
          style={{
            gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
            maxWidth: `${Math.min(n * 56, 560)}px`,
            gap: '2px',
            backgroundColor: '#14532d',
            padding: '2px',
            border: '2px solid #4ade80',
          }}
        >
          {game.board.map((cell, idx) => {
            const playable = humanMoves.has(idx)
            return (
              <button
                key={idx}
                type="button"
                onClick={() => onCellClick(idx)}
                disabled={!playable}
                aria-label={`${Math.floor(idx / n) + 1}行${(idx % n) + 1}列`}
                className="relative aspect-square flex items-center justify-center"
                style={{
                  backgroundColor: idx === game.lastMove ? '#1f6b38' : '#0f3d1f',
                  cursor: playable ? 'pointer' : 'default',
                }}
              >
                {cell !== EMPTY && (
                  <span
                    className="block rounded-full"
                    style={{
                      width: '78%',
                      height: '78%',
                      backgroundColor: cell === BLACK ? '#050805' : '#dcfce7',
                      border: cell === BLACK ? '2px solid #4ade80' : '2px solid #86efac',
                      boxShadow: cell === WHITE ? '0 0 6px #86efac' : 'none',
                    }}
                  />
                )}
                {cell === EMPTY && playable && (
                  <span className="block rounded-full" style={{ width: '24%', height: '24%', backgroundColor: '#fbbf24', opacity: 0.7 }} />
                )}
              </button>
            )
          })}
        </div>
      </section>

      <section className="pixel-panel text-green-400" style={{ fontSize: '8px' }}>
        <ul className="list-disc pl-5 space-y-1">
          <li>黄色い点のマスに置けます。設定を変えると最初からやり直しになります</li>
          <li>奇数サイズの盤面では、最初の4つの石が中央から少し左上に寄ります</li>
        </ul>
      </section>
    </div>
  )
}
