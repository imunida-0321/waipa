import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { RevealOverlay } from '../reveal-overlay'

jest.mock('@/lib/sound', () => ({ playSound: jest.fn(), registerSound: jest.fn() }))
jest.mock('@/lib/haptics', () => ({
	haptics: { tap: jest.fn(), heavy: jest.fn(), success: jest.fn() },
}))
jest.mock('expo-linear-gradient', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { LinearGradient: View }
})
jest.mock('lottie-react-native', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { __esModule: true, default: View }
})
jest.mock('react-native-reanimated', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View, Text } = require('react-native')
	return {
		__esModule: true,
		default: { View, Text },
		useSharedValue: jest.fn((initial: number) => ({ value: initial })),
		useAnimatedStyle: jest.fn(() => ({})),
		withTiming: jest.fn((toValue: number) => toValue),
		withSpring: jest.fn((toValue: number) => toValue),
		withRepeat: jest.fn((toValue: number) => toValue),
		withSequence: jest.fn((toValue: number) => toValue),
		getUseOfValueInStyleWarning: jest.fn(() => ''),
	}
})
jest.mock('../dice-roll-3d', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { DiceRoll3D: View, ROLL_ANIM_MS: 1200 }
})

const base = {
	declaration: 66,
	actual: { d1: 3, d2: 5, value: 53 },
	lifeLoserName: 'あか',
	onDone: jest.fn(),
}

beforeEach(() => {
	jest.useFakeTimers()
	jest.clearAllMocks()
})
afterEach(() => {
	jest.useRealTimers()
})

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type AncestorNode = {
	parent: AncestorNode | null
	props: { testID?: unknown; style?: StyleProp<ViewStyle> }
}

function hasAncestorTestId(node: AncestorNode, testID: string): boolean {
	let current = node.parent
	while (current) {
		if (current.props.testID === testID) return true
		current = current.parent
	}
	return false
}

function hasStretchedAncestor(node: AncestorNode): boolean {
	let current = node.parent
	while (current) {
		if (StyleSheet.flatten(current.props.style)?.alignSelf === 'stretch') return true
		current = current.parent
	}
	return false
}

it('ドラムロール後に嘘判定とライフ-1 を発表し、つぎへで onDone', async () => {
	const { getByText, queryByText } = await render(
		<RevealOverlay {...base} wasBluff gameOver={false} />,
	)
	expect(queryByText(/ウソ/)).toBeNull() // ドラムロール中
	await act(async () => {
		jest.advanceTimersByTime(2000) // useDrumroll の既定 durationMs
	})
	expect(getByText(/ウソだった/)).toBeTruthy()
	expect(getByText(/あかさん ライフ-1/)).toBeTruthy()
	await act(async () => {
		fireEvent.press(getByText('つぎへ'))
	})
	expect(base.onDone).toHaveBeenCalled()
})

describe('ガラス面', () => {
	it('ペナルティ表示はガラス面で描画される', async () => {
		const { getByText } = await render(<RevealOverlay {...base} wasBluff gameOver={false} />)

		await act(async () => {
			jest.advanceTimersByTime(2000)
		})

		expect(hasAncestorTestId(getByText(/あかさん ライフ-1/), 'glass-surface-blur')).toBe(true)
	})
})

it('本当のときはダウト失敗の発表・gameOver では「結果へ」', async () => {
	const { getByText } = await render(<RevealOverlay {...base} wasBluff={false} gameOver />)
	await act(async () => {
		jest.advanceTimersByTime(2000)
	})
	expect(getByText(/ホントだった/)).toBeTruthy()
	await act(async () => {
		fireEvent.press(getByText('結果へ'))
	})
	expect(base.onDone).toHaveBeenCalled()
})

// 中身の幅に縮むと、サイコロの枠が下の文字の長さで決まり、文字の短い「ウソだった！」だけ狭くなる
it('ウソでもホントでも、発表の中身を親の幅いっぱいに広げる（issue #194）', async () => {
	const bluff = await render(<RevealOverlay {...base} wasBluff gameOver={false} />)
	await act(async () => {
		jest.advanceTimersByTime(2000)
	})
	expect(hasStretchedAncestor(bluff.getByText(/ウソだった/))).toBe(true)
	await bluff.unmount()

	const truth = await render(<RevealOverlay {...base} wasBluff={false} gameOver={false} />)
	await act(async () => {
		jest.advanceTimersByTime(2000)
	})
	expect(hasStretchedAncestor(truth.getByText(/ホントだった/))).toBe(true)
})

// 1行に入らない長さなので、改行の位置を決めておかないと「ダウト失／敗…」のように単語の途中で切れる
it('ダウト失敗の発表は、文の切れ目で改行する（issue #197）', async () => {
	const { getByText } = await render(
		<RevealOverlay {...base} wasBluff={false} gameOver={false} />,
	)
	await act(async () => {
		jest.advanceTimersByTime(2000)
	})
	// 既定の照合は改行と空白を同じに扱うので、文字をそのまま比べる
	const verbatim = { normalizer: (text: string) => text }
	expect(getByText('ホントだった！\nダウト失敗…', verbatim)).toBeTruthy()
})
