import { normalizeTrack } from '../preprocessing/track-normalizer.js';
import {
    getMetadata,
    recommendByTrackId as queryByTrackId,
    recommendByVector
} from '../repositories/TrackRepository.js';

export function recommendByTrackId(trackId, options) {
    return queryByTrackId(trackId, options);
}

export async function recommendFromFeatures(features, options) {
    const normalizerParameters = await getMetadata('normalizer');

    if (!normalizerParameters) {
        throw new Error('Dataset has not been imported yet');
    }

    const profileVector = normalizeTrack({ features }, normalizerParameters).vector;

    return recommendByVector(profileVector, options);
}