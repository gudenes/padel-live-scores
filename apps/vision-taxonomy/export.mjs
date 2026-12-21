// Run with Node 24+ from this checkout, targeting the private gateway build directory.
import {writeFileSync,copyFileSync} from 'node:fs'
import {join} from 'node:path'
import {captureOptions} from '../ops/src/lib/vision-taxonomy.ts'
const dir=process.argv[2]
if(!dir)throw Error('Provide the Vision gateway directory')
const options=captureOptions()
if(new Set(options.map(o=>o.id)).size!==options.length)throw Error('Duplicate contact IDs')
writeFileSync(join(dir,'vision_contacts.json'),JSON.stringify(options,null,2))
copyFileSync(new URL('vision_contacts.py',import.meta.url),join(dir,'vision_contacts.py'))
