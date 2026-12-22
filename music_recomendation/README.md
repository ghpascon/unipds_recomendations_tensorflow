# Music recommendation data pipeline

This project imports the Spotify-style CSV dataset into PostgreSQL with pgvector and retrieves similar tracks by cosine distance. The current vectors are hand-engineered normalized audio features; TensorFlow and learned embeddings are not used in this data phase.

## Data flow

1. Load and parse `src/data/music_dataset.csv`.
2. Validate and preprocess typed track metadata and audio features.
3. Fit and apply a dataset normalizer; save its parameters with the import.
4. Store track metadata, original features, and a 31-dimensional vector in PostgreSQL.
5. Query nearest tracks through pgvector (cosine similarity), with optional genre and explicit-content filters.

The 31 dimensions are 4 min-max-scaled values, 7 values already in `[0, 1]`, 12 key categories, mode, 6 time-signature positions (the observed categories plus unknown), and explicitness. Re-imports are atomic snapshots: duplicate IDs resolve to the last row in the CSV, and tracks no longer present in the input are removed only when the import commits successfully.

## Run with Docker Compose

Configure the existing `.env` with the database credentials. Start PostgreSQL and wait until it is healthy:

```sh
docker compose up -d db
```

Run the one-shot ingestion job:

```sh
docker compose run --build --rm app npm run ingest
```

The job creates the tables and HNSW cosine index if needed, imports the dataset transactionally, and prints validation plus import statistics. The source directory is mounted read-only in the container; dependencies remain those installed in the image.

## Local commands

With PostgreSQL running and `.env` configured:

```sh
npm run ingest
npm run recommend -- --track-id <track-id> --limit 10
```

Optional recommendation filters:

```sh
npm run recommend -- --track-id <track-id> --limit 10 --genre rock --exclude-explicit
```

`recommendFromFeatures(features, options)` in `src/services/RecommendationService.js` provides the app-facing entry point for a future form/API. `features` should contain the same typed audio feature fields produced by preprocessing. This service uses the persisted normalizer so app input and imported tracks share a vector space.

Cosine similarity ranks relative proximity in the current feature representation; it is not a confidence score. Filtered searches use pgvector's iterative HNSW scan to improve the chance of returning the requested number of matches.

The database connection uses `DATABASE_URL` when present; otherwise it reads `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD`. Inside Compose, `DB_HOST` should be `db`; from the host, use `localhost` and the published port.

## Checks

```sh
npm test
```
