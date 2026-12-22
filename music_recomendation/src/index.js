
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { loadDataset } from './data/dataset_helpers.js';
import { preprocessDataset } from './preprocessing/track-preprocessor.js';
import {
    fitNormalizer,
    normalizeDataset
} from './preprocessing/track-normalizer.js';
import { closeDatabase } from './database.js';
import {
    countTracks,
    ensureSchema,
    replaceDataset
} from './repositories/TrackRepository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const datasetPath = path.resolve(
    __dirname,
    './data/music_dataset.csv'
);

async function main() {
    console.log('\n=== MUSIC DATASET INGESTION ===\n');

    const rawRecords = await loadDataset(datasetPath);
    console.log(`Raw records: ${rawRecords.length}`);

    console.log('\nPreprocessing dataset...');
    const result = preprocessDataset(rawRecords);

    console.log(`Processed: ${result.records.length}`);
    console.log(`Rejected: ${result.errors.length}`);

    if (result.errors.length > 0) {
        console.log('First rejected rows:', result.errors.slice(0, 10));
    }

    if (!result.records.length) {
        throw new Error('No valid tracks were found in the dataset');
    }

    const normalizerParameters = fitNormalizer(result.records);
    const normalizedRecords = normalizeDataset(
        result.records,
        normalizerParameters
    );

    const uniqueRecords = new Map();

    for (const track of normalizedRecords) {
        // If a track ID repeats, the last row in the CSV is authoritative.
        uniqueRecords.set(track.trackId, track);
    }

    const recordsToImport = [...uniqueRecords.values()];
    const firstVector = recordsToImport[0].vector;
    const validation = {
        dimensions: firstVector.length,
        minimum: Math.min(...firstVector),
        maximum: Math.max(...firstVector),
        allValid: firstVector.every(
            value => Number.isFinite(value) && value >= 0 && value <= 1
        )
    };

    console.log('\nFirst normalized vector:');
    console.log(JSON.stringify(firstVector));
    console.log('Vector validation:', validation);
    console.log(`Unique tracks (last duplicate wins): ${recordsToImport.length}`);

    await ensureSchema();

    console.log('\nImporting tracks into PostgreSQL / pgvector...');
    const previousCount = await countTracks();
    const stats = {
        sourceRecords: rawRecords.length,
        processedRecords: result.records.length,
        rejectedRecords: result.errors.length,
        duplicateTrackIds: normalizedRecords.length - recordsToImport.length,
        sampleTrackId: recordsToImport[0].trackId,
        replacedPreviousTracks: previousCount,
        normalizationVersion: normalizerParameters.version,
        vectorDimensions: normalizerParameters.dimensions,
        rejectedSamples: result.errors.slice(0, 10)
    };

    const summary = await replaceDataset(
        recordsToImport,
        normalizerParameters,
        stats,
        (loaded, total) => {
            if (loaded % 10_000 === 0 || loaded === total) {
                console.log(`Staged ${loaded}/${total} tracks`);
            }
        }
    );

    console.log('\n=== INGESTION COMPLETE ===');
    console.log({ ...stats, ...summary });
}

main()
    .catch(error => {
        console.error('Ingestion error:', error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await closeDatabase();
    });