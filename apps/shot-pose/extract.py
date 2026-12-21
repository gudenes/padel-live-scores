"""Private offline crop analyzer. No input URLs, storage or database credentials."""

import json
import subprocess as sp
from fractions import Fraction

import cv2 as cv
import numpy as np
import onnxruntime as ort
from motion import (
    CUTOFF,
    POINTS,
    STEPS,
    Unusable,
    features,
    length,
    locate,
    normalized,
    phase_values,
)

EDGES = [
    (5, 6),
    (5, 7),
    (7, 9),
    (6, 8),
    (8, 10),
    (5, 11),
    (6, 12),
    (11, 12),
    (11, 13),
    (12, 14),
    (13, 15),
    (14, 16),
]
INPUT = [
    "-v",
    "error",
    "-nostdin",
    "-protocol_whitelist",
    "file,pipe",
    "-f",
    "mov",
    "-enable_drefs",
    "0",
    "-use_absolute_path",
    "0",
]


def session(model):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    cv.setNumThreads(1)
    return ort.InferenceSession(
        str(model), sess_options=options, providers=["CPUExecutionProvider"]
    )


def infer(model, frame, last):
    h, w = frame.shape[:2]
    size = 448
    z = size / max(w, h)
    tw, th = round(w * z), round(h * z)
    x, y = (size - tw) // 2, (size - th) // 2
    im = np.full((size, size, 3), 114, "uint8")
    im[y : y + th, x : x + tw] = cv.resize(frame, (tw, th))
    tensor = (
        np.ascontiguousarray(im[:, :, ::-1].transpose(2, 0, 1)[None], dtype="float32")
        / 255
    )
    det = model.run(None, {"images": tensor})[0][0].T
    candidates = det[det[:, 4] >= 0.5]
    if not len(candidates):
        return 0.0, np.zeros((17, 3)), last, False
    centers = candidates[:, :2]
    dim = np.maximum(candidates[:, 2:4], 1)
    quality = candidates[:, 4] * np.sqrt(dim.prod(1))
    if last is not None:
        distance = np.linalg.norm(centers - last[:2], axis=1) / max(24, last[3])
        quality /= 1 + 3 * distance
    else:
        quality /= 1 + np.linalg.norm(centers - size / 2, axis=1) / size
    best = candidates[np.argmax(quality)]
    # Multiple anchors on a single person are not multiple players.
    other = (np.linalg.norm(centers - best[:2], axis=1) > 0.38 * best[3]) & (
        dim[:, 1] > 0.58 * best[3]
    )
    p = best[5:].reshape(17, 3).astype(float)
    p[:, :2] = (p[:, :2] - [x, y]) / [tw / w, th / h]
    p[(p[:, 0] < 0) | (p[:, 0] >= w) | (p[:, 1] < 0) | (p[:, 1] >= h), 2] = 0
    return float(best[4]), p, best[:4].copy(), bool(other.any())


def draw(frame, p, hand):
    q = np.round(p[:, :2]).astype(int)
    valid = p[:, 2] >= CUTOFF
    for a, b in EDGES:
        if valid[a] and valid[b]:
            color = (60, 215, 255) if b % 2 == int(hand == "left") else (192, 255, 53)
            for ink, width in [((39, 37, 11), 5), (color, 3)]:
                cv.line(frame, q[a], q[b], ink, width, cv.LINE_AA)
    for k in range(5, 17):
        if valid[k]:
            cv.circle(frame, q[k], 5, (22, 32, 28), -1, cv.LINE_AA)
            cv.circle(frame, q[k], 3, (255, 255, 255), -1, cv.LINE_AA)


def probe(video):
    try:
        info = json.loads(
            sp.check_output(
                [
                    "ffprobe",
                    "-v",
                    "error",
                    "-protocol_whitelist",
                    "file,pipe",
                    "-f",
                    "mov",
                    "-select_streams",
                    "v:0",
                    "-show_entries",
                    "stream=width,height,avg_frame_rate:stream_side_data=rotation:format=duration",
                    "-of",
                    "json",
                    str(video),
                ],
                timeout=15,
                stderr=sp.DEVNULL,
            )
        )
        stream = info["streams"][0]
        w, h = stream["width"], stream["height"]
        if abs(stream.get("side_data_list", [{}])[0].get("rotation", 0)) % 180 == 90:
            w, h = h, w
        duration = float(info["format"]["duration"])
        fps = min(
            Fraction(30), Fraction(stream["avg_frame_rate"]).limit_denominator(1001)
        )
        if (
            min(w, h) < 64
            or w * h > 9_000_000
            or fps < 5
            or not 0.25 <= duration <= 30.05
        ):
            raise ValueError()
    except (
        ValueError,
        KeyError,
        IndexError,
        ZeroDivisionError,
        sp.SubprocessError,
    ) as err:
        raise Unusable(
            "Use a playable MP4, 5 fps or more, up to 4K and 30 seconds."
        ) from err
    ratio = min(1.0, 960 / max(w, h))
    return max(2, round(w * ratio / 2) * 2), max(2, round(h * ratio / 2) * 2), fps


def analyze(model, folder, shot, hand):
    video = folder / "input.mp4"
    w, h, rate = probe(video)
    fps = float(rate)
    vf = f"fps={rate},scale={w}:{h},setsar=1"
    raw = []
    last = None
    multi = 0
    decode = [
        "ffmpeg",
        *INPUT,
        "-threads",
        "2",
        "-i",
        str(video),
        "-map",
        "0:v:0",
        "-an",
        "-vf",
        vf,
        "-t",
        "30",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "bgr24",
        "pipe:1",
    ]
    encode = [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "rawvideo",
        "-s",
        f"{w}x{h}",
        "-pix_fmt",
        "bgr24",
        "-framerate",
        str(rate),
        "-i",
        "pipe:0",
        "-an",
        "-c:v",
        "libx264",
        "-threads",
        "2",
        "-crf",
        "20",
        "-preset",
        "veryfast",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        str(folder / "overlay.mp4"),
    ]
    with (
        sp.Popen(decode, stdout=sp.PIPE, stderr=sp.DEVNULL) as reader,
        sp.Popen(encode, stdin=sp.PIPE, stderr=sp.DEVNULL) as writer,
    ):
        try:
            while True:
                data = reader.stdout.read(w * h * 3)
                if not data:
                    break
                if len(data) != w * h * 3 or len(raw) >= 901:
                    raise Unusable("Incomplete video frames. Export the clip again.")
                frame = np.frombuffer(data, dtype=np.uint8).reshape(h, w, 3).copy()
                conf, p, last, ambiguous = infer(model, frame, last)
                multi += int(ambiguous)
                raw.append((conf, p))
                draw(frame, p, hand)
                writer.stdin.write(frame.tobytes())
        finally:
            reader.stdout.close()
            writer.stdin.close()
        if reader.wait() or writer.wait() or not raw:
            raise Unusable("Cannot decode this MP4. Try an H.264 export.")
    pts = np.stack([r[1] for r in raw])
    scale = length(pts)
    indices, flags = locate(pts, fps, hand, shot, scale)
    if multi > len(raw) * 0.08:
        flags.append("Multiple players visible. Verify the selected player")
    vals = [features(p, scale, hand) for _, p in raw]
    poses = [normalized(p, w, h) for _, p in raw]
    samples = [phase_values(vals, i) for i in range(len(raw))]
    chosen = [
        phase_values(vals, i, shot == "Bandeja" and k == 2)
        for k, i in enumerate(indices)
    ]
    if not any(v is not None for row in chosen for v in row):
        raise Unusable("No usable phase measurements. Show the entire player.")
    times = [round(i / fps, 6) for i in indices]
    rows = [
        {
            "frame": i,
            "local_s": round(i / fps, 6),
            "person": round(conf, 4),
            "xyc": p.round(4).tolist(),
            "pose": poses[i],
            "values": samples[i],
            "raw_values": vals[i],
        }
        for i, (conf, p) in enumerate(raw)
    ]
    track = {
        "model": "yolo26s-pose",
        "version": 1,
        "rate": str(rate),
        "frames": len(raw),
        "hand": hand,
        "shot": shot,
        "display_size": [w, h],
        "cutoff": CUTOFF,
        "keypoints": POINTS,
        "median_torso_px": round(scale, 4),
        "phase_frames": dict(zip(STEPS, indices)),
        "measures": [
            "wrist_above_shoulder_T",
            "right_knee_deg",
            "ankle_span_T",
            "hitting_elbow_deg",
        ],
        "warnings": flags,
        "frames_data": rows,
    }
    (folder / "track.json").write_text(
        json.dumps(track, allow_nan=False, separators=(",", ":"))
    )
    result = {
        "times": times,
        "poses": [poses[i] for i in indices],
        "values": chosen,
        "warnings": flags,
        "frames": len(raw),
        "rate": fps,
    }
    (folder / "result.json").write_text(json.dumps(result, allow_nan=False))
    poster = sp.check_output(
        [
            "ffmpeg",
            *INPUT,
            "-threads",
            "2",
            "-i",
            str(video),
            "-map",
            "0:v:0",
            "-vf",
            vf + ",select=eq(n\\," + str(indices[2]) + ")",
            "-frames:v",
            "1",
            "-f",
            "image2pipe",
            "-c:v",
            "png",
            "pipe:1",
        ],
        timeout=30,
        stderr=sp.DEVNULL,
    )
    image = cv.imdecode(np.frombuffer(poster, np.uint8), cv.IMREAD_COLOR)
    cv.imwrite(str(folder / "poster.webp"), image, [cv.IMWRITE_WEBP_QUALITY, 75])
    return result
