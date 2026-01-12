'use server'
import { unstable_cache, revalidateTag } from 'next/cache'
import { getDb } from '@/lib/db'

// Inline keys to avoid dependency on missing constants file
const CACHE_KEYS = {
  DEPUTIES: 'deputies-cache',
  SUPPLIERS: 'suppliers-cache',
  ANALYSIS: 'analysis-cache',
  PREMIACOES: 'premiacoes-cache'
}

// Adapter: Reconstructs "Cache" structure from SQLite for legacy services
export const loadSuppliersCache = async () => {
  return { fornecedores: [], data: [] }
}

export const loadDeputiesCache = unstable_cache(
  async () => {
    try {
      const db = getDb();
      // Fetch all deputies
      const deps = db.prepare(`SELECT * FROM deputados`).all() as any[];

      const catRows = db.prepare(`
        SELECT deputado_id, tipo_despesa, SUM(valor_liquido) as total, COUNT(*) as qtd 
        FROM despesas 
        GROUP BY deputado_id, tipo_despesa
      `).all() as any[];

      const catsMap: Record<number, any[]> = {};
      catRows.forEach(r => {
        if (!catsMap[r.deputado_id]) catsMap[r.deputado_id] = [];
        catsMap[r.deputado_id].push({
          categoria: r.tipo_despesa,
          total: r.total,
          numeroTransacoes: r.qtd
        });
      });

      const yearRows = db.prepare(`SELECT deputado_id, ano FROM despesas GROUP BY deputado_id, ano`).all() as any[];
      const yearsMap: Record<number, number[]> = {};
      yearRows.forEach(r => {
        if (!yearsMap[r.deputado_id]) yearsMap[r.deputado_id] = [];
        yearsMap[r.deputado_id].push(r.ano);
      });

      const deputados = deps.map(d => ({
        id: d.id,
        nome: d.nome,
        nomeEleitoral: d.nome, // map
        siglaPartido: d.sigla_partido,
        siglaUf: d.sigla_uf,
        urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${d.id}.jpg`,
        totalGastos: d.total_despesas,
        totalTransacoes: d.numero_despesas,
        topCategorias: catsMap[d.id] || [],
        anosDisponiveis: yearsMap[d.id] || []
      }));

      return {
        deputados,
        metadata: {
          totalDeputados: deputados.length,
          lastUpdate: new Date().toISOString()
        }
      }
    } catch (err) {
      console.error("loadDeputiesCache adapter failed:", err);
      return { deputados: [] };
    }
  },
  ['loadDeputiesCache-sqlite'],
  { tags: [CACHE_KEYS.DEPUTIES] }
)

export const loadAnalysisCache = async () => {
  return { alertas: [], fornecedoresSuspeitos: [] }
}

export const loadPremiacoesCache = async () => {
  return { premiacoes: { coroas: [], trofeus: [], medalhas: [] } }
}

export async function invalidateTagFor(key: string) {
  revalidateTag(key)
}
