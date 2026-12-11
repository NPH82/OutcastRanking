/** Shared page helpers. */
import { loadSeasonState, getSeasonOptions, getCurrentSeason } from './season.js';

export function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const pct = p => `${(p * 100).toFixed(1)}%`;

export function badgeClass(p) {
    return p >= 0.7 ? 'bg-success' : p >= 0.6 ? 'bg-info' : p >= 0.5 ? 'bg-warning' : 'bg-danger';
}

export function medal(rank) {
    return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : String(rank);
}

export function params() {
    return new URLSearchParams(window.location.search);
}

/** Load the NFL state and return { current, options } for season menus. */
export async function initSeasons() {
    await loadSeasonState();
    return { current: getCurrentSeason(), options: getSeasonOptions() };
}

export function fillSeasonSelect(select, options, selected, current) {
    select.innerHTML = options
        .map(s => `<option value="${esc(s)}"${s === selected ? ' selected' : ''}>${esc(s)}${s === current ? ' (Current Season)' : ''}</option>`)
        .join('');
}

/** Pick a valid season from the URL, else the current one. */
export function seasonFromUrl(options, current) {
    const s = params().get('season');
    return s && options.includes(s) ? s : current;
}

export function leagueUrl(leagueId, season, manager) {
    const q = new URLSearchParams({ id: leagueId, season });
    if (manager) q.set('manager', manager);
    return `league.html?${q}`;
}

/** Rows for the league breakdown inside a leaderboard row. */
export function breakdownRows(leagues, season) {
    if (!leagues || !leagues.length) {
        return `<tr><td colspan="5" class="text-center text-muted"><em>No league data available for ${esc(season)} season</em></td></tr>`;
    }
    return leagues.map(l => `
        <tr>
            <td><a href="${esc(leagueUrl(l.league_id, season))}" class="text-decoration-none"><strong>${esc(l.league_name || 'Unknown League')}</strong></a></td>
            <td>${l.wins}-${l.losses}</td>
            <td><span class="badge ${badgeClass(l.win_percentage)}">${pct(l.win_percentage)}</span></td>
            <td>${l.total_games}</td>
            <td>${l.counts_all_members && !l.has_team
                ? '<span class="badge bg-secondary">No team</span>'
                : `<span class="badge ${l.is_active ? 'bg-success' : 'bg-secondary'}">${l.is_active ? 'Active' : 'Inactive'}</span>`}</td>
        </tr>`).join('');
}

/**
 * Leaderboard rows (main row + hidden League Breakdown row) for the
 * compare and league pages. `extraCols` adds the Leagues column on compare.
 */
export function leaderboardRows(managers, season, { showLeagues = false } = {}) {
    const cols = showLeagues ? 9 : 8;
    return managers.map((m, i) => {
        const key = `m${i}`;
        return `
        <tr class="${m.rank <= 3 ? 'table-warning' : ''}">
            <td class="rank fw-bold">${medal(m.rank)}</td>
            <td class="manager"><div><strong>${esc(m.display_name)}</strong>${m.has_team === false ? ' <span class="badge bg-secondary no-team-badge">No team in this league</span>' : ''}<br><small class="text-muted">@${esc(m.username)}</small></div></td>
            <td class="wins text-success fw-bold text-center">${m.total_wins}</td>
            <td class="losses text-danger fw-bold text-center">${m.total_losses}</td>
            <td class="win-pct text-center"><span class="badge ${badgeClass(m.win_percentage)}">${pct(m.win_percentage)}</span></td>
            <td class="total-games text-center">${m.total_games}</td>
            ${showLeagues ? `<td class="leagues text-center">${m.total_leagues}</td>` : ''}
            <td class="active-leagues text-center">${m.active_leagues}</td>
            <td><button type="button" class="btn btn-sm btn-outline-primary details-toggle" data-target="details-${key}"
                aria-expanded="false" aria-controls="details-${key}">View</button></td>
        </tr>
        <tr id="details-${key}" class="manager-details-row" style="display: none;">
            <td colspan="${cols}">
                <div class="manager-details-content p-3 bg-light">
                    <h6>League Breakdown for ${esc(m.display_name)}:</h6>
                    <div class="table-responsive">
                        <table class="table table-sm">
                            <thead><tr><th>League</th><th>Record</th><th>Win %</th><th>Games</th><th>Status</th></tr></thead>
                            <tbody>${breakdownRows(m.leagues, season)}</tbody>
                        </table>
                    </div>
                </div>
            </td>
        </tr>`;
    }).join('');
}

/** Wire the View/Hide buttons rendered by leaderboardRows. */
export function wireDetailToggles(root) {
    root.addEventListener('click', e => {
        const btn = e.target.closest('.details-toggle');
        if (!btn) return;
        const row = document.getElementById(btn.dataset.target);
        const open = row.style.display !== 'none';
        row.style.display = open ? 'none' : 'table-row';
        btn.textContent = open ? 'View' : 'Hide';
        btn.setAttribute('aria-expanded', String(!open));
    });
}

export function alertHtml(category, message) {
    return `<div class="alert alert-${esc(category)}">${esc(message)}</div>`;
}

/**
 * Type `text` into every element from `els()` one letter at a time, left to
 * right. Once the whole phrase shows, hold it, clear it and type it again.
 * Returns a function that stops the loop.
 */
export function typeLoop(els, text, { step = 120, hold = 900, timers = globalThis } = {}) {
    let i = 0, timer = null, running = true;
    const show = t => { for (const el of els()) el.textContent = t; };
    const tick = () => {
        if (!running) return;
        i++;
        show(text.substring(0, i));
        if (i >= text.length) {
            i = 0;
            timer = timers.setTimeout(() => { if (running) { show(''); timer = timers.setTimeout(tick, step); } }, hold);
            return;
        }
        timer = timers.setTimeout(tick, step);
    };
    show('');
    timer = timers.setTimeout(tick, step);
    return () => { running = false; timers.clearTimeout(timer); };
}
