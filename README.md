# Trustworthy Snitch

*The snitch that remembers who promised what in meetings, but is careful who it tells.*

Meeting notes get read once. A few weeks later, nobody is sure who was
supposed to do what, or what was actually decided.

Trustworthy Snitch reads meeting transcripts and pulls out the actions and
the decisions. Users can review them, correct them, and share them with
colleagues.

## Run it

The demo needs only Docker:

```sh
docker compose up --build
```

`pnpm demo` runs the same command.

It starts PostgreSQL, loads the data, then serves the API on
`http://127.0.0.1:3000` and the web application on `http://127.0.0.1:5173`.
`GET /api/meta` tells which data was loaded.

The web application opens on a list of the loaded users, grouped by
organization: choose one to use the application as that person, and use
"Changer d'utilisateur" to choose another. There is no password yet: the
chosen user is kept in a cookie. A banner says when the data shown is the
invented sample.

`docker compose down -v` stops the demo and removes the database volume, and
with it the data loaded into it.

The demo loads the data again only when the source changes between
`sample-data/` and `data/`. After editing the files of `data/`, load them
with:

```sh
docker compose run --rm load node api/dist/cli/reset.js
```

(`pnpm reset` in development.)

For development, start only the database, then the applications:

```sh
docker compose up -d postgres
cp .env.example .env
pnpm install
pnpm db:migrate
pnpm seed
pnpm dev
```

`pnpm dev` serves the web application on `http://localhost:5173` and
forwards `/api` to the API on port 3000.

`pnpm reset` empties every table and loads the data again.

The data comes from the `data/` folder when it holds `organizations.json`
(with `users.json`, and `meetings.json` with the transcript files it names,
when there are meetings), and from `sample-data/` otherwise. `data/` is never
committed.

## Status

Work in progress.

## Licence

MIT. See `LICENSE`.
