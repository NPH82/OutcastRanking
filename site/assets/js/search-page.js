import { initSeasons, fillSeasonSelect, seasonFromUrl, params, esc, alertHtml, leagueUrl, typeLoop } from './ui.js';
import { getManagerLeagues, summarize, calculateRivalries, parseManagerList, MAX_COMPARE } from './stats.js';

const $ = sel => document.querySelector(sel);
let searchToken = 0;

function switchTab(tab) {
    document.querySelectorAll('.search-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    document.querySelectorAll('.search-content').forEach(c => c.classList.toggle('active', c.id === `${tab}-search`));
}

function pctClass(p) {
    const v = p * 100;
    return v >= 70 ? 'excellent' : v >= 50 ? 'good' : 'poor';
}

function rivalBox(type, icon, title, emptyText) {
    return `
        <div class="rival-container ${type === 'favorite' ? 'favorite-opponent' : 'biggest-rival'}" data-rival-type="${type}">
            <div class="rival-header"><span class="rival-icon">${icon}</span><h4>${title}</h4></div>
            <div class="rival-content">
                <div class="rival-name">Analysis Pending</div>
                <div class="rival-record" style="display: none;"></div>
                <div class="rival-percentage" style="display: none;"></div>
                <div class="no-data">${emptyText}</div>
            </div>
        </div>`;
}

function renderManager(data) {
    const s = data.summary;
    const tables = data.tables.map(t => `
        <div class="leagues-container">
            <div class="table-header">Table ${t.table_number} - Leagues ${t.first} to ${t.first + t.league_count - 1}</div>
            <div class="leagues-table">
                ${t.columns.map(col => `
                    <div class="league-column">
                        ${col.map(l => `
                            <a class="league-item" href="${esc(leagueUrl(l.league_id, data.season, data.display_name))}" style="display:block;text-decoration:none;color:inherit;">
                                <div class="league-name">${esc(l.league_name)}</div>
                                <div class="league-record">
                                    ${l.counts_all_members && !l.has_team
                                        ? '<span class="no-games">No team assigned</span>'
                                        : l.total_games > 0
                                        ? `${l.user_wins}W-${l.user_losses}L <span class="win-percentage ${pctClass(l.win_percentage)}">(${(l.win_percentage * 100).toFixed(1)}%)</span>`
                                        : '<span class="no-games">No games played</span>'}
                                </div>
                                <div class="league-team">${l.counts_all_members && !l.has_team ? 'League member' : esc(l.user_team_name)}</div>
                                <div class="league-record">${l.total_teams} teams</div>
                            </a>`).join('')}
                    </div>`).join('')}
            </div>
        </div>`).join('');

    $('#results').innerHTML = `
        <div class="manager-summary">
            <h2>${esc(data.display_name)}</h2>
            <p>${esc(data.season)} Season Overview</p>
            <div class="summary-stats">
                <div class="stat-item"><div class="stat-value">${data.total_leagues}</div><div class="stat-label">Total Leagues</div></div>
                <div class="stat-item"><div class="stat-value">${s.active_leagues}</div><div class="stat-label">Active Leagues</div></div>
                <div class="stat-item"><div class="stat-value">${s.total_wins}-${s.total_losses}</div><div class="stat-label">Total Record</div></div>
                <div class="stat-item"><div class="stat-value">${(s.overall_win_percentage * 100).toFixed(1)}%</div><div class="stat-label">Overall Win %</div></div>
            </div>
            <div class="rival-analysis">
                <h3>Head-to-Head Analysis</h3>
                <div class="rival-containers">
                    ${rivalBox('favorite', '🎯', 'Favorite Opponent', 'Head-to-head data will be calculated across all leagues to find your most dominated opponent')}
                    ${rivalBox('rival', '💀', 'Biggest Rival', 'Head-to-head data will be calculated across all leagues to find your biggest nemesis')}
                </div>
            </div>
        </div>
        ${tables}`;
}

// "Analysis Pending" typed left to right, then cleared and typed again, until the analysis is done
function startPendingAnimation() {
    return typeLoop(() => document.querySelectorAll('[data-rival-type] .rival-name'), 'Analysis Pending');
}

function showCoverage(c) {
    const box = document.querySelector('.rival-analysis');
    if (!box || !c) return;
    const note = document.createElement('p');
    note.className = 'rival-coverage';
    note.textContent = c.last_week
        ? `Counts every completed game across ${c.leagues} league${c.leagues === 1 ? '' : 's'}, weeks ${c.first_week} to ${c.last_week}.`
        : 'No completed weeks yet this season.';
    box.appendChild(note);
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Each league shared with this opponent and the games played against them there. */
function rivalLeagues(rival) {
    const played = rival.leagues.filter(l => l.wins + l.losses + l.ties > 0).length;
    const rows = rival.leagues.map(l => {
        const games = l.wins + l.losses + l.ties;
        const result = games
            ? `${l.wins}W-${l.losses}L${l.ties ? `-${l.ties}T` : ''} <span class="rival-weeks">(week${l.weeks.length === 1 ? '' : 's'} ${l.weeks.join(', ')})</span>`
            : '<span class="rival-weeks">No game yet</span>';
        return `<li><span class="rival-league-name">${esc(l.league_name)}</span><span class="rival-league-result">${result}</span></li>`;
    }).join('');
    return `
        <details class="rival-leagues">
            <summary>${plural(rival.shared_leagues, 'shared league')}, played in ${played}</summary>
            <ul>${rows}</ul>
        </details>`;
}

function showRival(type, rival) {
    const box = document.querySelector(`[data-rival-type="${type}"]`);
    if (!box) return;
    const name = box.querySelector('.rival-name');
    const record = box.querySelector('.rival-record');
    const percentage = box.querySelector('.rival-percentage');
    const noData = box.querySelector('.no-data');
    if (!rival) {
        name.textContent = 'No data yet';
        noData.textContent = 'No completed head-to-head games found for this season.';
        return;
    }
    name.textContent = rival.opponent_name;
    record.innerHTML = `<span class="wins">${rival.wins}W</span> - <span class="losses">${rival.losses}L</span>`;
    record.style.display = 'block';
    percentage.textContent = `(${(rival.win_percentage * 100).toFixed(1)}% vs them)`;
    percentage.style.display = 'block';
    noData.style.display = 'none';
    box.querySelector('.rival-content').insertAdjacentHTML('beforeend', rivalLeagues(rival));
}

async function searchManager(username, season) {
    const token = ++searchToken;
    const button = $('#single-form button[type="submit"]');
    button.textContent = 'Searching...';
    button.disabled = true;
    $('#messages').innerHTML = '';
    $('#results').innerHTML = '<div class="loading-indicator"><div class="spinner"></div><p>Loading leagues from Sleeper…</p></div>';
    try {
        const data = await getManagerLeagues(username, season);
        if (token !== searchToken) return;
        if (!data) {
            $('#results').innerHTML = '';
            $('#messages').innerHTML = alertHtml('error', `Manager '${username}' not found or has no leagues in ${season} season.`);
            return;
        }
        data.summary = summarize(data.leagues);
        $('#messages').innerHTML = alertHtml('success', `Found ${data.total_leagues} leagues for ${data.display_name} in ${season} season.`);
        renderManager(data);
        const stop = startPendingAnimation();
        try {
            const r = await calculateRivalries(data, season);
            if (token !== searchToken) return;
            stop();
            showRival('favorite', r.most_wins_against);
            showRival('rival', r.most_losses_to);
            showCoverage(r.coverage);
        } catch (e) {
            stop();
            document.querySelectorAll('[data-rival-type] .rival-name').forEach(el => {
                el.textContent = 'Analysis Failed';
                el.style.color = '#ff6b6b';
            });
        }
    } catch (e) {
        if (token !== searchToken) return;
        $('#results').innerHTML = '';
        $('#messages').innerHTML = alertHtml('error', `Error searching for manager: ${e.message}`);
    } finally {
        if (token === searchToken) {
            button.textContent = 'Search Manager';
            button.disabled = false;
        }
    }
}

async function main() {
    const { current, options } = await initSeasons();
    const season = seasonFromUrl(options, current);
    fillSeasonSelect($('#season'), options, season, current);
    fillSeasonSelect($('#multi_season'), options, season, current);

    document.querySelectorAll('.search-tab').forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));

    $('#single-form').addEventListener('submit', e => {
        e.preventDefault();
        const user = $('#username').value.trim();
        const s = $('#season').value;
        if (!user) return;
        const q = new URLSearchParams({ user, season: s });
        history.pushState(null, '', `?${q}`);
        searchManager(user, s);
    });

    $('#multi-form').addEventListener('submit', e => {
        e.preventDefault();
        const names = parseManagerList($('#manager_list').value);
        if (names.length < 2) {
            $('#messages').innerHTML = alertHtml('error', 'Please enter at least 2 manager usernames to compare.');
            return;
        }
        if (names.length > MAX_COMPARE) {
            $('#messages').innerHTML = alertHtml('error', `Maximum ${MAX_COMPARE} managers allowed for comparison.`);
            return;
        }
        const q = new URLSearchParams({ season: $('#multi_season').value, managers: names.join(',') });
        window.location.href = `compare.html?${q}`;
    });

    const loadFromUrl = () => {
        const p = params();
        const user = (p.get('user') || '').trim();
        if (user) {
            $('#username').value = user;
            searchManager(user, seasonFromUrl(options, current));
        } else {
            searchToken++;
            $('#results').innerHTML = '';
            $('#messages').innerHTML = '';
        }
    };
    window.addEventListener('popstate', loadFromUrl);
    loadFromUrl();
}

main();
