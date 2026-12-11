/**
 * Sleeper API client for the browser.
 *
 * Replaces the Flask app's server-side requests and database cache:
 * - calls https://api.sleeper.app/v1 directly from the visitor's browser
 * - caches trimmed responses in memory and in localStorage with a TTL
 * - runs at most MAX_CONCURRENT requests at once so big searches stay polite
 */

export const BASE_URL = 'https://api.sleeper.app/v1';
const MAX_CONCURRENT = 6;
const CACHE_PREFIX = 'or2:'; // bump when the cached shape changes
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

let fetchImpl = (...args) => globalThis.fetch(...args);
let storage = (() => {
    try { return globalThis.localStorage || null; } catch (e) { return null; }
})();
const memory = new Map();

// Drop entries left by older versions of the cache
(function dropOldCache() {
    try {
        if (!storage) return;
        const old = [];
        for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k && /^or\d+:/.test(k) && !k.startsWith(CACHE_PREFIX)) old.push(k);
        }
        old.forEach(k => storage.removeItem(k));
    } catch (e) { /* ignore */ }
})();
const inflight = new Map();

/** Swap the fetch function and storage (used by the tests). */
export function configure({ fetch, store } = {}) {
    if (fetch) fetchImpl = fetch;
    if (store !== undefined) storage = store;
    memory.clear();
    inflight.clear();
}

export class SleeperError extends Error {}

// ---- tiny concurrency limiter -------------------------------------------
let active = 0;
const waiting = [];
function acquire() {
    if (active < MAX_CONCURRENT) { active++; return Promise.resolve(); }
    return new Promise(resolve => waiting.push(resolve));
}
function release() {
    const next = waiting.shift();
    if (next) next(); else active--;
}

// ---- cache ---------------------------------------------------------------
function cacheGet(key) {
    const now = Date.now();
    const hit = memory.get(key);
    if (hit && hit.expires > now) return hit;
    if (!storage) return null;
    try {
        const raw = storage.getItem(CACHE_PREFIX + key);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (entry.expires > now) { memory.set(key, entry); return entry; }
        storage.removeItem(CACHE_PREFIX + key);
    } catch (e) { /* unreadable entry, ignore */ }
    return null;
}

function pruneStorage() {
    if (!storage) return;
    try {
        const now = Date.now();
        const keys = [];
        for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k && k.startsWith(CACHE_PREFIX)) keys.push(k);
        }
        let removed = 0;
        for (const k of keys) {
            try {
                const entry = JSON.parse(storage.getItem(k));
                if (!entry || entry.expires <= now) { storage.removeItem(k); removed++; }
            } catch (e) { storage.removeItem(k); removed++; }
        }
        // Still full of live entries: drop the oldest half of ours
        if (!removed) keys.slice(0, Math.ceil(keys.length / 2)).forEach(k => storage.removeItem(k));
    } catch (e) { /* ignore */ }
}

function cacheSet(key, value, ttlSeconds) {
    const entry = { value, expires: Date.now() + ttlSeconds * 1000 };
    memory.set(key, entry);
    if (!storage) return;
    const raw = JSON.stringify(entry);
    try {
        storage.setItem(CACHE_PREFIX + key, raw);
    } catch (e) {
        // Quota exceeded: clear expired entries and try once more, then give up quietly
        pruneStorage();
        try { storage.setItem(CACHE_PREFIX + key, raw); } catch (e2) { /* memory cache only */ }
    }
}

// ---- requests ------------------------------------------------------------
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function request(path) {
    await acquire();
    try {
        for (let attempt = 0; attempt < 3; attempt++) {
            let response;
            try {
                response = await fetchImpl(BASE_URL + path, { headers: { Accept: 'application/json' } });
            } catch (e) {
                if (attempt === 2) throw new SleeperError("Couldn't reach Sleeper. Check your connection and try again.");
                await sleep(500 * (attempt + 1));
                continue;
            }
            if (response.status === 404) return null;
            if (response.status === 429 || response.status >= 500) {
                if (attempt === 2) throw new SleeperError(`Sleeper is busy right now (HTTP ${response.status}). Please try again shortly.`);
                await sleep(1000 * (attempt + 1));
                continue;
            }
            if (!response.ok) throw new SleeperError(`Sleeper returned HTTP ${response.status}.`);
            const text = await response.text();
            return text ? JSON.parse(text) : null;
        }
    } finally {
        release();
    }
    return null;
}

/**
 * GET a Sleeper path with caching. `trim` shrinks the payload before it is
 * cached, so hundreds of rosters still fit in localStorage.
 */
export async function sleeperGet(path, ttlSeconds, trim = x => x) {
    const hit = cacheGet(path);
    if (hit) return hit.value;
    if (inflight.has(path)) return inflight.get(path);
    const promise = request(path)
        .then(data => {
            const value = data == null ? null : trim(data);
            // Cache "not found" briefly too, so typos don't hammer the API
            cacheSet(path, value, value == null ? 5 * MINUTE : ttlSeconds);
            return value;
        })
        .finally(() => inflight.delete(path));
    inflight.set(path, promise);
    return promise;
}

// ---- endpoints used by the app -------------------------------------------
const pickRoster = r => r && ({
    roster_id: r.roster_id,
    owner_id: r.owner_id,
    co_owners: Array.isArray(r.co_owners) ? r.co_owners.filter(Boolean) : [],
    settings: { wins: r.settings?.wins || 0, losses: r.settings?.losses || 0, ties: r.settings?.ties || 0 },
    metadata: { team_name: r.metadata?.team_name || null, avatar: r.metadata?.avatar || null },
});
const pickLeague = l => l && ({
    league_id: l.league_id, name: l.name, total_rosters: l.total_rosters, season: l.season,
    previous_league_id: l.previous_league_id || null,
});
const pickUser = u => u && ({ user_id: u.user_id, username: u.username, display_name: u.display_name });
const pickMember = u => u && u.user_id && ({
    user_id: u.user_id,
    username: u.username || null,
    display_name: u.display_name || null,
    team_name: u.metadata?.team_name || null,
});
const pickMatchup = m => m && ({ roster_id: m.roster_id, matchup_id: m.matchup_id, points: m.points || 0 });

export const getNflState = () => sleeperGet('/state/nfl', HOUR);
export const getUser = idOrName =>
    sleeperGet(`/user/${encodeURIComponent(String(idOrName).trim().toLowerCase())}`, DAY, pickUser);
export const getUserLeagues = (userId, season) =>
    sleeperGet(`/user/${encodeURIComponent(userId)}/leagues/nfl/${encodeURIComponent(season)}`, 15 * MINUTE,
        ls => (Array.isArray(ls) ? ls : []).map(pickLeague));
export const getLeague = leagueId =>
    sleeperGet(`/league/${encodeURIComponent(leagueId)}`, HOUR, pickLeague);
export const getRosters = leagueId =>
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/rosters`, 15 * MINUTE,
        rs => (Array.isArray(rs) ? rs : []).map(pickRoster));
/** Everyone who has joined the league, with or without a team. */
export const getLeagueUsers = leagueId =>
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/users`, 15 * MINUTE,
        us => (Array.isArray(us) ? us : []).map(pickMember).filter(Boolean));
/** Matchups for a completed week never change, so they are kept for a day. */
export const getMatchups = (leagueId, week) =>
    sleeperGet(`/league/${encodeURIComponent(leagueId)}/matchups/${week}`, DAY,
        ms => (Array.isArray(ms) ? ms : []).map(pickMatchup));
