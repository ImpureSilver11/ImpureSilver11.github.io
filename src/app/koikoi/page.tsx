import type { Metadata } from 'next'
import KoikoiGame from '@/components/koikoi/KoikoiGame'

export const metadata: Metadata = {
  title: 'Koi-Koi | ImpureSilver11',
  description: 'CPU と12か月戦う花札のこいこい。難易度は弱い・普通・強いの3段階',
}

export default function KoikoiPage() {
  return <KoikoiGame />
}
