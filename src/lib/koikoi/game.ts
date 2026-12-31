// こいこいの進行。状態は不変オブジェクトとして扱い、各操作は新しい状態を返す。
import { card, teyakuOf, yakuOf, yakuPoints, type Yaku } from './cards'

export type PlayerId = 0 | 1 // 0 = あなた, 1 = CPU
export type Level = 'easy' | 'normal' | 'hard'

export const TOTAL_MONTHS = 12

export type RoundResult = {
  winner: PlayerId | null
  yaku: Yaku[]
  base: number
  points: number
  notes: string[]
}

export type Phase =
  | { kind: 'play' } // 手札から出す札を選ぶ
  | { kind: 'chooseField'; stage: 'hand' | 'draw'; played: number; options: number[] } // 同じ月の札が 2 枚あるとき取る札を選ぶ
  // 出した札（またはめくった札）と、それで取る札を見せている途中。advance で実際に取る
  | { kind: 'reveal'; stage: 'hand' | 'draw'; played: number; taken: number[] }
  | { kind: 'draw' } // 山札をめくる前。advance でめくる
  | { kind: 'koikoi' } // 役ができた。こいこいか勝負か
  | { kind: 'roundEnd'; result: RoundResult }
  | { kind: 'gameEnd' }

export type State = {
  month: number
  dealer: PlayerId
  turn: PlayerId
  hands: [number[], number[]]
  field: number[]
  deck: number[]
  captured: [number[], number[]]
  /** こいこいを宣言したか */
  koikoi: [boolean, boolean]
  /** 最後に「こいこい／勝負」を判断したときの役の点数 */
  lastPoints: [number, number]
  scores: [number, number]
  history: RoundResult[]
  phase: Phase
  log: string[]
}

const other = (p: PlayerId): PlayerId => (p === 0 ? 1 : 0)
export const playerName = (p: PlayerId) => (p === 0 ? 'あなた' : 'CPU')
const cardName = (id: number) => {
  const c = card(id)
  return `${c.month}月の${c.label}`
}

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function deal(): { hands: [number[], number[]]; field: number[]; deck: number[] } {
  for (;;) {
    const deck = shuffle(Array.from({ length: 48 }, (_, i) => i))
    const field = deck.slice(16, 24)
    // 場に同じ月が 4 枚そろったら配り直し
    const counts = new Array(13).fill(0)
    for (const id of field) counts[card(id).month]++
    if (counts.some((n) => n === 4)) continue
    return { hands: [deck.slice(0, 8), deck.slice(8, 16)], field, deck: deck.slice(24) }
  }
}

function startRound(month: number, dealer: PlayerId, scores: [number, number], history: RoundResult[]): State {
  const { hands, field, deck } = deal()
  const state: State = {
    month,
    dealer,
    turn: dealer,
    hands,
    field,
    deck,
    captured: [[], []],
    koikoi: [false, false],
    lastPoints: [0, 0],
    scores,
    history,
    phase: { kind: 'play' },
    log: [`${month}月目。親は${playerName(dealer)}`],
  }
  // 手役（親を優先）
  for (const p of [dealer, other(dealer)]) {
    const teyaku = teyakuOf(hands[p])
    if (teyaku) {
      return finishRound(state, p, [teyaku], [`${playerName(p)}の手役「${teyaku.name}」`])
    }
  }
  return state
}

export function newGame(): State {
  return startRound(1, 0, [0, 0], [])
}

/** 月の札を場に出したときに取れる場札 */
export const matchesOf = (field: readonly number[], id: number) =>
  field.filter((f) => card(f).month === card(id).month)

function finishRound(state: State, winner: PlayerId | null, yaku: Yaku[], notes: string[] = []): State {
  const base = yaku.reduce((s, y) => s + y.points, 0)
  let points = base
  const allNotes = [...notes]
  if (winner !== null) {
    if (points >= 7) {
      points *= 2
      allNotes.push('7文以上で2倍')
    }
    if (state.koikoi[other(winner)]) {
      points *= 2
      allNotes.push(`${playerName(other(winner))}のこいこい後なので2倍`)
    }
  }
  const result: RoundResult = { winner, yaku, base, points, notes: allNotes }
  const scores: [number, number] = [...state.scores]
  if (winner !== null) scores[winner] += points
  return { ...state, scores, history: [...state.history, result], phase: { kind: 'roundEnd', result } }
}

/** 次の月へ。最後の月なら対局終了 */
export function nextRound(state: State): State {
  if (state.phase.kind !== 'roundEnd') return state
  if (state.month >= TOTAL_MONTHS) return { ...state, phase: { kind: 'gameEnd' } }
  const winner = state.phase.result.winner
  return startRound(state.month + 1, winner ?? state.dealer, state.scores, state.history)
}

/** 出した札（またはめくった札）で取る場札。2 枚から選ぶときは target を使う */
function takenBy(field: readonly number[], played: number, target: number | null): number[] {
  const matches = matchesOf(field, played)
  if (matches.length === 2) return [target ?? matches[0]]
  return matches // 0 枚、1 枚、または 3 枚すべて
}

/** reveal で見せていた札を実際に取る（取れなければ場に置く） */
function resolveCapture(state: State, played: number, taken: number[]): State {
  const p = state.turn
  if (taken.length === 0) {
    return { ...state, field: [...state.field, played], log: [...state.log, `${playerName(p)}: ${cardName(played)}を場に出した`] }
  }
  const field = state.field.filter((f) => !taken.includes(f))
  const captured: [number[], number[]] = [state.captured[0], state.captured[1]]
  captured[p] = [...captured[p], played, ...taken]
  return {
    ...state,
    field,
    captured,
    log: [...state.log, `${playerName(p)}: ${cardName(played)}で${taken.map(cardName).join('、')}を取った`],
  }
}

/** 手番のプレイヤーが手札から 1 枚出す。target は場に同じ月が 2 枚あるときに取る札 */
export function playFromHand(state: State, id: number, target: number | null = null): State {
  if (state.phase.kind !== 'play') return state
  const p = state.turn
  const hands: [number[], number[]] = [state.hands[0], state.hands[1]]
  hands[p] = hands[p].filter((h) => h !== id)
  const s = { ...state, hands }
  const matches = matchesOf(s.field, id)
  if (matches.length === 2 && target === null) {
    return { ...s, phase: { kind: 'chooseField', stage: 'hand', played: id, options: matches } }
  }
  return { ...s, phase: { kind: 'reveal', stage: 'hand', played: id, taken: takenBy(s.field, id, target) } }
}

/** 2 枚の候補から取る札を選ぶ */
export function chooseField(state: State, target: number): State {
  const ph = state.phase
  if (ph.kind !== 'chooseField' || !ph.options.includes(target)) return state
  return { ...state, phase: { kind: 'reveal', stage: ph.stage, played: ph.played, taken: [target] } }
}

/** 自動で進む段階（reveal → 取る → draw → めくる）を 1 つ進める */
export function advance(state: State): State {
  const ph = state.phase
  if (ph.kind === 'reveal') {
    const s = resolveCapture({ ...state, phase: { kind: 'play' } }, ph.played, ph.taken)
    return ph.stage === 'hand' ? { ...s, phase: { kind: 'draw' } } : afterTurn(s)
  }
  if (ph.kind === 'draw') {
    const [top, ...deck] = state.deck
    const s: State = { ...state, deck, log: [...state.log, `${playerName(state.turn)}: 山札から${cardName(top)}をめくった`] }
    const matches = matchesOf(s.field, top)
    if (matches.length === 2) return { ...s, phase: { kind: 'chooseField', stage: 'draw', played: top, options: matches } }
    return { ...s, phase: { kind: 'reveal', stage: 'draw', played: top, taken: matches } }
  }
  return state
}

/** 自動で進む段階か（UI はこれが true の間、間を空けて advance を呼ぶ） */
export const isAutoPhase = (state: State) => state.phase.kind === 'reveal' || state.phase.kind === 'draw'

/** 手番の終わり。新しい役ができたら判断を求める */
function afterTurn(state: State): State {
  const p = state.turn
  const points = yakuPoints(state.captured[p])
  if (points > state.lastPoints[p]) {
    // 最後の 1 枚まで出し切っていたら、こいこいはできないのでそのまま上がり
    if (state.hands[p].length === 0) return finishRound(state, p, yakuOf(state.captured[p]))
    return { ...state, phase: { kind: 'koikoi' } }
  }
  return passTurn(state)
}

function passTurn(state: State): State {
  const next = other(state.turn)
  if (state.hands[0].length === 0 && state.hands[1].length === 0) {
    return finishRound(state, null, [], ['どちらも上がれずに流れた'])
  }
  return { ...state, turn: next, phase: { kind: 'play' } }
}

/** 役ができたときの判断。true でこいこい、false で勝負 */
export function decideKoikoi(state: State, koikoi: boolean): State {
  if (state.phase.kind !== 'koikoi') return state
  const p = state.turn
  if (!koikoi) return finishRound(state, p, yakuOf(state.captured[p]))
  const flags: [boolean, boolean] = [...state.koikoi]
  flags[p] = true
  const lastPoints: [number, number] = [...state.lastPoints]
  lastPoints[p] = yakuPoints(state.captured[p])
  return passTurn({ ...state, koikoi: flags, lastPoints, log: [...state.log, `${playerName(p)}: こいこい！`] })
}

// ---------------------------------------------------------------------------
// CPU

const BASE_VALUE = (id: number) => {
  const c = card(id)
  if (c.kind === 'hikari') return c.tags.includes('rain') ? 7 : 10
  if (c.kind === 'tane') return c.tags.length > 0 ? 7 : 4
  if (c.kind === 'tan') return c.tags.length > 0 ? 5 : 3
  return 1
}

/** その札を取ったときの価値。役への近さも見る */
function gainOf(captured: readonly number[], ids: readonly number[], level: Level): number {
  const base = ids.reduce((s, id) => s + BASE_VALUE(id), 0)
  if (level === 'easy') return base
  const before = yakuPoints(captured)
  const after = yakuPoints([...captured, ...ids])
  return base + (after - before) * 12
}

type Choice = { id: number; target: number | null; score: number }

// 強い CPU はモンテカルロ法で判断する。見えていない札（相手の手札と山札）を
// ランダムに割り振った局面を何通りも作り、その月の終わりまで「普通」の CPU 同士で打ち切って平均点を比べる。
const ROLLOUTS = 200

/** 相手の手札と山札を、見えていない札からランダムに作り直した局面 */
function determinize(state: State, me: PlayerId): State {
  const opp = other(me)
  const known = new Set([...state.hands[me], ...state.field, ...state.captured[0], ...state.captured[1]])
  if (state.phase.kind === 'chooseField' || state.phase.kind === 'reveal') known.add(state.phase.played)
  const unseen = shuffle(Array.from({ length: 48 }, (_, i) => i).filter((i) => !known.has(i)))
  const hands: [number[], number[]] = [state.hands[0], state.hands[1]]
  const k = state.hands[opp].length
  hands[opp] = unseen.slice(0, k)
  return { ...state, hands, deck: unseen.slice(k) }
}

/** 月の終わりまで「普通」の CPU 同士で打ち、me から見た得点差を返す */
function rollout(state: State, me: PlayerId): number {
  let s = state
  while (s.phase.kind !== 'roundEnd' && s.phase.kind !== 'gameEnd') {
    if (s.phase.kind === 'play') {
      const c = cpuChooseCard(s, 'normal')
      s = playFromHand(s, c.id, c.target)
    } else if (s.phase.kind === 'chooseField') {
      s = chooseField(s, cpuChooseField(s, 'normal'))
    } else if (s.phase.kind === 'koikoi') {
      s = decideKoikoi(s, cpuDecideKoikoi(s, 'normal'))
    } else {
      s = advance(s)
    }
  }
  if (s.phase.kind !== 'roundEnd') return 0
  const { winner, points } = s.phase.result
  return winner === null ? 0 : winner === me ? points : -points
}

function averageRollout(state: State, me: PlayerId, act: (s: State) => State): number {
  let total = 0
  for (let i = 0; i < ROLLOUTS; i++) total += rollout(act(determinize(state, me)), me)
  return total / ROLLOUTS
}

export function cpuChooseCard(state: State, level: Level): { id: number; target: number | null } {
  const me = state.turn
  if (level === 'hard') {
    let best: { id: number; target: number | null } = { id: state.hands[me][0], target: null }
    let bestScore = -Infinity
    for (const id of state.hands[me]) {
      const m = matchesOf(state.field, id)
      for (const target of m.length === 2 ? m : [null]) {
        const score = averageRollout(state, me, (s) => playFromHand(s, id, target))
        if (score > bestScore) {
          bestScore = score
          best = { id, target }
        }
      }
    }
    return best
  }
  const hand = state.hands[me]
  if (level === 'easy' && Math.random() < 0.4) {
    const id = hand[Math.floor(Math.random() * hand.length)]
    const m = matchesOf(state.field, id)
    return { id, target: m.length === 2 ? m[0] : null }
  }
  const choices: Choice[] = []
  for (const id of hand) {
    const m = matchesOf(state.field, id)
    if (m.length === 0) {
      // 取れない札を捨てる。価値の低い札から出す
      choices.push({ id, target: null, score: -BASE_VALUE(id) * 0.5 })
    } else if (m.length === 2) {
      for (const t of m) choices.push({ id, target: t, score: gainOf(state.captured[me], [id, t], level) })
    } else {
      choices.push({ id, target: null, score: gainOf(state.captured[me], [id, ...m], level) })
    }
  }
  choices.sort((a, b) => b.score - a.score)
  return { id: choices[0].id, target: choices[0].target }
}

export function cpuChooseField(state: State, level: Level): number {
  const ph = state.phase
  if (ph.kind !== 'chooseField') throw new Error('not choosing')
  const me = state.turn
  let best = ph.options[0]
  let bestScore = -Infinity
  for (const t of ph.options) {
    const score =
      level === 'hard'
        ? averageRollout(state, me, (s) => chooseField(s, t))
        : gainOf(state.captured[me], [ph.played, t], level)
    if (score > bestScore) {
      bestScore = score
      best = t
    }
  }
  return best
}

export function cpuDecideKoikoi(state: State, level: Level): boolean {
  const me = state.turn
  const points = yakuPoints(state.captured[me])
  const handLeft = state.hands[me].length
  if (level === 'easy') return Math.random() < 0.5
  if (level === 'normal') return points < 4 && handLeft >= 4
  // 強い: 今やめたときの点と、こいこいして打ち切ったときの期待値を比べる
  const stopped = decideKoikoi(state, false)
  const stopValue = stopped.phase.kind === 'roundEnd' ? stopped.phase.result.points : points
  const continueValue = averageRollout(state, me, (s) => decideKoikoi(s, true))
  return continueValue > stopValue
}
