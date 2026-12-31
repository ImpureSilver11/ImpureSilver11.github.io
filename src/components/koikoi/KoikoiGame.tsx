'use client'

import { useEffect, useState } from 'react'
import { MONTH_NAMES, card, yakuOf, type Kind } from '@/lib/koikoi/cards'
import {
  TOTAL_MONTHS,
  advance,
  chooseField,
  cpuChooseCard,
  cpuChooseField,
  cpuDecideKoikoi,
  decideKoikoi,
  isAutoPhase,
  matchesOf,
  newGame,
  nextRound,
  playFromHand,
  playerName,
  type Level,
  type State,
} from '@/lib/koikoi/game'

const LEVEL_LABELS: Record<Level, string> = { easy: '弱い', normal: '普通', hard: '強い' }
/** CPU が札を選ぶまでの間 */
const CPU_DELAY_MS = 1200
/** 出した札・めくった札と取る札を見せておく時間 */
const REVEAL_MS = 1650
/** 山札をめくる前の間 */
const DRAW_MS = 1050

const KIND_ORDER: Kind[] = ['hikari', 'tane', 'tan', 'kasu']
const KIND_LABELS: Record<Kind, string> = { hikari: '光', tane: 'タネ', tan: '短冊', kasu: 'カス' }

const MAT_TEXT = '#f6e7c8'
const CARD_RATIO = '240 / 381'

/** 札の画像。昭和前期の八八花札（パブリックドメイン）を切り出し、明るく補正したもの */
const cardImage = (id: number) => `/koikoi/cards/${String(card(id).month).padStart(2, '0')}-${id % 4}.webp`

type CardProps = {
  id?: number
  small?: boolean
  faceDown?: boolean
  highlight?: boolean
  dim?: boolean
  onClick?: () => void
  onHover?: (hovering: boolean) => void
}

function HanafudaCard({ id, small = false, faceDown, highlight, dim, onClick, onHover }: CardProps) {
  const base: React.CSSProperties = {
    width: small ? '2.1rem' : '3.4rem',
    aspectRatio: CARD_RATIO,
    flexShrink: 0,
    borderRadius: small ? '2px' : '3px',
    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.5)',
    overflow: 'hidden',
    backgroundColor: '#1b1714',
  }
  if (faceDown || id === undefined) {
    return (
      <div style={{ ...base, padding: small ? '2px' : '3px' }}>
        <div className="w-full h-full" style={{ border: '1px solid #8e1b1b', borderRadius: '2px' }} />
      </div>
    )
  }
  const c = card(id)
  const name = `${c.month}月 ${MONTH_NAMES[c.month]}に${c.label}`
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      onMouseEnter={() => onHover?.(true)}
      onMouseLeave={() => onHover?.(false)}
      title={name}
      style={{
        ...base,
        display: 'block',
        padding: 0,
        outline: highlight ? '3px solid #f2c94c' : 'none',
        outlineOffset: '1px',
        transform: highlight ? 'translateY(-4px)' : undefined,
        opacity: dim ? 0.5 : 1,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform 0.1s',
      }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- 静的書き出しなので next/image の最適化は使わない */}
      <img src={cardImage(id)} alt={name} draggable={false} className="block w-full h-full" style={{ objectFit: 'cover' }} />
    </Tag>
  )
}

function CapturedPile({ ids, title }: { ids: number[]; title: string }) {
  const yaku = yakuOf(ids)
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-baseline gap-x-3" style={{ fontSize: '12px', color: MAT_TEXT }}>
        <span style={{ opacity: 0.8 }}>{title}</span>
        {yaku.map((y) => (
          <span key={y.name} style={{ color: '#f2c94c', fontWeight: 700 }}>
            {y.name} {y.points}文
          </span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 min-h-[3.4rem]">
        {KIND_ORDER.map((k) => {
          const group = ids.filter((id) => card(id).kind === k)
          if (group.length === 0) return null
          return (
            <div key={k} className="flex items-end">
              {/* 取り札は少しずつ重ねて並べる */}
              <div className="flex">
                {group.map((id, i) => (
                  <div key={id} style={{ marginLeft: i === 0 ? 0 : '-1.05rem' }}>
                    <HanafudaCard id={id} small />
                  </div>
                ))}
              </div>
              <span className="ml-1" style={{ fontSize: '10px', color: MAT_TEXT, opacity: 0.75 }}>
                {KIND_LABELS[k]}
                {group.length}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default function KoikoiGame() {
  const [level, setLevel] = useState<Level>('normal')
  // 配札はランダムなので、サーバーで描画した HTML とずれないようにブラウザ側で作る
  const [state, setState] = useState<State | null>(null)
  const [hoverMonth, setHoverMonth] = useState<number | null>(null)

  useEffect(() => {
    setState(newGame())
  }, [])

  // 札を見せる・取る・山札をめくる段階は、間を空けて 1 つずつ自動で進める（両者共通）
  useEffect(() => {
    if (!state || !isAutoPhase(state)) return
    const timer = setTimeout(
      () => setState((s) => (s === state ? advance(s) : s)),
      state.phase.kind === 'reveal' ? REVEAL_MS : DRAW_MS,
    )
    return () => clearTimeout(timer)
  }, [state])

  // CPU の手番
  useEffect(() => {
    if (!state || state.turn !== 1) return
    const { phase } = state
    if (phase.kind !== 'play' && phase.kind !== 'chooseField' && phase.kind !== 'koikoi') return
    const timer = setTimeout(() => {
      setState((s) => {
        if (!s || s !== state) return s
        if (phase.kind === 'play') {
          const c = cpuChooseCard(s, level)
          return playFromHand(s, c.id, c.target)
        }
        if (phase.kind === 'chooseField') return chooseField(s, cpuChooseField(s, level))
        return decideKoikoi(s, cpuDecideKoikoi(s, level))
      })
    }, CPU_DELAY_MS)
    return () => clearTimeout(timer)
  }, [state, level])

  const restart = (l: Level) => {
    setLevel(l)
    setState(newGame())
  }

  if (!state) {
    return (
      <div className="wa-page">
        <section className="wa-panel wa-muted">札を配っています…</section>
      </div>
    )
  }

  const { phase } = state
  const myTurn = state.turn === 0
  const canPlay = myTurn && phase.kind === 'play'
  const choosing = myTurn && phase.kind === 'chooseField' ? phase : null
  const actor = playerName(state.turn)
  // 場の横に見せる札（出した札・めくった札）と、取る札の候補
  const shown = phase.kind === 'reveal' || phase.kind === 'chooseField' ? phase : null
  const marked = new Set(phase.kind === 'reveal' ? phase.taken : phase.kind === 'chooseField' ? phase.options : [])
  const cardLabel = (id: number) => `${MONTH_NAMES[card(id).month]}に${card(id).label}`
  let stepMessage = ''
  if (phase.kind === 'draw') stepMessage = `${actor}が山札をめくります`
  else if (phase.kind === 'reveal') {
    const what = phase.stage === 'hand' ? `${actor}が出した札` : '山札からめくった札'
    stepMessage =
      phase.taken.length > 0
        ? `${what}「${cardLabel(phase.played)}」で ${phase.taken.map(cardLabel).join('、')} を取ります`
        : `${what}「${cardLabel(phase.played)}」は合う札がないので場に置きます`
  } else if (phase.kind === 'chooseField') {
    stepMessage = myTurn ? '同じ月の札が2枚あります。取る札を選んでください' : 'CPU が取る札を選んでいます'
  }

  const onHandCard = (id: number) => {
    if (!canPlay) return
    setHoverMonth(null)
    setState((s) => (s ? playFromHand(s, id) : s))
  }
  const onFieldCard = (id: number) => {
    if (!choosing || !choosing.options.includes(id)) return
    setState((s) => (s ? chooseField(s, id) : s))
  }

  let status: string
  if (phase.kind === 'gameEnd') {
    const [me, cpu] = state.scores
    status = me > cpu ? `あなたの勝ち（${me}文 対 ${cpu}文）` : me < cpu ? `CPU の勝ち（${me}文 対 ${cpu}文）` : `引き分け（${me}文）`
  } else if (phase.kind === 'roundEnd') status = `${state.month}月目の結果`
  else if (!myTurn) status = 'CPU の番'
  else if (phase.kind === 'chooseField') status = '取る札を場から選んでください'
  else if (phase.kind === 'reveal' || phase.kind === 'draw') status = 'あなたの番'
  else if (phase.kind === 'koikoi') status = '役ができました'
  else status = 'あなたの番。手札から一枚選んでください'

  const myYaku = yakuOf(state.captured[0])
  const myPoints = myYaku.reduce((s, y) => s + y.points, 0)

  return (
    <div className="wa-page space-y-5">
      <section className="wa-panel">
        <h1 className="wa-title">花札　こいこい</h1>
        <div className="flex flex-wrap gap-4 items-center">
          <label className="flex items-center gap-2">
            相手の強さ
            <select className="wa-select" value={level} onChange={(e) => restart(e.target.value as Level)}>
              {(Object.keys(LEVEL_LABELS) as Level[]).map((l) => (
                <option key={l} value={l}>
                  {LEVEL_LABELS[l]}
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => restart(level)} className="wa-btn-primary">
            新しく始める
          </button>
          <span className="ml-auto">
            <span className="wa-muted mr-2">
              {Math.min(state.month, TOTAL_MONTHS)}月目／全{TOTAL_MONTHS}月
            </span>
            あなた <b>{state.scores[0]}</b>文　CPU <b>{state.scores[1]}</b>文
          </span>
        </div>
      </section>

      <section
        className="space-y-4"
        style={{
          padding: '1rem 1.1rem',
          backgroundColor: '#7d1a1a',
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.04) 1px, transparent 1px), radial-gradient(rgba(0,0,0,0.12) 1px, transparent 1px)',
          backgroundSize: '4px 4px, 5px 5px',
          border: '1px solid #4a0d0d',
          boxShadow: 'inset 0 0 30px rgba(0,0,0,0.35), 0 3px 8px rgba(60,20,10,0.3)',
          color: MAT_TEXT,
        }}
      >
        <div className="flex justify-between items-baseline gap-2" style={{ fontSize: '13px' }}>
          <span>
            親　{playerName(state.dealer)}
            {state.koikoi[0] && <span className="ml-3" style={{ color: '#f2c94c' }}>あなた こいこい中</span>}
            {state.koikoi[1] && <span className="ml-3" style={{ color: '#f2c94c' }}>CPU こいこい中</span>}
          </span>
          <span style={{ fontWeight: 700, color: phase.kind === 'gameEnd' ? '#f2c94c' : MAT_TEXT }}>{status}</span>
        </div>

        {/* CPU */}
        <div className="space-y-2">
          <div className="flex items-center" style={{ gap: '3px' }}>
            <span className="mr-2" style={{ fontSize: '12px', opacity: 0.8 }}>
              CPU の手札
            </span>
            {state.hands[1].map((id) => (
              <HanafudaCard key={id} small faceDown />
            ))}
          </div>
          <CapturedPile ids={state.captured[1]} title="CPU の取り札" />
        </div>

        {/* 場 */}
        <div className="py-3 space-y-2" style={{ borderTop: '1px solid rgba(246,231,200,0.25)', borderBottom: '1px solid rgba(246,231,200,0.25)' }}>
          <div style={{ fontSize: '12px', color: '#f2c94c', minHeight: '1.4em' }}>{stepMessage}</div>
          <div className="flex items-start gap-3">
            <div className="flex flex-col items-center gap-1 shrink-0">
              <HanafudaCard faceDown highlight={phase.kind === 'draw'} />
              <span style={{ fontSize: '11px', opacity: 0.8 }}>山　{state.deck.length}</span>
            </div>
            {/* 出した札・めくった札を置く場所 */}
            <div className="flex flex-col items-center gap-1 shrink-0">
              {shown ? (
                <HanafudaCard id={shown.played} highlight />
              ) : (
                <div style={{ width: '3.4rem', aspectRatio: '240 / 381', border: '1px dashed rgba(246,231,200,0.35)', borderRadius: '3px' }} />
              )}
              <span style={{ fontSize: '11px', opacity: 0.8 }}>{shown ? (shown.stage === 'hand' ? '出した札' : 'めくった札') : '　'}</span>
            </div>
            <div className="flex flex-wrap gap-2 min-h-[5.5rem] pl-3" style={{ borderLeft: '1px dashed rgba(246,231,200,0.25)' }}>
              {state.field.map((id) => {
                const selectable = !!choosing && choosing.options.includes(id)
                const hovered = canPlay && hoverMonth === card(id).month
                return (
                  <HanafudaCard
                    key={id}
                    id={id}
                    highlight={marked.has(id) || hovered}
                    dim={shown !== null && !marked.has(id)}
                    onClick={selectable ? () => onFieldCard(id) : undefined}
                  />
                )
              })}
            </div>
          </div>
        </div>

        {/* あなた */}
        <div className="space-y-3">
          <CapturedPile ids={state.captured[0]} title="あなたの取り札" />
          <div>
            <div className="mb-1" style={{ fontSize: '12px', opacity: 0.8 }}>
              あなたの手札
            </div>
            <div className="flex flex-wrap gap-2">
              {state.hands[0].map((id) => {
                const matches = matchesOf(state.field, id).length
                return (
                  <HanafudaCard
                    key={id}
                    id={id}
                    highlight={canPlay && hoverMonth === card(id).month}
                    dim={canPlay && matches === 0 && hoverMonth !== card(id).month}
                    onClick={canPlay ? () => onHandCard(id) : undefined}
                    onHover={(h) => setHoverMonth(h ? card(id).month : null)}
                  />
                )
              })}
            </div>
          </div>
        </div>

        {phase.kind === 'koikoi' && myTurn && (
          <div className="wa-panel text-center space-y-2" style={{ color: '#2b2118' }}>
            <div className="wa-accent" style={{ fontSize: '16px', fontWeight: 700 }}>
              {myYaku.map((y) => `${y.name} ${y.points}文`).join('　')}（計 {myPoints}文）
            </div>
            <div className="wa-muted" style={{ fontSize: '12px' }}>
              勝負すればこの点で上がりです。こいこいすると続けてさらに役を狙えますが、先に相手が上がると相手の点が2倍になります
            </div>
            <div className="flex justify-center gap-3">
              <button type="button" onClick={() => setState((s) => (s ? decideKoikoi(s, true) : s))} className="wa-btn-primary">
                こいこい
              </button>
              <button type="button" onClick={() => setState((s) => (s ? decideKoikoi(s, false) : s))} className="wa-btn">
                勝負
              </button>
            </div>
          </div>
        )}

        {phase.kind === 'roundEnd' && (
          <div className="wa-panel text-center space-y-2" style={{ color: '#2b2118' }}>
            <div style={{ fontSize: '17px', fontWeight: 700 }}>
              {phase.result.winner === null ? '流れ（どちらも上がれず）' : `${playerName(phase.result.winner)}の上がり　${phase.result.points}文`}
            </div>
            {phase.result.yaku.length > 0 && (
              <div className="wa-accent">{phase.result.yaku.map((y) => `${y.name} ${y.points}文`).join('　')}</div>
            )}
            {phase.result.notes.map((n) => (
              <div key={n} className="wa-muted" style={{ fontSize: '12px' }}>
                {n}
              </div>
            ))}
            <button type="button" onClick={() => setState((s) => (s ? nextRound(s) : s))} className="wa-btn-primary">
              {state.month >= TOTAL_MONTHS ? '最終結果へ' : '次の月へ'}
            </button>
          </div>
        )}
      </section>

      <section className="wa-panel space-y-3">
        <h2 className="wa-subtitle">勝負の記録</h2>
        <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 text-center">
          {Array.from({ length: TOTAL_MONTHS }, (_, i) => {
            const r = state.history[i]
            return (
              <div key={i} className="py-1" style={{ border: '1px solid #d8c7a3', backgroundColor: '#fffdf7' }}>
                <div className="wa-muted" style={{ fontSize: '11px' }}>
                  {MONTH_NAMES[i + 1]}
                </div>
                <div
                  style={{
                    fontSize: '13px',
                    fontWeight: 700,
                    color: r?.winner === 0 ? '#b7282e' : r?.winner === 1 ? '#1f4fa0' : '#a8957a',
                  }}
                >
                  {!r ? '・' : r.winner === null ? '流' : `${r.winner === 0 ? '+' : '−'}${r.points}`}
                </div>
              </div>
            )
          })}
        </div>
        <ul className="space-y-0.5 wa-muted max-h-36 overflow-y-auto" style={{ fontSize: '12px' }}>
          {state.log.slice(-8).map((line, i) => (
            <li key={`${state.month}-${state.log.length - 8 + i}`}>{line}</li>
          ))}
        </ul>
      </section>

      <section className="wa-panel wa-muted" style={{ fontSize: '12px' }}>
        <h2 className="wa-subtitle" style={{ color: '#2b2118' }}>
          決まりごと
        </h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>12か月戦い、合計の文数で勝敗を決めます。上がった側が次の月の親になります</li>
          <li>
            役は、五光10・四光8・雨四光7・三光5・花見で一杯5・月見で一杯5・猪鹿蝶5・赤短5・青短5・赤短と青短の重複10・タネ1・タン1・カス1。
            猪鹿蝶・赤短・青短・タネ・タン・カスは、札が1枚増えるごとに1文ずつ加わります
          </li>
          <li>手役は、手四（同じ月の札4枚）6文と、くっつき（同じ月2枚が4組）6文。配られた時点で上がりです</li>
          <li>菊に盃はタネとしてもカスとしても数えます</li>
          <li>7文以上で上がると2倍。相手がこいこいした後に上がると、さらに2倍になります</li>
          <li>場に同じ月の札が4枚そろったときは配り直します</li>
        </ul>
      </section>
    </div>
  )
}
