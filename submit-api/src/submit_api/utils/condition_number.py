"""Condition numbers are identifiers of letters and digits, such as 7, 7A or A7.

Conditions sends them as text. Package snapshots saved before that change hold whole numbers.
"""
import re


def condition_number_key(value):
    """Return the text used to compare condition numbers, or None when it is not one.

    7 and "7" are the same condition, and so are "A7" and "a7".
    """
    if isinstance(value, bool) or not isinstance(value, (int, str)):
        return None
    text = str(value).strip().upper()
    return text if text.isascii() and text.isalnum() else None


def condition_number_sort_key(value):
    """Sort in natural order: 1, 2, 7, 7A, 10, A1, A2, A10, B1."""
    return [
        (0, int(part), "") if part.isdigit() else (1, 0, part)
        for part in re.findall(r"\d+|\D+", condition_number_key(value) or "")
    ]
