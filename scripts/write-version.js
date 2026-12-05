import fs from 'fs'

// Load package.json via read/parse instead of the `assert {type: 'json'}`
// import attribute, which was removed in newer Node.js releases.
const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

const {version} = pkg

function handleError(error) {
	if (error) {
		console.error(error)
		process.exit(1)
	}
}

fs.open('./src/Version.ts', 'w', (error, fd) => {
	handleError(error)
	fs.write(fd, [`const VERSION = '${version}'`, 'export default VERSION', ''].join('\n'), error => {
		handleError(error)
	})
})
