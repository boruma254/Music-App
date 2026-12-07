# Setup

How to run Music Browser on your own computer, from a fresh clone.

The project has two parts, each with its own packages:

- **The web app** (root folder): Next.js, runs on port 3000.
- **The API server** (`backend/`): Express and MongoDB, runs on port 3001.

## What you need

- Node.js 22.12 or newer, and npm.
- Docker, to run MongoDB. Any MongoDB 7 server works instead.
- Optional: a Spotify developer app, to try the Spotify features.

## 1. Install

```bash
git clone https://github.com/boruma254/Music-App.git
cd Music-App
npm install
npm --prefix backend install
```

## 2. Start MongoDB

```bash
docker run -d --name music-app-mongo -p 127.0.0.1:27017:27017 -v music-app-mongo-data:/data/db mongo:7
```

The data lives in the `music-app-mongo-data` volume, so it survives restarts. Next time, start it with `docker start music-app-mongo`.

## 3. Settings

```bash
cp .env.local.example .env.local
```

Both parts read `.env.local` in the root folder. The defaults work with the MongoDB above, so you only need to edit it for Spotify.

| Setting | Read by | Default |
| --- | --- | --- |
| `MONGODB_URI` | API server | `mongodb://localhost:27017/music-app` |
| `PORT` | API server | `3001` |
| `NEXT_PUBLIC_API_URL` | Web app | `http://localhost:3001` |
| `SPOTIFY_CLIENT_ID` | API server | none: Spotify features are off |
| `SPOTIFY_CLIENT_SECRET` | API server | none: Spotify features are off |
| `SPOTIFY_REDIRECT_URI` | API server | `http://127.0.0.1:3000/` |

`.env.local` is ignored by git. Never commit it.

## 4. Add the sample catalog

```bash
npm run seed
```

This **deletes every user, track, album, artist and playlist** in the database at `MONGODB_URI`, then adds sample music and a demo account. The demo account's email and password are in `backend/seed.js`. Run it only against a local database.

## 5. Run

In two terminals:

```bash
npm run backend
```

```bash
npm run dev
```

Open <http://127.0.0.1:3000>. Use `127.0.0.1` rather than `localhost`: Spotify returns you to `127.0.0.1`, and the browser keeps your sign-in separately for each address.

Check the API at <http://localhost:3001/api/health>.

## 6. Spotify (optional)

1. Sign in at <https://developer.spotify.com/dashboard> and create an app. Select **Web API**.
2. Add the redirect URI `http://127.0.0.1:3000/` exactly. Spotify no longer accepts `localhost` in redirect URIs.
3. Copy the client ID and client secret into `.env.local`.
4. Restart the API server.
5. In the app, open **Settings** and press **Connect Spotify**.

A new Spotify app is in development mode: only the Spotify accounts you add under **User Management** in the dashboard can connect, at most 5.

Spotify's rules require the app to delete what it got from an account when access ends. Disconnecting in Settings, or removing the app's access in Spotify, deletes that account's tokens and synced plays; the second takes effect at the next sync. See issue #8.

## Troubleshooting

- **"MongoDB connection failed"** when the API starts: check that MongoDB is running (`docker ps`) and that `MONGODB_URI` points to it.
- **"Invalid redirect URI"** from Spotify: the URI in the dashboard and `SPOTIFY_REDIRECT_URI` must match exactly, including the final `/`.
- **Spotify returns you signed out**: you opened the app at `localhost`. Open <http://127.0.0.1:3000> and sign in there.
- **Port already in use**: stop the other server, or set `PORT` (API) and update `NEXT_PUBLIC_API_URL` to match.

## Checks and tests

GitHub runs these on every pull request and every push to `main` (`.github/workflows/ci.yml`). Run them yourself before you push.

Web app, from the root folder:

```bash
npm run typecheck
npm run lint
npm test
```

API server:

```bash
npm --prefix backend run lint
npm --prefix backend test
```

The API tests need MongoDB. They use the `music-app-test` database, or the one in `MONGODB_TEST_URI`, and **delete everything in it**. They refuse to run against a database whose name doesn't contain `test`.
