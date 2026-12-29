// Allow only a reviewed archive paired with the verified video and tracking job.
// The season rollup has its own explicit list of eligible archive digests.
export type Release = {
  match: string
  digest: string
  freeze: string
  revision: number
  points: number
  video: string
  source: string
  etagHash: string
  bytes: number
  job: string
  setup: string
  manifest: string
  calls: Record<number, string>
  details: Record<number, string>
  obscured: number[]
  verifiedWindowStarts?: readonly number[]
}

const r32: Release = {
  // Operator accepted the best-supported readings for this exact digest.
  // Keep the original held list and independent quality evidence intact.
  calls: {
    4: 'Possible Tapia touch near his shin',
    12: 'Pressure on Guichard’s lob was difficult to judge',
    21: 'Possible Blanqué touch at his feet',
    32: 'Tapia may have reached the ball after the second bounce',
    41: 'Blanqué and Guichard’s rackets overlap',
    69: 'Possible Guichard touch on Tapia’s smash',
    72: 'The second bounce is difficult to see',
    93: 'Possible Guichard touch in the corner',
    97: 'Blanqué’s racket and body overlap',
    120: 'Tapia may have touched the ball before the second bounce',
  },
  details: { 35: 'Racket side unknown on the final shot' },
  match: '15cb140c-58a4-4285-b8a4-cbc1f7318734',
  digest: '118a295dba422e09d2657fd54f497f86cebc5d6c6903618285cdfce2b07e56fc',
  freeze: '76d388dc0799dc553997a297eb3ca404f5f79d049d605e28e018e4d8319d707c',
  video: '62d5ce03-a624-5959-bc9a-47ba19f73611',
  source: '0a5b383d4973fb1d1aa170f0a75f965498d3cef17d690644dd94855b7c37ebf5',
  etagHash: '6dcaf8a470861c7a08602c2d68ed8e42d627cfcb36e614e024e089e0f8d7c978',
  bytes: 1539203340,
  job: '6f3481c3-a0e1-5b50-b1f5-5c7b53c4e9c5',
  setup: '2f50c77f466f637d1676f24b2bf5d3691732f4de124ea060fd7db2cc4c236d4e',
  manifest: 'bb72504531de2a5ebaa5e246afa8d7310df741c3c90863e9313154921304418b',
  revision: 2,
  points: 129,
  obscured: [27, 59, 69],
}

const r16: Release = {
  match: "0d298c57-6016-40f0-9ba3-25c766d8273e",
  digest: "4a376c5398d7b01392efc3c975b7b560bf07fb8b9a160e3a86bb368bc47c1d8b",
  freeze: "0a14bf4fb7f654380294ff5599b040f8afaea51d04b0494a00146a506802848b",
  video: "bc09b8b3-88a8-52e6-84ba-68ee1b3c5668",
  source: "efdc5803b00694d46ce7868508cbda0e762830e206be5015a6d62f77ea22a429",
  etagHash: "932f8e768255af6120334108e27d14a55da6343bc8062d7075fb649d55ba1418",
  bytes: 2064282027,
  job: "76463163-bdff-5702-8ee6-979e29243501",
  setup: "c57f2a4c20dbbb3beba6612fe11100bf0a6abf3aa746369a5e6398bcbe701d8e",
  manifest: "67bfde16a4dbda45a03d957a2d4261f9089433d9c97f3c46730b3486c3846a8f",
  revision: 1,
  points: 170,
  // This frozen chart marked every window checked but omitted the gap field.
  // Only these six windows have no reviewed service cut.
  verifiedWindowStarts: [0, 1200, 1800, 2400, 3000, 5400],
  obscured: [16, 112, 123, 124, 144, 147, 150, 154],
  calls: {
    11: "Bautista drives down into Tapia at point blank range. A defensive deflection is possible but the body masks contact. No extra hit counted.",
    29: "Coello punches through the middle. Bautista turns after the fast bounce and swings late.",
    31: "Bautista takes the short lift early and the kick crowds Coello.",
    32: "Bautista punches the return away, Tapia cannot control the bounce.",
    34: "Coello drops low against the firm attack from Campagnolo. A failed block appears likely.",
    40: "Campagnolo redirects into the gap, Tapia spins but appears to miss.",
    52: "Bautista drives down from close to the net. Tapia reaches high but the ball appears to pass above his racket.",
    65: "Bautista drives directly into Coello’s body. No verified racket reply.",
    74: "Bautista punches high toward Coello, ball carries past and up at the rear.",
    87: "Coello hits into the far corner. Campagnolo tries a behind-the-back pickup that appears to miss.",
    89: "Campagnolo leaps by the side opening and drives the rebound down close to Tapia, who jumps in the way.",
    92: "Campagnolo keeps up the volley pressure. Last drive goes straight at Tapia, who turns away.",
    103: "Tapia attempts a hook over his shoulder but fails to send it across. He had time to let the lob bounce.",
    105: "Coello closes on the left and angles it behind Campagnolo, who slides into the rear court and cannot keep his scoop alive.",
    110: "Bautista takes the counter off the side early and Coello is wrong-footed, leaving the ball to die in the left corner.",
    120: "Campagnolo drives the high wall ball sharply across, Coello turns late and appears to scoop only after the second bounce.",
    123: "Tapia tries a half volley off a very high lob and the ball shoots up without reaching the net. He had time to set up or take the wall.",
    124: "Tapia drives the lob back with height and Bautista swings after the rebound without appearing to change its path.",
    130: "Campagnolo angles the volley sharply to the right past Tapia’s lunge.",
    145: "Bautista drives down the line and Coello is too late on the stretch.",
    146: "Bautista opens the angle after the back glass and Tapia at full extension appears to redirect the ball into the mesh.",
    161: "Bautista powers the second-serve lob past Coello’s lunge."
  },
  details: {
    111: "Racket side unknown on shot 8",
    122: "Racket side unknown on shot 10",
    127: "Racket side unknown on shots 4 and 6"
  }
}

export const reviewedReleases: readonly Release[] = [r32, r16]

// A localized interruption always wins. Never turn unknown coverage into
// reviewed time for another revision, an unchecked segment or an explicit gap.
export function reviewedWindow<T extends { start: number; checked?: boolean; gap?: boolean }>(
  window: T, interrupted: boolean, release: Release,
) {
  if (interrupted) return { ...window, gap: true }
  if (window.checked && window.gap == null && release.verifiedWindowStarts?.includes(window.start)) {
    return { ...window, gap: false }
  }
  return window
}
