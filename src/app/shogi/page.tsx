import type { Metadata } from 'next'
import ShogiGame from '@/components/shogi/ShogiGame'

export const metadata: Metadata = {
  title: 'Shogi | ImpureSilver11',
  description: 'CPU と対局できる将棋。難易度は弱い・普通・強いの3段階',
}

export default function ShogiPage() {
  return <ShogiGame />
}
