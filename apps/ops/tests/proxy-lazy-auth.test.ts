import {describe,it,expect,vi} from 'vitest'
import {NextRequest, type NextFetchEvent} from 'next/server'

vi.mock('@/lib/auth',async()=>{
  const {default:NextAuth}=await import('next-auth')
  return NextAuth(async()=>({providers:[],secret:'test-only-proxy-secret-with-enough-length',trustHost:true}))
})
import {proxy} from '../src/proxy'

describe('Next.js proxy with lazy Auth.js configuration',()=>{
  it('exports a callable handler and processes an anonymous request',async()=>{
    expect(typeof proxy).toBe('function')
    const response=await proxy(new NextRequest('https://admin.padellabs.tech/login'),{} as NextFetchEvent)
    expect(response?.status).toBe(200)
    expect(response?.headers.get('x-middleware-next')).toBe('1')
  })
})
