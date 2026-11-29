import { copyFile } from 'node:fs/promises'

await copyFile(new URL('../public/icon.svg', import.meta.url), new URL('../public/favicon.svg', import.meta.url))