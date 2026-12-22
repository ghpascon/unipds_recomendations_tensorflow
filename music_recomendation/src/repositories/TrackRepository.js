import { database } from '../database.js';

const VECTOR_DIMENSIONS = 31;
const INSERT_BATCH_SIZE = 500;

const TRACK_COLUMNS = [
    'track_id',
    'name',
    'artists',
    'album',
    'genre',
    'explicit',
    'features',
    'embedding'
];

function vectorLiteral(vector) {
    const values = typeof vector === 'string'
        ? vector.slice(1, -1).split(',').map(Number)
        : vector;

    if (!Array.isArray(values) ||
        values.length !== VECTOR_DIMENSIONS ||
        !values.every(Number.isFinite)) {
        throw new Error(
            `Expected a finite ${VECTOR_DIMENSIONS}-dimensional vector`
        );
    }

    return `[${values.join(',')}]`;
}

function insertValues(records, startIndex = 0) {
    const values = [];
    const placeholders = records.map((track, rowIndex) => {
        const offset = startIndex + rowIndex * TRACK_COLUMNS.length;
        const features = track.features;
        const row = [
            track.trackId,
            track.name,
            track.artists,
            track.album,
            track.genre,
            features.explicit,
            JSON.stringify(features),
            vectorLiteral(track.vector)
        ];

        values.push(...row);

        return `(${row.map((_, columnIndex) =>
            `$${offset + columnIndex + 1}`
        ).join(', ')})`;
    });

    return { placeholders: placeholders.join(', '), values };
}

export async function ensureSchema() {
    await database.query('CREATE EXTENSION IF NOT EXISTS vector');

    await database.query(`
        CREATE TABLE IF NOT EXISTS tracks (
            track_id text PRIMARY KEY,
            name text,
            artists text[] NOT NULL DEFAULT '{}',
            album text,
            genre text,
            explicit boolean NOT NULL,
            features jsonb NOT NULL,
            embedding vector(${VECTOR_DIMENSIONS}) NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    `);

    await database.query(`
        CREATE TABLE IF NOT EXISTS recommender_metadata (
            key text PRIMARY KEY,
            value jsonb NOT NULL,
            updated_at timestamptz NOT NULL DEFAULT now()
        )
    `);

    await database.query(`
        CREATE INDEX IF NOT EXISTS tracks_embedding_hnsw_idx
        ON tracks USING hnsw (embedding vector_cosine_ops)
    `);

    await database.query(`
        CREATE INDEX IF NOT EXISTS tracks_genre_idx ON tracks (genre)
    `);
}

export async function replaceDataset(records, normalizerParameters, stats, onBatch) {
    const client = await database.connect();

    try {
        await client.query('BEGIN');
        await client.query(`
            CREATE TEMP TABLE track_staging (LIKE tracks INCLUDING DEFAULTS)
            ON COMMIT DROP
        `);

        for (let offset = 0; offset < records.length; offset += INSERT_BATCH_SIZE) {
            const batch = records.slice(offset, offset + INSERT_BATCH_SIZE);
            const { placeholders, values } = insertValues(batch);

            await client.query(
                `INSERT INTO track_staging (${TRACK_COLUMNS.join(', ')}) VALUES ${placeholders}`,
                values
            );

            onBatch?.(Math.min(offset + batch.length, records.length), records.length);
        }

        await client.query(`
            INSERT INTO tracks (${TRACK_COLUMNS.join(', ')})
            SELECT ${TRACK_COLUMNS.join(', ')} FROM track_staging
            ON CONFLICT (track_id) DO UPDATE SET
                name = EXCLUDED.name,
                artists = EXCLUDED.artists,
                album = EXCLUDED.album,
                genre = EXCLUDED.genre,
                explicit = EXCLUDED.explicit,
                features = EXCLUDED.features,
                embedding = EXCLUDED.embedding,
                updated_at = now()
        `);

        await client.query(`
            DELETE FROM tracks AS existing
            WHERE NOT EXISTS (
                SELECT 1 FROM track_staging AS staged
                WHERE staged.track_id = existing.track_id
            )
        `);

        await client.query(
            `INSERT INTO recommender_metadata (key, value)
             VALUES ('normalizer', $1::jsonb)
             ON CONFLICT (key) DO UPDATE SET
                value = EXCLUDED.value,
                updated_at = now()`,
            [JSON.stringify(normalizerParameters)]
        );

        await client.query(
            `INSERT INTO recommender_metadata (key, value)
             VALUES ('last_ingestion', $1::jsonb)
             ON CONFLICT (key) DO UPDATE SET
                value = EXCLUDED.value,
                updated_at = now()`,
            [JSON.stringify({
                ...stats,
                importedTracks: records.length,
                importedAt: new Date().toISOString()
            })]
        );

        await client.query('COMMIT');

        return { importedTracks: records.length };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export async function findTrackById(trackId) {
    const result = await database.query(
        `SELECT track_id AS "trackId", embedding::text AS embedding
         FROM tracks WHERE track_id = $1`,
        [trackId]
    );

    return result.rows[0] ?? null;
}

export async function getMetadata(key) {
    const result = await database.query(
        'SELECT value FROM recommender_metadata WHERE key = $1',
        [key]
    );

    return result.rows[0]?.value ?? null;
}

export async function recommendByVector(vector, options = {}) {
    const {
        limit = 10,
        genre,
        excludeExplicit = false,
        excludeTrackId
    } = options;

    if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error('Recommendation limit must be between 1 and 100');
    }

    const parameters = [vectorLiteral(vector)];
    const filters = [];

    if (genre) {
        parameters.push(genre);
        filters.push(`genre = $${parameters.length}`);
    }

    if (excludeExplicit) {
        filters.push('explicit = false');
    }

    if (excludeTrackId) {
        parameters.push(excludeTrackId);
        filters.push(`track_id <> $${parameters.length}`);
    }

    parameters.push(limit);

    const client = await database.connect();
    let result;

    try {
        await client.query('BEGIN');
        await client.query("SET LOCAL hnsw.iterative_scan = 'strict_order'");
        result = await client.query(
            `SELECT
                track_id AS "trackId",
                name,
                artists,
                album,
                genre,
                explicit,
                features,
                1 - (embedding <=> $1::vector) AS similarity
             FROM tracks
             ${filters.length ? `WHERE ${filters.join(' AND ')}` : ''}
             ORDER BY embedding <=> $1::vector
             LIMIT $${parameters.length}`,
            parameters
        );
        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }

    return result.rows.map(track => ({
        ...track,
        similarity: Number(track.similarity)
    }));
}

export async function recommendByTrackId(trackId, options = {}) {
    const track = await findTrackById(trackId);

    if (!track) {
        throw new Error(`Track not found: ${trackId}`);
    }

    return recommendByVector(
        track.embedding,
        { ...options, excludeTrackId: trackId }
    );
}

export async function countTracks() {
    const result = await database.query('SELECT count(*)::int AS count FROM tracks');
    return result.rows[0].count;
}