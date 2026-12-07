"""Python port of `apps/api/src/modules/ai/anomaly/rules.ts` (evaluatePoint, lossPct, baselineFlag).

Same arithmetic order as the TypeScript (plain left-to-right sums, sample sd with n-1) so the two agree bit for bit
on the same series. `check_rules_parity.py` compares them on random series by running the TS file with Node.
Values are m3 x 1000 integers (or None for a missing reading).
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional, Sequence


@dataclass(frozen=True)
class A3Config:
    min_periods: int = 6
    window_periods: int = 12
    zero_periods: int = 2
    jump_factor: float = 3.0
    zscore: float = 3.0
    loss_pct: float = 20.0


DEFAULT_CFG = A3Config()


@dataclass(frozen=True)
class Point:
    value: Optional[float]
    irregular: bool = False


def _usable(p: Point) -> bool:
    return (not p.irregular) and p.value is not None


def evaluate_point(history: Sequence[Point], current: Point, cfg: A3Config = DEFAULT_CFG) -> list[str]:
    """Rules that fire on `current`. `jump` is checked first and wins over `zscore`; `zero_streak` is independent."""
    if not _usable(current):
        return []
    fired: list[str] = []
    x = current.value

    need = max(1, cfg.zero_periods) - 1
    if x == 0:
        n = len(history)
        start = n - need
        tail = history[start:] if start >= 0 else history[start:]  # JS slice(negative) counts from the end too
        if len(tail) == need and all(_usable(p) and p.value == 0 for p in tail):
            fired.append("zero_streak")

    usable = [p for p in history if _usable(p)]
    past = usable[-max(1, cfg.window_periods):]
    if len(past) < max(2, cfg.min_periods):
        return fired
    values = [p.value for p in past]
    total = 0.0
    for v in values:
        total += v
    mean = total / len(values)
    if mean > 0 and x >= cfg.jump_factor * mean:
        fired.append("jump")
        return fired
    acc = 0.0
    for v in values:
        acc += (v - mean) ** 2
    variance = acc / (len(values) - 1)
    sd = math.sqrt(variance)
    if sd > 0 and (x - mean) / sd >= cfg.zscore:
        fired.append("zscore")
    return fired


def zscore_of(history: Sequence[Point], current: Point, cfg: A3Config = DEFAULT_CFG):
    """(mean, sd, z) of the window used by evaluate_point, for display (None when too little history)."""
    usable = [p for p in history if _usable(p)]
    past = usable[-max(1, cfg.window_periods):]
    if len(past) < max(2, cfg.min_periods) or not _usable(current):
        return None
    values = [p.value for p in past]
    mean = sum(values) / len(values)
    sd = math.sqrt(sum((v - mean) ** 2 for v in values) / (len(values) - 1))
    return mean, sd, ((current.value - mean) / sd if sd > 0 else float("nan"))


def loss_pct(master_x1000: Optional[float], units_x1000: float, units_without_value: int) -> Optional[float]:
    if master_x1000 is None or master_x1000 <= 0 or units_without_value > 0:
        return None
    # Math.round(x * 10000 / m) / 100 : JS rounds half up (toward +inf), unlike Python's banker's rounding.
    raw = (master_x1000 - units_x1000) * 10_000 / master_x1000
    return math.floor(raw + 0.5) / 100


def loss_exceeds(pct: Optional[float], cfg: A3Config = DEFAULT_CFG) -> bool:
    return pct is not None and pct > cfg.loss_pct


def baseline_flag(history: Sequence[Point], current: Point, ratio: float = 2.0) -> bool:
    """The fixed-threshold baseline: consumption more than (1 + ratio) times the last usable period."""
    prev = next((p for p in reversed(history) if _usable(p)), None)
    return bool(_usable(current) and prev is not None and prev.value > 0 and current.value > prev.value * (1 + ratio))
