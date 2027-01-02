import { describe, expect, it, vi } from 'vitest'
import { labCamera } from '../lab-camera'
import { savedLabCamera } from '../lab-tracking'
import { needsVideoScan } from '../reel-model'
import type { Point } from '../catalog'

const { query, readObject, destroy } = vi.hoisted(() => ({ query: vi.fn(), readObject: vi.fn(), destroy: vi.fn() }))
vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ pgPool: () => ({ query }) }))
vi.mock('@/lib/match-video-storage', () => ({ videoStorage: () => ({ client: { destroy } }) }))
vi.mock('../reel-storage', () => ({ readObject }))
vi.mock('@/lib/lab-vision-results', () => ({ validateViewerManifest: (m: unknown) => m }))

const players = ['a', 'b', 'c', 'd'].map((id, i) => ({ id, name: id, key: 'p' + i }))
const keys = players.map(p => p.key)
const inverse = [[100,0,400],[0,30,200],[0,0,1]]
const point = { id: 'r', start: 59, end: 61, items: [{ slot: 1, time: 60 }] } as Point
const ball = Array.from({ length: 60 }, (_, i) => ({ t: 59 + i / 30, court: [1 + i * .15, 3] as [number, number] }))
const manifest = { start: 0, end: 120, duration: 120, chunks: 2, includeBallTracking: true,
  sourceDimensions: [1920,1080], inverseHomography: inverse, players }
const prefix = 'analysis/abc/def/viewer/'
const job = { id: 'abc', viewer: { prefix, manifest } }
const key = { video: 'v', id: 'm', revision: 1 }
const track = (revision: number) => savedLabCamera({ ...key, revision }, point, 120, players)

describe('original LabVision camera', () => {
  it('uses the source clock and reconstructs pixel coordinates through the court calibration', () => {
    const path = labCamera(point, [{ ball, rows: [] }], 1920, inverse, keys)!
    expect(path.first).toBe(1770)
    expect(path.center).toHaveLength(60)
    expect(path.center[0]).toBeLessThan(700)
    expect(path.center[59]).toBeGreaterThan(1160)
    expect(path.gap).toBe(0)
  })
  it('keeps the hitter in view through an occlusion without snapping to a spurious detection', () => {
    const sparse = ball.filter((_, i) => i < 10 || i >= 50)
    const blank = labCamera(point, [{ ball: sparse, rows: [] }], 1920, inverse, keys)!
    const path = labCamera(point, [{ ball: sparse, rows: [
      { source_s: 60, overlay_visible: true, players: { p1: { court_m: [2, 5] } } },
    ] }], 1920, inverse, keys)!
    expect(path.center[30]).toBeLessThan(blank.center[30] - 100)
    expect(path.gap).toBeCloseTo(40 / 30)
    for (let i = 1; i < path.center.length; i++) expect(Math.abs(path.center[i] - path.center[i - 1])).toBeLessThan(35)
  })
  it('reads only the two matching minutes and rechecks the publication on export', async () => {
    query.mockResolvedValue({ rows: [job] })
    for (const i of [0,1]) readObject.mockResolvedValueOnce(Buffer.from(JSON.stringify({
      rows: [], ball: ball.slice(i * 30, i * 30 + 30),
    })))
    const path = await track(1)
    expect(path?.center).toHaveLength(60)
    expect(readObject.mock.calls.map(args => args[1])).toEqual([prefix + '000.json', prefix + '001.json'])
    expect(destroy).toHaveBeenCalledOnce()
    expect(await track(1)).toEqual(path)
    expect(readObject).toHaveBeenCalledTimes(2)
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('j.video_id=$1'), ['v','m'])
    query.mockResolvedValueOnce({ rows: [] })
    expect(await track(1)).toBeNull()
  })
  it('distinguishes confirmed empty minutes from storage or identity failures', async () => {
    query.mockResolvedValue({ rows: [job] })
    readObject.mockResolvedValue(Buffer.from('{"rows":[],"ball":[]}'))
    expect(await track(2)).toBeNull()
    readObject.mockRejectedValueOnce(Error('timeout'))
    await expect(track(3)).rejects.toThrow('verify')
    query.mockResolvedValueOnce({ rows: [{ ...job, id: 'another' }] })
    await expect(track(4)).rejects.toThrow('verify')
    await expect(savedLabCamera(key, point, 120, players.slice(1))).rejects.toThrow('verify')
  })
  it('permits a scan only when tracking is missing and a moving crop is requested', () => {
    const base = { bytes: 42, fullCourtOnly: true, first: 0, serve: 30, finish: 60 } as const
    const labVision = { first: 30, finish: 60, center: Array(30).fill(960), gap: 0 }
    expect(needsVideoScan(base, 'follow')).toBe(true)
    expect(needsVideoScan(base, 'wider')).toBe(true)
    expect(needsVideoScan(base, 'full')).toBe(false)
    expect(needsVideoScan({ ...base, labVision }, 'follow')).toBe(false)
    expect(needsVideoScan({ ...base, trackingUnavailable: true }, 'follow')).toBe(false)
    expect(needsVideoScan({ ...base, ...labVision, fullCourtOnly: false, mask: '', before: '', after: '' }, 'follow')).toBe(false)
  })
})
