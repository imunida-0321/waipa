// 描画ループのテスト。本物の @react-three/fiber に偽のレンダラーをつなぎ、実際の描画回数と
// 描画した瞬間のサイコロの姿勢を調べる（シーンの中身は dice-canvas.test.tsx で確認する）
import type { ReactNode } from 'react'
import { act, cleanup, render } from '@testing-library/react-native'
import { AppState, type AppStateStatus } from 'react-native'
import { Mesh, Quaternion, Vector3, type Object3D, type Scene, type WebGLRenderer } from 'three'
import { DiceCanvas, type DiceCanvasProps } from '../dice-canvas'
import { DIE_HALF, FACE_NORMALS, type DieFace } from '../math'

type Frame = {
	hasEnvironment: boolean
	pixelRatio: number
	positions: Vector3[]
	ups: Vector3[]
}

const mockFrames: Frame[] = []

// 端末の画面密度と、レンダラーに設定された倍率
const mockDisplay = { density: 1, pixelRatio: 1 }

// 本体のサイコロ（影を落とすメッシュ）だけを集める。映り込みは影を落とさない
function mainDice(scene: Object3D): Object3D[] {
	const dice: Object3D[] = []
	scene.traverse((object) => {
		if (object instanceof Mesh && object.castShadow) dice.push(object)
	})
	return dice
}

// 偽のレンダラー。描画のたびに、その時点のサイコロの姿勢を記録する
const mockRenderer = {
	render: (scene: Scene) => {
		scene.updateMatrixWorld(true)
		const dice = mainDice(scene)
		mockFrames.push({
			hasEnvironment: scene.environment !== null,
			pixelRatio: mockDisplay.pixelRatio,
			positions: dice.map((die) => die.getWorldPosition(new Vector3())),
			// 真上（+Y）を、サイコロから見た向きに直したもの。上を向いている面の法線と一致する
			ups: dice.map((die) =>
				new Vector3(0, 1, 0).applyQuaternion(
					die.getWorldQuaternion(new Quaternion()).invert(),
				),
			),
		})
	},
	setSize: () => {},
	setPixelRatio: (value: number) => {
		mockDisplay.pixelRatio = value
	},
	getPixelRatio: () => mockDisplay.pixelRatio,
} as unknown as WebGLRenderer

const mockCanvasElement = () => ({ width: 300, height: 260 }) as unknown as HTMLCanvasElement

type MockCanvasProps = {
	children: ReactNode
	frameloop?: 'always' | 'demand' | 'never'
	onCreated?: (state: unknown) => void
}

jest.mock('../r3f', () => {
	const { useEffect, useLayoutEffect, useState } =
		jest.requireActual<typeof import('react')>('react')
	const fiber = jest.requireActual<typeof import('@react-three/fiber')>('@react-three/fiber')
	// 本物の Canvas と同じく、<mesh> などの要素に three のクラスを結び付ける
	const three = jest.requireActual<typeof import('three')>('three')
	fiber.extend(three as unknown as Parameters<typeof fiber.extend>[0])
	function MockCanvas({ children, frameloop, onCreated }: MockCanvasProps) {
		const [root] = useState(() => fiber.createRoot(mockCanvasElement()))
		useLayoutEffect(() => {
			void root
				.configure({
					gl: mockRenderer,
					size: { width: 300, height: 260, top: 0, left: 0 },
					dpr: mockDisplay.density,
					frameloop,
					onCreated,
				})
				.then(() => root.render(children))
		})
		useEffect(() => () => root.unmount(), [root])
		return null
	}
	return { Canvas: MockCanvas, useFrame: fiber.useFrame, useThree: fiber.useThree }
})

// GPU を使う PMREM だけを置き換える
jest.mock('three', () => {
	const three = jest.requireActual<typeof import('three')>('three')
	return {
		...three,
		PMREMGenerator: jest.fn(() => ({
			fromScene: () => ({ texture: new three.Texture() }),
			dispose: () => {},
		})),
	}
})

jest.mock('three/examples/jsm/geometries/RoundedBoxGeometry.js', () => ({
	RoundedBoxGeometry: jest.requireActual<typeof import('three')>('three').BoxGeometry,
}))

jest.mock('three/examples/jsm/environments/RoomEnvironment.js', () => ({
	RoomEnvironment: jest.fn(() => ({ dispose: () => {} })),
}))

const DURATION_MS = 1200

const baseProps: DiceCanvasProps = {
	dice: [2, 5, 3],
	rolling: false,
	rollId: 1,
	durationMs: DURATION_MS,
	backgroundColor: '#1B1030',
	testID: 'dice',
}

// アプリの表と裏の切り替わりを、好きなときに起こせるようにする
const appStateListeners = new Set<(state: AppStateStatus) => void>()

async function changeAppState(state: AppStateStatus) {
	await act(async () => {
		appStateListeners.forEach((listener) => listener(state))
	})
}

async function advance(ms: number) {
	await act(async () => {
		await jest.advanceTimersByTimeAsync(ms)
	})
}

function lastFrame(): Frame {
	return mockFrames[mockFrames.length - 1]
}

// 指定した出目が真上を向いて、床に置かれている
function expectSettled(frame: Frame, dice: readonly number[]) {
	expect(frame.positions).toHaveLength(dice.length)
	dice.forEach((value, i) => {
		expect(frame.positions[i].y).toBeCloseTo(DIE_HALF, 5)
		const face = new Vector3(...FACE_NORMALS[value as DieFace])
		expect(frame.ups[i].distanceTo(face)).toBeLessThan(1e-5)
	})
}

beforeEach(() => {
	jest.useFakeTimers()
	mockFrames.length = 0
	mockDisplay.density = 1
	mockDisplay.pixelRatio = 1
	appStateListeners.clear()
	jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
		appStateListeners.add(listener)
		return { remove: () => appStateListeners.delete(listener) }
	})
})

// 描画ループはライブラリ全体で1つ。画面を外してループを終わらせてから、次のテストへ進む
afterEach(async () => {
	await cleanup()
	await advance(100)
	jest.useRealTimers()
	jest.restoreAllMocks()
})

describe('DiceCanvas の描画ループ', () => {
	it('最初に、環境光を設定したシーンで、置かれたサイコロを描画する', async () => {
		await render(<DiceCanvas {...baseProps} />)
		await advance(500)

		expect(mockFrames.length).toBeGreaterThan(0)
		expect(lastFrame().hasEnvironment).toBe(true)
		expectSettled(lastFrame(), baseProps.dice)
	})

	it('止まっている間は描画しない', async () => {
		await render(<DiceCanvas {...baseProps} />)
		await advance(500)
		const settled = mockFrames.length
		expect(settled).toBeGreaterThan(0)

		await advance(5000)
		expect(mockFrames.length).toBe(settled)
	})

	it('投げると転がり続け、着地したら描画を止める', async () => {
		const { rerender } = await render(<DiceCanvas {...baseProps} />)
		await advance(500)
		const before = mockFrames.length

		await rerender(<DiceCanvas {...baseProps} dice={[6, 1, 4]} rolling rollId={2} />)
		await advance(DURATION_MS / 2)
		const halfway = mockFrames.length
		expect(halfway - before).toBeGreaterThan(20)
		await advance(DURATION_MS / 4)
		expect(mockFrames.length - halfway).toBeGreaterThan(10)
		const heights = mockFrames.slice(before).map((f) => f.positions[0].y.toFixed(4))
		expect(new Set(heights).size).toBeGreaterThan(20)

		// 呼び出し側のタイマーで rolling が false になる前でも、着地すれば止まる
		await advance(DURATION_MS / 2)
		const landed = mockFrames.length
		expectSettled(lastFrame(), [6, 1, 4])
		await advance(5000)
		expect(mockFrames.length).toBe(landed)

		await rerender(<DiceCanvas {...baseProps} dice={[6, 1, 4]} rolling={false} rollId={2} />)
		await advance(500)
		const settled = mockFrames.length
		expectSettled(lastFrame(), [6, 1, 4])
		await advance(5000)
		expect(mockFrames.length).toBe(settled)
	})

	it('止まったあとにもう一度投げると、投げ始めの位置からまた転がる', async () => {
		const { rerender } = await render(<DiceCanvas {...baseProps} rolling rollId={2} />)
		await advance(DURATION_MS + 500)
		await rerender(<DiceCanvas {...baseProps} rollId={2} />)
		await advance(5000)
		const before = mockFrames.length

		await rerender(<DiceCanvas {...baseProps} dice={[1, 1, 1]} rolling rollId={3} />)
		await advance(100)
		expect(mockFrames.length).toBeGreaterThan(before)
		// 止まっていた時間のぶんだけ進んだ姿勢から始まらない（投げ始めは高さ2.3以上）
		expect(mockFrames[before].positions[0].y).toBeGreaterThan(2)
		await advance(DURATION_MS + 500)
		expectSettled(lastFrame(), [1, 1, 1])
	})

	// 裏にいる間に、端末が描いた絵を手放すことがある
	it('アプリに戻ってきたら、止まっているサイコロを描き直して、また止まる', async () => {
		await render(<DiceCanvas {...baseProps} />)
		await advance(500)
		const settled = mockFrames.length
		expect(settled).toBeGreaterThan(0)

		await changeAppState('background')
		await advance(5000)
		expect(mockFrames.length).toBe(settled)

		await changeAppState('active')
		await advance(500)
		const redrawn = mockFrames.length
		expect(redrawn).toBeGreaterThan(settled)
		expectSettled(lastFrame(), baseProps.dice)

		await advance(5000)
		expect(mockFrames.length).toBe(redrawn)
	})

	it('画面を離れたら、アプリの切り替わりを見張るのをやめる', async () => {
		const { unmount } = await render(<DiceCanvas {...baseProps} />)
		await advance(500)
		expect(appStateListeners.size).toBe(1)

		await unmount()
		expect(appStateListeners.size).toBe(0)
	})

	// expo-gl の描画先は、端末の画面密度で大きさが決まる。倍率を下げると描く範囲だけが縮み、左下に寄る
	it.each([2, 2.625, 3])('画面密度が%s倍の端末で、描画先いっぱいに描く', async (density) => {
		mockDisplay.density = density
		await render(<DiceCanvas {...baseProps} />)
		await advance(500)

		expect(mockFrames.length).toBeGreaterThan(0)
		expect(lastFrame().pixelRatio).toBe(density)
	})
})
