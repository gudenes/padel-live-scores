// Keep the admin startup hook beside src/app so Next discovers it.
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { installFipProxy } = await import('../../../shared/fip-http.mjs')
    installFipProxy()
    if (process.env.NODE_ENV === 'production' && process.env.DATABASE_URL &&
        process.env.NEXT_PHASE !== 'phase-production-build' && process.env.RAILWAY_SERVICE_NAME === 'padelnachos-admin') {
      // Populate the shared directory once, without blocking health checks.
      void import('./lib/scouting/intelligence/data').then(m => m.intelligenceData())
        .catch(() => console.warn('Player directory warmup failed. Will retry on demand.'))
    }
    if (process.env.VISION_SHOT_KEY) {
      const { startShotQueue } = await import('./lib/shot-library-extraction')
      startShotQueue()
    }
  }
}
