"""Check the original spot in separate age bands, measured from the final early match."""

from collections import defaultdict
from datetime import date

import habits

WEEKS = (2, 4, 8, 12)


def follow(found):
    groups = defaultdict(list)
    for h in found:
        end = date.fromisoformat(h["early"]["to"])
        bands = defaultdict(list)
        for box in h["boxes"]:
            if box["part"] == "later":
                age = (date.fromisoformat(box["date"]) - end).days // 7
                band = max((w for w in WEEKS if age >= w), default=None)
                if band:
                    bands[band].append(box)
        for week, boxes in bands.items():
            if len(boxes) < habits.MIN_LATER_ROUNDS:
                continue
            other = h["others"]
            alive = habits.strong(sum(b["hit"] for b in boxes), len(boxes), other["hits"], other["rounds"])
            days = [b["date"] for b in boxes]
            for device in (None, h["ability"]):
                groups[device, week].append((alive, min(days), max(days)))
    return [
        {
            "device": device,
            "weeks": week,
            "held": sum(a for a, _, _ in rows),
            "watched": len(rows),
            "from": min(b for _, b, _ in rows),
            "to": max(c for _, _, c in rows),
        }
        for (device, week), rows in sorted(groups.items(), key=lambda p: (p[0][0] or "", p[0][1]))
    ]
