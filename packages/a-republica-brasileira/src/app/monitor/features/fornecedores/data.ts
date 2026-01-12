'use server'
import { getDb } from '@/lib/db'

export interface Fornecedor {
  id: string;
  nome: string;
  cnpj_cpf: string;
  total_recebido: number;
  numero_transacoes: number;
  tipo_despesa_principal: string;
  ranking: number;
}

interface Categoria {
  categoria: string;
  total: number;
  percentual: string;
}

export interface SuppliersCacheData {
  metadata: {
    totalFornecedores: number;
    totalValor: number;
  };
  ranking: Fornecedor[];
  categorias: Categoria[];
}

export async function getSuppliersData(): Promise<SuppliersCacheData | null> {
  try {
    const db = getDb();

    // 1. Get Totals
    const stats = db.prepare(`
      SELECT 
        COUNT(*) as totalFornecedores, 
        SUM(total_recebido) as totalValor 
      FROM fornecedores
    `).get() as { totalFornecedores: number; totalValor: number };

    // 2. Get Ranking (Top 100 is usually enough for UI, fetching all 200+ is fine too since we have ~200 suppliers total currently)
    // The previous implementation fetched ALL. We have 210 suppliers in the DB comparison, so fetching all is safe.
    const rows = db.prepare(`
      SELECT * FROM fornecedores 
      ORDER BY total_recebido DESC
    `).all() as any[];

    const ranking: Fornecedor[] = rows.map((f, idx) => ({
      id: String(f.id),
      nome: f.nome,
      cnpj_cpf: f.cnpj_cpf,
      total_recebido: f.total_recebido,
      numero_transacoes: f.numero_transacoes,
      tipo_despesa_principal: f.tipo_despesa_principal,
      ranking: idx + 1
    }));

    // 3. Aggregate Categories from the full list
    // (Or we could do a GROUP BY query, but mapping the list is fine for <1000 items)
    const categoriasMap = new Map<string, number>();
    for (const r of ranking) {
      const key = r.tipo_despesa_principal || 'SEM_CATEGORIA';
      categoriasMap.set(key, (categoriasMap.get(key) || 0) + (r.total_recebido || 0));
    }

    const totalValor = stats.totalValor || 0;
    const categorias: Categoria[] = Array.from(categoriasMap.entries())
      .map(([categoria, total]) => ({
        categoria,
        total,
        percentual: totalValor > 0 ? `${((total / totalValor) * 100).toFixed(2)}%` : '0%'
      }))
      .sort((a, b) => b.total - a.total);

    return {
      metadata: {
        totalFornecedores: stats.totalFornecedores || 0,
        totalValor
      },
      ranking,
      categorias
    };

  } catch (error) {
    console.error("getSuppliersData error:", error);
    return {
      metadata: { totalFornecedores: 0, totalValor: 0 },
      ranking: [],
      categorias: [],
    };
  }
}
