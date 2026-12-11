/** Current NFL season and week, read from Sleeper's /state/nfl (port of app/services/season.py). */
import { getNflState } from './sleeper.js';

export const EARLIEST_SEASON = 2019;
export const REGULAR_SEASON_WEEKS = 18;

let state = null;

/** Load Sleeper's NFL state once per page. Never throws: falls back to the calendar. */
export async function loadSeasonState() {
    try {
        const s = await getNflState();
        if (s && s.season) state = s;
    } catch (e) { /* keep fallback */ }
    return state;
}

/** For tests. */
export function setSeasonState(s) { state = s; }

export function fallbackSeason(now = new Date()) {
    return String(now.getMonth() >= 8 ? now.getFullYear() : now.getFullYear() - 1);
}

export function getCurrentSeason(now = new Date()) {
    return state ? String(state.season) : fallbackSeason(now);
}

export function isSeasonInProgress(season, now = new Date()) {
    if (String(season) !== getCurrentSeason(now)) return false;
    if (state) return state.season_type === 'pre' || state.season_type === 'regular';
    return now.getMonth() >= 8;
}

export function getCurrentWeek(season, now = new Date()) {
    season = String(season);
    if (!isSeasonInProgress(season, now)) return REGULAR_SEASON_WEEKS;
    if (state) {
        if (state.season_type === 'pre') return 1;
        const week = parseInt(state.week || state.display_week || 1, 10);
        return Math.min(Math.max(1, week), REGULAR_SEASON_WEEKS);
    }
    // Fallback: count weeks from the Thursday after Labor Day
    const year = parseInt(season, 10);
    const sept1 = new Date(year, 8, 1);
    const laborDay = 1 + ((8 - sept1.getDay()) % 7); // first Monday in September
    const kickoff = new Date(year, 8, laborDay + 3);
    const days = Math.floor((now - kickoff) / 86400000);
    return Math.min(Math.max(1, Math.floor(days / 7) + 1), REGULAR_SEASON_WEEKS);
}

/**
 * Weeks to read for head-to-head records: completed weeks only for the
 * season being played, and every week (playoffs included) for a finished one.
 */
export function getRivalryWeeks(season, now = new Date()) {
    const current = getCurrentWeek(season, now);
    const last = isSeasonInProgress(season, now) ? current - 1 : REGULAR_SEASON_WEEKS;
    const weeks = [];
    for (let w = 1; w <= last; w++) weeks.push(w);
    return weeks;
}

export function getSeasonOptions(now = new Date()) {
    const current = parseInt(getCurrentSeason(now), 10);
    const out = [];
    for (let y = current; y >= EARLIEST_SEASON; y--) out.push(String(y));
    return out;
}
