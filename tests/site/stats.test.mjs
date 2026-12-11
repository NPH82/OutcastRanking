import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMock, memoryStore } from './mock-sleeper.mjs';
import { configure } from '../../site/assets/js/sleeper.js';
import { loadSeasonState, setSeasonState, getCurrentSeason, getCurrentWeek, getRivalryWeeks, getSeasonOptions, isSeasonInProgress } from '../../site/assets/js/season.js';
import { getManagerLeagues, summarize, calculateRivalries, compareManagers, crossLeagueLeaderboard, parseManagerList, toTables } from '../../site/assets/js/stats.js';

function setup(opts) {
    const mock = buildMock(opts);
    const store = memoryStore();
    configure({ fetch: mock.fetch, store });
    setSeasonState(null);
    return { mock, store };
}

test('season comes from Sleeper state', async () => {
    setup();
    await loadSeasonState();
    assert.equal(getCurrentSeason(), '2026');
    assert.equal(isSeasonInProgress('2026'), true);
    assert.equal(getCurrentWeek('2026'), 15);
    assert.equal(getCurrentWeek('2025'), 18);
    assert.deepEqual(getRivalryWeeks('2026'), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14]);
    assert.equal(getRivalryWeeks('2025').length, 18, 'a finished season counts every week, playoffs included');
    assert.deepEqual(getSeasonOptions().slice(0, 2), ['2026', '2025']);
    assert.equal(getSeasonOptions().at(-1), '2019');
});

test('postseason and preseason weeks', async () => {
    setup({ state: { season: '2026', season_type: 'post', week: 19 } });
    await loadSeasonState();
    assert.equal(getCurrentWeek('2026'), 18);
    assert.equal(getRivalryWeeks('2026').length, 18);
    setup({ state: { season: '2027', season_type: 'pre', week: 0 } });
    await loadSeasonState();
    assert.equal(getCurrentSeason(), '2027');
    assert.equal(getCurrentWeek('2027'), 1);
    assert.deepEqual(getRivalryWeeks('2027'), []);
});

test('falls back to the calendar when Sleeper is down', async () => {
    configure({ fetch: async () => { throw new Error('offline'); }, store: null });
    setSeasonState(null);
    await loadSeasonState();
    const dec = new Date(2026, 11, 11);
    const may = new Date(2027, 4, 1);
    assert.equal(getCurrentSeason(dec), '2026');
    assert.equal(getCurrentSeason(may), '2026');
    assert.equal(isSeasonInProgress('2026', dec), true);
    assert.equal(getCurrentWeek('2026', dec), 14);
});

test('manager leagues, records and display name', async () => {
    setup();
    await loadSeasonState();
    const data = await getManagerLeagues('Alice', '2026');
    assert.equal(data.username, 'alice');
    assert.equal(data.display_name, 'Alice Aces');
    assert.equal(data.total_leagues, 3);
    assert.deepEqual(data.leagues.map(l => [l.user_wins, l.user_losses]), [[10, 4], [3, 11], [0, 0]]);
    assert.equal(data.leagues[1].user_team_name, 'alice');
    const s = summarize(data.leagues);
    assert.equal(s.active_leagues, 2);
    assert.equal(s.total_wins, 13);
    assert.equal(s.total_losses, 15);
    assert.equal(s.overall_win_percentage.toFixed(4), (13 / 28).toFixed(4));
    assert.equal(await getManagerLeagues('nobody', '2026'), null);
    assert.equal(await getManagerLeagues('alice', '2024'), null);
});

test('rivalries use completed weeks only and skip byes', async () => {
    const { mock } = setup();
    await loadSeasonState();
    const data = await getManagerLeagues('alice', '2026');
    const r = await calculateRivalries(data, '2026');
    // Bob: 7 wins in 1001 (odd weeks) and 14 losses in 1002; Cara: 7 losses in 1001 (rosters with no team name -> user display name)
    assert.equal(r.most_wins_against.opponent_name, 'Bob Bombers');
    assert.equal(r.most_wins_against.wins, 7);
    assert.equal(r.most_wins_against.losses, 14);
    assert.equal(r.most_losses_to.opponent_name, 'Bob Bombers');
    assert.equal(r.most_losses_to.losses, 14);
    assert.ok(!mock.calls.some(c => c.endsWith('/matchups/15')), 'week 15 is still in progress and must not be read');
    assert.deepEqual(r.coverage, { leagues: 3, first_week: 1, last_week: 14 });
});

test('compare ranks managers and reports missing ones', async () => {
    setup();
    await loadSeasonState();
    const res = await compareManagers(['alice', 'bob', 'ghost'], '2026');
    assert.deepEqual(res.managers.map(m => [m.rank, m.username]), [[1, 'bob'], [2, 'alice']]);
    assert.deepEqual(res.missing_managers, ['ghost']);
    assert.equal(res.stats.managers_found, 2);
    assert.equal(res.stats.total_wins, 13 + 18);
    assert.equal(res.managers[0].total_leagues, 3);
    assert.equal(res.managers[0].active_leagues, 2);
    assert.equal(res.managers[0].leagues.length, 3);
});

test('cross-league leaderboard ranks everyone in the league', async () => {
    setup();
    await loadSeasonState();
    const res = await crossLeagueLeaderboard('1001', '2026');
    assert.equal(res.source_league.league_name, 'Dynasty <One>');
    assert.equal(res.stats.total_managers_found, 3);
    assert.deepEqual(res.leaderboard.map(m => m.username), ['bob', 'alice', 'cara']);
    assert.deepEqual(res.leaderboard.map(m => m.rank), [1, 2, 3]);
});

test('responses are trimmed and cached', async () => {
    const { mock, store } = setup();
    await loadSeasonState();
    await getManagerLeagues('alice', '2026');
    const before = mock.calls.length;
    await getManagerLeagues('alice', '2026');
    assert.equal(mock.calls.length, before, 'second search is served from cache');
    const cached = JSON.parse(store.getItem('or2:/league/1001/rosters'));
    assert.equal(cached.value[0].players, undefined, 'player lists are not cached');
});

test('a full localStorage does not break searches', async () => {
    const mock = buildMock();
    const store = memoryStore();
    store.setItem = () => { throw new Error('QuotaExceededError'); };
    configure({ fetch: mock.fetch, store });
    setSeasonState(null);
    await loadSeasonState();
    const data = await getManagerLeagues('alice', '2026');
    assert.equal(data.total_leagues, 3);
});

test('parsing pasted manager lists', () => {
    assert.deepEqual(parseManagerList('alice, bob,carl'), ['alice', 'bob', 'carl']);
    assert.deepEqual(parseManagerList('alice bob carl'), ['alice', 'bob', 'carl']);
    assert.deepEqual(parseManagerList('al bo\nzed'), ['al bo', 'zed']);
    assert.deepEqual(parseManagerList('Alice\nalice\n\nbob'), ['Alice', 'bob']);
});

test('tables of 50 split into columns of 10', () => {
    const leagues = Array.from({ length: 73 }, (_, i) => ({ id: i }));
    const t = toTables(leagues);
    assert.equal(t.length, 2);
    assert.equal(t[0].columns.length, 5);
    assert.equal(t[1].first, 51);
    assert.equal(t[1].league_count, 23);
    assert.equal(t[1].columns.at(-1).length, 3);
});
