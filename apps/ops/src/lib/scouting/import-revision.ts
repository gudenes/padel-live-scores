import targets from '../lab-vision/ultra/protected-targets.json'

// Only the first replacement of a pinned legacy video can have a non-one
// import revision. A subsequent manual save loses the original-import badge.
export function protectedImport(video: unknown, revision: number | undefined) {
  return typeof video === 'string' && Object.values(targets).some(t =>
    t.videoId === video && revision === t.revision + 1)
}
