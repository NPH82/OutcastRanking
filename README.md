# OutcastRanking

A web app for ranking and analyzing fantasy football managers across multiple Sleeper leagues.

🌐 **[Live site](https://nph82.github.io/OutcastRanking/)** (GitHub Pages)

The site is static: the pages in `site/` call the public [Sleeper API](https://docs.sleeper.com/) straight from the browser, so there is no server or database to run. The original Flask version was removed; it is still in the git history before this change if it is ever needed.

## Features

- **Manager Search**: Look up individual managers and view their performance across all leagues
- **Cross-League Rankings**: Compare managers from the same league across all their other leagues
- **Multi-Manager Comparison**: Rank up to 100 managers simultaneously
- **Head-to-Head Analysis**: Discover your biggest rivals and favorite opponents
- **Performance Statistics**: Track wins, losses, and win percentages across multiple seasons
- **Dark Mode Support**: Toggle between light and dark themes
- **WCAG AA Compliant**: Accessible design for all users

## Hosting on GitHub Pages

The workflow in `.github/workflows/pages.yml` runs the site tests and publishes `site/` whenever `main` changes.

One-time setup: in the repository's **Settings > Pages**, set **Source** to **GitHub Actions**.

To try the static site locally:

```bash
python3 -m http.server 8000 --directory site
# then open http://localhost:8000
```

Run the site tests (Node 20 or newer):

```bash
node --test tests/site/*.test.mjs
```

### How the static site works

- `site/assets/js/sleeper.js` calls the Sleeper API, at most 6 requests at a time, and caches trimmed responses in the browser (localStorage) so repeat searches are fast.
- `site/assets/js/season.js` reads the current season and week from Sleeper's `/state/nfl`, so the season menu rolls over on its own each year.
- `site/assets/js/stats.js` holds the records, rivalries, comparison and cross-league ranking logic.
- Pages: `index.html` (manager search and compare form), `compare.html` (multi-manager leaderboard) and `league.html` (cross-league leaderboard). Searches are in the URL, so results can be bookmarked and shared.

## Project Structure

```
OutcastRanking/
├── .github/workflows/pages.yml   # Runs the site tests and deploys site/
├── site/
│   ├── index.html                # Manager search and compare form
│   ├── compare.html              # Multi-manager leaderboard
│   ├── league.html               # Cross-league leaderboard
│   └── assets/
│       ├── js/                   # Sleeper client, season, stats and page scripts
│       └── *.css, dark-mode.js   # Styles and theme toggle
└── tests/site/                   # Node tests against a mocked Sleeper API
```

## API Integration

The site integrates with the [Sleeper API](https://docs.sleeper.com/) to fetch fantasy football league data. No API key is required.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests (if available)
5. Submit a pull request

## License

This project is provided as-is for personal and educational use.

## Support

For issues, questions, or suggestions, please open an issue on GitHub.

## Acknowledgments

- Data provided by [Sleeper API](https://docs.sleeper.com/)
