/**
 * Manager statistics, rivalries, comparisons and cross-league rankings.
 * Ports of app/services/manager_leagues.py, roster_utils.py (rivalries)
 * and cross_league_rankings.py, running in the browser.
 */
import { getUser, getUserLeagues, getLeague, getRosters, getMatchups, getLeagueUsers } from './sleeper.js';
import { getRivalryWeeks } from './season.js';

/**
 * The Outcasts has more members than teams. For this league only, every
 * member counts, including members with no team assigned.
 *
 * Sleeper gives a dynasty league a new id each season and links it to the
 * last one with previous_league_id. Put the league's ids in
 * OUTCASTS_LEAGUE_IDS (from the league's Sleeper URL) to match by id; any
 * league whose id or previous_league_id is listed counts. While the list is
 * empty, the league is matched by its name.
 */
export const OUTCASTS_LEAGUE_NAME = 'The Outcasts';
export const OUTCASTS_LEAGUE_IDS = [];

const normalizeName = n => String(n || '').trim().replace(/\s+/g, ' ').toLowerCase();

export function isOutcastsLeague(league, ids = OUTCASTS_LEAGUE_IDS) {
    if (!league) return false;
    if (ids.length) {
        return ids.includes(String(league.league_id)) ||
            (league.previous_league_id != null && ids.includes(String(league.previous_league_id)));
    }
    return normalizeName(league.name) === normalizeName(OUTCASTS_LEAGUE_NAME);
}

export const LEAGUES_PER_TABLE = 50;
export const LEAGUES_PER_COLUMN = 10;
export const MAX_COMPARE = 100;

export function extractRecord(roster) {
    const s = (roster && roster.settings) || {};
    return { wins: s.wins || 0, losses: s.losses || 0, ties: s.ties || 0 };
}

export function extractTeamName(roster, fallback = null) {
    const m = (roster && roster.metadata) || {};
    return m.team_name || m.avatar || fallback;
}

export const winPct = (wins, losses) => (wins + losses > 0 ? wins / (wins + losses) : 0);

/** Split a flat list of leagues into tables of 50, each in columns of 10. */
export function toTables(leagues) {
    const tables = [];
    for (let t = 0; t < leagues.length; t += LEAGUES_PER_TABLE) {
        const slice = leagues.slice(t, t + LEAGUES_PER_TABLE);
        const columns = [];
        for (let c = 0; c < slice.length; c += LEAGUES_PER_COLUMN) columns.push(slice.slice(c, c + LEAGUES_PER_COLUMN));
        tables.push({ table_number: tables.length + 1, first: t + 1, league_count: slice.length, columns });
    }
    return tables;
}

/**
 * A manager's leagues for a season with their record in each.
 * Returns null when the user doesn't exist or has no leagues that season.
 */
export async function getManagerLeagues(username, season) {
    const user = await getUser(username);
    if (!user || !user.user_id) return null;
    const leagues = (await getUserLeagues(user.user_id, season)) || [];
    if (!leagues.length) return null;

    const uname = user.username || username;
    let displayName = uname;
    const results = await Promise.all(leagues.filter(l => l && l.league_id).map(async league => {
        let rosters = [];
        try { rosters = (await getRosters(league.league_id)) || []; } catch (e) { rosters = []; }
        const allMembers = isOutcastsLeague(league);
        // In The Outcasts a co-owner counts as having that team; elsewhere only the owner does, as before
        const mine = rosters.find(r => r && (r.owner_id === user.user_id ||
            (allMembers && (r.co_owners || []).includes(user.user_id))));
        const rec = mine ? extractRecord(mine) : { wins: 0, losses: 0 };
        const teamName = mine ? extractTeamName(mine, uname) : uname;
        return {
            league_id: league.league_id,
            league_name: league.name || `League ${league.league_id}`,
            total_teams: league.total_rosters || 0,
            user_roster_id: mine ? mine.roster_id : null,
            user_wins: rec.wins,
            user_losses: rec.losses,
            user_team_name: teamName,
            has_team: Boolean(mine),
            counts_all_members: allMembers,
            total_games: rec.wins + rec.losses,
            win_percentage: winPct(rec.wins, rec.losses),
            _rosters: rosters,
        };
    }));
    // First team name that isn't just the username becomes the display name (same order as Sleeper's list)
    for (const l of results) {
        if (l.user_team_name && l.user_team_name !== uname) { displayName = l.user_team_name; break; }
    }
    return {
        username: uname,
        display_name: displayName,
        user_id: user.user_id,
        season: String(season),
        total_leagues: results.length,
        leagues: results,
        tables: toTables(results),
    };
}

export function summarize(leagues) {
    let wins = 0, losses = 0, active = 0;
    for (const l of leagues) {
        wins += l.user_wins;
        losses += l.user_losses;
        if (l.total_games > 0) active++;
    }
    return {
        active_leagues: active,
        total_wins: wins,
        total_losses: losses,
        total_games: wins + losses,
        overall_win_percentage: winPct(wins, losses),
    };
}

/** Everyone who runs a roster: its owner and any co-owners. */
function rosterManagers(r) {
    const ids = [];
    if (r && r.owner_id) ids.push(r.owner_id);
    for (const id of (r && r.co_owners) || []) if (id && !ids.includes(id)) ids.push(id);
    return ids;
}

/** The roster the user runs in a league, as owner or co-owner. */
export function userRosterId(league, userId) {
    if (league.user_roster_id != null) return league.user_roster_id;
    if (!userId) return null;
    const r = (league._rosters || []).find(x => x && (x.co_owners || []).includes(userId));
    return r ? r.roster_id : null;
}

/**
 * Head-to-head results against each opponent in one league (completed weeks only).
 * A game against a co-owned team counts against each of its managers.
 */
export async function leagueOpponents(league, weeks, rosterId = league.user_roster_id) {
    const rosters = league._rosters || (await getRosters(league.league_id)) || [];
    const byRoster = new Map();
    for (const r of rosters) if (r && r.roster_id != null) byRoster.set(r.roster_id, r);
    const opponents = new Map();
    const entry = (id, roster) => {
        if (!opponents.has(id)) opponents.set(id, { wins: 0, losses: 0, ties: 0, weeks: [], name: extractTeamName(roster) });
        return opponents.get(id);
    };
    // Everyone else with a team here shares this league, played or not
    for (const r of rosters) {
        if (!r || r.roster_id === rosterId) continue;
        for (const id of rosterManagers(r)) entry(id, r);
    }
    const weekly = await Promise.all(weeks.map(w => getMatchups(league.league_id, w).catch(() => null)));
    weekly.forEach((matchups, idx) => {
        if (!matchups || !matchups.length) return;
        const mine = matchups.find(m => m && m.roster_id === rosterId);
        if (!mine || mine.matchup_id == null) return;
        const opp = matchups.find(m => m && m.matchup_id === mine.matchup_id && m.roster_id !== rosterId);
        if (!opp) return;
        const myPts = mine.points || 0, oppPts = opp.points || 0;
        if (myPts === 0 && oppPts === 0) return; // bye or not played
        const oppRoster = byRoster.get(opp.roster_id);
        for (const id of rosterManagers(oppRoster)) {
            const rec = entry(id, oppRoster);
            if (myPts > oppPts) rec.wins++;
            else if (oppPts > myPts) rec.losses++;
            else rec.ties++;
            rec.weeks.push(weeks[idx]);
        }
    });
    return opponents;
}

function rivalSummary([id, r]) {
    const leagues = [...r.leagues].sort((a, b) =>
        (b.wins + b.losses + b.ties) - (a.wins + a.losses + a.ties) || a.league_name.localeCompare(b.league_name));
    return {
        opponent_id: id, opponent_name: r.name, wins: r.wins, losses: r.losses,
        win_percentage: winPct(r.wins, r.losses),
        shared_leagues: leagues.length,
        leagues,
    };
}

/**
 * Favorite opponent (most wins against) and biggest rival (most losses to)
 * across every league the manager has a team in. Every league and every
 * completed week is read: no early stop.
 */
export async function calculateRivalries(managerData, season, { now } = {}) {
    const weeks = getRivalryWeeks(season, now);
    const leagues = managerData.leagues
        .map(l => ({ league: l, rosterId: userRosterId(l, managerData.user_id) }))
        .filter(x => x.rosterId != null);
    const records = new Map();
    if (weeks.length) {
        const results = await mapLimited(leagues, 6,
            x => leagueOpponents(x.league, weeks, x.rosterId).catch(() => new Map()));
        results.forEach((opps, i) => {
            const league = leagues[i].league;
            for (const [id, r] of opps || []) {
                if (!records.has(id)) records.set(id, { wins: 0, losses: 0, name: r.name, leagues: [] });
                const agg = records.get(id);
                agg.wins += r.wins;
                agg.losses += r.losses;
                if (!agg.name && r.name) agg.name = r.name;
                agg.leagues.push({ league_id: league.league_id, league_name: league.league_name,
                    wins: r.wins, losses: r.losses, ties: r.ties, weeks: r.weeks });
            }
        });
    }
    const coverage = { leagues: leagues.length, first_week: weeks[0] || null, last_week: weeks[weeks.length - 1] || null };
    if (!records.size) return { most_wins_against: null, most_losses_to: null, coverage };

    // Opponents with no team name in any league: look up their Sleeper name
    const top = (key) => [...records.entries()].reduce((best, e) => (e[1][key] > best[1][key] ? e : best));
    const mostWins = top('wins');
    const mostLosses = top('losses');
    for (const entry of [mostWins, mostLosses]) {
        if (!entry[1].name) {
            try {
                const u = await getUser(entry[0]);
                entry[1].name = (u && (u.display_name || u.username)) || `User_${entry[0]}`;
            } catch (e) { entry[1].name = `User_${entry[0]}`; }
        }
    }
    return {
        most_wins_against: mostWins[1].wins > 0 ? rivalSummary(mostWins) : null,
        most_losses_to: mostLosses[1].losses > 0 ? rivalSummary(mostLosses) : null,
        coverage,
    };
}

/** Cumulative record across all of a manager's leagues, or null if not found. */
export async function getManagerCumulativeStats(username, season) {
    const data = await getManagerLeagues(username, season);
    if (!data) return null;
    const s = summarize(data.leagues);
    return {
        username: data.username,
        display_name: data.display_name,
        total_wins: s.total_wins,
        total_losses: s.total_losses,
        total_games: s.total_games,
        win_percentage: s.overall_win_percentage,
        total_leagues: data.total_leagues,
        active_leagues: s.active_leagues,
        leagues: data.leagues.map(l => ({
            league_id: l.league_id,
            league_name: l.league_name,
            wins: l.user_wins,
            losses: l.user_losses,
            total_games: l.total_games,
            win_percentage: l.win_percentage,
            is_active: l.total_games > 0,
            has_team: l.has_team,
            counts_all_members: l.counts_all_members,
        })),
    };
}

export function rankManagers(entries) {
    entries.sort((a, b) =>
        (b.win_percentage - a.win_percentage) || (b.total_wins - a.total_wins) || (b.total_games - a.total_games));
    entries.forEach((e, i) => { e.rank = i + 1; });
    return entries;
}

/**
 * Split pasted usernames: commas first, then spaces when every word is
 * longer than two characters, otherwise one username per line.
 */
export function parseManagerList(text) {
    const names = [];
    for (const rawLine of String(text || '').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.includes(',')) {
            names.push(...line.split(',').map(s => s.trim()).filter(Boolean));
        } else if (line.includes(' ')) {
            const words = line.split(/\s+/).filter(Boolean);
            if (words.every(w => w.length > 2)) names.push(...words);
            else names.push(line);
        } else {
            names.push(line);
        }
    }
    const seen = new Set();
    const unique = [];
    for (const n of names) {
        const key = n.toLowerCase();
        if (!seen.has(key)) { seen.add(key); unique.push(n); }
    }
    return unique;
}

/** Map with at most `limit` promises running at a time (on top of the request limiter). */
async function mapLimited(items, limit, fn) {
    const out = new Array(items.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            try { out[i] = await fn(items[i], i); } catch (e) { out[i] = null; }
        }
    });
    await Promise.all(workers);
    return out;
}

export async function compareManagers(usernames, season, { onProgress } = {}) {
    const unique = usernames.slice(0, MAX_COMPARE);
    let done = 0;
    const stats = await mapLimited(unique, 4, async u => {
        const r = await getManagerCumulativeStats(u, season);
        onProgress && onProgress(++done, unique.length);
        return r;
    });
    const found = stats.filter(Boolean);
    rankManagers(found);
    const foundNames = new Set(found.map(m => m.username.toLowerCase()));
    const missing = unique.filter((u, i) => !stats[i] && !foundNames.has(u.toLowerCase()));
    const totalWins = found.reduce((a, m) => a + m.total_wins, 0);
    const totalGames = found.reduce((a, m) => a + m.total_games, 0);
    return {
        managers: found,
        missing_managers: missing,
        stats: {
            managers_requested: unique.length,
            managers_found: found.length,
            total_wins: totalWins,
            total_games: totalGames,
            average_win_percentage: found.length ? found.reduce((a, m) => a + m.win_percentage, 0) / found.length : 0,
        },
    };
}

/** A row for a league member whose season record can't be found (no team anywhere this season). */
function emptyEntry(user, member) {
    const username = (user && user.username) || (member && member.username) || `user_${(member || user).user_id}`;
    return {
        username,
        display_name: (member && member.display_name) || (user && user.display_name) || username,
        total_wins: 0, total_losses: 0, total_games: 0, win_percentage: 0,
        total_leagues: 0, active_leagues: 0, leagues: [],
    };
}

/**
 * Rank every manager in a league by their record across all their leagues.
 * For The Outcasts, every league member is included, with or without a team.
 */
export async function crossLeagueLeaderboard(leagueId, season, { onProgress, outcastsIds } = {}) {
    const [league, rosters] = await Promise.all([getLeague(leagueId), getRosters(leagueId)]);
    if (!rosters || !rosters.length) return null;
    const allMembers = isOutcastsLeague(league || { league_id: leagueId }, outcastsIds || OUTCASTS_LEAGUE_IDS);

    const teamOwners = new Set();
    for (const r of rosters) {
        if (!r) continue;
        if (r.owner_id) teamOwners.add(r.owner_id);
        for (const c of r.co_owners || []) teamOwners.add(c);
    }
    const ids = allMembers ? [...teamOwners] : [...new Set(rosters.filter(r => r && r.owner_id).map(r => r.owner_id))];
    const members = new Map();
    if (allMembers) {
        for (const m of (await getLeagueUsers(leagueId)) || []) {
            members.set(m.user_id, m);
            if (!ids.includes(m.user_id)) ids.push(m.user_id);
        }
    }

    let done = 0;
    const entries = await mapLimited(ids, 4, async id => {
        const user = await getUser(id);
        const member = members.get(id);
        let s = user && user.username ? await getManagerCumulativeStats(user.username, season) : null;
        onProgress && onProgress(++done, ids.length);
        if (!allMembers) return s;
        if (!s) {
            if (!user && !member) return null;
            s = emptyEntry(user, member);
        }
        s.has_team = teamOwners.has(id);
        return s;
    });
    const leaderboard = rankManagers(entries.filter(Boolean));
    return {
        leaderboard,
        source_league: {
            league_id: leagueId,
            league_name: (league && league.name) || `League ${leagueId}`,
            season: String(season),
        },
        includes_all_members: allMembers,
        stats: {
            total_managers_processed: leaderboard.length,
            total_managers_found: ids.length,
            members_without_team: allMembers ? leaderboard.filter(m => !m.has_team).length : 0,
        },
    };
}
