
export const NUMERIC_FEATURES = [
    'popularity',
    'durationMs',
    'danceability',
    'energy',
    'key',
    'loudness',
    'mode',
    'speechiness',
    'acousticness',
    'instrumentalness',
    'liveness',
    'valence',
    'tempo',
    'timeSignature'
];

export const BOOLEAN_FEATURES = [
    'explicit'
];

export const TRACK_SCHEMA = {
    metadata: [
        'trackId',
        'name',
        'artists',
        'album',
        'genre'
    ],
    features: [
        ...NUMERIC_FEATURES,
        ...BOOLEAN_FEATURES
    ]
};
