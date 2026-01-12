import Database from 'better-sqlite3';
import path from 'path';

// Singleton instance
let dbInstance: Database.Database | null = null;

export function getDb() {
    if (dbInstance) return dbInstance;

    // Resolve path to database
    // App is in packages/monitor-despesas-next
    // DB is in bancoDados/monitordespesas/monitordespesas.db
    const dbPath = path.resolve(process.cwd(), '../../bancoDados/monitordespesas/monitordespesas.db');

    try {
        console.log(`[SQLite] Connecting to: ${dbPath}`);
        dbInstance = new Database(dbPath, {
            readonly: true, // Frontend should not write to DB
            fileMustExist: true,
        });
        // Enable WAL mode for better concurrency if not already
        dbInstance.pragma('journal_mode = WAL');
        return dbInstance;
    } catch (err) {
        console.error('[SQLite] Failed to connect:', err);
        throw err;
    }
}
