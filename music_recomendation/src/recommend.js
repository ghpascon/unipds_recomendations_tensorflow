import { closeDatabase } from './database.js';
import { recommendByTrackId } from './services/RecommendationService.js';

function parseArguments(args) {
    const options = {};

    for (let index = 0; index < args.length; index += 1) {
        const argument = args[index];

        if (argument === '--help') {
            return { help: true };
        }

        if (argument === '--exclude-explicit') {
            options.excludeExplicit = true;
            continue;
        }

        if (!['--track-id', '--limit', '--genre'].includes(argument)) {
            throw new Error(`Unknown option: ${argument}`);
        }

        const value = args[index + 1];

        if (!value || value.startsWith('--')) {
            throw new Error(`Missing value for ${argument}`);
        }

        index += 1;

        if (argument === '--track-id') options.trackId = value;
        if (argument === '--limit') options.limit = Number(value);
        if (argument === '--genre') options.genre = value;
    }

    if (!options.trackId) {
        throw new Error('Provide a seed track using --track-id <id>');
    }

    return options;
}

async function main() {
    const options = parseArguments(process.argv.slice(2));

    if (options.help) {
        console.log(
            'Usage: npm run recommend -- --track-id <id> [--limit 10] ' +
            '[--genre <genre>] [--exclude-explicit]'
        );
        return;
    }

    const { trackId, ...filters } = options;
    const recommendations = await recommendByTrackId(trackId, filters);

    console.log(JSON.stringify({
        seedTrackId: trackId,
        recommendations: recommendations.map((track, index) => ({
            rank: index + 1,
            ...track
        }))
    }, null, 2));
}

main()
    .catch(error => {
        console.error('Recommendation error:', error.message);
        process.exitCode = 1;
    })
    .finally(async () => {
        await closeDatabase();
    });