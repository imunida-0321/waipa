import { useRef, type PropsWithChildren } from 'react'
import { Modal, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { GradientButton } from '@/components/ui/gradient-button'
import { SecondaryButton } from '@/components/ui/secondary-button'
import { spacing } from '@/theme/tokens'

type Props = PropsWithChildren<{
	visible: boolean
	onRetry: () => void
	onHome: () => void
}>

// リザルトの共通枠。中身（敗者発表の演出）は各ゲームが自由に構成する。
// 人数が多くて入りきらないときは中身だけがスクロールし、ボタンは常に見える（issue #200）
export function ResultOverlay({ visible, onRetry, onHome, children }: Props) {
	const insets = useSafeAreaInsets()
	const scrollRef = useRef<ScrollViewInstance>(null)
	return (
		<Modal visible={visible} transparent animationType="fade">
			<View style={[styles.backdrop, { paddingTop: insets.top + spacing.md }]}>
				<ScrollView
					ref={scrollRef}
					style={styles.scroll}
					contentContainerStyle={styles.content}
					indicatorStyle="white"
					// 行がちょうど切れ目で終わっても、下に続きがあるとわかるようにする
					onContentSizeChange={() => scrollRef.current?.flashScrollIndicators()}
				>
					{children}
				</ScrollView>
				<View style={styles.actions}>
					<GradientButton title="もう一回" onPress={onRetry} />
					<SecondaryButton title="ホームへ" onPress={onHome} />
				</View>
			</View>
		</Modal>
	)
}

const styles = StyleSheet.create({
	backdrop: {
		flex: 1,
		backgroundColor: 'rgba(10,8,24,0.92)',
		padding: spacing.lg,
	},
	// すき間を広げると、行がちょうど隠れて続きに気づけない人数がある
	scroll: { flex: 1, marginBottom: spacing.sm },
	// 中身が短いときは、これまでどおり縦の中央に置く
	content: { flexGrow: 1, justifyContent: 'center' },
	actions: { gap: spacing.md, paddingBottom: spacing.xl, alignItems: 'stretch' },
})
