import {describe, expect, it} from 'vitest'
import {shotTypes} from '../annotations'
import {classesForMapping, trainingClass} from '../training'
import {getShotDefinition, isSupportedLeafLabel, shotDefinitions, supportedLeafLabels, taxonomyVersion, validateSupportedLeafLabel} from '../shot-taxonomy'

describe('Versioned shot review taxonomy', () => {
  it('covers the established annotation labels without inventing training leaf labels', () => {
    expect(taxonomyVersion).toBe('padel-shot-review-v1')
    expect(shotDefinitions.map(row => row.name)).toEqual([...shotTypes])
    expect(new Set(shotDefinitions.map(row => row.name)).size).toBe(shotTypes.length)
    for (const row of shotDefinitions) {
      expect(row.definition.length).toBeGreaterThan(20)
      expect(row.distinguishFrom.length).toBeGreaterThan(20)
      expect(row.evidence.length).toBeGreaterThan(20)
    }
    expect(getShotDefinition('Overhead')).toBeUndefined()
  })

  it('keeps ambiguity explicit and validates concrete suggestions against existing labels', () => {
    expect(getShotDefinition('Unknown')?.family).toBe('Unresolved')
    expect(getShotDefinition('Other')?.family).toBe('Unresolved')
    expect(supportedLeafLabels).toContain('Vibora')
    expect(isSupportedLeafLabel('Unknown')).toBe(false)
    expect(isSupportedLeafLabel('Other')).toBe(false)
    expect(isSupportedLeafLabel('Overhead')).toBe(false)
    expect(isSupportedLeafLabel('invented-shot')).toBe(false)
    expect(isSupportedLeafLabel(null)).toBe(false)
    expect(validateSupportedLeafLabel('Contrapared')).toBe('Contrapared')
    expect(() => validateSupportedLeafLabel('Overhead')).toThrow()
  })

  it('describes families without changing legacy model classes', () => {
    expect(getShotDefinition('Bandeja')?.family).toBe('Overhead')
    expect(getShotDefinition('Smash')?.family).toBe('Overhead')
    expect(trainingClass('Smash', 'starter-five-v1')).toBe('Overhead')
    expect(trainingClass('Smash', 'starter-eight-v3')).toBe('Smash')
    expect(trainingClass('Bandeja', 'starter-eight-v3')).toBe('Overhead')
    expect(trainingClass('Chiquita', 'starter-eight-v3')).toBe('Chiquita')
    expect(classesForMapping('starter-eight-v3')).not.toContain('Chiquita')
  })
})
