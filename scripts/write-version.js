import fs from 'fs'
import path from 'path'
import {fileURLToPath} from 'url'

// Read package.json via the filesystem instead of a JSON import assertion so
// the script works across Node versions (the `assert {type: 'json'}` syntax
// was removed in newer Node releases in favor of `with`).
const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(scriptDir, '..')
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'))

const {version} = pkg

function handleError(error) {
	if (error) {
		console.error(error)
		process.exit(1)
	}
}

fs.open(path.join(rootDir, 'src', 'Version.ts'), 'w', (error, fd) => {
	handleError(error)
	fs.write(fd, [`const VERSION = '${version}'`, 'export default VERSION', ''].join('\n'), error => {
		handleError(error)
	})
})
