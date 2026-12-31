// CPU の思考を UI スレッドから切り離すための Web Worker
import { chooseMove, type Level } from './ai'
import type { Position } from './rules'

type Request = { id: number; pos: Position; level: Level }

self.onmessage = (e: MessageEvent<Request>) => {
  const { id, pos, level } = e.data
  const move = chooseMove(pos, level)
  ;(self as unknown as Worker).postMessage({ id, move })
}
