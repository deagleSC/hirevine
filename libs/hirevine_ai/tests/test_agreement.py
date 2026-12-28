import pytest

from hirevine_ai.agreement import average_level


@pytest.mark.parametrize(("levels", "unverified", "expected"), [
    ([3, 3, 4, 4, 4], 0, 3.6),  # between two levels: neither a flat 3 nor a flat 4
    ([0, 3, 3, 3, 3], 1, 3.0),  # one scoring whose quote wasn't found is left out
    ([0, 3, 3, 3, 3], 0, 2.4),  # one that really found nothing counts
    ([0, 0, 0, 1, 1], 0, 0.0),  # most found nothing, so nothing counts
    ([0, 0, 0, 4, 4], 3, 0.0),  # most quotes weren't found
    ([], 0, 0.0),
])
def test_the_average_counts(levels: list[int], unverified: int, expected: float) -> None:
    assert average_level(levels, unverified) == expected
