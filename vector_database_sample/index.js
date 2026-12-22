import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import readline from "node:readline/promises";
import process from "node:process";
import pg from "pg";
import * as tf from "@tensorflow/tfjs";

const { Pool } = pg;
const projectDirectory = path.dirname(fileURLToPath(import.meta.url));
const peopleFile = path.join(projectDirectory, "data", "people.json");
const pool = new Pool({
  host: process.env.PGHOST ?? "localhost",
  port: Number(process.env.PGPORT ?? 5432),
  database: process.env.PGDATABASE ?? "pessoas",
  user: process.env.PGUSER ?? "estudo",
  password: process.env.PGPASSWORD ?? "estudo",
});

const normalizeCategory = (value) => value.trim().toLocaleLowerCase("pt-BR");

function makeVocabulary(people) {
  return {
    cities: [...new Set(people.map(({ city }) => normalizeCategory(city)))].sort(),
    jobs: [...new Set(people.map(({ job }) => normalizeCategory(job)))].sort(),
  };
}

function makeEmbedding(person, vocabulary, minAge, maxAge) {
  const cityFeatures = vocabulary.cities.map(
    (city) => Number(city === normalizeCategory(person.city)),
  );
  const jobFeatures = vocabulary.jobs.map(
    (job) => Number(job === normalizeCategory(person.job)),
  );
  const ageRange = maxAge - minAge || 1;
  const normalizedAge = Math.max(0, Math.min(1, (person.age - minAge) / ageRange));
  const inputTensor = tf.tensor1d([1, normalizedAge, ...cityFeatures, ...jobFeatures]);
  const normTensor = tf.norm(inputTensor);
  const embeddingTensor = inputTensor.div(normTensor);
  const embedding = embeddingTensor.arraySync();
  tf.dispose([inputTensor, normTensor, embeddingTensor]);
  return embedding;
}

async function waitForDatabase() {
  const maxAttempts = 30;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      if (attempt === maxAttempts) {
        throw new Error(
          "Não consegui conectar ao PostgreSQL. Inicie o banco no outro terminal com `npm run db:start` e tente novamente.",
          { cause: error },
        );
      }
      process.stdout.write(`Aguardando o banco (${attempt}/${maxAttempts})...\r`);
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
}

async function resetAndSeed(people, vocabulary, minAge, maxAge) {
  const vectorSize = 2 + vocabulary.cities.length + vocabulary.jobs.length;
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("DROP TABLE IF EXISTS people_vectors");
    await client.query(`
      CREATE TABLE people_vectors (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        city TEXT NOT NULL,
        age INTEGER NOT NULL,
        job TEXT NOT NULL,
        embedding VECTOR(${vectorSize}) NOT NULL
      )
    `);

    for (const person of people) {
      const embedding = makeEmbedding(person, vocabulary, minAge, maxAge);
      await client.query(
        `INSERT INTO people_vectors (name, city, age, job, embedding)
         VALUES ($1, $2, $3, $4, $5::vector)`,
        [person.name, person.city, person.age, person.job, `[${embedding.join(",")}]`],
      );
    }

    await client.query(`
      CREATE INDEX people_vectors_embedding_idx
      ON people_vectors USING hnsw (embedding vector_cosine_ops)
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  return vectorSize;
}

function validatePerson(person) {
  if (!person || typeof person !== "object") {
    throw new Error("Informe um objeto JSON com cidade, idade e trabalho.");
  }
  if (typeof person.city !== "string" || !person.city.trim()) {
    throw new Error("O campo `city` deve ser uma cidade não vazia.");
  }
  if (typeof person.job !== "string" || !person.job.trim()) {
    throw new Error("O campo `job` deve ser um trabalho não vazio.");
  }
  if (!Number.isFinite(person.age) || person.age < 0 || person.age > 120) {
    throw new Error("O campo `age` deve ser um número entre 0 e 120.");
  }
}

async function showSimilarPeople(person, vocabulary, minAge, maxAge) {
  validatePerson(person);
  const embedding = makeEmbedding(person, vocabulary, minAge, maxAge);
  const result = await pool.query(
    `SELECT name, city, age, job,
            1 - (embedding <=> $1::vector) AS similarity
     FROM people_vectors
     ORDER BY embedding <=> $1::vector
     LIMIT 5`,
    [`[${embedding.join(",")}]`],
  );

  if (result.rowCount === 0) {
    console.log("Ainda não há pessoas cadastradas.");
    return;
  }

  console.log("\nPessoas mais similares:");
  for (const [index, personMatch] of result.rows.entries()) {
    const percentage = (Number(personMatch.similarity) * 100).toFixed(1);
    console.log(
      `${index + 1}. ${personMatch.name} — ${personMatch.city}, ${personMatch.age} anos, ${personMatch.job} (similaridade: ${percentage}%)`,
    );
  }
}

async function main() {
  await tf.ready();
  const people = JSON.parse(await readFile(peopleFile, "utf8"));
  if (!Array.isArray(people) || people.length === 0) {
    throw new Error("data/people.json precisa conter uma lista de pessoas.");
  }

  const vocabulary = makeVocabulary(people);
  const ages = people.map(({ age }) => age);
  const minAge = Math.min(...ages);
  const maxAge = Math.max(...ages);

  console.log("Conectando ao PostgreSQL com pgvector...");
  await waitForDatabase();
  const vectorSize = await resetAndSeed(people, vocabulary, minAge, maxAge);
  console.log(
    `Banco limpo e preenchido com ${people.length} pessoas. Vetores: ${vectorSize} dimensões.`,
  );
  console.log("\nDigite um JSON por linha; use uma cidade e trabalho do conjunto de exemplo.");
  console.log('Exemplo: {"city":"São Paulo","age":30,"job":"Designer"}');
  console.log("Digite sair para encerrar.\n");

  const terminal = readline.createInterface({ input: process.stdin, output: process.stdout });
  terminal.on("SIGINT", () => terminal.close());

  try {
    for await (const line of terminal) {
      const input = line.trim();
      if (!input) continue;
      if (input.toLocaleLowerCase("pt-BR") === "sair") break;

      try {
        const person = JSON.parse(input);
        await showSimilarPeople(person, vocabulary, minAge, maxAge);
      } catch (error) {
        console.error(`Entrada inválida: ${error.message}`);
      }
      console.log("\nOutra pessoa (ou 'sair'): ");
    }
  } finally {
    terminal.close();
    await pool.end();
  }
}

main().catch(async (error) => {
  console.error(`\nErro: ${error.message}`);
  if (error.cause) console.error(`Detalhe: ${error.cause.message}`);
  await pool.end();
  process.exitCode = 1;
});
