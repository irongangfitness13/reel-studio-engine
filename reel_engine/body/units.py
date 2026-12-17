"""Client-facing units: everything a client sees is inches, feet, pounds or whole degrees.

The engine keeps every read in metric (cm, m, kg, degrees); only this module
turns a number into the words a US client reads. Distances round to the
nearest half inch, with halves rounding away from zero.
"""
import math

CM_PER_IN = 2.54
LB_PER_KG = 2.20462
FEET_FROM_IN = 36


def _round_half_away(x):
    return math.copysign(math.floor(abs(x) + 0.5), x)


def _half_inches(inches):
    r = _round_half_away(inches * 2) / 2
    if r == 0:
        return "0"
    return str(int(r)) if r == int(r) else str(r)


def _feet_or_inches(inches):
    mag = abs(inches)
    if abs(_round_half_away(mag * 2) / 2) < FEET_FROM_IN:
        return _half_inches(inches) + " in"
    feet, rest = divmod(int(_round_half_away(mag)), 12)
    sign = "-" if inches < 0 else ""
    return f"{sign}{feet} ft {rest} in"


def format_value(value, unit):
    """A read as the client sees it; None is "" for every unit, an unknown unit is an error."""
    if value is None:
        return ""
    if unit == "cm":
        return _half_inches(value / CM_PER_IN) + " in"
    if unit == "m":
        return _feet_or_inches(value * 100 / CM_PER_IN)
    if unit == "deg":
        return f"{int(_round_half_away(value))}°"
    if unit == "kg":
        return f"{int(_round_half_away(value * LB_PER_KG))} lb"
    if unit == "":
        return ""
    raise ValueError(f"unknown unit: {unit!r}")


def fill(template, value, unit):
    text = format_value(value, unit)
    if text:
        return template.replace("{value}", text)
    if " {value}" in template:
        return template.replace(" {value}", "", 1)
    return template.replace("{value} ", "", 1).replace("{value}", "")
