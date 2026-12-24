import { act, fireEvent, render } from '@testing-library/react-native'
import { ScrollView, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native'
import { spacing } from '@/theme/tokens'
import { ResultOverlay } from '../result-overlay'

jest.mock('@/lib/haptics', () => ({
	haptics: { tap: jest.fn(), heavy: jest.fn(), success: jest.fn() },
}))
jest.mock('expo-linear-gradient', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { LinearGradient: View }
})
const STATUS_BAR = 59
jest.mock('react-native-safe-area-context', () => ({
	useSafeAreaInsets: () => ({ top: 59, bottom: 34, left: 0, right: 0 }),
}))

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type Node = { type: unknown; parent: Node | null; props: { style?: StyleProp<ViewStyle> } }

type ScrollHost = { props: { onContentSizeChange?: (width: number, height: number) => void } }

function ancestors(node: Node): Node[] {
	const list: Node[] = []
	for (let current = node.parent; current; current = current.parent) list.push(current)
	return list
}

const isScrollable = (node: Node) => ancestors(node).some((n) => n.type === 'RCTScrollView')

async function renderOverlay() {
	const onRetry = jest.fn()
	const onHome = jest.fn()
	const view = await render(
		<ResultOverlay visible onRetry={onRetry} onHome={onHome}>
			<Text>結果の中身</Text>
		</ResultOverlay>,
	)
	return { ...view, onRetry, onHome }
}

it('中身を表示し、「もう一回」「ホームへ」が動く', async () => {
	const { getByText, onRetry, onHome } = await renderOverlay()
	expect(getByText('結果の中身')).toBeTruthy()
	await act(async () => {
		fireEvent.press(getByText('もう一回'))
	})
	await act(async () => {
		fireEvent.press(getByText('ホームへ'))
	})
	expect(onRetry).toHaveBeenCalledTimes(1)
	expect(onHome).toHaveBeenCalledTimes(1)
})

describe('人数が多くて中身が画面に入りきらないとき（issue #200）', () => {
	it('中身はスクロールでき、ボタンはスクロールの外で常に見える', async () => {
		const { getByText } = await renderOverlay()
		expect(isScrollable(getByText('結果の中身'))).toBe(true)
		expect(isScrollable(getByText('もう一回'))).toBe(false)
		expect(isScrollable(getByText('ホームへ'))).toBe(false)
	})

	it('中身が時計の部分に重ならない', async () => {
		const { getByText } = await renderOverlay()
		const tops = ancestors(getByText('結果の中身')).map(
			(n) => StyleSheet.flatten(n.props.style)?.paddingTop,
		)
		expect(tops).toContainEqual(STATUS_BAR + spacing.md)
	})

	// 行がちょうど切れ目で終わると、下に続きがあることに気づけない
	it('開いたときにスクロールバーを見せて、続きがあるとわかるようにする', async () => {
		const flash = jest.spyOn(ScrollView.prototype, 'flashScrollIndicators')
		const { getByText } = await renderOverlay()
		const scroll = ancestors(getByText('結果の中身')).find((n) => n.type === 'RCTScrollView')
		expect(scroll).toBeDefined()
		flash.mockClear()
		await act(async () => {
			;(scroll as ScrollHost).props.onContentSizeChange?.(327, 900)
		})
		expect(flash).toHaveBeenCalledTimes(1)
	})
})
