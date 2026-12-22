
const MIN_MAX_FEATURES = [
    'popularity',
    'durationMs',
    'loudness',
    'tempo'
];

const IDENTITY_FEATURES = [
    'danceability',
    'energy',
    'speechiness',
    'acousticness',
    'instrumentalness',
    'liveness',
    'valence'
];

const KEY_CATEGORIES = Array.from(
    { length: 12 },
    (_, index) => index
);

const MODE_CATEGORIES = [0, 1];

const BOOLEAN_FEATURES = ['explicit'];

function minMax(value, min, max) {
    if (max === min) {
        return 0;
    }

    const normalized = (value - min) / (max - min);

    return Math.max(0, Math.min(1, normalized));
}

function oneHot(value, categories, allowUnknown = false) {
    const vector = new Array(
        categories.length + (allowUnknown ? 1 : 0)
    ).fill(0);

    const index = categories.indexOf(value);

    if (index === -1) {
        if (!allowUnknown) {
            throw new Error(`Unknown category: ${value}`);
        }

        vector[categories.length] = 1;
    } else {
        vector[index] = 1;
    }

    return vector;
}

export function fitNormalizer(records) {
    if (!records.length) {
        throw new Error('Cannot fit normalizer on empty dataset');
    }

    const minMaxParameters = {};

    for (const feature of MIN_MAX_FEATURES) {
        const values = records.map(
            track => track.features[feature]
        );

        if (!values.every(Number.isFinite)) {
            throw new Error(`Invalid values in ${feature}`);
        }

        const min = values.reduce(
            (current, value) => Math.min(current, value),
            Infinity
        );

        const max = values.reduce(
            (current, value) => Math.max(current, value),
            -Infinity
        );

        minMaxParameters[feature] = { min, max };
    }

    for (const feature of IDENTITY_FEATURES) {
        for (const track of records) {
            const value = track.features[feature];

            if (!Number.isFinite(value) || value < 0 || value > 1) {
                throw new Error(
                    `Invalid [0,1] value in ${feature}: ${value}`
                );
            }
        }
    }

    for (const track of records) {
        if (!KEY_CATEGORIES.includes(track.features.key)) {
            throw new Error(
                `Invalid musical key: ${track.features.key}`
            );
        }

        if (!MODE_CATEGORIES.includes(track.features.mode)) {
            throw new Error(
                `Invalid mode: ${track.features.mode}`
            );
        }
    }

    const timeSignatureCategories = [
        ...new Set(
            records.map(track => track.features.timeSignature)
        )
    ].sort((a, b) => a - b);

    return {
        version: 1,
        minMaxParameters,
        timeSignatureCategories,
        dimensions:
            MIN_MAX_FEATURES.length +
            IDENTITY_FEATURES.length +
            KEY_CATEGORIES.length +
            1 +
            (timeSignatureCategories.length + 1) +
            BOOLEAN_FEATURES.length
    };
}

export function normalizeTrack(track, parameters) {
    const features = track.features;

    const vector = [];

    // Min-Max
    for (const feature of MIN_MAX_FEATURES) {
        const { min, max } = parameters.minMaxParameters[feature];

        vector.push(
            minMax(features[feature], min, max)
        );
    }

    // Valores que já estão entre 0 e 1
    for (const feature of IDENTITY_FEATURES) {
        const value = features[feature];

        if (!Number.isFinite(value) || value < 0 || value > 1) {
            throw new Error(`Invalid value in ${feature}`);
        }

        vector.push(value);
    }

    // Key: 12 categorias fixas
    vector.push(...oneHot(features.key, KEY_CATEGORIES));

    // Mode: valor binário 0 ou 1
    vector.push(features.mode);

    // Time signature: categorias aprendidas + desconhecida
    vector.push(
        ...oneHot(
            features.timeSignature,
            parameters.timeSignatureCategories,
            true
        )
    );

    // Explicit: boolean para 0 ou 1
    vector.push(features.explicit ? 1 : 0);

    if (vector.length !== parameters.dimensions) {
        throw new Error('Unexpected feature vector dimension');
    }

    if (!vector.every(
        value => Number.isFinite(value) && value >= 0 && value <= 1
    )) {
        throw new Error('Normalized vector contains invalid values');
    }

    return {
        ...track,
        vector
    };
}

export function normalizeDataset(records, parameters) {
    return records.map(
        track => normalizeTrack(track, parameters)
    );
}
