import { act, fireEvent, render, waitFor } from '@testing-library/react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { StyleSheet, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import { AmountEntry } from '../amount-entry'

jest.mock('@react-native-async-storage/async-storage', () =>
	// eslint-disable-next-line @typescript-eslint/no-require-imports
	require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
)
jest.mock('expo-haptics', () => ({
	impactAsync: jest.fn(),
	ImpactFeedbackStyle: { Light: 'light', Heavy: 'heavy' },
	NotificationFeedbackType: { Success: 'success' },
	notificationAsync: jest.fn(),
}))

beforeEach(async () => {
	await AsyncStorage.clear()
})

describe('金額入力画面', () => {
	it('数字ボタンを押すと金額が増える', async () => {
		const { getByText } = await render(<AmountEntry onConfirm={jest.fn()} />)
		await act(async () => {
			fireEvent.press(getByText('1'))
		})
		await act(async () => {
			fireEvent.press(getByText('2'))
		})
		await act(async () => {
			fireEvent.press(getByText('4'))
		})
		await waitFor(() => {
			expect(getByText('¥124')).toBeTruthy()
		})
	})

	it('確定を押して金額が0の場合は onConfirm が呼ばれない', async () => {
		const onConfirm = jest.fn()
		const { getByText } = await render(<AmountEntry onConfirm={onConfirm} />)
		await act(async () => {
			fireEvent.press(getByText('確定'))
		})
		expect(onConfirm).not.toHaveBeenCalled()
	})

	it('確定を押して金額が0より大きい場合は onConfirm(amount) が呼ばれる', async () => {
		const onConfirm = jest.fn()
		const { getByText } = await render(<AmountEntry onConfirm={onConfirm} />)
		await act(async () => {
			fireEvent.press(getByText('1'))
		})
		await act(async () => {
			fireEvent.press(getByText('2'))
		})
		await act(async () => {
			fireEvent.press(getByText('4'))
		})
		await act(async () => {
			fireEvent.press(getByText('確定'))
		})
		expect(onConfirm).toHaveBeenCalledWith(124)
	})

	it('⌫で末尾の桁が消える', async () => {
		const { getByText } = await render(<AmountEntry onConfirm={jest.fn()} />)
		await act(async () => {
			fireEvent.press(getByText('1'))
		})
		await act(async () => {
			fireEvent.press(getByText('2'))
		})
		await act(async () => {
			fireEvent.press(getByText('⌫'))
		})
		await waitFor(() => {
			expect(getByText('¥1')).toBeTruthy()
		})
	})

	it('上限桁数を超える入力は無視される', async () => {
		const onConfirm = jest.fn()
		const { getByText } = await render(<AmountEntry onConfirm={onConfirm} />)
		for (let i = 0; i < 9; i++) {
			await act(async () => {
				fireEvent.press(getByText('9'))
			})
		}
		await act(async () => {
			fireEvent.press(getByText('確定'))
		})
		expect(onConfirm).toHaveBeenCalledWith(9999999)
	})
})

// RNTL v14 の要素型と react-test-renderer の型が非互換のため、必要な形だけの構造的型で受ける
type StyledNode = { parent: StyledNode | null; props: { style?: StyleProp<ViewStyle> } }

function parentStyle(node: StyledNode): ViewStyle {
	return StyleSheet.flatten(node.parent?.props.style) ?? {}
}

// キーの高さが固定だと、画面の低い端末（iPhone SE など）で「確定」が画面の外に出て、先へ進めない
describe('画面の低い端末（issue #199）', () => {
	it.each(['1を入力', '4を入力', '7を入力', '0を入力', '削除'])(
		'「%s」の段は、入りきらないときに縮む。ただし44より低くはしない',
		async (label) => {
			const { getByLabelText } = await render(<AmountEntry onConfirm={jest.fn()} />)
			const row = parentStyle(getByLabelText(label))
			expect(row.flexShrink).toBe(1)
			expect(row.minHeight).toBeGreaterThanOrEqual(44)
		},
	)

	it('金額の表示欄も、入りきらないときに余白の分だけ縮む', async () => {
		const { getByText } = await render(<AmountEntry onConfirm={jest.fn()} />)
		const display = parentStyle(getByText('¥0'))
		expect(display.flexShrink).toBe(1)
		expect(display.minHeight).toBeGreaterThan(0)
	})

	// 縮めたときに上下の余白が残ると、文字の入る高さが無くなって数字が消える
	it.each(['1', '0', '⌫', '¥0'])('下限まで縮めても「%s」の文字が入る', async (text) => {
		const { getByText } = await render(<AmountEntry onConfirm={jest.fn()} />)
		const label = getByText(text)
		const box = parentStyle(label)
		const minHeight = box.minHeight ?? parentStyle(label.parent as StyledNode).minHeight
		const padding = Number(box.paddingVertical ?? box.padding ?? 0)
		const inner = Number(minHeight) - (padding + Number(box.borderWidth ?? 0)) * 2
		const { fontSize } = StyleSheet.flatten(label.props.style) as TextStyle
		expect(inner).toBeGreaterThanOrEqual(Number(fontSize) * 1.2)
	})

	it('キー全体が縮み、「確定」は縮まない', async () => {
		const { getByLabelText } = await render(<AmountEntry onConfirm={jest.fn()} />)
		const row: StyledNode | null = getByLabelText('1を入力').parent
		expect(row).not.toBeNull()
		expect(parentStyle(row as StyledNode).flexShrink).toBe(1)
		const confirm = StyleSheet.flatten(getByLabelText('金額確定').props.style) as ViewStyle
		expect(confirm.flexShrink ?? 0).toBe(0)
	})
})
