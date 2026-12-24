import { fireEvent, render, within } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import type { GameMeta } from '@/games/registry'
import { radii, spacing } from '@/theme/tokens'
import { GameCard } from '../game-card'

jest.mock('expo-linear-gradient', () => {
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	const { View } = require('react-native')
	return { LinearGradient: View }
})

let mockPremiumUnlocked = false
jest.mock('@/lib/premium', () => ({
	isPremiumUnlocked: () => mockPremiumUnlocked,
	usePremium: () => mockPremiumUnlocked,
}))

const baseGame: GameMeta = {
	id: 'test-game',
	title: 'テストゲーム',
	tagline: 'テスト用のゲーム',
	emoji: '🎮',
	gradient: ['#111111', '#222222'],
	minPlayers: 2,
	maxPlayers: 8,
	howToPlay: ['遊び方1'],
	load: async () => () => null,
	Component: () => null,
}

it('thumbnail なし: 絵文字＋タイトル＋キャッチのグラデカードを表示し、人数バッジは出さない', async () => {
	const { getByText, queryByText, queryByTestId } = await render(
		<GameCard game={baseGame} onPress={jest.fn()} />,
	)
	expect(getByText('🎮')).toBeTruthy()
	expect(getByText('テストゲーム')).toBeTruthy()
	// 人数バッジは廃止（2026-07-20 レビュー）
	expect(queryByTestId('player-count-badge')).toBeNull()
	expect(queryByText('2〜8人')).toBeNull()
	// カード下キャッチは表示する（2026-07-20 レビューで復活）
	expect(getByText('テスト用のゲーム')).toBeTruthy()
	expect(queryByTestId('card-thumb-image')).toBeNull()
})

it('thumbnail あり: 画像＋カード下キャッチを表示し、タイトル文字と人数バッジは重ねない', async () => {
	const withThumb = { ...baseGame, cardThumbnail: 1 }
	const { getByText, queryByText, getByTestId, queryByTestId, getByLabelText } = await render(
		<GameCard game={withThumb} onPress={jest.fn()} />,
	)
	expect(getByTestId('card-thumb-image')).toBeTruthy()
	// 人数バッジは廃止（2026-07-20 レビュー）
	expect(queryByTestId('player-count-badge')).toBeNull()
	expect(queryByText('🎮')).toBeNull()
	expect(queryByText('テストゲーム')).toBeNull()
	// タイトルは読み上げ用ラベルとして残す
	expect(getByLabelText('テストゲーム')).toBeTruthy()
	// キャッチコピーは画像の下に出る
	expect(getByText('テスト用のゲーム')).toBeTruthy()
})

it('タップで onPress が呼ばれる（thumbnail あり）', async () => {
	const onPress = jest.fn()
	const withThumb = { ...baseGame, cardThumbnail: 1 }
	const { getByLabelText } = await render(<GameCard game={withThumb} onPress={onPress} />)
	fireEvent.press(getByLabelText('テストゲーム'))
	expect(onPress).toHaveBeenCalled()
})

it('キャッチは小さめフォント＋2行分の固定高さで段ずれを防ぐ', async () => {
	const { getByText } = await render(<GameCard game={baseGame} onPress={jest.fn()} />)
	const style = StyleSheet.flatten(getByText('テスト用のゲーム').props.style)
	expect(style.fontSize).toBe(12)
	expect(style.lineHeight).toBe(16)
	expect(style.minHeight).toBe(32)
})

it('サムネとキャッチをガラス面のカード面で包む', async () => {
	const { getByTestId, getByText } = await render(
		<GameCard game={baseGame} onPress={jest.fn()} />,
	)
	const surface = getByTestId('game-card-surface')
	const glassFace = within(surface).getByTestId('glass-surface-pseudo')
	const style = StyleSheet.flatten(glassFace.props.style)
	expect(style.borderRadius).toBe(radii.lg)
	expect(style.padding).toBe(spacing.sm)
	// キャッチはカード面の中に入る
	const tagline = getByText('テスト用のゲーム')
	expect(within(surface).getByText('テスト用のゲーム')).toBe(tagline)
})

describe('プレミアムロック表示', () => {
	beforeEach(() => {
		mockPremiumUnlocked = false
	})

	it('premium かつ未解放: 黒マスク＋王冠アイコンのバッジを重ねる（グラデフォールバック）', async () => {
		const { getByTestId, getByText, queryByText } = await render(
			<GameCard game={{ ...baseGame, premium: true }} onPress={jest.fn()} />,
		)
		expect(getByTestId('premium-lock-mask')).toBeTruthy()
		expect(getByTestId('icon-crown')).toBeTruthy()
		expect(getByText('プレミアム')).toBeTruthy()
		expect(queryByText('👑 プレミアム')).toBeNull()
	})

	it('ロックバッジはガラス面で描画される', async () => {
		const { getByTestId } = await render(
			<GameCard game={{ ...baseGame, premium: true }} onPress={jest.fn()} />,
		)
		// カード面もガラスのため、ロックマスク内にスコープして検証する
		const mask = getByTestId('premium-lock-mask')
		expect(within(mask).getByTestId('glass-surface-pseudo')).toBeTruthy()
	})

	it('premium かつ未解放: cardThumbnail ありでもマスクを重ねる', async () => {
		const { getByTestId } = await render(
			<GameCard
				game={{ ...baseGame, premium: true, cardThumbnail: 1 }}
				onPress={jest.fn()}
			/>,
		)
		expect(getByTestId('card-thumb-image')).toBeTruthy()
		expect(getByTestId('premium-lock-mask')).toBeTruthy()
	})

	it('premium でも解放済みなら通常表示', async () => {
		mockPremiumUnlocked = true
		const { queryByTestId } = await render(
			<GameCard game={{ ...baseGame, premium: true }} onPress={jest.fn()} />,
		)
		expect(queryByTestId('premium-lock-mask')).toBeNull()
	})

	it('無料ゲームにはマスクを出さない', async () => {
		const { queryByTestId } = await render(<GameCard game={baseGame} onPress={jest.fn()} />)
		expect(queryByTestId('premium-lock-mask')).toBeNull()
	})
})
