"""Current NFL season and week, read from Sleeper instead of hardcoded years."""
import time
from datetime import datetime

from .sleeper_api import get_nfl_state

EARLIEST_SEASON = 2019
REGULAR_SEASON_WEEKS = 18
_STATE_TTL_SECONDS = 3600

_state_cache = {"state": None, "fetched_at": 0.0}


def _fallback_season(now=None):
    """Best guess when Sleeper can't be reached: the NFL season starts in September."""
    now = now or datetime.now()
    return str(now.year if now.month >= 9 else now.year - 1)


def _get_state():
    """Sleeper's NFL state, cached for an hour. Returns None if unavailable."""
    now = time.time()
    if _state_cache["state"] and now - _state_cache["fetched_at"] < _STATE_TTL_SECONDS:
        return _state_cache["state"]

    state = get_nfl_state()
    if isinstance(state, dict) and state.get("season"):
        _state_cache["state"] = state
        _state_cache["fetched_at"] = now
        return state

    # Keep serving the last good value rather than dropping to the fallback
    return _state_cache["state"]


def get_current_season():
    """The NFL season currently in play (or most recently played), e.g. "2026"."""
    state = _get_state()
    if state:
        return str(state["season"])
    return _fallback_season()


def is_season_in_progress(season):
    """True while the given season's regular season is still being played."""
    if str(season) != get_current_season():
        return False
    state = _get_state()
    if state:
        return state.get("season_type") in ("pre", "regular")
    # Without Sleeper, assume the current season is in progress through December
    return datetime.now().month >= 9


def get_current_week(season):
    """Latest NFL week to look at for a season (1-18).

    For the season being played this is Sleeper's current week, so callers that
    stop before it only read completed weeks. Finished seasons return 18.
    """
    season = str(season)
    if not is_season_in_progress(season):
        return REGULAR_SEASON_WEEKS

    state = _get_state()
    if state:
        if state.get("season_type") == "pre":
            return 1
        week = state.get("week") or state.get("display_week") or 1
        return min(max(1, int(week)), REGULAR_SEASON_WEEKS)

    # Fallback: count weeks from the first Thursday after Labor Day
    year = int(season)
    sept_first = datetime(year, 9, 1)
    labor_day_offset = (7 - sept_first.weekday()) % 7  # first Monday in September
    kickoff_day = 1 + labor_day_offset + 3  # the Thursday after it
    kickoff = datetime(year, 9, kickoff_day)
    days_elapsed = (datetime.now() - kickoff).days
    return min(max(1, (days_elapsed // 7) + 1), REGULAR_SEASON_WEEKS)


def get_season_options():
    """Seasons to offer in the menus, newest first."""
    current = int(get_current_season())
    return [str(year) for year in range(current, EARLIEST_SEASON - 1, -1)]
