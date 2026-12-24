// '@expo/vector-icons' からまとめて import すると、使っていないアイコンセットのフォント
// （18 ファイル・約 2.7MB）までアプリに入る。アイコンは
// '@expo/vector-icons/MaterialCommunityIcons' のようにセットごとに import する（issue #187）
/// <reference types="node" />
import * as fs from 'node:fs'
import * as path from 'node:path'

const SRC_DIR = path.resolve(__dirname, '../../..')

it('アイコンは @expo/vector-icons からまとめて import しない', () => {
	const offenders = fs
		.readdirSync(SRC_DIR, { recursive: true, encoding: 'utf8' })
		.filter((file) => /\.tsx?$/.test(file) && !file.includes('__tests__'))
		.filter((file) =>
			/from\s+['"]@expo\/vector-icons['"]/.test(
				fs.readFileSync(path.join(SRC_DIR, file), 'utf8'),
			),
		)
	expect(offenders).toEqual([])
})
