import {shotTypes} from './annotations'

/** Review rubric only. Training mappings remain owned by training.ts. */
export const taxonomyVersion = 'padel-shot-review-v1'
export const taxonomyStatus = 'draft-human-validation-required' as const
export const shotReviewGuidelines = [
  'This is a draft annotation rubric. Suggestions require human review; the rubric does not establish evaluator accuracy.',
  'Ground labels in visible contact and the surrounding sequence. A still image cannot establish a bounce sequence, swing path or outgoing trajectory.',
  'Separate directly observed cues from interpretations. Do not claim measured speed, force, spin or three-dimensional contact from image appearance.',
  'Choose the most specific existing label supported by the evidence. When labels overlap or decisive evidence is missing, abstain and explain what is missing.',
  'Keep the original annotation and the existing model class mapping separate. Overhead is a model aggregate, not a new annotation leaf label.',
  'Gender, level, player identity and detector confidence are not visual proof of a shot type and do not change these definitions.',
] as const
export type ShotLabel = (typeof shotTypes)[number]
export type ShotDefinition = {
  name: ShotLabel
  family: 'Serve' | 'Groundstroke' | 'Volley' | 'Lob' | 'Overhead' | 'Wall play' | 'Control' | 'Unresolved'
  definition: string
  distinguishFrom: string
  evidence: string
}

export const shotDefinitions: readonly ShotDefinition[] = [
  {name:'Unknown',family:'Unresolved',definition:'The available evidence does not establish a shot type.',distinguishFrom:'Other requires a visible, identifiable shot outside the existing labels. Unknown is an abstention, not a training class.',evidence:'Use when contact, hitter, bounce sequence or trajectory is hidden or contradictory; state the missing evidence.'},
  {name:'Serve',family:'Serve',definition:'The stroke that puts the ball into play at the start of a point.',distinguishFrom:'A low forehand during a rally is not necessarily a serve. Do not infer serve legality or first/second attempt from pose alone.',evidence:'Point-start context, preparation and bounce before contact, the server and receiving side.'},
  {name:'Groundstroke',family:'Groundstroke',definition:'A forehand or backhand after a court bounce, without a more specific supported shot label.',distinguishFrom:'Volley occurs before a court bounce; Lob requires a high trajectory; Chiquita requires a visible low ball directed toward the opponents’ feet. Preserve side as a separate attribute.',evidence:'Frames before contact establishing the bounce, contact height and outgoing trajectory.'},
  {name:'Volley',family:'Volley',definition:'A forehand or backhand struck before the incoming ball bounces on the court, without a more specific supported label.',distinguishFrom:'Net position alone does not establish a volley. Distinguish an overhead, a defensive Block and a bounced Groundstroke using the sequence.',evidence:'Incoming trajectory and absence of a court bounce immediately before contact; hitter and contact.'},
  {name:'Lob',family:'Lob',definition:'A shot sent on a high, arcing outgoing trajectory over or toward the space above the opponents.',distinguishFrom:'A low contact or lifted racket alone does not prove a lob. It can be struck after a bounce or as a volley; use trajectory to resolve the primary label.',evidence:'Contact plus enough outgoing ball flight to see the high arc relative to opponents.'},
  {name:'Smash',family:'Overhead',definition:'An attacking overhead hit with a forceful, generally downward outgoing trajectory.',distinguishFrom:'Do not assign Smash to every high contact; compare Bandeja, Vibora, Gancho and Rulo. Speed or spin cannot be established from one pose.',evidence:'Preparation, high contact, swing and follow-through, and outgoing trajectory; do not require a winning outcome.'},
  {name:'Bandeja',family:'Overhead',definition:'A controlled overhead with a relatively open racket face and sweeping action, commonly used to retain net position.',distinguishFrom:'Vibora has a more pronounced lateral whipping action; Smash is more directly attacking. If those cues are hidden, abstain on the subtype.',evidence:'Several frames of preparation, contact beside/above the head, racket path and follow-through; trajectory supports the judgment.'},
  {name:'Vibora',family:'Overhead',definition:'An overhead with a pronounced lateral whipping action and attacking, lower outgoing trajectory.',distinguishFrom:'Distinguish from Bandeja through visible racket path and follow-through, not outcome alone. Do not claim observed spin when it is not visible.',evidence:'Clear arm/racket motion around contact and follow-through, with outgoing flight when available.'},
  {name:'Chiquita',family:'Control',definition:'A controlled low shot directed toward the feet of opponents near the net.',distinguishFrom:'A generic slow Groundstroke is insufficient; the target and low trajectory must be visible. A high ball over opponents is a Lob.',evidence:'Outgoing flight, opponents’ positions and the ball’s low arrival near their feet.'},
  {name:'Block',family:'Control',definition:'A defensive redirection of an incoming ball using a short, compact racket action.',distinguishFrom:'Distinguish from a regular Volley or Groundstroke through the compact defensive action; a single still cannot show swing length.',evidence:'Incoming ball, contact and a short sequence showing limited preparation and follow-through.'},
  {name:'Bajada',family:'Wall play',definition:'An attacking shot played after the incoming ball rebounds from the back glass, typically from a high contact.',distinguishFrom:'The preceding back-glass rebound distinguishes it from a normal Groundstroke or overhead. Contrapared strikes the ball into the hitter’s own glass.',evidence:'Visible incoming back-glass rebound, contact and attacking outgoing ball; high contact alone is insufficient.'},
  {name:'Gancho',family:'Overhead',definition:'A reaching overhead with a hooked arm/racket action, used for a ball above or behind the hitter.',distinguishFrom:'Do not infer the subtype from reaching posture alone; distinguish the hook-shaped motion from Smash, Bandeja and Vibora.',evidence:'Several frames showing contact relative to the body and the hooked swing path.'},
  {name:'Rulo',family:'Overhead',definition:'An overhead with a rolling/topspin-style action, commonly directed toward the side fence.',distinguishFrom:'Fence direction alone does not establish Rulo; distinguish the visible rolling action from a flat Smash. Do not invent spin from a still image.',evidence:'Racket action around contact plus outgoing flight; if those are hidden, retain uncertainty about the subtype.'},
  {name:'Contrapared',family:'Wall play',definition:'A shot deliberately struck into the hitter’s own back glass so that the rebound returns toward the opponents.',distinguishFrom:'Bajada is played after an incoming glass rebound. A ball merely passing near glass is not enough.',evidence:'Contact, outgoing impact on own back glass and the subsequent rebound direction.'},
  {name:'Other',family:'Unresolved',definition:'A visible, identifiable shot that the existing concrete labels do not describe.',distinguishFrom:'Use Unknown when the evidence is insufficient. Other is not permission to invent a new label or silently change the training taxonomy.',evidence:'Describe the visible action and explain why existing labels do not fit; request human review.'},
]

export type SupportedLeafLabel = Exclude<ShotLabel, 'Unknown' | 'Other'>
export const supportedLeafLabels: readonly SupportedLeafLabel[] = shotTypes.filter(
  (label): label is SupportedLeafLabel => label !== 'Unknown' && label !== 'Other',
)

export function isSupportedLeafLabel(value: unknown): value is SupportedLeafLabel {
  return typeof value === 'string' && supportedLeafLabels.some(label => label === value)
}

export function getShotDefinition(value: unknown): ShotDefinition | undefined {
  return shotDefinitions.find(definition => definition.name === value)
}

export function validateSupportedLeafLabel(value: unknown): SupportedLeafLabel {
  if (!isSupportedLeafLabel(value)) throw Error('Choose an existing concrete shot label; use the review verdict to abstain.')
  return value
}
