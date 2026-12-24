import { lazy, type ComponentType } from 'react'
import type { GameMeta } from './types'

// ゲーム本体を、必要になってから読み込む形で meta に渡す。
// meta.ts から本体を静的に import すると、ホームが registry を読んだ時点で
// three や Lottie の JSON を含む全ゲームのコードが実行される（issue #187）
export function lazyGame(load: () => Promise<ComponentType>): Pick<GameMeta, 'load' | 'Component'> {
	return {
		load,
		Component: lazy(async () => ({ default: await load() })),
	}
}
