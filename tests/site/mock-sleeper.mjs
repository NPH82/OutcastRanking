/** A fake Sleeper API for the tests: two managers, three leagues, 14 weeks played. */
export function buildMock({ state = { season: '2026', season_type: 'regular', week: 15 } } = {}) {
    const users = {
        u1: { user_id: '100', username: 'alice', display_name: 'Alice' },
        u2: { user_id: '200', username: 'bob', display_name: 'Bob' },
        u3: { user_id: '300', username: 'cara', display_name: 'Cara' },
    };
    const byName = Object.fromEntries(Object.values(users).map(u => [u.username, u]));
    const byId = Object.fromEntries(Object.values(users).map(u => [u.user_id, u]));
    const leagues = {
        L1: { league_id: '1001', name: 'Dynasty <One>', total_rosters: 3, season: '2026' },
        L2: { league_id: '1002', name: 'Redraft Two', total_rosters: 3, season: '2026' },
        L3: { league_id: '1003', name: 'Empty Three', total_rosters: 3, season: '2026' },
    };
    const rosters = {
        1001: [
            { roster_id: 1, owner_id: '100', settings: { wins: 10, losses: 4 }, metadata: { team_name: 'Alice Aces' }, players: ['x'] },
            { roster_id: 2, owner_id: '200', settings: { wins: 6, losses: 8 }, metadata: { team_name: 'Bob Bombers' } },
            { roster_id: 3, owner_id: '300', settings: { wins: 5, losses: 9 }, metadata: {} },
        ],
        1002: [
            { roster_id: 1, owner_id: '100', settings: { wins: 3, losses: 11 }, metadata: {} },
            { roster_id: 2, owner_id: '200', settings: { wins: 12, losses: 2 }, metadata: { team_name: 'Bob B' } },
            { roster_id: 3, owner_id: '300', settings: { wins: 6, losses: 8 }, metadata: {} },
        ],
        1003: [
            { roster_id: 1, owner_id: '100', settings: { wins: 0, losses: 0 }, metadata: {} },
            { roster_id: 2, owner_id: '200', settings: { wins: 0, losses: 0 }, metadata: {} },
        ],
    };
    const userLeagues = { 100: ['L1', 'L2', 'L3'], 200: ['L1', 'L2', 'L3'], 300: ['L1', 'L2'] };
    // League 1001: Alice beats Bob every odd week, loses to Cara every even week (weeks 1-14)
    // League 1002: Alice loses to Bob every week. Week 15 (in progress) has a result that must be ignored.
    function matchups(leagueId, week) {
        if (leagueId === '1001') {
            const opp = week % 2 ? 2 : 3;
            const other = opp === 2 ? 3 : 2;
            return [
                { roster_id: 1, matchup_id: 1, points: week % 2 ? 120 : 90 },
                { roster_id: opp, matchup_id: 1, points: 100 },
                { roster_id: other, matchup_id: 2, points: 80 },
            ];
        }
        if (leagueId === '1002') {
            return [
                { roster_id: 1, matchup_id: 1, points: week === 15 ? 200 : 70 },
                { roster_id: 2, matchup_id: 1, points: 110 },
                { roster_id: 3, matchup_id: 2, points: 0 },
            ];
        }
        return [];
    }

    const calls = [];
    const json = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
    async function fetch(url) {
        const path = url.replace('https://api.sleeper.app/v1', '');
        calls.push(path);
        let m;
        if (path === '/state/nfl') return json(state);
        if ((m = path.match(/^\/user\/([^/]+)$/))) return json(byName[m[1]] || byId[m[1]] || null);
        if ((m = path.match(/^\/user\/(\d+)\/leagues\/nfl\/(\d+)$/))) {
            if (m[2] !== '2026') return json([]);
            return json((userLeagues[m[1]] || []).map(k => leagues[k]));
        }
        if ((m = path.match(/^\/league\/(\d+)$/))) return json(Object.values(leagues).find(l => l.league_id === m[1]) || null);
        if ((m = path.match(/^\/league\/(\d+)\/rosters$/))) return json(rosters[m[1]] || null);
        if ((m = path.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) return json(matchups(m[1], Number(m[2])));
        return { ok: false, status: 404, text: async () => '' };
    }
    return { fetch, calls };
}

export function memoryStore() {
    const data = new Map();
    return {
        get length() { return data.size; },
        key: i => [...data.keys()][i] ?? null,
        getItem: k => (data.has(k) ? data.get(k) : null),
        setItem: (k, v) => { data.set(k, String(v)); },
        removeItem: k => { data.delete(k); },
        _data: data,
    };
}
