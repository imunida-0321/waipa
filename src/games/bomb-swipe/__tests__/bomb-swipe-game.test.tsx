import { act, fireEvent, render } from '@testing-library/react-native'
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native'
import { haptics } from '@/lib/haptics'
import { playSound } from '@/lib/sound'
import { BombSwipeGame } from '../bomb-swipe-game'

jest.mock('@/lib/sound', () => ({ playSound: jest.fn(), registerSound: jest.fn() }))
jest.mock('@/lib/haptics', () => ({
	haptics: { tap: jest.fn(), heavy: jest.fn(), success: jest.fn() },
}))
jest.mock('expo-router', () => ({
	router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}))
jest.mock('expo-linear-gradient', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { LinearGradient: View }
})
jest.mock('@/lib/players-store', () => ({
	usePlayers: () => ({ count: 2, names: ['あか', 'あお'], history: [] }),
	getDisplayNames: () => ['あか', 'あお'],
}))
jest.mock('react-native-reanimated', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View, Text } = require('react-native')
	return {
		__esModule: true,
		default: { View, Text },
		useSharedValue: jest.fn((initial: number) => ({ value: initial })),
		useAnimatedStyle: jest.fn(() => ({})),
		withTiming: jest.fn((toValue: number) => toValue),
		withRepeat: jest.fn((v: number) => v),
		withSequence: jest.fn((v: number) => v),
		withSpring: jest.fn((v: number) => v),
		// round-result.tsx が playerColor(...).value をスタイル内で直接参照するため、
		// reanimated babel プラグインが挿入するチェック関数もモックしておく（round-result.test.tsx と同様）
		getUseOfValueInStyleWarning: jest.fn(() => ''),
	}
})
// ゲージは単体テスト済みのためモックし、離した位置を直接注入する
// jest.mock のファクトリはトップスコープの変数を参照できないため、react-native を内部で require する
jest.mock('../gauge', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { Pressable, Text } = require('react-native')
	return {
		SwipeGauge: ({
			onScoreChange,
			onRelease,
		}: {
			onScoreChange: (score: number) => void
			onRelease: (score: number) => void
		}) => (
			<>
				{/* onScoreChange を直接注入するための任意スコアボタン群（バケット跨ぎ検証用） */}
				<Pressable testID="mock-score-15" onPress={() => onScoreChange(15)}>
					<Text>score15</Text>
				</Pressable>
				<Pressable testID="mock-score-18" onPress={() => onScoreChange(18)}>
					<Text>score18</Text>
				</Pressable>
				<Pressable testID="mock-score-25" onPress={() => onScoreChange(25)}>
					<Text>score25</Text>
				</Pressable>
				<Pressable testID="mock-release-50" onPress={() => onRelease(50)}>
					<Text>release50</Text>
				</Pressable>
				<Pressable testID="mock-release-60" onPress={() => onRelease(60)}>
					<Text>release60</Text>
				</Pressable>
			</>
		),
	}
})

// Math.random=0 → 全員の地雷が 60 に固定（score 60 で必ず爆発、59 以下でセーフ）
beforeEach(() => {
	jest.clearAllMocks()
	jest.spyOn(Math, 'random').mockReturnValue(0)
	jest.useFakeTimers()
})
afterEach(() => {
	jest.useRealTimers()
	jest.restoreAllMocks()
})

async function press(target: Parameters<typeof fireEvent.press>[0]) {
	await act(async () => {
		fireEvent.press(target)
	})
}

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type AncestorNode = { parent: AncestorNode | null; props: { testID?: unknown } }

function hasAncestorTestId(node: AncestorNode, testID: string): boolean {
	let current = node.parent
	while (current) {
		if (current.props.testID === testID) return true
		current = current.parent
	}
	return false
}

type TrialStoreModule = {
	useTrialRoundConsumer: (gameId: string, isRoundEnd: boolean) => void
}

function spyTrialRoundConsumer() {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const module = require('@/lib/trial-store') as TrialStoreModule
	return jest.spyOn(module, 'useTrialRoundConsumer').mockImplementation(() => {})
}

it('初期表示: 先頭プレイヤーの手番表示と開始ボタン', async () => {
	const { getByText } = await render(<BombSwipeGame />)
	expect(getByText(/あかさんの番/)).toBeTruthy()
	expect(getByText(/スワイプ開始/)).toBeTruthy()
})

it('開始→地雷未満で離すとセーフ表示、次へで手番交代', async () => {
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-50'))
	expect(getByText(/50/)).toBeTruthy()
	expect(getByText(/セーフ/)).toBeTruthy()
	await press(getByText(/次へ/))
	expect(getByText(/あおさんの番/)).toBeTruthy()
})

it('地雷ちょうどで離すと爆発表示になり explosion が鳴る', async () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { playSound } = require('@/lib/sound')
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-60'))
	expect(getByText(/爆発/)).toBeTruthy()
	expect(playSound).toHaveBeenCalledWith('explosion')
})

it('同一10点バケット内の連続 onScoreChange では心音が1回だけ、バケットを跨ぐと再度鳴る', async () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { playSound } = require('@/lib/sound')
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { haptics } = require('@/lib/haptics')
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/)) // このボタン押下自体でも haptics.tap が1回呼ばれる

	const heartbeatCalls = () =>
		(playSound as jest.Mock).mock.calls.filter(([sound]) => sound === 'heartbeat').length
	const tapCallsBeforeScoring = (haptics.tap as jest.Mock).mock.calls.length

	// score 15 → 18 はどちらもバケット1（floor(score/10)）: 心音は最初の1回だけ
	await press(getByTestId('mock-score-15'))
	await press(getByTestId('mock-score-18'))
	expect(heartbeatCalls()).toBe(1)
	expect((haptics.tap as jest.Mock).mock.calls.length - tapCallsBeforeScoring).toBe(1)

	// score 25 はバケット2に跨ぐため再度鳴る
	await press(getByTestId('mock-score-25'))
	expect(heartbeatCalls()).toBe(2)
	expect((haptics.tap as jest.Mock).mock.calls.length - tapCallsBeforeScoring).toBe(2)
})

it('全員終了でリザルトに敗者と答え合わせが表示される', async () => {
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-50')) // あか: 50 セーフ
	await press(getByText(/次へ/))
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-60')) // あお: 60 爆発
	await press(getByText(/次へ/))
	await act(async () => {
		jest.advanceTimersByTime(3000) // ドラムロール消化
	})
	expect(getByText(/あおさんの負け/)).toBeTruthy()
})

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type StyledNode = { parent: StyledNode | null; props: { style?: StyleProp<ViewStyle> } }

// 祖先の要素に指定されている alignSelf を集める
function ancestorAlignSelfs(node: StyledNode): unknown[] {
	const values: unknown[] = []
	for (let current = node.parent; current; current = current.parent) {
		const value = StyleSheet.flatten(current.props.style)?.alignSelf
		if (value !== undefined) values.push(value)
	}
	return values
}

it('リザルトは画面の幅いっぱいに広げる（名前の欄がつぶれない・issue #167）', async () => {
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-50'))
	await press(getByText(/次へ/))
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-60'))
	await press(getByText(/次へ/))
	await act(async () => {
		jest.advanceTimersByTime(3000) // ドラムロール消化
	})
	expect(ancestorAlignSelfs(getByText(/あおさんの負け/))).toContain('stretch')
})

it('決着画面到達でトライアルの1ラウンドを消費する', async () => {
	const consumerSpy = spyTrialRoundConsumer()
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-50'))
	await press(getByText(/次へ/))
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-60'))
	await press(getByText(/次へ/))
	await act(async () => {
		jest.advanceTimersByTime(3000)
	})

	expect(getByText(/あおさんの負け/)).toBeTruthy()
	expect(consumerSpy).toHaveBeenCalledWith('bomb-swipe', true)
})

describe('ガラス面', () => {
	it('手番行はガラス面で描画される', async () => {
		const { getByText } = await render(<BombSwipeGame />)

		expect(hasAncestorTestId(getByText(/あかさんの番/), 'glass-surface-pseudo')).toBe(true)
	})
})

describe('phase effect の実行回数', () => {
	it('爆発した手番ごとに音・強バイブは1回で、同じ phase の再レンダーでは増えない', async () => {
		const { getByText, getByTestId, rerender } = await render(<BombSwipeGame />)
		expect(playSound).not.toHaveBeenCalled()
		expect(haptics.heavy).not.toHaveBeenCalled()
		for (let turn = 1; turn <= 2; turn++) {
			await press(getByText(/スワイプ開始/))
			await rerender(<BombSwipeGame />)
			expect(jest.mocked(playSound).mock.calls).toHaveLength(turn - 1)
			await press(getByTestId('mock-release-60'))
			expect(playSound).toHaveBeenNthCalledWith(turn, 'explosion')
			expect(haptics.heavy).toHaveBeenCalledTimes(turn)
			await rerender(<BombSwipeGame />)
			await act(async () => jest.advanceTimersByTime(3000))
			expect(playSound).toHaveBeenCalledTimes(turn)
			expect(haptics.heavy).toHaveBeenCalledTimes(turn)
			if (turn === 1) await press(getByText(/次へ/))
		}
	})

	it('結果に入るたびに1回だけドラムロールを開始し、再レンダーでも2秒後の発表を延長しない', async () => {
		const { getByText, getByTestId, queryByText, rerender } = await render(<BombSwipeGame />)
		for (let round = 1; round <= 2; round++) {
			for (let turn = 0; turn < 2; turn++) {
				await press(getByText(/スワイプ開始/))
				await press(getByTestId('mock-release-50'))
				expect(playSound).toHaveBeenCalledTimes((round - 1) * 2)
				await press(getByText(/次へ/))
			}
			expect(playSound).toHaveBeenCalledTimes(round * 2 - 1)
			expect(playSound).toHaveBeenLastCalledWith('drumroll')
			await act(async () => jest.advanceTimersByTime(1000))
			await rerender(<BombSwipeGame />)
			await act(async () => jest.advanceTimersByTime(999))
			expect(queryByText(/の負け/)).toBeNull()
			expect(haptics.heavy).toHaveBeenCalledTimes(round - 1)
			await act(async () => jest.advanceTimersByTime(1))
			expect(getByText(/の負け/)).toBeTruthy()
			await rerender(<BombSwipeGame />)
			await act(async () => jest.advanceTimersByTime(4000))
			expect(playSound).toHaveBeenCalledTimes(round * 2)
			expect(playSound).toHaveBeenLastCalledWith('reveal')
			expect(haptics.heavy).toHaveBeenCalledTimes(round)
			if (round === 1) await press(getByText('もう一回'))
		}
	})
})

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type ScrollNode = { type: unknown; parent: ScrollNode | null }

function isScrollable(node: ScrollNode): boolean {
	for (let current = node.parent; current; current = current.parent) {
		if (current.type === 'RCTScrollView') return true
	}
	return false
}

it('リザルトは、人数が多くても最後のボタンまでスクロールできる（issue #200）', async () => {
	const { getByText, getByTestId } = await render(<BombSwipeGame />)
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-50'))
	await press(getByText(/次へ/))
	await press(getByText(/スワイプ開始/))
	await press(getByTestId('mock-release-60'))
	await press(getByText(/次へ/))
	await act(async () => {
		jest.advanceTimersByTime(3000) // ドラムロール消化
	})
	expect(isScrollable(getByText(/あおさんの負け/))).toBe(true)
	expect(isScrollable(getByText('ホームへ'))).toBe(true)
})
