import test from 'node:test';
import assert from 'node:assert/strict';

import {
    fitNormalizer,
    normalizeDataset
} from './track-normalizer.js';

function makeTrack(overrides = {}) {
    return {
        features: {
            popularity: 30,
            durationMs: 180_000,
            danceability: 0.6,
            energy: 0.7,
            key: 0,
            loudness: -8,
            mode: 1,
            speechiness: 0.05,
            acousticness: 0.2,
            instrumentalness: 0,
            liveness: 0.1,
            valence: 0.5,
            tempo: 120,
            timeSignature: 4,
            explicit: false,
            ...overrides
        }
    };
}

test('creates finite 31-dimensional vectors for five time signatures', () => {
    const records = [
        makeTrack({ timeSignature: 0 }),
        makeTrack({
            popularity: 90,
            durationMs: 240_000,
            loudness: -3,
            tempo: 160,
            key: 11,
            timeSignature: 1,
            explicit: true
        }),
        makeTrack({ timeSignature: 3 }),
        makeTrack({ timeSignature: 4 }),
        makeTrack({ timeSignature: 5 })
    ];
    const parameters = fitNormalizer(records);
    const normalized = normalizeDataset(records, parameters);

    assert.equal(parameters.dimensions, 31);
    assert.deepEqual(parameters.timeSignatureCategories, [0, 1, 3, 4, 5]);

    for (const track of normalized) {
        assert.equal(track.vector.length, 31);
        assert.ok(track.vector.every(
            value => Number.isFinite(value) && value >= 0 && value <= 1
        ));
    }

    const unseenSignature = normalizeDataset(
        [makeTrack({ timeSignature: 7 })],
        parameters
    )[0].vector;

    assert.equal(unseenSignature[29], 1);
});

test('rejects unknown musical keys instead of adding a category', () => {
    const records = [makeTrack({ key: 12 })];

    assert.throws(
        () => fitNormalizer(records),
        /Invalid musical key/
    );
});
