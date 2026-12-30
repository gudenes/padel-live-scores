import { createPublicKey } from 'node:crypto'

// Public verification key only. Signing remains on the offline office operator.
export const officeKey = createPublicKey({ format: 'der', type:'spki', key: Buffer.from('MCowBQYDK2VwAyEAoBo+jWucMUudXITEO4Y23HL5s0pttNBUg1EVfxOHhwg=','base64') })
