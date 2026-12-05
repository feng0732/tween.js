import fs from 'fs'

// Read package.json without an import assertion: the `assert {type: 'json'}`
// syntax was removed in newer Node releases in favor of import attributes,
// while reading the file works across the supported Node versions.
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
