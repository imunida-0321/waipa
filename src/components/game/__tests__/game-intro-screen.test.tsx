import { act, fireEvent, render } from '@testing-library/react-native'
import { Dimensions, StyleSheet, type ImageStyle, type StyleProp } from 'react-native'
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

// 低い画面でサムネイルが大きいままだと、「詳しい遊び方を見る」が隠れて、あることに気づけない
describe('サムネイルの大きさ（issue #201）', () => {
	const original = { window: Dimensions.get('window'), screen: Dimensions.get('screen') }
	afterEach(async () => {
		await act(async () => Dimensions.set(original))
	})

	type Host = {
		type: unknown
		parent: Host | null
		children: (Host | string)[]
		props: { style?: StyleProp<ImageStyle> }
	}

	function ancestorChildren(node: Host): Host[] {
		const list: Host[] = []
		for (let current = node.parent; current; current = current.parent) {
			list.push(...current.children.filter((c): c is Host => typeof c !== 'string'))
		}
		return list
	}

	async function thumbSize(height: number) {
		await act(async () => {
			const size = { width: 375, height, scale: 2, fontScale: 1 }
			Dimensions.set({ window: size, screen: size })
		})
		const { getByText } = await renderIntro()
		// サムネイルは、「ゲームスタート」などが入った枠の先頭にある
		const thumb = ancestorChildren(getByText('ゲームスタート')).find((n) => n.type === 'Image')
		return StyleSheet.flatten(thumb?.props.style)?.width
	}

	it('ふつうの高さでは120、画面の低い端末では小さくする', async () => {
		expect(await thumbSize(874)).toBe(120)
		expect(await thumbSize(667)).toBe(76)
	})
})
