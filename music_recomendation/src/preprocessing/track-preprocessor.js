
function parseNumber(value, field) {
    if (value === null || value === undefined || value.trim() === '') {
        return null;
    }

    const parsed = Number(value);

    if (!Number.isFinite(parsed)) {
        throw new Error(
            `Invalid numeric value in ${field}: ${value}`
        );
    }

    return parsed;
}

function parseBoolean(value, field) {
    const normalized = String(value).trim().toLowerCase();

    if (normalized === 'true') return true;
    if (normalized === 'false') return false;

    throw new Error(
        `Invalid boolean value in ${field}: ${value}`
    );
}

function parseArtists(value) {
    if (!value || !value.trim()) {
        return [];
    }

    return value
        .split(';')
        .map(artist => artist.trim())
        .filter(Boolean);
}

function parseText(value) {
    const normalized = value?.trim();

    return normalized || null;
}

export function preprocessTrack(record) {
    return {
        trackId: parseText(record.track_id),

        name: parseText(record.track_name),

        artists: parseArtists(record.artists),

        album: parseText(record.album_name),

        genre: parseText(record.track_genre),

        features: {
            popularity: parseNumber(
                record.popularity, 'popularity'
            ),

            durationMs: parseNumber(
                record.duration_ms, 'duration_ms'
            ),

            explicit: parseBoolean(
                record.explicit, 'explicit'
            ),

            danceability: parseNumber(
                record.danceability, 'danceability'
            ),

            energy: parseNumber(
                record.energy, 'energy'
            ),

            key: parseNumber(
                record.key, 'key'
            ),

            loudness: parseNumber(
                record.loudness, 'loudness'
            ),

            mode: parseNumber(
                record.mode, 'mode'
            ),

            speechiness: parseNumber(
                record.speechiness, 'speechiness'
            ),

            acousticness: parseNumber(
                record.acousticness, 'acousticness'
            ),

            instrumentalness: parseNumber(
                record.instrumentalness, 'instrumentalness'
            ),

            liveness: parseNumber(
                record.liveness, 'liveness'
            ),

            valence: parseNumber(
                record.valence, 'valence'
            ),

            tempo: parseNumber(
                record.tempo, 'tempo'
            ),

            timeSignature: parseNumber(
                record.time_signature, 'time_signature'
            )
        }
    };
}

export function preprocessDataset(records) {
    const processed = [];
    const errors = [];

    records.forEach((record, index) => {
        try {
            const track = preprocessTrack(record);

            if (!track.trackId) {
                throw new Error('Missing track ID');
            }

            processed.push(track);
        } catch (error) {
            errors.push({
                index,
                message: error.message
            });
        }
    });

    return {
        records: processed,
        errors
    };
}
