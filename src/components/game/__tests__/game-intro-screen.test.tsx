import { act, fireEvent, render } from '@testing-library/react-native'
import { getGame } from '@/games/registry'
import { GameIntroScreen } from '../game-intro-screen'

jest.mock('@/lib/haptics', () => ({
	haptics: { tap: jest.fn(), heavy: jest.fn(), success: jest.fn() },
}))
jest.mock('expo-linear-gradient', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { LinearGradient: View }
})
jest.mock('react-native-safe-area-context', () => ({
	useSafeAreaInsets: () => ({ top: 20, bottom: 0, left: 0, right: 0 }),
}))

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type Node = { type: unknown; parent: Node | null }

function isScrollable(node: Node): boolean {
	for (let current = node.parent; current; current = current.parent) {
		if (current.type === 'RCTScrollView') return true
	}
	return false
}

async function renderIntro() {
	const meta = getGame('who-will-pay')
	if (!meta) throw new Error('who-will-pay が登録されていない')
	const handlers = { onStart: jest.fn(), onShowHowTo: jest.fn(), onClose: jest.fn() }
	const view = await render(<GameIntroScreen meta={meta} {...handlers} />)
	return { ...view, ...handlers }
}

it('「ゲームスタート」「詳しい遊び方を見る」「とじる」が動く', async () => {
	const { getByText, getByLabelText, onStart, onShowHowTo, onClose } = await renderIntro()
	await act(async () => {
		fireEvent.press(getByText('ゲームスタート'))
	})
	await act(async () => {
		fireEvent.press(getByText('詳しい遊び方を見る'))
	})
	await act(async () => {
		fireEvent.press(getByLabelText('とじる'))
	})
	expect(onStart).toHaveBeenCalledTimes(1)
	expect(onShowHowTo).toHaveBeenCalledTimes(1)
	expect(onClose).toHaveBeenCalledTimes(1)
})

// 説明が入りきらないと、「×」が上にはみ出して「詳しい遊び方を見る」に重なっていた
it('説明はスクロールでき、「×」はスクロールの外に置く（issue #201）', async () => {
	const { getByText, getByLabelText } = await renderIntro()
	expect(isScrollable(getByText('ゲームスタート'))).toBe(true)
	expect(isScrollable(getByText('詳しい遊び方を見る'))).toBe(true)
	expect(isScrollable(getByLabelText('とじる'))).toBe(false)
})
