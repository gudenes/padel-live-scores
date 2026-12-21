"""Run against the existing private library without copying media into git."""

import json
import sys
from pathlib import Path

import numpy as np
from motion import STEPS, Unusable, length, locate


def evaluate(folder):
    errors = []
    clips = json.loads((folder / "Admin-import.json").read_text())["clips"]
    for clip in clips:
        key = clip["id"]
        if clip["scope"] == "Hold":
            continue
        data = json.loads(
            (
                (folder if key.startswith("EX") else folder.parent)
                / "Data"
                / (key + ".json")
            ).read_text()
        )
        rows = data["frames_data"]
        p = np.array([r["xyc"] for r in rows])
        fps = 1 / np.median(np.diff([r["local_s"] for r in rows]))
        try:
            indices, flags = locate(p, fps, clip["hand"], clip["shot"], length(p))
        except Unusable as exc:
            print(key, "skipped", exc)
            continue
        diff = np.array([rows[i]["source_s"] for i in indices]) - clip["times"]
        print(key, clip["shot"], np.round(diff, 2), len(flags))
        errors.append(abs(diff))
    print(len(errors), "usable references", STEPS)
    print("Median absolute error (s)", np.round(np.median(errors, 0), 3))
    print("Within 150 ms", (np.array(errors) <= 0.15001).sum(0))
    print("Within 250 ms", (np.array(errors) <= 0.25001).sum(0))


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]))
