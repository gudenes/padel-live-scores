"""COCO-17 phase suggestions for a single cropped padel repetition."""

import numpy as np

STEPS = ["Ready", "Set", "Strike window", "Finish", "After"]
POINTS = [
    "nose",
    "left_eye",
    "right_eye",
    "left_ear",
    "right_ear",
    "left_shoulder",
    "right_shoulder",
    "left_elbow",
    "right_elbow",
    "left_wrist",
    "right_wrist",
    "left_hip",
    "right_hip",
    "left_knee",
    "right_knee",
    "left_ankle",
    "right_ankle",
]
CUTOFF = 0.70


class Unusable(ValueError):
    pass


def interpolate(a, mask):
    good = np.flatnonzero(mask)
    if len(good) < 3:
        raise Unusable(
            "Too few visible joints. Use a single player with the hitting arm in view."
        )
    return np.stack(
        [np.interp(np.arange(len(a)), good, col[good]) for col in a.T], axis=1
    )


def smooth(a, frames):
    # Interpolation and temporal smoothing are used only to locate events.
    if frames < 1:
        return a
    kernel = np.hanning(2 * frames + 3)[1:-1]
    return np.apply_along_axis(
        lambda row: np.convolve(
            np.pad(row, frames, mode="edge"), kernel / kernel.sum(), "valid"
        ),
        0,
        a,
    )


def locate(p, fps, hand, shot, torso):
    n = len(p)
    if n < 11:
        raise Unusable(
            "Too few frames. Include the preparation and recovery in one clip."
        )
    wrist = 9 if hand == "left" else 10
    q = p[:, :, :2] / torso
    visible = p[:, :, 2] >= CUTOFF
    seen = visible[:, wrist]
    if seen.sum() < max(5, fps * 0.12):
        raise Unusable(
            "Hitting wrist is hidden. Use a clearer angle or check the selected hand."
        )
    radius = max(1, round(0.046 * fps))
    shoulders = interpolate(q[:, 5:7].mean(1), visible[:, [5, 6]].all(1))
    path = smooth(interpolate(q[:, wrist], seen) - shoulders, radius)
    speed = smooth(np.linalg.norm(np.gradient(path, axis=0), axis=1) * fps, radius)
    idx = np.arange(n)
    overhead = shot in ("Smash", "Bandeja")
    volley = "volley" in shot.lower()
    margin = max(3, min(n // 5, round(0.18 * fps)))
    eligible = (idx >= margin) & (idx < n - margin)
    confidence = smooth(seen.astype(float), max(1, round(0.10 * fps)))
    peak = np.percentile(speed[eligible], 98)
    if peak < 0.65 or np.linalg.norm(np.ptp(path, axis=0)) < 0.28:
        raise Unusable(
            "No distinct swing detected. Check the hand and trim to one complete shot."
        )
    motion = np.minimum(speed / max(peak, 0.01), 1.3)
    height = -path[:, 1]
    reach = np.clip(np.linalg.norm(path, axis=1), 0, 1.6)
    if overhead:
        # Overhead contact is more likely near maximum reach than on the downswing.
        score = 0.52 * motion + 0.76 * np.clip(height, -0.5, 1.6) + 0.20 * reach
    elif volley:
        score = 0.56 * motion + 0.58 * reach
    else:
        score = motion + 0.14 * reach - 0.21 * np.maximum(height, 0)
    score *= 0.6 + 0.4 * confidence
    score *= 1 - 0.22 * np.minimum(1, np.abs(idx / n - 0.54) * 2)
    impact = int(np.argmax(np.where(eligible, score, -np.inf)))

    # Look for the slower turning points on either side of the main swing.
    def choose(lo, hi, cost):
        return int(lo + np.argmin(cost[lo : hi + 1]))

    def side(sign):
        gap = (idx - impact) * sign / fps
        target = 0.23 if volley else 0.35
        valid = (gap >= 0.11) & (gap <= 0.75) & (idx >= 2) & (idx < n - 2)
        if not valid.any():
            return impact // 2 if sign < 0 else (impact + n) // 2
        cost = 0.41 * motion + 1.45 * np.abs(gap - target) + 0.22 * (1 - confidence)
        return int(np.argmin(np.where(valid, cost, np.inf)))

    prep, finish = side(-1), side(1)
    first = max(0, prep - round(1.7 * fps))
    last = min(n - 1, finish + round(1.5 * fps))
    quiet = 0.4 * motion + 0.22 * (1 - confidence)
    ready = choose(first, prep - 1, quiet + abs((idx - first) / fps - 0.22))
    after = choose(finish + 1, last, quiet + abs((last - idx) / fps - 0.20))
    phases = [ready, prep, impact, finish, after]
    flags = []
    if confidence[impact] < 0.78 or not seen[impact]:
        flags.append("Hitting wrist obscured near strike")
    if not visible[impact, [11, 12, 13, 14, 15, 16]].all():
        flags.append("Partial lower-body tracking at strike")
    if (
        eligible & (abs(idx - impact) > 0.55 * fps) & (score > 0.80 * score[impact])
    ).any():
        flags.append("Multiple possible swings")
    if n / fps > 6 or n / fps < 1 or impact in [margin, n - 1 - margin]:
        flags.append("Check clip boundaries")
    if overhead and height[impact] < 0.15:
        flags.append("Unclear overhead reach")
    return phases, flags


def length(p):
    valid = (p[:, [5, 6, 11, 12], 2] >= CUTOFF).all(1)
    torso = np.linalg.norm(p[:, 5:7, :2].mean(1) - p[:, 11:13, :2].mean(1), axis=1)
    if valid.sum() < 3 or np.median(torso[valid]) < 8:
        raise Unusable("Cannot estimate torso length. Show shoulders and hips clearly.")
    return float(np.median(torso[valid]))


def features(p, scale, hand):
    q = p[:, :2]

    def have(*k):
        return (p[list(k), 2] >= CUTOFF).all()

    def angle(a, b, c):
        if not have(a, b, c):
            return None
        u, v = q[a] - q[b], q[c] - q[b]
        norm = np.linalg.norm(u) * np.linalg.norm(v)
        if norm < 1e-8:
            return None
        return round(float(np.degrees(np.arccos(np.clip(u @ v / norm, -1, 1)))), 1)

    def distance(x, *k):
        v = float(x / scale)
        return round(v, 3) if have(*k) and abs(v) <= 10 else None

    shoulder, wrist = (5, 9) if hand == "left" else (6, 10)
    return [
        distance(q[shoulder, 1] - q[wrist, 1], shoulder, wrist),
        angle(12, 14, 16),
        distance(abs(q[15, 0] - q[16, 0]), 15, 16),
        angle(shoulder, shoulder + 2, wrist),
    ]


def phase_values(values, frame, hide_elbow=False):
    result = []
    for k in range(4):
        window = [
            v[k] for v in values[max(0, frame - 2) : frame + 3] if v[k] is not None
        ]
        if len(window) < 3 or values[frame][k] is None or (hide_elbow and k == 3):
            result.append(None)
        else:
            result.append(round(float(np.median(window)), 4))
    return result


def normalized(points, w, h):
    side = max(w, h)
    return [
        [round((x + (side - w) / 2) / side, 4), round((y + (side - h) / 2) / side, 4)]
        if conf >= CUTOFF
        else None
        for x, y, conf in points
    ]
