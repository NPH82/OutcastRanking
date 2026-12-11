import test, { mock as nodeMock } from 'node:test';
import assert from 'node:assert/strict';
import { memoryStore } from './mock-sleeper.mjs';
import { configure } from '../../site/assets/js/sleeper.js';
import { loadSeasonState, setSeasonState } from '../../site/assets/js/season.js';
import { getManagerLeagues, calculateRivalries } from '../../site/assets/js/stats.js';
import { typeLoop } from '../../site/assets/js/ui.js';

/**
 * Nic and Connor share 24 leagues. In each one Nic beats Connor in week 1
 * and loses to Riley in week 2; in leagues 1-3 Nic also beats Pat. The old code stopped reading leagues after
 * 18 once one opponent had 7+ games and a 2-game lead, so Connor showed 18.
 * League 25: Connor co-owns the team Nic plays. League 26: Nic co-owns a team.
 * League 27: Nic and Connor both have teams but haven't played yet.
 */
function sharedLeaguesMock() {
    const users = { nic: '1', connor: '2', riley: '3', pat: '4' };
    const ids = Object.fromEntries(Object.entries(users).map(([n, id]) => [id, n]));
    const leagues = [];
    for (let n = 1; n <= 27; n++) leagues.push({ league_id: String(5000 + n), name: `League ${n}`, total_rosters: 4, season: '2026' });
    const rosters = id => {
        const n = Number(id) - 5000;
        if (n === 25) return [
            { roster_id: 1, owner_id: '1', settings: { wins: 1, losses: 0 }, metadata: {} },
            { roster_id: 2, owner_id: '4', co_owners: ['2'], settings: { wins: 0, losses: 1 }, metadata: { team_name: 'Pat and Connor' } },
        ];
        if (n === 26) return [
            { roster_id: 1, owner_id: '4', co_owners: ['1'], settings: { wins: 1, losses: 0 }, metadata: {} },
            { roster_id: 2, owner_id: '2', settings: { wins: 0, losses: 1 }, metadata: { team_name: 'Connor C' } },
        ];
        return [
            { roster_id: 1, owner_id: '1', settings: { wins: 1, losses: 1 }, metadata: {} },
            { roster_id: 2, owner_id: '2', settings: { wins: 0, losses: 1 }, metadata: { team_name: 'Connor C' } },
            { roster_id: 3, owner_id: '3', settings: { wins: 1, losses: 0 }, metadata: { team_name: 'Riley R' } },
            { roster_id: 4, owner_id: '4', settings: { wins: 0, losses: 0 }, metadata: {} },
        ];
    };
    const matchups = (id, week) => {
        const n = Number(id) - 5000;
        if (n === 27) return [];
        if (n >= 25) return week === 1 ? [{ roster_id: 1, matchup_id: 1, points: 110 }, { roster_id: 2, matchup_id: 1, points: 90 }] : [];
        if (week === 1) return [{ roster_id: 1, matchup_id: 1, points: 110 }, { roster_id: 2, matchup_id: 1, points: 90 }];
        if (week === 2) return [{ roster_id: 1, matchup_id: 1, points: 80 }, { roster_id: 3, matchup_id: 1, points: 95 }];
        if (week === 3 && n <= 3) return [{ roster_id: 1, matchup_id: 1, points: 100 }, { roster_id: 4, matchup_id: 1, points: 90 }];
        return [];
    };
    const json = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
    return async url => {
        const path = url.replace('https://api.sleeper.app/v1', '');
        let m;
        if (path === '/state/nfl') return json({ season: '2026', season_type: 'regular', week: 15 });
        if ((m = path.match(/^\/user\/([^/]+)$/))) {
            const id = users[m[1]] || (ids[m[1]] && m[1]);
            return json(id ? { user_id: id, username: ids[id], display_name: ids[id] } : null);
        }
        if ((m = path.match(/^\/user\/(\d+)\/leagues\/nfl\/2026$/))) return json(leagues);
        if ((m = path.match(/^\/league\/(\d+)\/rosters$/))) return json(rosters(m[1]));
        if ((m = path.match(/^\/league\/(\d+)\/matchups\/(\d+)$/))) return json(matchups(m[1], Number(m[2])));
        return { ok: false, status: 404, text: async () => '' };
    };
}

test('head-to-head reads every shared league, with no early stop', async () => {
    configure({ fetch: sharedLeaguesMock(), store: memoryStore() });
    setSeasonState(null);
    await loadSeasonState();
    const data = await getManagerLeagues('nic', '2026');
    const r = await calculateRivalries(data, '2026');
    // 24 regular leagues + 1 where Connor co-owns + 1 where Nic co-owns
    assert.equal(r.most_wins_against.opponent_id, '2');
    assert.equal(r.most_wins_against.wins, 26);
    assert.equal(r.most_losses_to.opponent_id, '3');
    assert.equal(r.most_losses_to.losses, 24);
    assert.deepEqual(r.coverage, { leagues: 27, first_week: 1, last_week: 14 });
    // League by league, so the total can be checked
    const connor = r.most_wins_against;
    assert.equal(connor.shared_leagues, 27);
    assert.equal(connor.leagues.filter(l => l.wins + l.losses > 0).length, 26);
    assert.deepEqual(connor.leagues.at(-1), { league_id: '5027', league_name: 'League 27', wins: 0, losses: 0, ties: 0, weeks: [] });
    assert.deepEqual(connor.leagues.find(l => l.league_id === '5001').weeks, [1]);
    assert.equal(connor.leagues.find(l => l.league_id === '5025').league_name, 'League 25');
});

test('typing loop types left to right, then clears and starts again', () => {
    nodeMock.timers.enable({ apis: ['setTimeout'] });
    try {
        const el = { textContent: 'old' };
        const seen = [];
        const stop = typeLoop(() => [el], 'Go!', { step: 100, hold: 500, timers: globalThis });
        seen.push(el.textContent);
        for (let t = 0; t < 9; t++) {
            nodeMock.timers.tick(100);
            if (seen.at(-1) !== el.textContent) seen.push(el.textContent);
        }
        // '' G Go Go! (hold 500) '' G Go Go!
        assert.deepEqual(seen.slice(0, 5), ['', 'G', 'Go', 'Go!', '']);
        nodeMock.timers.tick(1000);
        stop();
        const frozen = el.textContent;
        nodeMock.timers.tick(2000);
        assert.equal(el.textContent, frozen, 'stops when asked');
    } finally {
        nodeMock.timers.reset();
    }
});
