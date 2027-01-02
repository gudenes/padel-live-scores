// These blind freezes already contain the later, numbered observations.
// A replay can start on the first *visible* shot, never on a fabricated serve.
// The Buenos Aires broadcast skips one live point. Bind the only replay
// observation to the original archive, never renumber the frozen ledger.
const buenosAires = {
  id: '524abe0d-77d2-4678-8d28-d4d3bc310248',
  blind: 'a763b5dff3a110b4f52894770b59e08e23cd8c815cf356dcd3bee54f80f01e0a',
  source: 'df12e1147731928f6ff47730293c00da481c8e818227e3544b4c21596ccc9a8e',
  delivery: 'df12e1147731928f6ff47730293c00da481c8e818227e3544b4c21596ccc9a8e',
  prefix: 11, total: 110, point: 12, insertion: 67,
  gaps: [
    {n: 12, start: 628.4667, end: 639.23, server: 1, player: 2, shot: 'return', count: 9},
    {n: 18, start: 902.5667, end: 909.33, server: 3, player: 1, shot: 'return', count: 4, faultAt: 892.7},
    {n: 19, start: 921.1, end: 932.67, server: 3, player: 0, shot: 'return', count: 7},
    {n: 28, start: 1244.4333, end: 1269.77, server: 0, player: 3, shot: 'return', count: 17},
    {n: 38, start: 1731.4667, end: 1733.03, server: 1, player: 1, shot: 'volley', count: 1},
    {n: 47, start: 2139.5667, end: 2141.63, server: 0, player: 3, shot: 'return', count: 2},
    {n: 59, start: 2517.2333, end: 2523.77, server: 0, player: 3, shot: 'groundstroke', count: 4},
    {n: 63, start: 2588.6667, end: 2609.4, server: 0, player: 3, shot: 'lob', count: 17},
    {n: 67, start: 2757.3, end: 2762.9, server: 3, player: 2, shot: 'drop', count: 1},
    {n: 69, start: 2805.0333, end: 2809.6, server: 3, player: 1, shot: 'return', count: 4},
    {n: 82, start: 3221.3667, end: 3232.43, server: 2, player: 0, shot: 'return', count: 6},
    {n: 90, start: 3548.6, end: 3557.47, server: 0, player: 3, shot: 'return', count: 9},
    {n: 96, start: 3740.4333, end: 3761.93, server: 3, player: 1, shot: 'return', count: 15},
    {n: 110, start: 4204.4333, end: 4211.67, server: 2, player: 1, shot: 'return', count: 4},
  ],
  replay: { n: 67, from: 0, hits: [[2757.3, 2, 'drop']] },
}
// A continuation may contain a verified score boundary, never synthetic rallies.
// Only an authenticated original and a signed review can authorize this change.
const madrid = {
  id: '2cfc7a0b-520b-4ef3-9457-110f2abf3a01',
  blind: 'f32f0d58aa34a9e7bba5a81d1f30fcd803ff9f9cbe7b03a375352d1d224ababc',
  source: '48ed9be0d27e15b71138a1ec87a9e19dac3184bae762d6e0b95904d10760f71f',
  delivery: '48ed9be0d27e15b71138a1ec87a9e19dac3184bae762d6e0b95904d10760f71f',
  prefix: 124, total: 129, point: 125, scoreGap: true,
  gaps: [
    {n: 16, start: 595.2, end: 599.97, server: 0, player: 3, shot: 'return', count: 6},
    {n: 75, start: 2800.4, end: 2810.63, server: 0, player: 2, shot: 'return', count: 10},
    {n: 84, start: 3241, end: 3247.27, server: 0, player: 2, shot: 'return', count: 8},
    {n: 95, start: 3485.77, end: 3493.67, server: 1, player: 3, shot: 'return', count: 8},
    {n: 100, start: 3711, end: 3714.77, server: 2, player: 0, shot: 'return', count: 4},
    {n: 107, start: 3940.3, end: 3949.34, server: 0, player: 3, shot: 'return', count: 7},
    {n: 111, start: 4132, end: 4142.83, server: 3, player: 1, shot: 'return', count: 8},
  ],
}
const italy = {
  id: '9b9014bf-4475-4ff6-b698-59c8cacabe78',
  blind: '547621184bb1d1cf1bc0f4825aaeb44612927113fdec30b8bb88ef9fbaf5d284',
  source: '12196dacbf5f070e725f08a1ef4c3ae68b4fcdc384cb265571c7617266be7045',
  delivery: '12196dacbf5f070e725f08a1ef4c3ae68b4fcdc384cb265571c7617266be7045',
  total: 97,
  gaps: [
    {n: 17, start: 667.1333, end: 673.2667, server: 2, player: 0, shot: 'return', count: 9},
    {n: 24, start: 822.1333, end: 826.5333, server: 1, player: 0, shot: 'bajada', count: 5},
    {n: 34, start: 1164.6333, end: 1170.9, server: 3, player: 1, shot: 'return', count: 6},
    {n: 70, start: 2263.2667, end: 2264.9667, server: 2, player: 1, shot: 'return', count: 2},
    {n: 82, start: 2605.4333, end: 2612.4, server: 3, player: 1, shot: 'return', count: 5},
  ],
}
const rotterdam = {
  id: 'a38ca642-a88c-4bf8-8f6c-de80f0b81bb8',
  blind: '8cbe847d7230fde541f723c08bc56642ea95ed67aef620a3699882c4e22e4ce2',
  source: '7c00874c267c54266114e38abdff8b5306748dead04b8e6320e0443e9217bc37',
  delivery: '7c00874c267c54266114e38abdff8b5306748dead04b8e6320e0443e9217bc37',
  total: 114,
  prefix: 70, point: 71, linkedSupplement: true,
  gaps: [
    {n: 21, start: 779.93, end: 789.43, server: 0, player: 3, shot: 'return', count: 6},
    {n: 28, start: 1068.1, end: 1085.4, server: 1, player: 3, shot: 'return', count: 12},
    {n: 74, start: 2803.27, end: 2808.1, server: 1, player: 2, shot: 'return', count: 4},
    {n: 84, start: 3115.67, end: 3118.53, server: 0, player: 2, shot: 'return', count: 4},
    {n: 96, start: 3418.63, end: 3431.5, server: 3, player: 0, shot: 'return', count: 9},
    {n: 101, start: 3641.93, end: 3645.37, server: 1, player: 0, shot: 'smash', count: 3},
    {n: 106, start: 3788.77, end: 3806.37, server: 2, player: 1, shot: 'return', count: 16},
    {n: 112, start: 4068.0, end: 4086.37, server: 0, player: 3, shot: 'return', count: 15},
  ],
}
const recovered = {after: 70, cut: [81416, 81417], before: [0, 0, 'Adv', 40], afterScore: [1, 0, 0, 0], missing: [1], alternateSHA256: 'cc39bb45ed0219aa5bc676ae83f7c89a1204fb4ad3f9d28990bba2b55c72bc4b'}
const reviewedCut = {after: 124, cut: [137581, 137582], before: [4, 3, 40, 30], afterScore: [5, 3, 15, 0], missing: [2, 4, 6, 7], alternateSHA256: '35ca32cfbbdc096659ef9eef00f9dfd891031653d6a74c3bf9ada1bce109126b'}
export function broadcastGap(chart) {
  const marker = chart.officeReview?.broadcastGap
  if (continuation(chart) === miami) {
    if (chart.rule !== 'star-point' || chart.source?.sha256 !== miami.source ||
        chart.purpose !== 'first-report' || chart.fullCoverage !== false ||
        chart.officeReview.agreementPolicy !== 'core-v2' || chart.officeReview.qualityPolicy !== 'weighted-v2' ||
        chart.officeReview.resolutionPolicy !== 'video-v1' ||
        !marker || Object.keys(marker).length !== Object.keys(miamiCut).length ||
        !Object.entries(miamiCut).every(([k, v]) => JSON.stringify(marker[k]) === JSON.stringify(v)) ||
        chart.points[61]?.end !== 2386.73 || chart.points[62]?.start !== 2494.6667 ||
        !chart.windows?.some(w => w.checked && w.gap && w.start <= 2406 && w.end > 2406))
      throw Error('Unverified Miami broadcast boundary')
    return { after: 62, maximum: 2, time: 2406 }
  }
  if (continuation(chart) === rotterdam) {
    if (chart.rule !== 'star-point' || chart.source?.sha256 !== rotterdam.source ||
        chart.purpose !== 'first-report' || chart.fullCoverage !== false ||
        chart.officeReview.agreementPolicy !== 'core-v2' || chart.officeReview.qualityPolicy !== 'weighted-v2' ||
        !marker || Object.keys(marker).length !== Object.keys(recovered).length ||
        !Object.entries(recovered).every(([key, value]) => JSON.stringify(marker[key]) === JSON.stringify(value)) ||
        chart.points[69]?.end !== 2709 || chart.points[70]?.start !== 2747.83 ||
        !chart.windows?.some(w => w.checked && w.gap && w.start <= 2713.9 && w.end > 2713.9))
      throw Error('Unverified broadcast score change')
    return { after: 70, maximum: 1, time: 2713.9 }
  }
  const bound = continuation(chart) === madrid
  if (!bound && marker === undefined) return null
  if (!bound || chart.rule !== 'star-point' || chart.source?.sha256 !== madrid.source ||
      chart.officeReview.agreementPolicy !== 'core-v2' || chart.fullCoverage !== false ||
      chart.purpose !== 'first-report' || !marker || Object.keys(marker).length !== Object.keys(reviewedCut).length ||
      !Object.entries(reviewedCut).every(([k, v]) => JSON.stringify(marker[k]) === JSON.stringify(v)) ||
      chart.points[123]?.end !== 4569.47 || chart.points[124]?.start !== 4587.27 ||
      !chart.windows?.some(w => w.checked && w.gap && w.start <= 4586.033333 && w.end > 4586.066667)) {
    throw Error('Unverified broadcast score change')
  }
  return { after: 124, maximum: 7, time: 4586.066667 }
}
// Madrid R32 has no serve placeholders. All 69 subsequent observations
// are embedded in the signed original and keep their original ordinals.
const madridR32 = {
  id: '77bcbeff-b91a-454f-acbe-08caaa92dfb9',
  blind: 'cbe8df06039d43a6359fcaf6a21a227e52e7ca8fe3a2e608caa841c9fccaf60d',
  source: '94b263897532214317dd99bff30f4b0b15e50d7224e0366ef2f5950551bca725',
  delivery: '94b263897532214317dd99bff30f4b0b15e50d7224e0366ef2f5950551bca725',
  prefix: 11, point: 12, total: 80, archive: 'observationLedger',
  gaps: [
    { n: 12, server: 3, player: 1, shot: 'return', start: 595, end: 601.3, count: 9, glass: 'before' },
    { n: 43, server: 0, player: 3, shot: 'return', start: 1812.333333, end: 1813.766667, count: 2, glass: 'after' },
    { n: 45, server: 0, player: 3, shot: 'return', start: 1847.5, end: 1849.733333, count: 1, glass: 'after' },
    { n: 65, server: 0, player: 2, shot: 'return', start: 2475.2, end: 2477.766667, count: 3, glass: 'before' },
    { n: 69, server: 0, player: 1, shot: 'volley', start: 2553.5, end: 2558.633333, count: 5 },
  ],
}

// Miami's supplementary observations are independently hash-bound in reviewed-approval.
const miami = {
  id: '7a8a5521-ed78-4418-8ad6-5f98c2b071c0', blind: 'f0aa2dea71b7e34c15dc4cd7df826fbaa793f18fc2f8af02f0400592b472fa37',
  source: '2e5f1a0530a3294968371455d43979f5e9b877e967afd3854d74cf3aa93dd746', delivery: '2e5f1a0530a3294968371455d43979f5e9b877e967afd3854d74cf3aa93dd746',
  prefix: 62, total: 138, point: 63, externalCut: true,
  gaps: [{"n": 66, "start": 2560.42, "end": 2571.47, "server": 3, "player": 0, "shot": "groundstroke", "count": 8},
    {"n": 83, "start": 3309.8, "end": 3320.73, "server": 2, "player": 2, "shot": "volley", "count": 10},
    {"n": 115, "start": 4536.53, "end": 4552.97, "server": 3, "player": 0, "shot": "return", "count": 16},
    {"n": 123, "start": 4940.33, "end": 4944.03, "server": 0, "player": 3, "shot": "return", "count": 4},
    {"n": 129, "start": 5105.1, "end": 5111.77, "server": 2, "player": 0, "shot": "return", "count": 7}],
}
const miamiCut = {"after": 62, "cut": [72179, 72180], "before": [5, 5, 30, 15], "afterScore": [6, 5, 0, 0], "missing": [2], "alternateSHA256": "2a66add3aacc765657690dd5e847e3884296ae7597e3cd10d789318ff51fcff9"}
const cases = [
  miami,
  madridR32,
  rotterdam,
  madrid,
  buenosAires,
  {
    id: 'dba737fa-3f6b-4b0f-b4f1-38061600e589',
    blind: '88dfa827bbab0dd635ddf31e2f60410edab61281705702e949a927a66de041a0',
    source: 'd3fa3b849decb6d0c925a9c4c1dd1508ab0bd58f394040cea714f3fc08cdceae',
    delivery: 'd3fa3b849decb6d0c925a9c4c1dd1508ab0bd58f394040cea714f3fc08cdceae',
    prefix: 65,
    total: 130,
    point: 66,
    archive: 'laterObservations',
    gaps: [
      { n: 7, server: 3, player: 1, shot: 'return', start: 436.1667, count: 9, end: 445.4333 },
      { n: 10, server: 3, player: 0, shot: 'return', start: 509, count: 3, end: 514.9333 },
      { n: 26, server: 2, player: 1, shot: 'return', start: 1005.6667, count: 4, end: 1009.8 },
      { n: 30, server: 0, player: 2, shot: 'return', start: 1093.5333, count: 5, end: 1098.4333 },
      { n: 49, server: 3, player: 1, shot: 'return', start: 1823.4333, count: 9, end: 1835.6333, faultAt: 1813.2 },
      { n: 59, server: 0, player: 2, shot: 'return', start: 2187.9333, count: 4, end: 2192.9333 },
      { n: 66, server: 2, player: 1, shot: 'lob', start: 2361.8667, count: 6, end: 2369.5667 },
      { n: 69, server: 1, player: 2, shot: 'return', start: 2548.4333, count: 5, end: 2554.1667 },
      { n: 107, server: 0, player: 2, shot: 'return', start: 3879.0333, count: 8, end: 3888.6 },
    ],
  },
  {
    id: '1e614ac6-d451-4223-8962-ad455069527c',
    blind: '8c11c88576c2c94b86984f90a323fa633494dea7115d86d7a2c84466451b89bf',
    source: 'b0bada0bc744b1524590967871bb7ed2913ada56cae37aada4a965212674a155',
    delivery: 'b0bada0bc744b1524590967871bb7ed2913ada56cae37aada4a965212674a155',
    prefix: 24, total: 115, point: 25, linked: true,
    // Server slots come from observed service turns in the same game.
    gaps: [
      { n: 25, server: 1, player: 3, shot: 'return', start: 925.066667 },
      { n: 39, server: 0, player: 3, shot: 'return', start: 1425.433333 },
      { n: 51, server: 3, player: 0, shot: 'return', start: 1979.5 },
      { n: 54, server: 3, player: 1, shot: 'return', start: 2048.566667 },
      { n: 60, server: 1, player: 2, shot: 'return', start: 2351.266667 },
      { n: 68, server: 0, player: 2, shot: 'return', start: 2632.2 },
      { n: 70, server: 0, player: 2, shot: 'groundstroke', start: 2697.966667 },
      { n: 73, server: 2, player: 0, shot: 'groundstroke', start: 2895.7 },
      { n: 79, server: 1, player: 3, shot: 'groundstroke', start: 3082.733333 },
      { n: 109, server: 3, player: 0, shot: 'return', start: 4070.433333 },
    ],
  },
  {
    id: '6c2ac81b-e7cf-4f18-b162-3b4680b2d907',
    blind: 'ef70c436adf2f497b6647e22d758612fb741e93a8af35c261072a950aa27075f',
    source: '35670c5955f8366314feaaeb2b8ac21ecc8926994a382e363e2af2d62baaf329',
    delivery: '35670c5955f8366314feaaeb2b8ac21ecc8926994a382e363e2af2d62baaf329',
    prefix: 80, total: 179, point: 81, embedded: true,
    gaps: [
      { n: 81, server: 3, player: 3, shot: 'volley', start: 3187.08, count: 8, end: 3195.52 },
      { n: 155, server: 1, player: 2, shot: 'groundstroke', start: 5851.60, count: 7, end: 5860.84 },
    ],
  },
  {
    id: 'ff4418e6-adac-48b4-bcbd-336771f16f7f',
    blind: '2ddc002abf5b430368e138e9861d0a729a4ec266b2fae5bbf8ee9850a41fe5f6',
    source: 'c8257c10e887d5cfbf668dc3bb4002679d6a2bf57ff1713d8e96d51ef0fe245d',
    delivery: 'c8257c10e887d5cfbf668dc3bb4002679d6a2bf57ff1713d8e96d51ef0fe245d',
    prefix: 33, total: 145, point: 34, start: 1365.93,
    numbered: true,
  },
  {
    "id": "4e53d443-0230-4039-9629-19e35de67ee0",
    "blind": "f55f1a80fe0df2da79ca2d17940c1d9b85b6580a333a4a158635babd34ed860f",
    "source": "023deb9b1cb7c93fa1db26ee96c379f2b042fe028418588c79c7f5adcfdf658f",
    "prefix": 47,
    "total": 109,
    "point": 48,
    "start": 1786.17,
    "delivery": "dd2de524cadc79c637e10c24a8f601cc37922216498bd03074c7c8223d035b28"
  },
  {
    "id": "9738990e-888d-497b-a3b3-e5cd873b67fe",
    "blind": "c5ae810aec17011caa1d4d061b69270850b8bff9170440305c407df93bb39f63",
    "source": "6cefd06e0c2266dcc63750320ca368b5ac3f60bf53321cfd998ebd856b5a40f0",
    "prefix": 93,
    "total": 118,
    "point": 94,
    "start": 3534.8333,
    "delivery": "6cefd06e0c2266dcc63750320ca368b5ac3f60bf53321cfd998ebd856b5a40f0"
  }
]

// Same-length reviewed charts. These freezes contain placeholders for
// hidden contacts, not appended observations. Keep ordinary lineage checks.
const mexicoFinish = [[1899.8, 3, 'serve'], [1900.8, 0, 'return'], [1901.69, 3, 'volley'], [1902.6, 0, 'groundstroke'], [1903.9, 3, 'groundstroke'], [1904.8, 1, 'volley'], [1905.39, 3, 'volley'], [1926.7, 0, 'smash'], [1929.3, 2, 'wall'], [1932.5, 1, 'volley']]
const visible = [
  italy,
  {
    id: 'fae145a3-b7c1-4f77-acbc-74b690da12ab',
    blind: '11128c5ed6ca5f14eccabf00284bcd8d5d7492ee484125b3a65c3757c419b2ca',
    delivery: '798890910a16526deba11ef2227dc421c67dfdb666c4c167a2515c3ab296efcb',
    total: 100,
    gaps: [
      { n: 42, server: 0, player: 2, shot: 'return', start: 1731.71, count: 6, end: 1744.14, skip: 1 },
      { n: 43, server: 0, player: 3, shot: 'return', start: 1756.12, count: 4, end: 1761.07, skip: 1 },
      { n: 59, server: 1, player: 3, shot: 'return', start: 2265.74, count: 6, end: 2274.58, skip: 1 },
      { n: 66, server: 3, player: 0, shot: 'return', start: 2586.45, count: 2, end: 2588.78, skip: 1 },
    ],
    replay: { n: 48, from: 7, hits: mexicoFinish },
    interruption: {
      n: 48, server: 3, end: 1934.6, outcome: 'forced', omitted: [],
      breaks: [{ after: 1905.39, before: 1926.7 }],
      hits: mexicoFinish,
    },
  },
  {
    id: 'bdf928e1-36d2-4864-9ea5-18fe2eb1a143',
    blind: 'c1bdf36b02e4a2bd9237efb466f048da63674e53eb65e3724efc7867997df1be',
    delivery: 'd5aab9117e5eb62180ec44040439727051fea4e3f0295e363ac63ff08b4c1b9f',
    total: 213,
    gaps: [
      { n: 23, server: 1, player: 2, shot: 'return', start: 1101.24, count: 4, end: 1104.16, skip: 1 },
      { n: 51, server: 1, player: 2, shot: 'lob', start: 2006.92, count: 6, end: 2012.72, skip: 3 },
      { n: 65, server: 0, player: 3, shot: 'return', start: 2406.4, count: 3, end: 2409.44, skip: 1 },
      { n: 99, server: 3, player: 0, shot: 'wall', start: 3724.76, count: 5, end: 3730.12, skip: 1 },
      { n: 100, server: 3, player: 0, shot: 'return', start: 3731.52, count: 3, end: 3735.12, skip: 1, timing: [[0, 3731.4, 3731.52]] },
      { n: 142, server: 1, player: 3, shot: 'return', start: 5157.04, count: 4, end: 5160.68, skip: 1, timing: [[0, 5157, 5157.04]] },
      { n: 144, server: 1, player: 3, shot: 'return', start: 5216.8, count: 4, end: 5224.16, skip: 1, timing: [[0, 5216.88, 5216.8], [3, 5221.8, 5221.88]] },
      { n: 208, server: 2, player: 1, shot: 'return', start: 7456.8, count: 6, end: 7463.56, skip: 1, timing: [[0, 7456.76, 7456.8]] },
      { n: 213, server: 2, player: 0, shot: 'return', start: 7609.72, count: 3, end: 7613.24, skip: 1, timing: [[0, 7609.68, 7609.72]] },
    ],
    replay: { n: 99, from: 0, hits: [[3724.76, 0, 'wall'], [3725.56, 3, 'volley'], [3726.44, 1, 'lob'], [3727.52, 2, 'smash'], [3729.8, 1, 'smash']] },
  },
  {
    id: '7cab8ada-7da1-47e9-9884-79de7cd3008b',
    blind: 'cb6fce918f2f39259dba02d0896cb276a5c519ebdb7225da902bd659482b08cf',
    delivery: 'ed7a869ef4b0f34c586e2622999965345aa9bf234e589e96425765dec60a35d4',
    total: 108,
    gaps: [
      { n: 24, server: 3, player: 0, shot: 'return', start: 833.46, count: 11, end: 845.38 },
      { n: 32, server: 0, player: 3, shot: 'return', start: 1134.81, count: 5, end: 1139.98 },
      { n: 33, server: 0, player: 2, shot: 'return', start: 1156.69, count: 6, end: 1162.95 },
      { n: 36, server: 2, player: 1, shot: 'return', start: 1218.59, count: 3, end: 1220.55 },
      { n: 38, server: 2, player: 1, shot: 'return', start: 1267.52, count: 2, end: 1270.79 },
      { n: 72, server: 0, player: 3, shot: 'return', start: 2472.53, count: 2, end: 2475.42 },
      { n: 97, server: 0, player: 2, shot: 'return', start: 3351.83, count: 1, end: 3352.65 },
    ],
    interruption: {
      n: 13, server: 2, end: 561.85, outcome: 'unforced',
      omitted: [558.97],
      breaks: [{ after: 558.43, before: 559.8 }],
      hits: [[553.9, 2, 'serve'], [554.9, 0, 'return'], [555.57, 3, 'volley'], [557.13, 1, 'groundstroke'], [557.72, 3, 'volley'], [558.43, 1, 'groundstroke'], [559.8, 0, 'lob']],
    },
  },
  {
    id: '01fe2102-d989-4d52-8520-17744ba1c75b',
    blind: 'e70e7db00a913e207f2ef0e03aec739ee5ed738a8c38679bbe28cdca2d1a6585',
    delivery: '3b52936bb6bc80371d2d6f7be2722bfa0a4c76802444403beeb61d671af28ee1',
    total: 163,
    gaps: [
      { n: 9, server: 2, player: 2, shot: 'bandeja', start: 532.19, count: 14, end: 552.37 },
      { n: 23, server: 0, player: 2, shot: 'return', start: 1048.95, count: 3, end: 1051.9 },
      { n: 70, server: 0, player: 3, shot: 'return', start: 2834.81, count: 12, end: 2846.42 },
      { n: 112, server: 3, player: 1, shot: 'return', start: 4487.62, count: 9, end: 4500.41 },
      { n: 119, server: 0, player: 2, shot: 'return', start: 4779.72, count: 9, end: 4790.43 },
      { n: 152, server: 1, player: 2, shot: 'return', start: 6167.67, count: 7, end: 6175.45 },
      { n: 162, server: 0, player: 3, shot: 'return', start: 6489.32, count: 16, end: 6513.31 },
    ],
    interruption: {
      n: 72, server: 2, end: 3055.65, outcome: 'forced',
      omitted: [3032.77, 3033.75],
      breaks: [{ after: 3032.02, before: 3034.17 }, { after: 3035.8, before: 3042.06 }],
      hits: [[3027.13, 2, 'serve'], [3028.26, 1, 'return'], [3029.61, 2, 'groundstroke'], [3030.83, 0, 'groundstroke'], [3032.02, 2, 'half_volley'], [3034.17, 1, 'block'], [3034.91, 2, 'volley'], [3035.8, 0, 'groundstroke'], [3042.06, 2, 'vibora'], [3043.91, 0, 'lob'], [3046.34, 2, 'bandeja'], [3047.62, 0, 'lob'], [3050.9, 3, 'bajada'], [3051.36, 1, 'block'], [3052.55, 3, 'groundstroke'], [3053.38, 1, 'volley'], [3054.66, 3, 'wall']],
    },
  },
  {
    id: 'bc096b8b-9080-43b4-9c72-2787ea1a279f',
    blind: '7c164a3968e30849cb50e25bf03d629ab2626d954561ff47741f3a55f1289061',
    delivery: '07fd1d6a413fba41b7c9344a7e5242328cbee5678be5fdbe65e68ce56a621dd7',
    total: 81,
    gaps: [
      { n: 20, server: 1, player: 2, shot: 'return', start: 851.08, count: 4, end: 856.84 },
      { n: 30, server: 0, player: 0, shot: 'volley', start: 1211.04, count: 2, end: 1213.04 },
      { n: 33, server: 3, player: 1, shot: 'return', start: 1367.12, count: 2, end: 1368.08 },
      { n: 44, server: 1, player: 2, shot: 'return', start: 1751.72, count: 11, end: 1765.8 },
      { n: 56, server: 0, player: 2, shot: 'return', start: 2169.04, count: 6, end: 2174.88 },
      { n: 59, server: 3, player: 1, shot: 'return', start: 2330.44, count: 13, end: 2342.84 },
      { n: 71, server: 2, player: 1, shot: 'return', start: 2716.52, count: 10, end: 2725.16 },
    ],
  },
  {
    id: '4884d02a-7881-43f9-b3c5-258eb41ff1b2',
    blind: '59b68d74745208e67f3a15418a2b3e26c3658d9a97709a0113cc8dd855e4c519',
    delivery: '353b01369dee70731f820f8b5c12dc28a4432874634db5f053e93a9d5c4b02f3',
    total: 208,
    gaps: [
      { n: 10, server: 0, player: 2, shot: 'return', start: 540.5, count: 8, end: 548.39 },
      { n: 22, server: 3, player: 1, shot: 'return', start: 1281.2, count: 6, end: 1288.43 },
      { n: 32, server: 2, player: 1, shot: 'return', start: 1649.15, count: 4, end: 1652.59 },
      { n: 42, server: 3, player: 1, shot: 'return', start: 1984.06, count: 8, end: 1994.39 },
      { n: 47, server: 0, player: 1, shot: 'volley', start: 2201.65, count: 8, end: 2211.93 },
      { n: 70, server: 3, player: 0, shot: 'return', start: 3002.14, count: 6, end: 3007.77 },
      { n: 71, server: 0, player: 2, shot: 'return', start: 3028.44, count: 6, end: 3034.39 },
      { n: 86, server: 3, player: 1, shot: 'return', start: 3613.72, count: 8, end: 3624.23 },
      { n: 103, server: 0, player: 2, shot: 'return', start: 4157.62, count: 2, end: 4160.49 },
      { n: 137, server: 2, player: 1, shot: 'return', start: 5397.1, count: 8, end: 5407.18 },
      { n: 147, server: 1, player: 2, shot: 'return', start: 5743.36, count: 8, end: 5754.55 },
      { n: 151, server: 3, player: 1, shot: 'return', start: 5893.19, count: 5, end: 5898.24, letAt: 5882.46 },
      { n: 200, server: 1, player: 2, shot: 'return', start: 7959.9, count: 5, end: 7967.55 },
    ],
  },
]
function visibleArchive(chart) {
  return visible.find(c => chart.version === '1.4' && chart.matchId === c.id &&
    chart.officeReview?.blind === c.blind && chart.points.length === c.total)
}

// A broadcast replay can establish an outcome, but it cannot supply live timing.
function replayMatches(match, chart, p, n) {
  const rule = match?.replay
  if (!rule || rule.n !== n) return true
  return chart.officeReview.agreementPolicy === 'core-v2' &&
    chart.officeReview.held?.includes(n) && p?.contacts?.length === rule.hits.length &&
    p.reason?.startsWith(n === 48 ? 'Live feed freezes' : 'Replay only.') &&
    rule.hits.every(([t, player, shot], i) => {
      const h = p.contacts[i]
      return h?.t === t && h.player === player && h.shot === shot &&
        (i < rule.from ? !h.replayOnly && !h.liveTimeMissing : h.replayOnly === true && h.liveTimeMissing === true)
    })
}

export function replayObservation(chart, point, index) {
  const match = visibleArchive(chart) ?? continuation(chart)
  return match?.replay?.n === point && chart.source?.sha256 === match.delivery && index >= match.replay.from
}

// A missing exchange is a break in the shot sequence, never a new contact.
// Require the full visible sequence on both sides, down to the player and clock.
export function reviewedBreaks(chart, p, n) {
  const match = visibleArchive(chart) ?? continuation(chart)
  if (!replayMatches(match, chart, p, n)) return null
  const rule = match?.interruption
  if (!rule || rule.n !== n) return p.missingExchanges === undefined ? [] : null
  if (chart.source?.sha256 !== match.delivery || chart.fullCoverage !== false ||
      chart.purpose !== 'first-report' || chart.officeReview.agreementPolicy !== 'core-v2' ||
      !chart.officeReview.partial?.includes(n) || !chart.officeReview.held?.includes(n) ||
      p.reviewed !== true || p.incomplete !== true || p.unresolved || p.ending?.checked !== true || p.ending.unresolved ||
      p.outcome !== rule.outcome || p.end !== rule.end || p.server !== rule.server ||
      p.assistBy != null || !Array.isArray(p.contacts) || p.contacts.length !== rule.hits.length ||
      !rule.hits.every(([t, player, shot], i) => p.contacts[i]?.t === t &&
        p.contacts[i].player === player && p.contacts[i].shot === shot) ||
      !Array.isArray(p.missingExchanges) || p.missingExchanges.length !== rule.breaks.length ||
      !rule.breaks.every(({after, before}, i) => p.missingExchanges[i]?.after === after &&
        p.missingExchanges[i]?.before === before)) return null
  return rule.breaks.map(b => rule.hits.findIndex(([t]) => t === b.before))
}

// The original is checked against its authenticated manifest by checkLineage.
// No hidden prefix can shorten the visible rally, change the server or move the end.
export function checkVisiblePrefix(chart, original) {
  const extension = continuation(chart)
  if (extension === rotterdam) {
    return !!broadcastGap(chart) && untimedFault(chart, chart.points[28], 29) &&
      original.points.length === 70 && original.points.every((p, i) =>
        p.winner === chart.points[i].winner && p.server === chart.points[i].server) &&
      rotterdam.gaps.every(g => hiddenOpening(chart, chart.points[g.n - 1], g.n))
  }
  if (extension === miami) {
    return !!broadcastGap(chart) && original.points.length === 62 &&
      original.points.every((p, i) => p.start === chart.points[i].start &&
        p.end === chart.points[i].end && p.winner === chart.points[i].winner &&
        p.server === chart.points[i].server && p.near === chart.points[i].near) &&
      miami.gaps.every(g => hiddenOpening(chart, chart.points[g.n - 1], g.n))
  }
  if (extension === madrid) {
    const tail = original.partialLedger
    if (!broadcastGap(chart) || !matchesContinuationOrder(chart, tail) || original.points.length !== 124) return false
    return [...original.points, ...tail.points].every((p, index) => {
      const current = chart.points[index], skip = madrid.gaps.some(g => g.n === index + 1)
      if (skip && (!p.incomplete || p.contacts[0]?.shot !== 'serve' || p.contacts[0].confidence !== 'low')) return false
      const visible = skip ? p.contacts.slice(1) : p.contacts
      return current.start === (skip ? visible[0].t : p.start) && current.end === p.end &&
        current.winner === p.winner && current.outcome === p.outcome && current.server === p.server &&
        current.near === p.near && Boolean(current.incomplete) === skip &&
        current.contacts.length === visible.length && current.contacts.every((h, j) =>
          !h.replayOnly && !h.liveTimeMissing && h.t === visible[j].t && h.player === visible[j].player &&
          h.shot === visible[j].shot && h.side === visible[j].side)
    })
  }
  if (extension === buenosAires) {
    const ledger = original.partialLedger
    const tail = ledger?.observations
    if (ledger?.sha256 !== 'bef556fc39a407f43767eed41694ce5b906fee161005c1efb9a075d97b7ba4d6' ||
        ledger.nativeThroughPoint !== 11 || ledger.additionalObservations !== 98 || ledger.additionalHits !== 987 ||
        original.points.length !== 11 || !matchesContinuationOrder(chart, tail)) return false
    const recorded = [...original.points, ...tail.points]
    return extension.gaps.every(({ n }) => hiddenOpening(chart, chart.points[n - 1], n)) &&
      recorded.every((before, index) => {
        const n = index + (index < 66 ? 1 : 2)
        const p = chart.points[n - 1]
        if (p?.end !== before.end || p.near !== before.near || p.winner !== before.winner) return false
        if (n <= 11) return true // reviewed prefix corrections are bound by the signed revision
        const old = before.contacts
        if (n === 28 && (old[0]?.shot !== 'serve' || old[0].t !== 1243.3333 || old[0].player !== 0)) return false
        const hits = n === 28 ? old.slice(1) : old
        return p.outcome === before.outcome && p.contacts.length === hits.length &&
          p.contacts.every((h, j) => h.t === hits[j].t && h.player === hits[j].player &&
            h.shot === hits[j].shot && !h.replayOnly)
      })
  }
  if (extension?.archive) {
    const tail = original[extension.archive]
    if (!matchesContinuationOrder(chart, tail) || original.points.length !== extension.prefix) return false
    if (extension === madridR32) {
      return chart.officeReview.qualityPolicy === 'weighted-v2' &&
        chart.officeReview.agreementPolicy === 'core-v2' &&
        [...original.points, ...tail.points].every((before, i) => {
          const n = i + 1, point = chart.points[i]
          const gap = madridR32.gaps.find(g => g.n === n)
          if (gap ? before.start != null || before.server != null || !hiddenOpening(chart, point, n)
            : point.incomplete || before.start !== point.start || before.server !== point.server) return false
          return before.winner === point.winner && before.near === point.near && before.end === point.end &&
            before.contacts.length === point.contacts.length && before.contacts.every((h, j) => {
              const next = point.contacts[j]
              return h.t === next.t && h.player === next.player && h.shot === next.shot && h.side === next.side
            })
        })
    }
    if (extension.archive === 'laterObservations') {
      const prior = original.points[34], point = chart.points[34]
      if (prior?.firstFault !== 1297.23 || prior.opening?.firstFaultReason !== 'net' ||
          !untimedFault(chart, point, 35) || point.contacts.length !== 27 ||
          point.outcome !== 'winner' || point.contacts.at(-1)?.player !== 2 ||
          point.contacts.at(-1).shot !== 'smash' || point.contacts.at(-1).t !== 1332.8) return false
    }
    return extension.gaps.every(({ n, faultAt }) => {
      const before = n <= extension.prefix ? original.points[n - 1] : tail.points[n - extension.prefix - 1]
      const p = chart.points[n - 1]
      if (!before?.contacts?.length || !hiddenOpening(chart, p, n) ||
          before.winner !== p.winner || before.end !== p.end || (before.firstFault ?? undefined) !== faultAt) return false
      // A boundary marker may be omitted only where the blind scout recorded no live impact.
      const offset = n === extension.point ? 0 : 1
      if (offset && (before.contacts[0].shot !== 'serve' || !before.contacts[0].liveTimeMissing)) return false
      if (!offset && (!before.serviceTurnOnly || before.start != null)) return false
      return before.contacts.length === p.contacts.length + offset &&
        p.contacts.every((h, i) => h.t === before.contacts[i + offset].t &&
          h.player === before.contacts[i + offset].player && h.shot === before.contacts[i + offset].shot)
    })
  }
  const match = visibleArchive(chart)
  if (!match) return true
  if (match === italy) {
    // The reviewed child also corrects contact counts, so the signed final
    // chart and its decisions, not a fixed offset, establish visible contacts.
    return original.points.length === 97 && untimedFault(chart, chart.points[25], 26) &&
      italy.gaps.every(({ n }) => hiddenOpening(chart, chart.points[n - 1], n) &&
        original.points[n - 1].server === chart.points[n - 1].server &&
        original.points[n - 1].winner === chart.points[n - 1].winner)
  }
  if (match.interruption) {
    const {n, omitted, hits} = match.interruption
    const before = original.points[n - 1], p = chart.points[n - 1]
    if (!p || !reviewedBreaks(chart, p, n) || before?.start !== p.start || before.end !== p.end ||
        before.server !== p.server || before.winner !== p.winner || before.outcome !== p.outcome ||
        before.contacts.length !== omitted.length + hits.length ||
        !omitted.every(t => before.contacts.some(h => h.t === t)) ||
        !before.contacts.filter(h => !omitted.includes(h.t)).every((h, i) =>
          h.t === hits[i]?.[0] && h.player === hits[i][1] && h.shot === hits[i][2])) return false
  }
  if (match.total === 208 && ![21, 134].every(n => untimedFault(chart, chart.points[n - 1], n) &&
    original.points[n - 1]?.firstFault != null && original.points[n - 1]?.contacts[0]?.t === chart.points[n - 1].start)) return false
  return chart.officeReview.agreementPolicy === 'core-v2' && match.gaps.every(({ n, shot, skip: observedOffset, timing }) => {
    const p = chart.points[n - 1], before = original.points[n - 1]
    const skip = observedOffset ?? (shot === 'return' ? 1 : 2)
    if (match.replay && (!replayMatches(match, chart, p, n) || before?.server !== p?.server ||
        before?.winner !== p?.winner || !chart.officeReview.held?.includes(n))) return false
    return hiddenOpening(chart, p, n) && before?.contacts?.[0]?.shot === 'serve' &&
      before.contacts[1]?.shot === 'return' && before.contacts.length === p.contacts.length + skip &&
      before.end === p.end && before.contacts.slice(skip).every((h, i) => {
        const correction = timing?.find(([index]) => index === i)
        return correction ? h.t === correction[1] && p.contacts[i].t === correction[2] : h.t === p.contacts[i].t
      })
  })
}

export function continuation(chart) {
  return cases.find(c => chart.version === '1.4' && chart.matchId === c.id &&
    chart.officeReview?.blind === c.blind && chart.points.length === c.total)
}
export function reviewedOpportunities(chart) {
  // The cut already accounts for missing serves on the three visible returns.
  if (continuation(chart) === miami && chart.source?.sha256 === miami.source)
    return { serves: [66, 83], returns: [66, 83] }
  if (continuation(chart) === madridR32 && chart.source?.sha256 === madridR32.source)
    return { serves: madridR32.gaps.map(g => g.n), returns: [69] }
  if (visibleArchive(chart) !== italy || chart.source?.sha256 !== italy.source) return null
  return { serves: italy.gaps.map(g => g.n), returns: [24] }
}

export function hiddenOpening(chart, p, n) {
  const match = continuation(chart) ?? visibleArchive(chart)
  const gap = match?.gaps?.find(g => g.n === n)
  if (!match || (match.gaps ? !gap : match.point !== n)) return false
  if (!replayMatches(match, chart, p, n)) return false
  const first = p.contacts?.[0]
  if (!first || (gap && (gap.server !== p.server || gap.player !== first.player || gap.shot !== first.shot ||
    (gap.count && (p.contacts.length !== gap.count || p.end !== gap.end))))) return false
  const reply = gap?.shot === 'return'
  if (p.opening && (!reply || !Object.keys(p.opening).every(k =>
    (['returnSide', 'returnType', 'returnDirection', 'returnTechnique'].includes(k) ||
      (match === madridR32 && k === 'returnGlass' && p.opening[k] === gap.glass) ||
      (match === rotterdam && k === 'returnGlass' && p.opening[k] === (n === 74 ? 'after' : 'before')))))) return false
  const timing = gap?.faultAt !== undefined
    ? p.firstFault === gap.faultAt && p.start === gap.faultAt && !p.lets?.length
    : p.firstFault == null && (gap?.letAt !== undefined
      ? p.start === gap.letAt && p.lets?.length === 1 && p.lets[0] === gap.letAt
      : p.start === first.t && !p.lets?.length)
  return chart.source?.sha256 === match.delivery && chart.fullCoverage === false &&
    chart.purpose === 'first-report' && p.incomplete === true && p.reviewed === true &&
    !p.unresolved && !p.ending?.unresolved && p.ending?.checked === true &&
    Number.isInteger(p.server) && first.t === (gap?.start ?? match.start) &&
    (p.contacts?.length >= 2 || (match === madridR32 && n === 45 && p.winner === 'a' &&
      p.outcome === 'unforced' && p.returnFailure === 'long' && p.assistBy == null && p.forcedBy == null) ||
      (match === buenosAires && (n === 38 || n === 67) &&
      p.outcome === 'winner' && p.assistBy == null && p.forcedBy == null &&
      (n === 38 ? p.winner === 'a' && !first.replayOnly : p.winner === 'b' && first.side === 'forehand')) ||
       (match.interruption != null && gap?.count === 1 &&
      reply && p.outcome === 'unforced' && p.returnFailure === 'net' && p.assistBy == null)) &&
    (!match.numbered || (p.contacts.length === 8 && p.contacts[0].shot === 'volley' &&
      p.contacts[0].player === 2 && p.end === 1375.93 && p.observationNumber === n)) &&
    timing &&
    Array.isArray(chart.officeReview.partial) && chart.officeReview.partial.includes(n) &&
    p.contacts.slice(reply ? 1 : 0).every(t => !['serve', 'return'].includes(t.shot) && t.returnType == null) &&
    typeof p.missingOpening === 'string' && p.missingOpening.trim().length >= 20
}

// México's archive numbers every observation individually, without a firstOrdinal.
// Verify the original and the reviewed copy in place, without sorting or renumbering.
export function matchesContinuationOrder(chart, tail) {
  const match = continuation(chart)
  if (match === rotterdam) {
    return tail?.points?.length === 44 && tail.points[30].afterObserved === 100 &&
      tail.points.every((p, i) => p.end === chart.points[i + 70]?.end)
  }
  if (match === miami) {
    return tail?.matchId === miami.id && tail.source?.sha256 === miami.source &&
      tail.points?.length === 76 && tail.points.every((p, i) => {
        const current = chart.points[i + 62], n = i + 63
        // The three reviewed endings include the post touch, the last wall reply
        // and a ball that had already died in the net. One start follows the strike frame.
        const end = n === 79 && p.end === 3178.27 ? 3178.6 :
          n === 93 && p.end === 3778.37 ? 3779.1 :
          n === 98 && p.end === 3936.13 ? 3933.9667 : p.end
        return current.end === end && current.near === p.near && current.winner === p.winner &&
          current.start === (n === 125 && p.start === 4982 ? 4982.17 : p.start ?? miami.gaps.find(g => g.n === n)?.start)
      })
  }
  if (match === madrid) {
    return tail?.matchId === madrid.id && tail.sourceSha256 === madrid.source &&
      tail.nativePointCount === 124 && tail.interruption?.lastFrame === 137581 &&
      tail.interruption?.firstFrameAfter === 137582 && tail.points?.length === 5 &&
      tail.points.every((p, i) => p.start === chart.points[i + 124]?.start && p.server === 0)
  }
  if (match === buenosAires) {
    return tail?.matchId === match.id && tail.source?.sha256 === match.source &&
      tail.firstPoint === 12 && Array.isArray(tail.points) && tail.points.length === 98 &&
      tail.points.reduce((count, p) => count + p.contacts.length, 0) === 987 &&
      tail.points[54].end < 2757.3 && tail.points[55].start === 2768.2 &&
      tail.points[55].outcome === 'double_fault' && chart.points[67]?.outcome === 'double_fault'
  }
  if (!match || !Array.isArray(tail?.points) || tail.points.length !== match.total - match.prefix) return false
  if (match === madridR32) {
    return tail.matchId === match.id && tail.source?.sha256 === match.source &&
      tail.firstOrdinal === match.point && tail.points.every((p, i) =>
        p?.ordinal === i + 12 && chart.points[i + 11]?.ordinal === p.ordinal &&
        p.end === chart.points[i + 11].end && Array.isArray(p.contacts)) &&
      tail.points.reduce((count, p) => count + p.contacts.length, 0) === 532
  }
  if (match.archive) {
    return tail.points.every((p, i) => p?.sequenceNumber === match.point + i &&
      chart.points[match.prefix + i]?.sequenceNumber === match.point + i)
  }
  if (match.linked) return tail.firstPoint === match.point && tail.lastPoint === match.total
  if (!match.numbered) return tail.firstOrdinal === match.point
  if (Object.hasOwn(tail, 'firstOrdinal')) return false
  for (let i = 0; i < tail.points.length; i++) {
    const n = match.point + i
    if (tail.points[i]?.observationNumber !== n || chart.points[n - 1]?.observationNumber !== n) return false
  }
  return true
}

// A repeated diagonal establishes the second delivery, without timing the hidden fault.
export function untimedFault(chart, p, n) {
  const pilot = visibleArchive(chart) === italy ? italy : continuation(chart) === rotterdam ? rotterdam : null
  if (pilot) return n === (pilot === italy ? 26 : 29) && p?.start === (pilot === italy ? 872.3333 : 1107.23) &&
    chart.purpose === 'first-report' && chart.source?.sha256 === pilot.source && chart.fullCoverage === false &&
    chart.officeReview.qualityPolicy === 'weighted-v2' && chart.officeReview.partial.includes(n) &&
    !p.lets?.length && p.firstFault == null && p.firstFaultTimeMissing === true &&
    typeof p.hiddenFirstFault === 'string' && p.hiddenFirstFault.length >= 20 &&
    p.incomplete === true && p.reviewed === true && p.ending?.checked === true && p.server === 1 &&
    p.contacts[0]?.player === p.server && p.contacts[0].shot === 'serve' && p.contacts[0].t === p.start &&
    p.contacts[1]?.shot === 'return'
  // Brussels P35 has an upper bound from the net, not an observed first impact.
  const brussels = n === 35 && chart.matchId === 'dba737fa-3f6b-4b0f-b4f1-38061600e589' && continuation(chart)
  if (brussels) return chart.source?.sha256 === brussels.delivery && chart.purpose === 'first-report' &&
    chart.fullCoverage === false && chart.officeReview.partial?.includes(35) === true &&
    typeof p.hiddenFirstFault === 'string' && p.hiddenFirstFault.length >= 20 &&
    p.firstFaultBound === 1297.23 && p.untimedFaultReason === 'net' &&
    p.firstFault == null && !p.lets?.length && p.incomplete === true && p.server === 3 &&
    p.start === 1304.1333 && p.contacts?.[0]?.player === 3 && p.contacts[0].shot === 'serve' &&
    p.contacts[0].t === p.start && p.contacts[1]?.player === 0 && p.contacts[1].shot === 'return' &&
    p.contacts[1].t === 1305.4 && p.contacts[1].returnType === 'lob' && p.end === 1333.7
  return !!p.hiddenFirstFault && visibleArchive(chart)?.id === '4884d02a-7881-43f9-b3c5-258eb41ff1b2' &&
    ((n === 21 && p.start === 1249.66 && p.server === 3) ||
     (n === 134 && p.start === 5290.52 && p.server === 0)) &&
    chart.source?.sha256 === visibleArchive(chart).delivery &&
    p.incomplete === true && !p.lets?.length && p.firstFault == null &&
    p.contacts[0]?.shot === 'serve' && p.contacts[0].t === p.start
}
