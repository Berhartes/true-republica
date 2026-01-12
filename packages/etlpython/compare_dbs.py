import sqlite3
import os
from pathlib import Path

DB_PATHS = [
    "bancoDados/monitordespesas/monitordespesas.db",
    "suppliers_v2.db",
    "bancoDados/monitordespesas/supplier.db"
]

def get_schema(db_path):
    if not os.path.exists(db_path):
        return None
    try:
        conn = sqlite3.connect(db_path)
        cursor = conn.cursor()
        
        # Get tables
        cursor.execute("SELECT name FROM sqlite_master WHERE type='table';")
        tables = cursor.fetchall()
        
        schema = {}
        counts = {}
        
        for table in tables:
            table_name = table[0]
            if table_name == 'sqlite_sequence': continue
            
            # Get columns
            cursor.execute(f"PRAGMA table_info({table_name})")
            columns = [col[1] for col in cursor.fetchall()]
            schema[table_name] = columns
            
            # Get count
            try:
                cursor.execute(f"SELECT COUNT(*) FROM {table_name}")
                counts[table_name] = cursor.fetchone()[0]
            except:
                counts[table_name] = -1
                
        conn.close()
        return {"schema": schema, "counts": counts, "size": os.path.getsize(db_path)}
    except Exception as e:
        return f"Error: {e}"

print("--- Database Comparison ---")
for db in DB_PATHS:
    print(f"\nScanning: {db}")
    info = get_schema(db)
    if not info:
        print("  -> File not found")
        continue
    if isinstance(info, str):
        print(f"  -> {info}")
        continue
        
    print(f"  Size: {info['size'] / (1024*1024):.2f} MB")
    print("  Tables & Row Counts:")
    for table, count in info['counts'].items():
        cols = len(info['schema'][table])
        print(f"    - {table}: {count} rows ({cols} cols)")
