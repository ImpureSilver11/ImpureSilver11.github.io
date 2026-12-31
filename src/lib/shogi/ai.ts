// 将棋の CPU。駒得中心の評価関数 + αβ探索（反復深化・取り合いの静止探索）。
import {
  FU, KY, KE, GI, KI, KA, HI, OU, TO, NY, NK, NG, UM, RY,
  HAND_TYPES,
  applyMove,
  findKing,
  handOf,
  inCheck,
  isAttacked,
  legalMoves,
  pseudoLegalMoves,
  type Move,
  type Position,
  type Side,
} from './rules'

export type Level = 'easy' | 'normal' | 'hard'

const VALUE: Record<number, number> = {
  [FU]: 100, [KY]: 300, [KE]: 350, [GI]: 500, [KI]: 550, [KA]: 800, [HI]: 1000, [OU]: 0,
  [TO]: 550, [NY]: 550, [NK]: 550, [NG]: 550, [UM]: 1100, [RY]: 1300,
}
const HAND_BONUS = 1.15
const MATE = 1_000_000

const KING_NEIGHBORS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1],
]

/** 玉の周りの守り駒の数と、敵の利きがあるマスの数 */
function kingSafety(board: Int8Array, s: Side): number {
  const k = findKing(board, s)
  if (k < 0) return -MATE
  const r0 = Math.floor(k / 9)
  const c0 = k % 9
  let score = 0
  for (const [dr, dc] of KING_NEIGHBORS) {
    const r = r0 + dr
    const c = c0 + dc
    if (r < 0 || r > 8 || c < 0 || c > 8) continue
    const p = board[r * 9 + c]
    if (p !== 0 && Math.sign(p) === s) score += 12
    if (isAttacked(board, r * 9 + c, -s as Side)) score -= 18
  }
  return score
}

/** 手番側から見た評価値 */
export function evaluate(pos: Position): number {
  const s = pos.turn
  let score = 0
  const { board } = pos
  for (let i = 0; i < 81; i++) {
    const p = board[i]
    if (p === 0) continue
    const t = Math.abs(p)
    let v = VALUE[t]
    // 歩・銀・金は前に出ているほど少し加点
    if (t === FU || t === GI || t === KI) {
      const row = Math.floor(i / 9)
      v += (p > 0 ? 8 - row : row) * 3
    }
    score += Math.sign(p) === s ? v : -v
  }
  for (const t of HAND_TYPES) {
    score += (handOf(pos, s)[t] - handOf(pos, -s as Side)[t]) * VALUE[t] * HAND_BONUS
  }
  score += kingSafety(board, s) - kingSafety(board, -s as Side)
  return score
}

function moveOrderScore(pos: Position, m: Move): number {
  if (m.from < 0) return 0
  const victim = pos.board[m.to]
  let score = 0
  if (victim !== 0) score += 10 * VALUE[Math.abs(victim)] - VALUE[Math.abs(pos.board[m.from])] + 10000
  if (m.promote) score += 500
  return score
}

class Timeout extends Error {}

type Ctx = { deadline: number; nodes: number }

function tick(ctx: Ctx) {
  if ((++ctx.nodes & 1023) === 0 && Date.now() > ctx.deadline) throw new Timeout()
}

function quiesce(pos: Position, alpha: number, beta: number, qdepth: number, ctx: Ctx): number {
  tick(ctx)
  const standPat = evaluate(pos)
  if (standPat >= beta) return standPat
  if (standPat > alpha) alpha = standPat
  if (qdepth >= 6) return standPat
  const s = pos.turn
  const captures = pseudoLegalMoves(pos).filter((m) => m.from >= 0 && pos.board[m.to] !== 0)
  captures.sort((a, b) => moveOrderScore(pos, b) - moveOrderScore(pos, a))
  for (const m of captures) {
    const next = applyMove(pos, m)
    if (inCheck(next, s)) continue
    const v = -quiesce(next, -beta, -alpha, qdepth + 1, ctx)
    if (v >= beta) return v
    if (v > alpha) alpha = v
  }
  return alpha
}

function negamax(
  pos: Position,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  lastWasPawnDrop: boolean,
  ctx: Ctx,
): number {
  tick(ctx)
  if (depth <= 0) return quiesce(pos, alpha, beta, 0, ctx)
  const s = pos.turn
  const moves = pseudoLegalMoves(pos)
  moves.sort((a, b) => moveOrderScore(pos, b) - moveOrderScore(pos, a))
  let best = -Infinity
  let legal = 0
  for (const m of moves) {
    const next = applyMove(pos, m)
    if (inCheck(next, s)) continue
    legal++
    const v = -negamax(next, depth - 1, -beta, -alpha, ply + 1, m.drop === FU, ctx)
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  if (legal === 0) {
    // 直前の歩打ちで詰んだなら、それは打ち歩詰め（反則）なので打った側の負け
    if (lastWasPawnDrop && inCheck(pos)) return MATE
    return -MATE + ply
  }
  return best
}

const CONFIG: Record<Level, { maxDepth: number; timeMs: number; noise: number }> = {
  easy: { maxDepth: 1, timeMs: 800, noise: 250 },
  normal: { maxDepth: 2, timeMs: 2000, noise: 20 },
  hard: { maxDepth: 4, timeMs: 5000, noise: 0 },
}

/** CPU の指し手を選ぶ。指せる手がなければ null */
export function chooseMove(pos: Position, level: Level): Move | null {
  const moves = legalMoves(pos)
  if (moves.length === 0) return null
  if (moves.length === 1) return moves[0]
  const cfg = CONFIG[level]
  const ctx: Ctx = { deadline: Date.now() + cfg.timeMs, nodes: 0 }
  const ordered = moves.slice().sort((a, b) => moveOrderScore(pos, b) - moveOrderScore(pos, a))
  const noise = new Map(ordered.map((m) => [m, (Math.random() - 0.5) * cfg.noise]))

  let best = ordered[0]
  for (let depth = 1; depth <= cfg.maxDepth; depth++) {
    try {
      let alpha = -Infinity
      let iterBest = ordered[0]
      for (const m of ordered) {
        const next = applyMove(pos, m)
        const v = -negamax(next, depth - 1, -Infinity, -alpha + cfg.noise, 1, m.drop === FU, ctx) + (noise.get(m) ?? 0)
        if (v > alpha) {
          alpha = v
          iterBest = m
        }
      }
      best = iterBest
      ordered.splice(ordered.indexOf(best), 1)
      ordered.unshift(best)
      if (alpha > MATE / 2) break // 詰みを見つけたら終わり
    } catch (e) {
      if (e instanceof Timeout) break
      throw e
    }
  }
  return best
}
