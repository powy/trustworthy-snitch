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
`http://localhost:5173` (open it at that address: sign-in is refused from any
other origin, see `WEB_ORIGIN` below). `GET /api/meta` tells which data was
loaded.

Three ports of the machine must be free: 5432 (PostgreSQL), 3000 and 5173.
When another PostgreSQL already uses 5432, choose another port for this one;
the demo itself does not use it:

```sh
POSTGRES_PORT=5433 docker compose up --build
```

A banner says when the data shown is the invented sample.

## Signing in

The web application opens on a sign-in form: an email and a password. The
session lasts 30 days, and "Se déconnecter" in the header ends it.

Every loaded user, sample or `data/`, gets the same demonstration password:
`demo-password`, or the value of `SEED_DEMO_PASSWORD` when it is set in the
environment of `seed`, `reset` or the demo load. It is stored only as an
argon2id hash. One shared password is acceptable only because every user is
fictional: never load real users with it.

A database loaded before sign-in existed has users without a password, and
the demo load does not load unchanged data again: after upgrading, load the
data again with one of the reset commands below (or `pnpm reset:sample`,
`pnpm reset:data`, or `docker compose down -v`) so that every user gets the
password.

The users of the sample data, all with that password. When the sample is
loaded, the sign-in page also lists them, and a click fills the email:

| Name | Organization | Email |
| --- | --- | --- |
| Camille Auberive | Atelier Lumière du Nord | `camille.auberive@lumiere-nord.example` |
| Basile Torrenti | Atelier Lumière du Nord | `basile.torrenti@lumiere-nord.example` |
| Salomé Vergnaud | Atelier Lumière du Nord | `salome.vergnaud@lumiere-nord.example` |
| Éloïse Marchetti | Coopérative du Moulin Bleu | `eloise.marchetti@moulin-bleu.example` |
| Lucien Delpierre | Coopérative du Moulin Bleu | `lucien.delpierre@moulin-bleu.example` |
| Noémie Castellan | Coopérative du Moulin Bleu | `noemie.castellan@moulin-bleu.example` |

With your own data in `data/`, the sign-in page lists nobody: it is a public
page, and it never shows the users of data that is not the sample. Sign in
with the `email` of any user of `data/users.json`, and the same password.

`WEB_ORIGIN` (default `http://localhost:5173`) is the origin of the web
application. A request that changes data (any method but GET, HEAD and
OPTIONS) with an `Origin` header from another origin is refused with `403`:
open the application at that origin. The session cookie is `Secure` when
`WEB_ORIGIN` starts with `https://`.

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

## Extraction by a real model

By default, an extraction replays the result recorded for the meeting in
`extractions/` beside the data: no transcript leaves the application and no
model is called.

With `EXTRACTOR=llm`, each extraction a user starts sends the meeting's
transcript (one line per turn: index, speaker, text) and the meeting date to
the configured provider. The only provider written is Anthropic: the
transcript is then sent to the Anthropic API. Nothing is sent when
`EXTRACTOR` is `replay` or unset.

These variables are read by `pnpm dev`, not by the Docker demo: the demo
always replays.

| Variable | Meaning | Default |
| --- | --- | --- |
| `EXTRACTOR` | `replay` or `llm` | `replay` |
| `LLM_PROVIDER` | `anthropic` | none, required with `llm` |
| `LLM_MODEL` | the model's name, from the provider's documentation | none, required with `llm` |
| `LLM_API_KEY` | the provider's key, only in `.env`, never committed | none, required with `llm` |
| `LLM_MAX_OUTPUT_TOKENS` | the upper limit of an answer | `4000` |

The API refuses to start with `EXTRACTOR=llm` when one of the required
variables is missing, and names it. It also refuses to start with
`EXTRACTOR=llm` when `ANTHROPIC_CUSTOM_HEADERS` is set: the provider's client
library would add those headers to every request carrying a transcript, and
could replace the key. A run records the input and output
tokens the provider reports, and a run already done from the same inputs is
reused without calling the provider again. The meeting page shows the token
counts of its latest run when it has them.

### Recording a model's result

`EXTRACTOR=llm pnpm --silent extraction:record <meeting source id>`, on a
loaded database and with the `LLM_*` variables above in `.env`, sends that
meeting's transcript to the configured provider and writes its answer as
`DATA_DIR/extractions/<meeting source id>.json`, the recorded result the replay
extractor uses; `pnpm reset:data` then loads it.
Nothing is written when the answer does not match the output format. An item
citing a turn the meeting does not have is kept in the file and named in a
warning: an extraction drops it. An existing file
is never replaced: remove it first to record the meeting again. The command
prints the file name, the counts of actions and decisions and the tokens spent.

Set `EXTRACTOR=llm` on that command line only, never in `.env`: `pnpm dev`
reads the same file, so the application would call the model too.

With the sample data loaded, the file still goes to `DATA_DIR/extractions/`:
the sample keeps its own `sample-data/extractions/`, so `pnpm reset:sample`
does not load it. Remove such files before putting real data in `DATA_DIR`: loading
refuses a recorded result that names no meeting of `meetings.json`.

### Tokens on the sample data

| Meeting | Turns | Input tokens | Output tokens |
| --- | --- | --- | --- |
| `meeting-lumiere-lancement` | 20 | not measured | not measured |
| `meeting-lumiere-client` | 14 | not measured | not measured |
| `meeting-lumiere-entretien` | 11 | not measured | not measured |
| `meeting-moulin-qualite` | 14 | not measured | not measured |
| `meeting-moulin-point-rapide` | 7 | not measured | not measured |

No model has been called on the sample data yet: the counts are filled by
running `EXTRACTOR=llm pnpm --silent extraction:record` on each meeting with a
provider key.

## Status

Work in progress.

## Licence

MIT. See `LICENSE`.
