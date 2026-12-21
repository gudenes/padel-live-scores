import {describe, expect, it} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import Methodology from '@/app/(scouting)/scouting/methodology/page'
import {shots} from '@/lib/scouting/shots'

describe('Scouting methodology', () => {
  it('keeps Impact as the default topic', async () => {
    const html = renderToStaticMarkup(await Methodology({searchParams: Promise.resolve({})}))
    expect(html).toContain('aria-pressed="true">Impact &amp; score')
    expect(html).toContain('aria-pressed="false">LabVision Ultra')
  })
  it('opens Ultra on the page and in the visual guide with the full shot menu', async () => {
    const html = renderToStaticMarkup(await Methodology({searchParams: Promise.resolve({guide:'ultra'})}))
    expect(html.match(/aria-pressed="true">LabVision Ultra/g)).toHaveLength(2)
    expect(html).toContain('18 shot classifications')
    for (const label of Object.values(shots)) expect(html).toContain(label)
    expect(html).toContain('Forced error (FE)')
    expect(html).toContain('Unforced error (UE)')
    expect(html).toContain('Smash attempts')
  })
})
