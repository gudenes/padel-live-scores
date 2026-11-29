import {expect,it,vi} from 'vitest'
vi.mock('@aws-sdk/s3-request-presigner',()=>({getSignedUrl:vi.fn(async()=> 'https://storage.example/signed')}))
import {playbackVideo} from '../match-video-storage'
it('gives browsers same-origin playback and workers a direct signed URL',async()=>{
 for(const key of ['R2_ACCOUNT_ID','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','R2_VIDEO_BUCKET'])vi.stubEnv(key,'test')
 const row={id:'upload',match_id:'match',match_kind:'manual',object_key:'private',byte_size:'123'}
 expect((await playbackVideo(row)).directUrl).toBe('https://storage.example/signed')
 expect((await playbackVideo(row)).url).toBe('/api/internal/match-video/match/playback?kind=manual&video=upload')
 expect((await playbackVideo(row,{direct:true})).url).toBe('https://storage.example/signed')
 vi.unstubAllEnvs()
})
