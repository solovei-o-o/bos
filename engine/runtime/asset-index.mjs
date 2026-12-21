import {createHash} from 'node:crypto'

// The builder and HTTP server must accept the same names and hash the exact
// representation being served. The compressed version has its own digest.
export const assetName=path=>typeof path==='string'&&/^[\w./@-]+$/.test(path)&&!path.startsWith('/')&&!path.includes('..')
export const assetDigest=bytes=>createHash('sha384').update(bytes).digest('base64')
