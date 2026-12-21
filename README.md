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

`pnpm demo:sample` runs the same command.

It starts PostgreSQL, loads the invented sample data of `sample-data/`, then
serves the API on `http://127.0.0.1:3000` and the web application on
`http://127.0.0.1:5173`. `GET /api/meta` tells which data was loaded.

Three ports of the machine must be free: 5432 (PostgreSQL), 3000 and 5173.
When another PostgreSQL already uses 5432, choose another port for this one;
the demo itself does not use it:

```sh
POSTGRES_PORT=5433 docker compose up --build
```

The web application opens on a list of the loaded users, grouped by
organization: choose one to use the application as that person, and use
"Changer d'utilisateur" to choose another. There is no password yet: the
chosen user is kept in a cookie. A banner says when the data shown is the
invented sample.

`docker compose down -v` stops the demo and removes the database volume, and
with it the data loaded into it.

### Your own data

Each command names the data it loads; none chooses for you. To run the demo
on the files of the `data/` folder (`organizations.json` and `users.json`, in
the shape of `sample-data/`):

```sh
docker compose -f compose.yaml -f compose.data.yaml up --build
```

`pnpm demo:data` runs the same command. It fails, and says which file is
missing, when `data/` is not there: it never loads the sample in its place.
`data/` is never committed.

The demo of the data replaces a database that holds the sample. The demo of
the sample refuses a database that holds your data, so that typing the first
command by habit erases nothing. A demo that finds its own data already
loaded does not load it again. After editing the files of `data/`, load them
with:

```sh
docker compose -f compose.yaml -f compose.data.yaml run --rm load node api/dist/cli/reset.js data
```

To go back to the sample:

```sh
docker compose run --rm load node api/dist/cli/reset.js sample
```

### Development

Start only the database, then the applications:

```sh
docker compose up -d postgres
cp .env.example .env
pnpm install
pnpm db:migrate
pnpm seed:sample
pnpm dev
```

`pnpm dev` serves the web application on `http://localhost:5173` and
forwards `/api` to the API on port 3000.

| Command | What it does |
| --- | --- |
| `pnpm seed:sample` | Loads `sample-data/` into an empty database |
| `pnpm seed:data` | Loads the folder named by `DATA_DIR` (`./data`) into an empty database |
| `pnpm reset:sample` | Empties every table, then loads `sample-data/` |
| `pnpm reset:data` | Empties every table, then loads the folder named by `DATA_DIR` |

A data folder holds `organizations.json` and `users.json`, and `meetings.json`
with the transcript files it names when there are meetings.

With `POSTGRES_PORT` changed, give the same port to `DATABASE_URL` in `.env`.

## Status

Work in progress.

## Licence

MIT. See `LICENSE`.
