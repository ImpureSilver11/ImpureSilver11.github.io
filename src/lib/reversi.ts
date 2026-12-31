// リバーシのルールと CPU 思考ルーチン。盤面サイズは MIN_SIZE〜MAX_SIZE の正方形。
// 盤面は長さ n*n の配列で、index = row * n + col。

export const EMPTY = 0
export const BLACK = 1
export const WHITE = 2
export type Player = typeof BLACK | typeof WHITE
export type Cell = typeof EMPTY | Player
export type Board = Cell[]

export const MIN_SIZE = 3
export const MAX_SIZE = 15

export type Level = 'easy' | 'normal' | 'hard'

const DIRS: ReadonlyArray<readonly [number, number]> = [
  [-1, -1], [-1, 0], [-1, 1],
  [0, -1], [0, 1],
  [1, -1], [1, 0], [1, 1],
]

export const opponent = (p: Player): Player => (p === BLACK ? WHITE : BLACK)

/** 中央の 2x2 に石を置いた初期盤面。奇数サイズでは中央から左上寄りに置く。 */
export function initialBoard(n: number): Board {
  const board: Board = new Array(n * n).fill(EMPTY)
  const c = Math.floor((n - 1) / 2)
  board[c * n + c] = WHITE
  board[c * n + c + 1] = BLACK
  board[(c + 1) * n + c] = BLACK
  board[(c + 1) * n + c + 1] = WHITE
  return board
}

/** idx に p が置いたときに返る石の index 一覧。置けないなら空配列。 */
export function flipsFor(board: Board, n: number, idx: number, p: Player): number[] {
  if (board[idx] !== EMPTY) return []
  const o = opponent(p)
  const r0 = Math.floor(idx / n)
  const c0 = idx % n
  const result: number[] = []
  for (const [dr, dc] of DIRS) {
    let r = r0 + dr
    let c = c0 + dc
    const line: number[] = []
    while (r >= 0 && r < n && c >= 0 && c < n && board[r * n + c] === o) {
      line.push(r * n + c)
      r += dr
      c += dc
    }
    if (line.length > 0 && r >= 0 && r < n && c >= 0 && c < n && board[r * n + c] === p) {
      result.push(...line)
    }
  }
  return result
}

export function legalMoves(board: Board, n: number, p: Player): number[] {
  const moves: number[] = []
  for (let i = 0; i < board.length; i++) {
    if (board[i] === EMPTY && flipsFor(board, n, i, p).length > 0) moves.push(i)
  }
  return moves
}

/** 着手後の新しい盤面を返す（元の盤面は変更しない）。不正な手なら null。 */
export function applyMove(board: Board, n: number, idx: number, p: Player): Board | null {
  const flips = flipsFor(board, n, idx, p)
  if (flips.length === 0) return null
  const next = board.slice()
  next[idx] = p
  for (const f of flips) next[f] = p
  return next
}

export function countStones(board: Board): { black: number; white: number } {
  let black = 0
  let white = 0
  for (const cell of board) {
    if (cell === BLACK) black++
    else if (cell === WHITE) white++
  }
  return { black, white }
}

// ---------------------------------------------------------------------------
// CPU

type Weights = {
  table: number[]
  /** 角ごとに、その角が埋まったら評価を打ち消す隣接マス（X / C） */
  cornerNeighbors: { corner: number; neighbors: number[] }[]
}

const weightCache = new Map<number, Weights>()

/** 盤面サイズに合わせた位置の重み。角は高く、角の隣は低く、辺はやや高い。 */
function weightsFor(n: number): Weights {
  const cached = weightCache.get(n)
  if (cached) return cached
  const table = new Array(n * n).fill(1)
  const last = n - 1
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (r === 0 || c === 0 || r === last || c === last) table[r * n + c] = 10
    }
  }
  const cornerNeighbors: Weights['cornerNeighbors'] = []
  for (const [cr, cc] of [[0, 0], [0, last], [last, 0], [last, last]] as const) {
    const dr = cr === 0 ? 1 : -1
    const dc = cc === 0 ? 1 : -1
    const corner = cr * n + cc
    const x = (cr + dr) * n + (cc + dc)
    const cs = [(cr + dr) * n + cc, cr * n + (cc + dc)]
    // n=3 では隣接マスが他の角と重なるので、角の重みを優先する
    const isCorner = (i: number) => {
      const r = Math.floor(i / n)
      const c = i % n
      return (r === 0 || r === last) && (c === 0 || c === last)
    }
    if (!isCorner(x)) table[x] = Math.min(table[x], -50)
    for (const ci of cs) if (!isCorner(ci)) table[ci] = Math.min(table[ci], -20)
    cornerNeighbors.push({ corner, neighbors: [x, ...cs].filter((i) => !isCorner(i)) })
  }
  for (const { corner } of cornerNeighbors) table[corner] = 100
  const w = { table, cornerNeighbors }
  weightCache.set(n, w)
  return w
}

/** p から見た盤面評価。位置の重み + 着手可能数（機動力）。 */
function evaluate(board: Board, n: number, p: Player): number {
  const { table, cornerNeighbors } = weightsFor(n)
  const o = opponent(p)
  let score = 0
  for (let i = 0; i < board.length; i++) {
    if (board[i] === p) score += table[i]
    else if (board[i] === o) score -= table[i]
  }
  // 角が埋まった後は、その隣を取っても損ではないので減点を取り消す
  for (const { corner, neighbors } of cornerNeighbors) {
    if (board[corner] === EMPTY) continue
    for (const i of neighbors) {
      if (board[i] === p) score -= table[i] - 5
      else if (board[i] === o) score += table[i] - 5
    }
  }
  const mobility = legalMoves(board, n, p).length - legalMoves(board, n, o).length
  return score + mobility * 5
}

function finalScore(board: Board, p: Player): number {
  const { black, white } = countStones(board)
  const diff = p === BLACK ? black - white : white - black
  return diff * 10000
}

class Timeout extends Error {}

type SearchContext = { n: number; deadline: number; nodes: number }

function negamax(
  board: Board,
  p: Player,
  depth: number,
  alpha: number,
  beta: number,
  passed: boolean,
  ctx: SearchContext,
): number {
  if ((++ctx.nodes & 255) === 0 && Date.now() > ctx.deadline) throw new Timeout()
  const { n } = ctx
  const moves = legalMoves(board, n, p)
  if (moves.length === 0) {
    if (passed) return finalScore(board, p)
    return -negamax(board, opponent(p), depth, -beta, -alpha, true, ctx)
  }
  if (depth === 0) return evaluate(board, n, p)
  const { table } = weightsFor(n)
  moves.sort((a, b) => table[b] - table[a])
  let best = -Infinity
  for (const m of moves) {
    const next = applyMove(board, n, m, p) as Board
    const v = -negamax(next, opponent(p), depth - 1, -beta, -alpha, false, ctx)
    if (v > best) best = v
    if (v > alpha) alpha = v
    if (alpha >= beta) break
  }
  return best
}

function searchRoot(board: Board, moves: number[], p: Player, depth: number, ctx: SearchContext) {
  let bestMove = moves[0]
  let alpha = -Infinity
  for (const m of moves) {
    const next = applyMove(board, ctx.n, m, p) as Board
    const v = -negamax(next, opponent(p), depth - 1, -Infinity, -alpha, false, ctx)
    if (v > alpha) {
      alpha = v
      bestMove = m
    }
  }
  return { move: bestMove, score: alpha }
}

const LEVEL_CONFIG: Record<Level, { maxDepth: number; timeMs: number; endgame: number; noise: number }> = {
  easy: { maxDepth: 1, timeMs: 200, endgame: 0, noise: 60 },
  normal: { maxDepth: 3, timeMs: 400, endgame: 6, noise: 0 },
  hard: { maxDepth: 8, timeMs: 1200, endgame: 12, noise: 0 },
}

/** CPU の着手を選ぶ。置ける場所がなければ null。 */
export function chooseMove(board: Board, n: number, p: Player, level: Level): number | null {
  const moves = legalMoves(board, n, p)
  if (moves.length === 0) return null
  if (moves.length === 1) return moves[0]
  const cfg = LEVEL_CONFIG[level]

  if (level === 'easy') {
    // 1手先の評価にノイズを足して、ときどき悪手を打つ
    let best = moves[0]
    let bestScore = -Infinity
    for (const m of moves) {
      const next = applyMove(board, n, m, p) as Board
      const s = evaluate(next, n, p) + Math.random() * cfg.noise
      if (s > bestScore) {
        bestScore = s
        best = m
      }
    }
    return best
  }

  const { table } = weightsFor(n)
  const ordered = moves.slice().sort((a, b) => table[b] - table[a])
  const empties = board.filter((c) => c === EMPTY).length
  const targetDepth = empties <= cfg.endgame ? empties : cfg.maxDepth
  const ctx: SearchContext = { n, deadline: Date.now() + cfg.timeMs, nodes: 0 }

  // 反復深化。時間切れになったら直前に読み切れた深さの結果を使う
  let best = ordered[0]
  for (let depth = 1; depth <= targetDepth; depth++) {
    try {
      const r = searchRoot(board, ordered, p, depth, ctx)
      best = r.move
      // 次の深さは今の最善手から読む
      ordered.splice(ordered.indexOf(best), 1)
      ordered.unshift(best)
    } catch (e) {
      if (e instanceof Timeout) break
      throw e
    }
  }
  return best
}
