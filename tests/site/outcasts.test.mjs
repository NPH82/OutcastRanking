import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMock, memoryStore } from './mock-sleeper.mjs';
import { configure } from '../../site/assets/js/sleeper.js';
import { loadSeasonState, setSeasonState } from '../../site/assets/js/season.js';
import { isOutcastsLeague, crossLeagueLeaderboard, getManagerLeagues, calculateRivalries, compareManagers } from '../../site/assets/js/stats.js';

async function setup() {
    const mock = buildMock({ withOutcasts: true });
    configure({ fetch: mock.fetch, store: memoryStore() });
    setSeasonState(null);
    await loadSeasonState();
    return mock;
}

test('The Outcasts is recognised by id when ids are set, otherwise by name', () => {
    assert.equal(isOutcastsLeague({ league_id: '2001', name: 'The Outcasts' }), true);
    assert.equal(isOutcastsLeague({ league_id: '2001', name: '  the   OUTCASTS ' }), true);
    assert.equal(isOutcastsLeague({ league_id: '1001', name: 'The Outcasts 2' }), false);
    assert.equal(isOutcastsLeague({ league_id: '1001', name: 'Dynasty' }), false);
    // With ids configured, the name alone no longer counts, and last season's id carries over
    assert.equal(isOutcastsLeague({ league_id: '2001', name: 'The Outcasts' }, ['1999']), false);
    assert.equal(isOutcastsLeague({ league_id: '2001', previous_league_id: '1999', name: 'Renamed' }, ['1999']), true);
    assert.equal(isOutcastsLeague({ league_id: '1999', name: 'Old name' }, ['1999']), true);
});

test('The Outcasts leaderboard counts every member, with or without a team', async () => {
    await setup();
    const res = await crossLeagueLeaderboard('2001', '2026');
    assert.equal(res.includes_all_members, true);
    const byName = Object.fromEntries(res.leaderboard.map(m => [m.username, m]));
    assert.deepEqual(Object.keys(byName).sort(), ['alice', 'bob', 'cara', 'dan', 'eve', 'user_999']);
    assert.equal(res.stats.total_managers_found, 6);
    assert.equal(res.stats.members_without_team, 3); // cara, dan, former member 999
    assert.equal(byName.alice.has_team, true);
    assert.equal(byName.eve.has_team, true, 'a co-owner has a team');
    assert.equal(byName.cara.has_team, false);
    // Cara has no Outcasts team but still has her record from her other leagues
    assert.equal(byName.cara.total_wins, 11);
    assert.equal(byName.cara.total_losses, 17);
    // Dan has no team anywhere: listed with an empty record, ranked last
    assert.equal(byName.dan.total_games, 0);
    assert.equal(byName.user_999.display_name, 'Former Member');
    assert.ok(res.leaderboard.at(-1).total_games === 0);
    // Eve co-owns Bob's team, so its 5-9 counts for her
    assert.equal(byName.eve.total_wins, 5);
    assert.equal(byName.eve.total_losses, 9);
});

test('other leagues still rank team owners only', async () => {
    const mock = await setup();
    const res = await crossLeagueLeaderboard('1001', '2026');
    assert.equal(res.includes_all_members, false);
    assert.deepEqual(res.leaderboard.map(m => m.username).sort(), ['alice', 'bob', 'cara']);
    assert.ok(!mock.calls.includes('/league/1001/users'), 'member list is only read for The Outcasts');
    assert.equal(res.leaderboard[0].has_team, undefined);
});

test('manager search marks a member with no Outcasts team and skips it for rivalries', async () => {
    const mock = await setup();
    const data = await getManagerLeagues('cara', '2026');
    const outcasts = data.leagues.find(l => l.league_id === '2001');
    assert.equal(outcasts.counts_all_members, true);
    assert.equal(outcasts.has_team, false);
    assert.equal(outcasts.total_games, 0);
    const other = data.leagues.find(l => l.league_id === '1001');
    assert.equal(other.counts_all_members, false);
    await calculateRivalries(data, '2026');
    assert.ok(!mock.calls.some(c => c.startsWith('/league/2001/matchups')));
});

test('compare finds a member whose only league is The Outcasts', async () => {
    await setup();
    const res = await compareManagers(['dan', 'eve'], '2026');
    assert.deepEqual(res.missing_managers, []);
    const dan = res.managers.find(m => m.username === 'dan');
    assert.equal(dan.total_games, 0);
    assert.equal(dan.leagues[0].has_team, false);
});
