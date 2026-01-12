
import { Pool } from 'pg';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load env vars from .env.local if present
dotenv.config({ path: path.join(__dirname, '../.env.local') });

// Configuration
const SQLITE_DB_PATH = path.join(__dirname, '../suppliers_v2.db');
const SUPABASE_CONNECTION_STRING = process.env.SUPABASE_CONNECTION_STRING;

if (!SUPABASE_CONNECTION_STRING) {
    console.error('❌ Missing SUPABASE_CONNECTION_STRING in environment variables.');
    process.exit(1);
}

// Clients
const sqlite = new Database(SQLITE_DB_PATH, { readonly: true });
const pgPool = new Pool({
    connectionString: SUPABASE_CONNECTION_STRING,
    ssl: { rejectUnauthorized: false }, // Supabase requires SSL
});

async function main() {
    const client = await pgPool.connect();
    console.log('✅ Connected to Supabase Postgres');

    try {
        // 1. Apply Schema
        console.log('📝 Applying Schema...');
        const schemaPath = path.join(__dirname, '../supabase/schema.sql');
        const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
        await client.query(schemaSql);
        console.log('✅ Schema applied successfully');

        // 2. Migrate Data
        await migrateTable(client, 'deputados', transformDeputados);
        await migrateTable(client, 'fornecedores', transformFornecedores);
        await migrateTable(client, 'despesas', transformDespesas, 1000); // Batch size for larger table
        await migrateTable(client, 'fornecedor_categorias', transformGeneric);
        await migrateTable(client, 'fornecedor_anos', transformGeneric);
        await migrateTable(client, 'socios_fornecedores', transformSocios);
        await migrateTable(client, 'categorias', transformGeneric);
        await migrateTable(client, 'premiacoes', transformPremiacoes);
        await migrateTable(client, 'analises', transformGeneric);
        await migrateTable(client, 'alertas', transformGeneric);
        await migrateTable(client, 'manifest', transformGeneric);

        console.log('🎉 Migration completed successfully!');
    } catch (err) {
        console.error('❌ Migration failed:', err);
    } finally {
        client.release();
        await pgPool.end();
        sqlite.close();
    }
}

// Generic Migration Function
async function migrateTable(
    pgClient: any,
    tableName: string,
    transformFn: (row: any) => any,
    batchSize = 500
) {
    console.log(`🚀 Migrating table: ${tableName}...`);

    // Clear existing data (optional, careful in prod)
    // await pgClient.query(`TRUNCATE TABLE ${tableName} CASCADE`);

    const stmt = sqlite.prepare(`SELECT * FROM ${tableName}`);
    const rows = stmt.all();

    if (rows.length === 0) {
        console.log(`   Table ${tableName} is empty. Skipping.`);
        return;
    }

    let processed = 0;
    for (let i = 0; i < rows.length; i += batchSize) {
        const batch = rows.slice(i, i + batchSize);
        const transformedBatch = batch.map(transformFn);

        if (transformedBatch.length === 0) continue;

        const keys = Object.keys(transformedBatch[0]);
        const columns = keys.map(k => `"${k}"`).join(', ');

        // Construct bulk insert query
        // ($1, $2), ($3, $4)...
        const valuesPlaceholders = transformedBatch.map((_, idx) => {
            const offset = idx * keys.length;
            const placeholders = keys.map((_, pIdx) => `$${offset + pIdx + 1}`).join(', ');
            return `(${placeholders})`;
        }).join(', ');

        const flatValues = transformedBatch.flatMap(row => keys.map(k => row[k]));

        const query = `
      INSERT INTO ${tableName} (${columns})
      VALUES ${valuesPlaceholders}
      ON CONFLICT DO NOTHING -- Idempotency
    `;

        await pgClient.query(query, flatValues);
        processed += batch.length;
        process.stdout.write(`\r   Imported ${processed}/${rows.length} rows`);
    }
    console.log('\n   ✅ Done.');
}

// Transformers
const transformGeneric = (row: any) => row;

const transformDeputados = (row: any) => ({
    ...row,
    // Ensure types verify
    id: BigInt(row.id),
});

const transformFornecedores = (row: any) => ({
    id: row.id,
    nome: row.nome,
    cnpj_cpf: row.cnpj_cpf || null,
    total_recebido: row.total_recebido || 0,
    numero_transacoes: row.numero_transacoes || 0,
    tipo_fornecedor: row.tipo_fornecedor,
    tipo_despesa_principal: row.tipo_despesa_principal,
    numero_deputados: row.numero_deputados || 0
});

const transformDespesas = (row: any) => ({
    ...row,
    deputado_id: BigInt(row.deputado_id),
    // Dates in SQLite are usually TEXT YYYY-MM-DD
    data_documento: row.data_documento ? new Date(row.data_documento) : null,
});

const transformSocios = (row: any) => ({
    ...row,
    data_entrada: row.data_entrada ? new Date(row.data_entrada) : null,
});

const transformPremiacoes = (row: any) => ({
    ...row,
    deputado_id: BigInt(row.deputado_id),
    data_conquista: row.data_conquista ? new Date(row.data_conquista) : null,
});

main();
