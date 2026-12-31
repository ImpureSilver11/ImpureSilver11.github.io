import type { Metadata } from 'next'
import ReversiGame from '@/components/reversi/ReversiGame'

export const metadata: Metadata = {
  title: 'Reversi | ImpureSilver11',
  description: '盤面サイズを 3x3〜15x15 で選べる、CPU 対戦のリバーシ',
}

export default function ReversiPage() {
  return <ReversiGame />
}
