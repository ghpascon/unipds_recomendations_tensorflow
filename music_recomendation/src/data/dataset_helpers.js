
import fs from 'node:fs';
import { parse } from 'csv-parse';

export async function loadDataset(filePath) {
    return new Promise((resolve, reject) => {
        const records = [];

        const parser = fs.createReadStream(filePath).pipe(
            parse({
                columns: (headers) => headers.map(
                    (header, index) => header || `source_${index}`
                ),
                skip_empty_lines: true,
                trim: true,
                bom: true
            })
        );

        parser.on('readable', () => {
            let record;

            while ((record = parser.read()) !== null) {
                records.push(record);
            }
        });

        parser.on('error', reject);

        parser.on('end', () => {
            resolve(records);
        });
    });
}



export function inspectDataset(records) {
    if (!records.length) {
        throw new Error('Dataset is empty');
    }

    const columns = Object.keys(records[0]);

    const report = {
        totalRecords: records.length,
        totalColumns: columns.length,
        columns: {}
    };

    for (const column of columns) {
        const values = records.map(record => record[column]);

        const missing = values.filter(
            value => value === undefined ||
                     value === null ||
                     value === ''
        ).length;

        const unique = new Set(values).size;

        report.columns[column] = {
            missing,
            unique,
            sample: values.slice(0, 3)
        };
    }

    return report;
}
