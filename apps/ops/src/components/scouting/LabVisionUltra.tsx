import {shots, type Shot} from '@/lib/scouting/shots'
import styles from './MethodologyGuide.module.css'

const groups = [
  ['Serve & return', ['serve', 'return']],
  ['Overheads & attacking wall shots', ['smash', 'vibora', 'bandeja', 'bajada', 'rulo', 'gancho']],
  ['At the net', ['volley', 'block', 'half_volley', 'drop']],
  ['Ground & defence', ['groundstroke', 'lob', 'chiquita', 'wall', 'contrapared']],
  ['Other visible strokes', ['other']],
] as const satisfies readonly (readonly [string, readonly Shot[]])[]

export default function LabVisionUltra() {
  return <>
    <div className={styles.intro}>
      <span className={styles.eyebrow}>LabVision Ultra · Counting rules 1.3</span>
      <h3>How we count a point from video</h3>
      <p>Start in Codex with the match video and an unscouted match ID. Confirm the four players, partners, court ends, serving order, scoring rule and video clock. Skip replays, warmups and breaks. Count a rally that spans two clips once.</p>
    </div>
    <details className={styles.intro}>
      <summary>Serve and return · optional observations</summary>
      <p>Use the first floor bounce of the serve that starts play. Divide the 5 m box into equal thirds from the centre line toward the glass (T, middle, wide). Measure depth in thirds of the 6.95 m from the net. Record both distances in metres only when visible and calibrated. If the bounce is hidden, use the incoming path only when the plausible landing range stays within one third. Leave estimated coordinates and depth blank. Mark uncertain directions unknown. Leave unobserved fields blank.</p>
      <p>Record body pressure relative to the receiver and actual side glass contact separately. The first fault marks a second serve. Record reasons for each fault separately. Lets repeat the attempt. Double faults have no live placement or return.</p>
      <p>For the first reply, record forehand or backhand, low ball or lob, drive, block, slice, chiquita or other technique, direction (parallel, middle or cross-court), depth in thirds of the 10 m half and contact before or after glass. Use the existing outcome for winners and errors. A third shot indicates a return in play.</p>
      <p>All details are optional in manual scouting. Report observed counts and coverage. Exclude unknown placements from directional percentages.</p>
    </details>
    <div className={styles.explainGrid}>
      <article><span className={styles.eyebrow}>01 · Direct finish</span><h4>Winner</h4>
        <p>The shot ends play directly. Check for a touch or deflection in slow motion. A missed swing alone cannot tell us whether the ball was playable.</p></article>
      <article><span className={styles.eyebrow}>02 · Manageable reply</span><h4>Unforced error (UE)</h4>
        <p>A player at this level had enough time, balance and reach for a routine reply. Execution or shot choice cost them the point. A balanced volley into the net is a typical example.</p></article>
      <article><span className={styles.eyebrow}>03 · Under pressure</span><h4>Forced error (FE)</h4>
        <p>Pace or placement took away time, balance or reach. Check contact height and recovery distance. A stretched block into the net after a drive at the feet can be forced. Credit the opponent who created the pressure only when identifiable.</p></article>
      <article><span className={styles.eyebrow}>04 · Service error</span><h4>Double fault</h4>
        <p>Charge the server once for two failed serves. Record first faults and lets separately. Choose one outcome per point. Flag doubtful calls for review before completing the match.</p></article>
    </div>
    <div className={styles.sequence}>
      <h4>When does a teammate earn an assist?</h4>
      <div><b>Serve wide</b><span>→</span><b data-opponent>Short return</b><span>→</span><b>Partner wins</b></div>
      <p>Look at the last three hitters. Confirm that the teammate’s setup drew the weak reply that opened the court. A routine exchange earns no automatic credit. Count one winner and at most one assist. Player Impact v1.5 splits the base credit equally (+0.5 each).</p>
    </div>
    <section className={styles.definitions} aria-label="LabVision Ultra recording rules">
      <details open><summary>Manual scouting · optional details</summary>
        <p>In Pro or Expert, select Forehand or Backhand in the stroke picker. Select the same side again to clear it. With quick save enabled, choose the side first. A blank side stays unknown.</p>
        <p>For earlier shots, start in Expert and tap the hitter after each contact, starting with the return. Use the pair swap controls when partners change lanes. Open LabVision Ultra in the point dialog to add serve details, earlier strokes, confidence, observations or measured movement. The previous and finishing strokes have their own controls.</p>
        <p>Review side coverage and the contact log under Points &amp; shots. A matching tap and finishing stroke count once. Missing observations stay blank. Use the same definitions in manual and video scouting.</p>
      </details>
      <details open><summary>Every contact · {Object.keys(shots).length} shot classifications</summary>
        <p>Record time, hitter, court order, shot and confidence. Add forehand or backhand when visible. Count the serve in play once. Live scouting taps begin with the return.</p>
        {groups.map(([group, keys]) => <p key={group}><b>{group}</b> · {keys.map(key => shots[key]).join(' · ')}</p>)}
        <p>Keep a lobbed return as Return with subtype lob. The other subtype is low. Tag a failed return as net, long, wide, wall, miss or unclear. Reserve Other for a visible stroke outside the menu. Leave unseen details unknown.</p>
      </details>
      <details><summary>Smash attempts, recoveries & net cords</summary>
        <p>Count each distinct smash once, including those returned into play. Link a finishing smash to its original attempt. Tag power, X3 or soft when clear. Only a power smash winner can earn X4. Keep other overheads separate.</p>
        <p>For effectiveness, divide smash winners plus errors on the opponent’s immediate reply by all attempts. Two winners and one immediate error from five attempts give 3/5 (60%). Leave the rate blank with zero attempts.</p>
        <p>Record outside-court attempts even if unsuccessful. Distinguish outside recovery winners from smash recovery winners. Mark net touches and lucky or unlucky net cords when visible.</p>
      </details>
      <details><summary>Player switches, changes of ends & speed</summary>
        <p>Follow player identities across crossings and camera cuts. Track the four positions from left to right on the far side, then the near side. Log partner switches separately from changes of ends.</p>
        <p>Calibrate the 10 × 20 m court. Sample feet five times per second in play and measure straight-line displacement over one second. Report km/h and coverage. Exclude cuts, gaps and uncertain crossings.</p>
      </details>
      <details><summary>Scoring, independent review & publication</summary>
        <p>Replay the score and check each server. In v1.5 a winner earns +1 before any assist split. A UE or double fault costs 1. An FE costs 0.5 and its identified creator earns 0.5. Apply only the highest pre-point weight, from regular ×1 to break, Star Point or tiebreak ×1.5, set ×2 or match ×2.5.</p>
        <p>Resolve uncertain points and freeze the video chart before opening any benchmark. Compare outcomes, hitters, shots and subtypes separately. The live scout and Lab Fusion can both contain errors. Review disagreements against the video.</p>
        <p>Recheck the match ID, roster, final score and full coverage. Stop if a draft, saved scout or conflict exists. Create the first report and verify it in the viewer. Keep the original frozen chart. The report shows recorded stroke sides, individual contacts and measured movement separately from Lab Fusion.</p>
      </details>
    </section>
  </>
}
