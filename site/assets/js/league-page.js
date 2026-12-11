import { initSeasons, seasonFromUrl, params, esc, leaderboardRows, wireDetailToggles } from './ui.js';
import { crossLeagueLeaderboard } from './stats.js';

const content = document.getElementById('content');

function noData(message) {
    content.innerHTML = `
        <div class="alert alert-warning text-center mt-4">
            <h4>No Data Available</h4>
            <p>${esc(message)}</p>
        </div>`;
}

async function main() {
    const { current, options } = await initSeasons();
    const season = seasonFromUrl(options, current);
    document.querySelectorAll('.season-label').forEach(el => { el.textContent = season; });
    const p = params();
    const leagueId = (p.get('id') || '').trim();
    const manager = (p.get('manager') || '').trim();
    if (!/^\d+$/.test(leagueId)) return noData('No league was given. Open a league from a manager search.');

    content.innerHTML = `<div class="loading-indicator mt-4"><div class="spinner"></div><p id="progress">Loading league managers from Sleeper…</p></div>`;
    let data;
    try {
        data = await crossLeagueLeaderboard(leagueId, season, {
            onProgress: (done, total) => {
                const el = document.getElementById('progress');
                if (el) el.textContent = `Loading ${done} of ${total} managers from Sleeper…`;
            },
        });
    } catch (e) {
        return noData(`Error loading league leaderboard: ${e.message}`);
    }
    if (!data || !data.leaderboard.length) return noData('Could not load cross-league leaderboard data. Please try again.');

    const src = data.source_league;
    document.title = `${src.league_name} - Cross-League Leaderboard`;
    content.innerHTML = `
        <div class="source-league-info">
            <h4>${esc(src.league_name)}</h4>
            <p><strong>Source League:</strong> ${esc(src.league_id)}</p>
            <p><strong>Season:</strong> ${esc(src.season)}</p>
            ${manager ? `<p><strong>Opened from:</strong> ${esc(manager)}</p>` : ''}
            <p><strong>Managers Found:</strong> ${data.stats.total_managers_processed} of ${data.stats.total_managers_found}</p>
            ${data.includes_all_members ? `<p><strong>League Members:</strong> everyone who has joined this league is ranked, including ${data.stats.members_without_team} ${data.stats.members_without_team === 1 ? 'member' : 'members'} with no team assigned.</p>` : ''}
            <p class="mb-0"><em>Rankings are based on each manager's cumulative performance across ALL their leagues this season.</em></p>
        </div>
        <div class="results-section">
            <div class="results-header mb-4">
                <h2>Cross-League Manager Leaderboard (${esc(season)} Season)</h2>
                <p class="text-muted">Ranked by cumulative performance across all leagues</p>
            </div>
            <div class="table-container" role="region" aria-label="Cross-League Manager Rankings Table" tabindex="0">
                <table class="results-table table table-striped table-hover">
                    <thead class="table-dark">
                        <tr><th>Rank</th><th>Manager Name</th><th class="text-center">Wins</th><th class="text-center">Losses</th><th class="text-center">Win Percentage</th><th class="text-center">Total Games</th><th class="text-center">Active Leagues</th><th>Details</th></tr>
                    </thead>
                    <tbody>${leaderboardRows(data.leaderboard, season)}</tbody>
                </table>
            </div>
        </div>`;
    wireDetailToggles(content);
}

main();
