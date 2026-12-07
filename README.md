# Music Browser

A music app where you browse a catalog, play songs, and keep a record of what you listen to.

The plan is to grow it into a platform where artists upload music and listeners stream it. That work is tracked as [issues on GitHub](https://github.com/boruma254/Music-App/issues), grouped into [milestones](https://github.com/boruma254/Music-App/milestones).

## What works today

- Accounts: sign up, sign in, sign out.
- A sample catalog of tracks, albums, artists and playlists, with search and a built-in player.
- **Spotify** (optional): import your playlists, and sync your listening history.
- **YouTube**: import your watch history from a Google Takeout download.
- **History**: charts and top lists from the plays you have synced or imported.
- **Journal**: each day's listening grouped into sessions, with a title, notes, mood and place you add.

## Run it

See [docs/setup.md](docs/setup.md). In short, with MongoDB running and `.env.local` in place:

```bash
npm install
npm --prefix backend install
npm run seed
npm run backend
npm run dev
```

Then open <http://127.0.0.1:3000>.

## Project layout

| Folder | What it holds |
| --- | --- |
| `app/` | Next.js pages and the Spotify return route |
| `components/` | Screens (`tabs/`), the player, and shared UI (`ui/`) |
| `hooks/`, `services/` | Browser logic and the calls to the API server |
| `backend/` | The API server: Express routes, Mongoose models, Spotify sync |
| `docs/` | Setup and other guides |

## Scripts

Run from the root folder.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the web app on port 3000 |
| `npm run build` | Builds the web app for production |
| `npm run backend` | Starts the API server on port 3001 |
| `npm run seed` | Replaces the database's contents with the sample catalog |
| `npm run typecheck`, `npm run lint`, `npm test` | Checks the web app; see [docs/setup.md](docs/setup.md#checks-and-tests) for the API server's |
