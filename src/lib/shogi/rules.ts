// 将棋のルール。盤面は 81 マスの配列で、index = row * 9 + col。
// row 0 が後手側（上）、row 8 が先手側（下）。col 0 が 9 筋、col 8 が 1 筋。
// 駒は符号付き整数で、正が先手、負が後手。

export const FU = 1
export const KY = 2
export const KE = 3
export const GI = 4
export const KI = 5
export const KA = 6
export const HI = 7
export const OU = 8
export const PROMOTE = 8 // 成駒 = 元の駒 + 8（TO=9, NY=10, NK=11, NG=12, UM=14, RY=15）
export const TO = 9
export const NY = 10
export const NK = 11
export const NG = 12
export const UM = 14
export const RY = 15

export type Side = 1 | -1 // 1 = 先手, -1 = 後手
export const SENTE: Side = 1
export const GOTE: Side = -1

export type Position = {
  board: Int8Array
  /** hands[0] が先手、hands[1] が後手。添字は駒種（FU〜HI） */
  hands: [Int8Array, Int8Array]
  turn: Side
}

export type Move = {
  from: number // 打つ手は -1
  to: number
  /** 打つ駒の種類（打つ手のみ） */
  drop: number
  promote: boolean
}

export const HAND_TYPES = [HI, KA, KI, GI, KE, KY, FU] as const

const handIndex = (s: Side) => (s === SENTE ? 0 : 1)
export const handOf = (pos: Position, s: Side) => pos.hands[handIndex(s)]

type Delta = readonly [number, number]
const GOLD: Delta[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0]]
const KING: Delta[] = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]]
const DIAG: Delta[] = [[-1, -1], [-1, 1], [1, -1], [1, 1]]
const ORTHO: Delta[] = [[-1, 0], [1, 0], [0, -1], [0, 1]]

/** 駒種ごとの 1 マス移動（先手から見た向き） */
const STEPS: Record<number, Delta[]> = {
  [FU]: [[-1, 0]],
  [KY]: [],
  [KE]: [[-2, -1], [-2, 1]],
  [GI]: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 1]],
  [KI]: GOLD,
  [KA]: [],
  [HI]: [],
  [OU]: KING,
  [TO]: GOLD,
  [NY]: GOLD,
  [NK]: GOLD,
  [NG]: GOLD,
  [UM]: ORTHO,
  [RY]: DIAG,
}

/** 駒種ごとの走り（先手から見た向き） */
const SLIDES: Record<number, Delta[]> = {
  [FU]: [], [KE]: [], [GI]: [], [KI]: [], [OU]: [], [TO]: [], [NY]: [], [NK]: [], [NG]: [],
  [KY]: [[-1, 0]],
  [KA]: DIAG,
  [HI]: ORTHO,
  [UM]: DIAG,
  [RY]: ORTHO,
}

const inBoard = (r: number, c: number) => r >= 0 && r < 9 && c >= 0 && c < 9
const typeOf = (piece: number) => Math.abs(piece)
const sideOf = (piece: number): Side => (piece > 0 ? SENTE : GOTE)

export const canPromote = (type: number) => type >= FU && type <= HI && type !== KI
const inZone = (row: number, s: Side) => (s === SENTE ? row <= 2 : row >= 6)

/** その段に置くと二度と動けない駒か（行き所のない駒） */
function isDeadSquare(type: number, row: number, s: Side): boolean {
  const rank = s === SENTE ? row : 8 - row // 自分から見て敵陣の奥が 0
  if (type === FU || type === KY) return rank === 0
  if (type === KE) return rank <= 1
  return false
}

export function initialPosition(): Position {
  const board = new Int8Array(81)
  const back = [KY, KE, GI, KI, OU, KI, GI, KE, KY]
  for (let c = 0; c < 9; c++) {
    board[0 * 9 + c] = -back[c]
    board[2 * 9 + c] = -FU
    board[6 * 9 + c] = FU
    board[8 * 9 + c] = back[c]
  }
  board[1 * 9 + 1] = -HI
  board[1 * 9 + 7] = -KA
  board[7 * 9 + 1] = KA
  board[7 * 9 + 7] = HI
  return { board, hands: [new Int8Array(8), new Int8Array(8)], turn: SENTE }
}

export function clonePosition(pos: Position): Position {
  return { board: pos.board.slice(), hands: [pos.hands[0].slice(), pos.hands[1].slice()], turn: pos.turn }
}

export function findKing(board: Int8Array, s: Side): number {
  const king = OU * s
  for (let i = 0; i < 81; i++) if (board[i] === king) return i
  return -1
}

/** sq が attacker 側の駒に利かされているか */
export function isAttacked(board: Int8Array, sq: number, attacker: Side): boolean {
  const r0 = Math.floor(sq / 9)
  const c0 = sq % 9
  for (const [dr, dc] of KING) {
    let r = r0 + dr
    let c = c0 + dc
    let dist = 1
    while (inBoard(r, c)) {
      const p = board[r * 9 + c]
      if (p !== 0) {
        if (sideOf(p) === attacker) {
          // 駒から sq への向き（駒の持ち主から見た向き）
          const rel: Delta = attacker === SENTE ? [-dr, -dc] : [dr, dc]
          const t = typeOf(p)
          if (dist === 1 && STEPS[t].some(([a, b]) => a === rel[0] && b === rel[1])) return true
          if (SLIDES[t].some(([a, b]) => a === rel[0] && b === rel[1])) return true
        }
        break
      }
      r += dr
      c += dc
      dist++
    }
  }
  // 桂馬
  const kr = attacker === SENTE ? r0 + 2 : r0 - 2
  for (const dc of [-1, 1]) {
    const c = c0 + dc
    if (inBoard(kr, c) && board[kr * 9 + c] === KE * attacker) return true
  }
  return false
}

export function inCheck(pos: Position, s: Side = pos.turn): boolean {
  const k = findKing(pos.board, s)
  return k >= 0 && isAttacked(pos.board, k, -s as Side)
}

export function applyMove(pos: Position, m: Move): Position {
  const next = clonePosition(pos)
  const s = pos.turn
  if (m.from < 0) {
    next.board[m.to] = m.drop * s
    handOf(next, s)[m.drop]--
  } else {
    const captured = next.board[m.to]
    if (captured !== 0) {
      const t = typeOf(captured)
      handOf(next, s)[t > OU ? t - PROMOTE : t]++
    }
    const piece = next.board[m.from]
    next.board[m.from] = 0
    next.board[m.to] = m.promote ? piece + PROMOTE * s : piece
  }
  next.turn = -s as Side
  return next
}

/** 自玉を取られる手も含めた指し手（二歩・行き所のない駒は除外済み） */
export function pseudoLegalMoves(pos: Position): Move[] {
  const { board, turn: s } = pos
  const moves: Move[] = []
  for (let from = 0; from < 81; from++) {
    const p = board[from]
    if (p === 0 || sideOf(p) !== s) continue
    const t = typeOf(p)
    const r0 = Math.floor(from / 9)
    const c0 = from % 9
    const add = (to: number) => {
      const row = Math.floor(to / 9)
      if (canPromote(t) && (inZone(r0, s) || inZone(row, s))) {
        moves.push({ from, to, drop: 0, promote: true })
        if (!isDeadSquare(t, row, s)) moves.push({ from, to, drop: 0, promote: false })
      } else {
        moves.push({ from, to, drop: 0, promote: false })
      }
    }
    for (const [a, b] of STEPS[t]) {
      const r = r0 + a * s
      const c = c0 + b * s
      if (!inBoard(r, c)) continue
      const q = board[r * 9 + c]
      if (q !== 0 && sideOf(q) === s) continue
      add(r * 9 + c)
    }
    for (const [a, b] of SLIDES[t]) {
      let r = r0 + a * s
      let c = c0 + b * s
      while (inBoard(r, c)) {
        const q = board[r * 9 + c]
        if (q !== 0 && sideOf(q) === s) break
        add(r * 9 + c)
        if (q !== 0) break
        r += a * s
        c += b * s
      }
    }
  }
  const hand = handOf(pos, s)
  let pawnFiles = 0
  if (hand[FU] > 0) {
    for (let i = 0; i < 81; i++) if (board[i] === FU * s) pawnFiles |= 1 << (i % 9)
  }
  for (const t of HAND_TYPES) {
    if (hand[t] === 0) continue
    for (let to = 0; to < 81; to++) {
      if (board[to] !== 0) continue
      const row = Math.floor(to / 9)
      if (isDeadSquare(t, row, s)) continue
      if (t === FU && pawnFiles & (1 << (to % 9))) continue // 二歩
      moves.push({ from: -1, to, drop: t, promote: false })
    }
  }
  return moves
}

/** 合法手。王手放置と打ち歩詰めを除く */
export function legalMoves(pos: Position): Move[] {
  const s = pos.turn
  const result: Move[] = []
  for (const m of pseudoLegalMoves(pos)) {
    const next = applyMove(pos, m)
    if (inCheck(next, s)) continue
    if (m.drop === FU && isPawnDropMate(next)) continue
    result.push(m)
  }
  return result
}

/** 歩を打った直後の局面で、相手が詰んでいるか（打ち歩詰めの判定） */
function isPawnDropMate(next: Position): boolean {
  if (!inCheck(next)) return false
  const s = next.turn
  for (const m of pseudoLegalMoves(next)) {
    if (!inCheck(applyMove(next, m), s)) return false
  }
  return true
}

/** 千日手の判定に使う局面のキー（手番込み） */
export function positionKey(pos: Position): string {
  return `${pos.turn}|${Array.from(pos.board).join(',')}|${Array.from(pos.hands[0]).join('')}|${Array.from(pos.hands[1]).join('')}`
}

export function sameMove(a: Move, b: Move) {
  return a.from === b.from && a.to === b.to && a.drop === b.drop && a.promote === b.promote
}

// ---------------------------------------------------------------------------
// 表示用

export const PIECE_KANJI: Record<number, string> = {
  [FU]: '歩', [KY]: '香', [KE]: '桂', [GI]: '銀', [KI]: '金', [KA]: '角', [HI]: '飛', [OU]: '玉',
  [TO]: 'と', [NY]: '杏', [NK]: '圭', [NG]: '全', [UM]: '馬', [RY]: '龍',
}

/** 盤上の駒の表示。王将は先手を「玉」、後手を「王」と書き分ける */
export function pieceKanji(piece: number): string {
  const t = typeOf(piece)
  if (t === OU) return piece > 0 ? '玉' : '王'
  return PIECE_KANJI[t]
}

const KANJI_NUM = ['一', '二', '三', '四', '五', '六', '七', '八', '九']
const ZEN_NUM = ['１', '２', '３', '４', '５', '６', '７', '８', '９']

export const fileLabel = (col: number) => ZEN_NUM[8 - col]
export const rankLabel = (row: number) => KANJI_NUM[row]

/** 棋譜表記（例: ▲７六歩）。prevTo が同じマスなら「同」にする */
export function moveToText(pos: Position, m: Move, prevTo: number | null): string {
  const mark = pos.turn === SENTE ? '▲' : '△'
  const sq = m.to === prevTo ? '同　' : fileLabel(m.to % 9) + rankLabel(Math.floor(m.to / 9))
  if (m.from < 0) return `${mark}${sq}${PIECE_KANJI[m.drop]}打`
  const t = typeOf(pos.board[m.from])
  const row = Math.floor(m.to / 9)
  const fromRow = Math.floor(m.from / 9)
  let suffix = ''
  if (m.promote) suffix = '成'
  else if (canPromote(t) && (inZone(fromRow, pos.turn) || inZone(row, pos.turn))) suffix = '不成'
  return `${mark}${sq}${pieceKanji(pos.board[m.from])}${suffix}`
}

// ---------------------------------------------------------------------------
// 局面編集

export function emptyPosition(): Position {
  return { board: new Int8Array(81), hands: [new Int8Array(8), new Int8Array(8)], turn: SENTE }
}

const sideLabel = (s: Side) => (s === SENTE ? '先手' : '後手')

/** 局面編集で駒を置ける場所。先手は七〜九段目、後手は一〜三段目だけ */
export function canPlaceInEditor(sq: number, s: Side): boolean {
  const row = Math.floor(sq / 9)
  return s === SENTE ? row >= 6 : row <= 2
}
const squareLabel = (sq: number) => fileLabel(sq % 9) + rankLabel(Math.floor(sq / 9))

/** 盤上と持ち駒の駒の枚数（成駒は元の駒に含める） */
export function pieceCounts(pos: Position): { counts: number[]; kings: [number, number] } {
  const counts = new Array(9).fill(0)
  const kings: [number, number] = [0, 0]
  for (let i = 0; i < 81; i++) {
    const p = pos.board[i]
    if (p === 0) continue
    const t = typeOf(p)
    if (t === OU) kings[handIndex(sideOf(p))]++
    else counts[t > OU ? t - PROMOTE : t]++
  }
  for (const hand of pos.hands) for (const t of HAND_TYPES) counts[t] += hand[t]
  return { counts, kings }
}

/** 対局を始められない局面なら、その理由を返す（空配列なら問題なし） */
export function validatePosition(pos: Position): string[] {
  const errors: string[] = []
  const { board } = pos
  const { kings } = pieceCounts(pos)
  if (kings[0] !== 1) errors.push(`先手の玉は1枚にしてください（いま${kings[0]}枚）`)
  if (kings[1] !== 1) errors.push(`後手の王は1枚にしてください（いま${kings[1]}枚）`)
  for (let sq = 0; sq < 81; sq++) {
    const p = board[sq]
    if (p !== 0 && !canPlaceInEditor(sq, sideOf(p))) {
      const range = sideOf(p) === SENTE ? '七〜九段目' : '一〜三段目'
      errors.push(`${sideLabel(sideOf(p))}の${pieceKanji(p)}（${squareLabel(sq)}）は置けない場所にあります。${sideLabel(sideOf(p))}の駒は${range}に置いてください`)
    } else if (p !== 0 && isDeadSquare(typeOf(p), Math.floor(sq / 9), sideOf(p))) {
      errors.push(`${sideLabel(sideOf(p))}の${PIECE_KANJI[typeOf(p)]}（${squareLabel(sq)}）はそれ以上動けない場所にあります`)
    }
  }
  for (const s of [SENTE, GOTE] as Side[]) {
    for (let c = 0; c < 9; c++) {
      let n = 0
      for (let r = 0; r < 9; r++) if (board[r * 9 + c] === FU * s) n++
      if (n > 1) errors.push(`${sideLabel(s)}の歩が${fileLabel(c)}筋に${n}枚あります（二歩）`)
    }
  }
  if (errors.length > 0) return errors
  const waiting = -pos.turn as Side
  if (inCheck(pos, waiting)) errors.push(`手番でない${sideLabel(waiting)}の${waiting === SENTE ? '玉' : '王'}が王手されています`)
  else if (legalMoves(pos).length === 0) errors.push(`手番の${sideLabel(pos.turn)}はすでに詰んでいます`)
  return errors
}
