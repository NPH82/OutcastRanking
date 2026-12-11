import { initSeasons, seasonFromUrl, params, esc, pct, leaderboardRows, wireDetailToggles } from './ui.js';
import { compareManagers, parseManagerList, MAX_COMPARE } from './stats.js';

const content = document.getElementById('content');

function noData(message) {
    content.innerHTML = `
        <div class="alert alert-warning text-center mt-4">
            <h4>No Comparison Data</h4>
            <p>${esc(message)}</p>
            <a href="./" class="btn btn-primary">Try Again</a>
        </div>`;
}

async function main() {
    const { current, options } = await initSeasons();
    const season = seasonFromUrl(options, current);
    document.querySelectorAll('.season-label').forEach(el => { el.textContent = season; });

    const names = parseManagerList((params().get('managers') || '').replace(/,/g, '\n'));
    if (names.length < 2) return noData('Please enter at least 2 manager usernames to compare.');
    if (names.length > MAX_COMPARE) return noData(`Maximum ${MAX_COMPARE} managers allowed for comparison.`);

    content.innerHTML = `<div class="loading-indicator mt-4"><div class="spinner"></div><p id="progress">Loading 0 of ${names.length} managers from Sleeper…</p></div>`;
    let result;
    try {
        result = await compareManagers(names, season, {
            onProgress: (done, total) => {
                const el = document.getElementById('progress');
                if (el) el.textContent = `Loading ${done} of ${total} managers from Sleeper…`;
            },
        });
    } catch (e) {
        return noData(`Error comparing managers: ${e.message}`);
    }
    if (!result.managers.length) return noData('Could not find data for the requested managers. Please check usernames and try again.');

    const st = result.stats;
    content.innerHTML = `
        <div class="comparison-stats">
            <h4>Comparison Overview</h4>
            <div class="row">
                <div class="col-md-3"><div class="stat-item"><div class="stat-value">${st.managers_found}</div><div class="stat-label">Managers Found</div></div></div>
                <div class="col-md-3"><div class="stat-item"><div class="stat-value">${st.total_games}</div><div class="stat-label">Total Games</div></div></div>
                <div class="col-md-3"><div class="stat-item"><div class="stat-value">${st.total_wins}</div><div class="stat-label">Combined Wins</div></div></div>
                <div class="col-md-3"><div class="stat-item"><div class="stat-value">${pct(st.average_win_percentage)}</div><div class="stat-label">Average Win %</div></div></div>
            </div>
        </div>
        ${result.missing_managers.length ? `
        <div class="missing-managers">
            <h6>⚠️ Missing Managers</h6>
            <p class="mb-0">Could not find data for: <strong>${esc(result.missing_managers.join(', '))}</strong></p>
            <small>Please check the usernames and try again.</small>
        </div>` : ''}
        <div class="results-section">
            <div class="results-header mb-4">
                <h2>Manager Comparison Leaderboard (${esc(season)} Season)</h2>
                <p class="text-muted">Ranked by cumulative performance across all leagues</p>
            </div>
            <div class="table-container">
                <table class="results-table table table-striped table-hover">
                    <thead class="table-dark">
                        <tr><th>Rank</th><th>Manager</th><th>Wins</th><th>Losses</th><th>Win %</th><th>Total Games</th><th>Leagues</th><th>Active Leagues</th><th>Details</th></tr>
                    </thead>
                    <tbody>${leaderboardRows(result.managers, season, { showLeagues: true })}</tbody>
                </table>
            </div>
        </div>`;
    wireDetailToggles(content);
}

main();
