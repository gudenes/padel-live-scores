import { describe, expect, it } from 'vitest'
import { localizedAwardText, parseConfirmedAward, parseWeeklyAwardResponse, selectWeeklyAward } from '../play-weekly-award'

const award = { id: 'award-1', status: 'confirmed', weekStart: '2026-11-23', winnerUserId: '11111111-1111-1111-1111-111111111111', prize: { en: 'Confirmed prize', pt: 'Prémio confirmado' }, winningReason: { en: 'Confirmed award rule' }, firstChampion: true }
const now = new Date('2026-12-01T10:00:00Z')

describe('confirmed weekly awards', () => {
  it('honors an extended final settlement instead of the Sunday cutoff', () => {
    const extended = { ...award, closedAt: '2026-12-01T05:26:01.128Z', animationPreview: true }
    expect(selectWeeklyAward([extended], 0, new Date('2026-12-01T05:25:00Z'))).toBeNull()
    const selected = selectWeeklyAward([extended], 0, now)
    expect(selected).toMatchObject({ weekEnd: '2026-12-01', weekOffset: 1, animationPreview: true })
    expect(parseWeeklyAwardResponse({ award: { ...selected, winnerName: 'Winner' }, viewerKey: 'viewer' }).award?.weekEnd).toBe('2026-12-01')
    expect(parseConfirmedAward({ ...award, closedAt: '2026-11-25T00:00:00Z' })).toBeNull()
  })
  it('rejects drafts, missing prizes and invalid weeks or member identities', () => {
    for (const change of [{ status: 'pending' }, { prize: {} }, { winningReason: null }, { weekStart: '2026-11-24' }, { weekStart: '2026-02-30' }, { winnerUserId: 'simulation-1' }]) {
      expect(parseConfirmedAward({ ...award, ...change })).toBeNull()
    }
  })
  it('shows the latest completed award on the current week and only the exact archived week', () => {
    expect(selectWeeklyAward([award], 0, now)).toMatchObject({ weekOffset: 1, weekEnd: '2026-11-29' })
    expect(selectWeeklyAward([award], 1, now)?.id).toBe('award-1')
    expect(selectWeeklyAward([award], 2, now)).toBeNull()
    expect(selectWeeklyAward([{ ...award, weekStart: '2026-11-30' }], 0, now)).toBeNull()
  })
  it('waits until Monday midnight Madrid and handles the daylight-saving week', () => {
    const dst = { ...award, weekStart: '2026-10-19' }
    expect(selectWeeklyAward([dst], 0, new Date('2026-10-25T22:59:59Z'))).toBeNull()
    expect(selectWeeklyAward([dst], 0, new Date('2026-10-25T23:00:00Z'))?.weekOffset).toBe(1)
  })
  it('does not select an arbitrary winner when confirmations conflict', () => {
    expect(selectWeeklyAward([award, { ...award, id: 'other' }], 0, now)).toBeNull()
  })
  it('requires a valid response and preserves confirmed prize text', () => {
    const full = { ...selectWeeklyAward([award], 0, now), winnerName: 'Winner', isWinner: true }
    expect(parseWeeklyAwardResponse({ award: full, viewerKey: 'viewer' }).award?.prize).toEqual(award.prize)
    expect(parseWeeklyAwardResponse({ award: { ...full, weekEnd: '2026-12-31' }, viewerKey: 'viewer' }).award).toBeNull()
    expect(parseWeeklyAwardResponse({ award: { ...full, weekOffset: 0 }, viewerKey: 'viewer' }).award).toBeNull()
    expect(parseWeeklyAwardResponse(null).award).toBeNull()
    expect(localizedAwardText(award.prize, 'pt')).toBe('Prémio confirmado')
    expect(localizedAwardText(award.prize, 'fr')).toBe('Confirmed prize')
  })
})
