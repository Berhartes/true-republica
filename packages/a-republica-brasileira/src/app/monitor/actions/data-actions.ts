'use server';
// ======================================================================================
import { getDb } from '@/lib/db';
import type { DespesaDetalhada } from '../types/gastos';
import type { DeputadoResumo, FornecedorResumo } from '../types/deputados';
import { z } from 'zod';

// ======================================================================================
// SECTION: Schemas & Types
// ======================================================================================

const fornecedoresFiltersSchema = z.object({
  searchTerm: z.string().trim().min(0).max(100).optional(),
  categoria: z.string().trim().min(0).max(60).optional(),
  scoreMinimo: z.number().min(0).max(100).optional(),
  sortBy: z.enum(['nome', 'totalRecebido', 'numeroTransacoes', 'scoreSuspeicao']).optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
});
interface GetFornecedoresFilters {
  searchTerm?: string;
  categoria?: string;
  scoreMinimo?: number;
  sortBy?: 'nome' | 'totalRecebido' | 'numeroTransacoes' | 'scoreSuspeicao';
  page?: number;
  pageSize?: number;
}

const deputadosFiltersSchema = z.object({
  ano: z.string().regex(/^\d{4}$/).optional(),
  partido: z.string().trim().min(0).max(20).optional(),
  uf: z.string().trim().length(2).optional(),
  searchTerm: z.string().trim().min(0).max(100).optional(),
  sortBy: z.enum(['nome', 'partido', 'uf', 'gasto']).optional(),
  page: z.number().int().min(1).optional(),
  pageSize: z.number().int().min(1).max(200).optional(),
});
interface GetDeputadosFilters {
  ano?: string;
  partido?: string;
  uf?: string;
  searchTerm?: string;
  sortBy?: 'nome' | 'partido' | 'uf' | 'gasto';
  page?: number;
  pageSize?: number;
}


// ======================================================================================
// SECTION: Server Actions (SQLite Implementation)
// ======================================================================================

export async function getFornecedores(
  filters: GetFornecedoresFilters = {}
): Promise<{ fornecedores: FornecedorResumo[]; total: number; }> {
  try {
    const parsedFilters = fornecedoresFiltersSchema.safeParse(filters);
    const { searchTerm, categoria, sortBy, page, pageSize } = parsedFilters.success
      ? parsedFilters.data
      : { searchTerm: undefined, categoria: undefined, sortBy: undefined, page: 1, pageSize: 50 };

    const db = getDb();
    const limit = Math.max(1, Math.min(200, pageSize ?? 50));
    const offset = ((Math.max(1, page ?? 1)) - 1) * limit;

    let query = `SELECT * FROM fornecedores WHERE 1=1`;
    const params: any[] = [];

    if (searchTerm) {
      query += ` AND (nome LIKE ? OR cnpj_cpf LIKE ?)`;
      params.push(`%${searchTerm}%`, `%${searchTerm}%`);
    }

    if (categoria) {
      query += ` AND tipo_despesa_principal = ?`;
      params.push(categoria);
    }

    // Sort
    let orderBy = 'total_recebido DESC';
    if (sortBy === 'nome') orderBy = 'nome ASC';
    else if (sortBy === 'numeroTransacoes') orderBy = 'numero_transacoes DESC';
    else if (sortBy === 'scoreSuspeicao') orderBy = 'score_suspeicao DESC';

    // Count total
    const countQuery = `SELECT COUNT(*) as count FROM (${query.replace('SELECT *', 'SELECT id')})`;
    // We can't replace SELECT * directly if it has subqueries, but here it's simple. 
    // Actually safer to just split string or use strict replace.
    const countSql = `SELECT COUNT(*) as count FROM fornecedores WHERE` + query.split('WHERE')[1];
    const countResult = db.prepare(countSql).get(params) as { count: number };
    const total = countResult?.count || 0;

    // Fetch data
    query += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = db.prepare(query).all(params) as any[];

    const fornecedores: FornecedorResumo[] = rows.map((f: any) => ({
      id: f.id,
      nome: f.nome,
      cnpjCpf: f.cnpj_cpf,
      totalRecebido: f.total_recebido,
      numeroTransacoes: f.numero_transacoes,
      tipoFornecedor: f.tipo_fornecedor,
      tipoDespesaPrincipal: f.tipo_despesa_principal,
      numeroDeputados: f.numero_deputados,
      anos: f.anos ? JSON.parse(f.anos) : [],
      scoreSuspeicao: f.score_suspeicao,
      ranking: f.ranking,
      categorias: f.categorias ? JSON.parse(f.categorias) : []
    }));

    return { fornecedores, total };
  } catch (err) {
    console.error('getFornecedores error:', err);
    return { fornecedores: [], total: 0 };
  }
}

export async function getFornecedorByCnpj(cnpj: string): Promise<FornecedorResumo | undefined> {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM fornecedores WHERE cnpj_cpf = ? OR id = ?').get(cnpj, cnpj) as any;

    if (!row) return undefined;

    return {
      id: row.id,
      nome: row.nome,
      cnpjCpf: row.cnpj_cpf,
      totalRecebido: row.total_recebido,
      numeroTransacoes: row.numero_transacoes,
      tipoFornecedor: row.tipo_fornecedor,
      tipoDespesaPrincipal: row.tipo_despesa_principal,
      numeroDeputados: row.numero_deputados,
      anos: row.anos ? JSON.parse(row.anos) : [],
      scoreSuspeicao: row.score_suspeicao,
      ranking: row.ranking,
      categorias: row.categorias ? JSON.parse(row.categorias) : []
    };
  } catch (err) {
    console.error(`getFornecedorByCnpj error for ${cnpj}:`, err);
    return undefined;
  }
}

// ======================================================================================
// SECTION: Supplier Detail Functions
// ======================================================================================

export async function getTransacoesFornecedor({
  fornecedorId,
  page = 1,
  pageSize = 20,
  ordenacao = 'data-desc',
}: {
  fornecedorId: string;
  page?: number;
  pageSize?: number;
  ordenacao?: 'data-desc' | 'data-asc' | 'valor-desc' | 'valor-asc';
}): Promise<{ transacoes: any[]; total: number }> {
  try {
    const db = getDb();
    const limit = Math.max(1, Math.min(200, pageSize));
    const offset = (Math.max(1, page) - 1) * limit;

    // Build query to get transactions for this supplier with deputy info
    let query = `
      SELECT 
        ds.id,
        ds.ano,
        ds.mes,
        ds.tipo_despesa,
        ds.valor_liquido,
        ds.valor_documento,
        ds.url_documento,
        ds.deputado_id,
        d.nome as deputado_nome,
        d.sigla_partido as deputado_partido,
        d.sigla_uf as deputado_uf
      FROM despesas ds
      JOIN deputados d ON ds.deputado_id = d.id
      WHERE ds.fornecedor_id = ?
    `;
    const params: any[] = [fornecedorId];

    // Sort
    let orderBy = 'ds.ano DESC, ds.mes DESC';
    switch (ordenacao) {
      case 'data-desc': orderBy = 'ds.ano DESC, ds.mes DESC'; break;
      case 'data-asc': orderBy = 'ds.ano ASC, ds.mes ASC'; break;
      case 'valor-desc': orderBy = 'ds.valor_liquido DESC'; break;
      case 'valor-asc': orderBy = 'ds.valor_liquido ASC'; break;
    }

    // Count total
    const countSql = `SELECT COUNT(*) as count FROM despesas WHERE fornecedor_id = ?`;
    const countResult = db.prepare(countSql).get(fornecedorId) as { count: number };
    const total = countResult?.count || 0;

    // Fetch with pagination
    query += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = db.prepare(query).all(params) as any[];

    const transacoes = rows.map((r: any) => ({
      id: r.id,
      ano: r.ano,
      mes: r.mes,
      tipoDespesa: r.tipo_despesa,
      valorLiquido: r.valor_liquido,
      valorDocumento: r.valor_documento,
      urlDocumento: r.url_documento,
      deputadoId: r.deputado_id,
      deputadoNome: r.deputado_nome,
      deputadoPartido: r.deputado_partido,
      deputadoUf: r.deputado_uf,
      dataDocumento: `${r.ano}-${String(r.mes).padStart(2, '0')}-01`,
    }));

    return { transacoes, total };
  } catch (err) {
    console.error(`getTransacoesFornecedor error for ${fornecedorId}:`, err);
    return { transacoes: [], total: 0 };
  }
}

export async function getDeputadosFornecedor(fornecedorId: string): Promise<{
  deputados: {
    id: number;
    nome: string;
    siglaPartido: string;
    siglaUf: string;
    total: number;
    transacoes: number;
    urlFoto: string;
  }[];
  total: number;
}> {
  try {
    const db = getDb();

    // Get all deputies who transacted with this supplier, aggregated
    const query = `
      SELECT 
        d.id,
        d.nome,
        d.sigla_partido,
        d.sigla_uf,
        SUM(ds.valor_liquido) as total,
        COUNT(ds.id) as transacoes
      FROM despesas ds
      JOIN deputados d ON ds.deputado_id = d.id
      WHERE ds.fornecedor_id = ?
      GROUP BY d.id
      ORDER BY total DESC
    `;

    const rows = db.prepare(query).all(fornecedorId) as any[];

    const deputados = rows.map((r: any) => ({
      id: r.id,
      nome: r.nome,
      siglaPartido: r.sigla_partido,
      siglaUf: r.sigla_uf,
      total: r.total,
      transacoes: r.transacoes,
      urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${r.id}.jpg`,
    }));

    return { deputados, total: deputados.length };
  } catch (err) {
    console.error(`getDeputadosFornecedor error for ${fornecedorId}:`, err);
    return { deputados: [], total: 0 };
  }
}

export async function getDeputados(
  filters: GetDeputadosFilters = {},
): Promise<{
  deputados: DeputadoResumo[]
  total: number
  partidos: string[]
  ufs: string[]
  stats: {
    total: number
    totalGasto: number
    mediaGasto: number
  }
}> {
  try {
    const parsedFilters = deputadosFiltersSchema.safeParse(filters);
    const { partido, uf, searchTerm, sortBy, page, pageSize } = parsedFilters.success
      ? parsedFilters.data
      : { partido: undefined, uf: undefined, searchTerm: undefined, sortBy: undefined, page: 1, pageSize: 50 };

    const db = getDb();
    const limit = Math.max(1, Math.min(200, pageSize ?? 50));
    const offset = ((Math.max(1, page ?? 1)) - 1) * limit;

    let query = `SELECT * FROM deputados WHERE 1=1`;
    const params: any[] = [];

    if (partido) {
      query += ` AND sigla_partido = ?`;
      params.push(partido);
    }
    if (uf) {
      query += ` AND sigla_uf = ?`;
      params.push(uf);
    }
    if (searchTerm) {
      query += ` AND (nome LIKE ? OR sigla_partido LIKE ?)`; // Search name or party
      params.push(`%${searchTerm}%`, `%${searchTerm}%`);
    }

    // Sort
    let orderBy = 'nome ASC';
    if (sortBy === 'partido') orderBy = 'sigla_partido ASC, nome ASC';
    else if (sortBy === 'uf') orderBy = 'sigla_uf ASC, nome ASC';
    else if (sortBy === 'gasto') orderBy = 'total_despesas DESC';

    // Count
    const countSql = `SELECT COUNT(*) as count FROM deputados WHERE` + query.split('WHERE')[1];
    const countResult = db.prepare(countSql).get(params) as { count: number };
    const total = countResult?.count || 0;

    // Fetch
    query += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = db.prepare(query).all(params) as any[];

    const deputadosResumo: DeputadoResumo[] = rows.map((d: any) => ({
      id: String(d.id),
      nomeEleitoral: d.nome,
      siglaPartido: d.sigla_partido,
      siglaUf: d.sigla_uf,
      urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${d.id}.jpg`, // Construct URL as it might not be in DB
      totalDespesas: d.total_despesas,
      numeroDespesas: d.numero_despesas,
      scoreSuspeicao: undefined,
      alertas: undefined,
    }));

    // Aggregates for filters
    // Cache these in memory or allow DB hit (SQLite is fast)
    const partidos = (db.prepare('SELECT DISTINCT sigla_partido FROM deputados ORDER BY sigla_partido').all() as any[]).map(r => r.sigla_partido).filter(Boolean);
    const ufs = (db.prepare('SELECT DISTINCT sigla_uf FROM deputados ORDER BY sigla_uf').all() as any[]).map(r => r.sigla_uf).filter(Boolean);

    // Global Stats (approximate or separate query)
    // For now, simple sum from DB
    const statsResult = db.prepare('SELECT SUM(total_despesas) as totalGasto, COUNT(*) as total FROM deputados').get() as any;
    const totalGasto = statsResult?.totalGasto || 0;
    const totalDeputados = statsResult?.total || 0;

    return {
      deputados: deputadosResumo,
      total,
      partidos,
      ufs,
      stats: {
        total: totalDeputados,
        totalGasto,
        mediaGasto: totalDeputados > 0 ? totalGasto / totalDeputados : 0
      }
    };

  } catch (err) {
    console.error('getDeputados error:', err);
    return { deputados: [], total: 0, partidos: [], ufs: [], stats: { total: 0, totalGasto: 0, mediaGasto: 0 } };
  }
}

export async function getDeputadoById(id: string): Promise<any | undefined> {
  try {
    const db = getDb();
    const row = db.prepare('SELECT * FROM deputados WHERE id = ?').get(id) as any;
    if (!row) return undefined;

    // 1. Evolução Mensal (Last 12 months or all)
    const evolucaoMensal = db.prepare(`
        SELECT ano, mes, SUM(valor_liquido) as valor
        FROM despesas
        WHERE deputado_id = ?
        GROUP BY ano, mes
        ORDER BY ano ASC, mes ASC
    `).all(id) as any[];

    // 2. Gastos por Categoria
    const gastosPorCategoria = db.prepare(`
        SELECT tipo_despesa as categoria, SUM(valor_liquido) as valor
        FROM despesas
        WHERE deputado_id = ?
        GROUP BY tipo_despesa
        ORDER BY valor DESC
    `).all(id) as any[];

    // 3. Top Fornecedores
    const topFornecedores = db.prepare(`
        SELECT fornecedor_nome as nome, fornecedor_documento as cnpj, SUM(valor_liquido) as valor, COUNT(*) as transacoes
        FROM despesas
        WHERE deputado_id = ?
        GROUP BY fornecedor_nome
        ORDER BY valor DESC
        LIMIT 10
    `).all(id) as any[];

    return {
      id: String(row.id),
      nomeEleitoral: row.nome,
      siglaPartido: row.sigla_partido,
      siglaUf: row.sigla_uf,
      urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${row.id}.jpg`,
      totalDespesas: row.total_despesas,
      numeroDespesas: row.numero_despesas,
      // Enhanced data
      evolucaoMensal,
      gastosPorCategoria,
      topFornecedores,
      // Legacy structure support if needed
      stats: {
        totalGasto: row.total_despesas,
        numeroDespesas: row.numero_despesas
      }
    };
  } catch (err) {
    console.error(`getDeputadoById error for ${id}:`, err);
    return undefined;
  }
}

export async function getTransacoesDeputado({
  deputadoId,
  page = 1,
  pageSize = 50,
  ano,
  mes,
  categoria,
  busca,
  ordenacao = 'data-desc',
}: {
  deputadoId: string;
  page?: number;
  pageSize?: number;
  ano?: string;
  mes?: string;
  categoria?: string;
  busca?: string;
  ordenacao?: 'data-desc' | 'data-asc' | 'valor-desc' | 'valor-asc' | 'fornecedor';
}): Promise<{ transacoes: DespesaDetalhada[]; total: number }> {
  try {
    const db = getDb();
    const limit = Math.max(1, Math.min(200, pageSize));
    const offset = (Math.max(1, page) - 1) * limit;

    let query = `SELECT * FROM despesas WHERE deputado_id = ?`;
    const params: any[] = [deputadoId];

    if (ano && ano !== 'all') {
      // In DB, year is integer 'ano'
      query += ` AND ano = ?`;
      params.push(parseInt(ano));
    }
    if (mes && mes !== 'todos') {
      // In DB, month is integer 'mes'
      query += ` AND mes = ?`;
      params.push(parseInt(mes));
    }
    if (categoria && categoria !== 'todas') {
      query += ` AND tipo_despesa LIKE ?`;
      params.push(`%${categoria}%`);
    }
    if (busca && busca.trim()) {
      query += ` AND (fornecedor_nome LIKE ? OR tipo_despesa LIKE ?)`;
      params.push(`%${busca}%`, `%${busca}%`);
    }

    // Sort
    let orderBy = 'ano DESC, mes DESC'; // default data-desc roughly
    switch (ordenacao) {
      case 'data-desc': orderBy = 'ano DESC, mes DESC'; break;
      case 'data-asc': orderBy = 'ano ASC, mes ASC'; break;
      case 'valor-desc': orderBy = 'valor_liquido DESC'; break;
      case 'valor-asc': orderBy = 'valor_liquido ASC'; break;
      case 'fornecedor': orderBy = 'fornecedor_nome ASC'; break;
    }

    // Count
    const countSql = `SELECT COUNT(*) as count FROM despesas WHERE` + query.split('WHERE')[1];
    const countResult = db.prepare(countSql).get(params) as { count: number };
    const total = countResult?.count || 0;

    // Fetch
    query += ` ORDER BY ${orderBy} LIMIT ? OFFSET ?`;
    params.push(limit, offset);

    const rows = db.prepare(query).all(params) as any[];

    const transacoes: DespesaDetalhada[] = rows.map((r: any) => ({
      ...r,
      // Map back to DespesaDetalhada format
      id: r.id,
      ano: r.ano,
      mes: r.mes,
      tipoDespesa: r.tipo_despesa,
      valorLiquido: r.valor_liquido,
      valorDocumento: r.valor_documento,
      nomeFornecedor: r.fornecedor_nome,
      cnpjCpfFornecedor: r.fornecedor_documento,
      urlDocumento: r.url_documento,
      dataDocumento: `${r.ano}-${String(r.mes).padStart(2, '0')}-01`, // Synthetic date
    }));

    return { transacoes, total };

  } catch (err) {
    console.error(`getTransacoesDeputado error for ${deputadoId}:`, err);
    return { transacoes: [], total: 0 };
  }
}

export async function getAnalisesSuspeitas() {
  return { alertas: [], fornecedoresSuspeitos: [] };
}

export async function getPremiacoesGlobais() {
  return { coroas: [], trofeus: [], medalhas: [] };
}

export async function getPremiacoes(filters: { ano?: string; categoria?: string; uf?: string } = {}): Promise<any> {
  const db = getDb();

  // ... (rest of query logic is fine, just focusing on icon assignment now) ...
  // Note: I will just overwrite the function again to be safe and ensure icons are correct.

  // 1. Rankings
  // (Optimization: Keeping previous logic)
  let rankingQuery = `
      SELECT d.id, d.nome, d.sigla_partido, d.sigla_uf, 
             SUM(ds.valor_liquido) as total_gasto,
             COUNT(ds.id) as numero_despesas,
             COUNT(DISTINCT ds.fornecedor_documento) as fornecedores_identificados
      FROM despesas ds
      JOIN deputados d ON ds.deputado_id = d.id
      WHERE 1=1
    `;
  const params: any[] = [];

  if (filters.ano && filters.ano !== 'todos') {
    rankingQuery += ' AND ds.ano = ?';
    params.push(parseInt(filters.ano));
  }

  if (filters.categoria && filters.categoria !== 'TODAS') {
    rankingQuery += ' AND ds.tipo_despesa = ?';
    params.push(filters.categoria);
  }

  if (filters.uf && filters.uf !== 'TODAS') {
    rankingQuery += ' AND d.sigla_uf = ?';
    params.push(filters.uf);
  }

  rankingQuery += ` GROUP BY d.id ORDER BY total_gasto DESC`;

  let rankingsFiltrados: any[] = [];
  if ((!filters.ano || filters.ano === 'todos') && (!filters.categoria || filters.categoria === 'TODAS') && (!filters.uf || filters.uf === 'TODAS')) {
    // Fast path for no filters
    const fastQuery = `
          SELECT id, nome, sigla_partido, sigla_uf, total_despesas as total_gasto, 
                 numero_despesas, 0 as fornecedores_identificados 
          FROM deputados 
          ORDER BY total_despesas DESC
       `;
    rankingsFiltrados = db.prepare(fastQuery).all().map((d: any) => ({
      id: String(d.id),
      nome: d.nome,
      partido: d.sigla_partido,
      uf: d.sigla_uf,
      totalDespesas: d.total_gasto,
      numeroDespesas: d.numero_despesas,
      fornecedoresIdentificados: d.fornecedores_identificados,
      posicao: 0
    }));
  } else {
    rankingsFiltrados = db.prepare(rankingQuery).all(params).map((d: any) => ({
      id: String(d.id),
      nome: d.nome,
      partido: d.sigla_partido,
      uf: d.sigla_uf,
      totalDespesas: d.total_gasto,
      numeroDespesas: d.numero_despesas,
      fornecedoresIdentificados: d.fornecedores_identificados,
      posicao: 0
    }));
  }

  rankingsFiltrados.forEach((r, i) => r.posicao = i + 1);

  // Helper for icons
  const getIconForCategory = (cat: string) => {
    const map: Record<string, string> = {
      'COMBUSTÍVEIS E LUBRIFICANTES': 'Fuel',
      'DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR': 'Megaphone',
      'FORNECIMENTO DE ALIMENTAÇÃO DO PARLAMENTAR': 'Utensils',
      'LOCAÇÃO OU FRETAMENTO DE VEÍCULOS AUTOMOTORES': 'Car',
      'LOCAÇÃO OU FRETAMENTO DE AERONAVES': 'Plane',
      'PASSAGENS AÉREAS': 'Plane',
      'TELEFONIA': 'Phone',
      'SERVIÇOS POSTAIS': 'Mail',
      'MANUTENÇÃO DE ESCRITÓRIO DE APOIO À ATIVIDADE PARLAMENTAR': 'Building',
      'CONSULTORIAS, PESQUISAS E TRABALHOS TÉCNICOS': 'FileText',
      'HOSPEDAGEM, EXCETO DO PARLAMENTAR NO DISTRITO FEDERAL': 'Hotel',
      'PASSAGENS TERRESTRES, MARÍTIMAS OU FLUVIAIS': 'Ship',
      'ASSINATURA DE PUBLICAÇÕES': 'Newspaper',
      'PARTICIPAÇÃO EM CURSO, PALESTRA OU EVENTO SIMILAR': 'GraduationCap',
      'SEGURANÇA E VIGILÂNCIA': 'Shield',
      'Geral': 'Trophy',
      'Anual': 'Trophy'
    };
    return map[cat] || 'Award';
  };

  // 2. Coroas (Top 3 Histórico)
  const coroasRows = db.prepare(`
      SELECT id, nome, sigla_partido, sigla_uf, total_despesas 
      FROM deputados 
      ORDER BY total_despesas DESC 
      LIMIT 3
    `).all() as any[];

  const coroas = coroasRows.map((r: any, index: number) => ({
    titulo: `${index + 1}º Maior Gasto Geral`,
    nomeEleitoral: r.nome,
    siglaPartido: r.sigla_partido,
    siglaUf: r.sigla_uf,
    deputadoId: String(r.id),
    valor: r.total_despesas,
    categoria: 'Geral',
    descricao: `Total acumulado na legislatura`,
    icone: 'Crown',
    posicao: index + 1
  }));

  // 3. Troféus (Campeões por Ano)
  const anosIds = db.prepare(`SELECT DISTINCT ano FROM despesas WHERE ano IS NOT NULL ORDER BY ano DESC`).all() as any[];
  const trofeus: any[] = [];

  for (const a of anosIds) {
    if (!a.ano) continue;
    const topAno = db.prepare(`
          SELECT d.id, d.nome, d.sigla_partido, d.sigla_uf, SUM(ds.valor_liquido) as total
          FROM despesas ds
          JOIN deputados d ON ds.deputado_id = d.id
          WHERE ds.ano = ?
          GROUP BY d.id
          ORDER BY total DESC
          LIMIT 1
        `).get(a.ano) as any;

    if (topAno) {
      trofeus.push({
        titulo: `Campeão ${a.ano}`,
        nomeEleitoral: topAno.nome,
        siglaPartido: topAno.sigla_partido,
        siglaUf: topAno.sigla_uf,
        deputadoId: String(topAno.id),
        valor: topAno.total,
        categoria: 'Anual',
        ano: a.ano,
        descricao: `Maior gasto registrado em ${a.ano}`,
        icone: 'Trophy',
        posicao: 1
      });
    }
  }

  // 4. Medalhas (Categorias Top)
  // Dynamic top categories
  const topCategories = db.prepare(`
        SELECT tipo_despesa, SUM(valor_liquido) as total 
        FROM despesas 
        WHERE tipo_despesa IS NOT NULL 
        GROUP BY tipo_despesa 
        ORDER BY total DESC 
        LIMIT 6 
    `).all() as any[];
  // LIMIT 6 to show more cards as requested by user ("single deputy receives all awards")

  const medalhas: any[] = [];
  for (const cat of topCategories) {
    const topCat = db.prepare(`
            SELECT d.id, d.nome, d.sigla_partido, d.sigla_uf, SUM(ds.valor_liquido) as total
            FROM despesas ds
            JOIN deputados d ON ds.deputado_id = d.id
            WHERE ds.tipo_despesa = ?
            GROUP BY d.id
            ORDER BY total DESC
            LIMIT 1
        `).get(cat.tipo_despesa) as any;

    if (topCat) {
      medalhas.push({
        titulo: `Líder em ${cat.tipo_despesa}`,
        nomeEleitoral: topCat.nome,
        siglaPartido: topCat.sigla_partido,
        siglaUf: topCat.sigla_uf,
        deputadoId: String(topCat.id),
        valor: topCat.total,
        categoria: cat.tipo_despesa,
        descricao: `Maior gasto em ${cat.tipo_despesa}`,
        icone: getIconForCategory(cat.tipo_despesa),
        posicao: 1
      });
    }
  }

  // Metadata
  const anosDisponiveis = anosIds.map((a: any) => a.ano);
  const categoriasDisponiveis = db.prepare(`SELECT DISTINCT tipo_despesa FROM despesas WHERE tipo_despesa IS NOT NULL ORDER BY tipo_despesa`).all().map((c: any) => c.tipo_despesa);
  const ufsDisponiveis = db.prepare(`SELECT DISTINCT sigla_uf FROM deputados ORDER BY sigla_uf`).all().map((u: any) => u.sigla_uf);

  const campeaoGeral = coroas[0] || {};

  return {
    rankings: rankingsFiltrados,
    estatisticas: {
      totalDeputados: rankingsFiltrados.length,
      campeao: campeaoGeral.nomeEleitoral || 'N/A',
      maiorGasto: campeaoGeral.valor || 0
    },
    metadata: {
      anosDisponiveis,
      categoriasDisponiveis,
      ufsDisponiveis,
      lastUpdate: new Date().toISOString(),
      totalPremiacoes: coroas.length + trofeus.length + medalhas.length,
    },
    premiacoes: {
      coroas,
      trofeus,
      medalhas
    },
  };
}

export async function getDeputadosByIds(ids: string[]): Promise<DeputadoResumo[]> {
  try {
    if (ids.length === 0) return [];

    const db = getDb();
    const placeholders = ids.map(() => '?').join(',');
    const rows = db.prepare(`SELECT * FROM deputados WHERE id IN (${placeholders})`).all(ids) as any[];

    return rows.map((d: any) => ({
      id: String(d.id),
      nomeEleitoral: d.nome,
      siglaPartido: d.sigla_partido,
      siglaUf: d.sigla_uf,
      urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${d.id}.jpg`,
      totalDespesas: d.total_despesas,
      numeroDespesas: d.numero_despesas,
    }));
  } catch (err) {
    console.error('getDeputadosByIds error:', err);
    return [];
  }
}

export async function getComparisonData(ids: string[]): Promise<any[]> {
  return getDeputadosByIds(ids);
}

export async function getDashboardData(params: any) {
  try {
    const db = getDb();

    // Stats Globais
    const stats = db.prepare(`
            SELECT 
                (SELECT COUNT(*) FROM deputados) as totalDeputados,
                (SELECT COUNT(*) FROM fornecedores) as totalFornecedores,
                (SELECT SUM(total_despesas) FROM deputados) as totalGasto,
                (SELECT SUM(numero_despesas) FROM deputados) as totalTransacoes
        `).get() as any;

    const totalDeputados = stats?.totalDeputados || 0;
    const totalGasto = stats?.totalGasto || 0;

    // Top Fornecedores (Simples)
    const topFornecedores = db.prepare(`
            SELECT f.nome, fa.total as valor 
            FROM fornecedor_anos fa
            JOIN fornecedores f ON fa.fornecedor_id = f.id
            WHERE fa.ano = 2023 
            ORDER BY fa.total DESC 
            LIMIT 5
        `).all() as any[];

    // 1. Ranking de Deputados
    const deputados = db.prepare(`
        SELECT id, nome, sigla_partido as partido, sigla_uf as uf, total_despesas as totalGasto
        FROM deputados
        ORDER BY total_despesas DESC
        LIMIT 10
    `).all() as any[];

    // 2. Agregação por Partido
    const partidos = db.prepare(`
        SELECT sigla_partido as partido, 
               SUM(total_despesas) as totalGasto, 
               COUNT(*) as numDeputados, 
               AVG(total_despesas) as mediaPorDeputado 
        FROM deputados 
        WHERE sigla_partido IS NOT NULL
        GROUP BY sigla_partido 
        ORDER BY totalGasto DESC
    `).all() as any[];

    // 3. Agregação por UF
    const ufs = db.prepare(`
        SELECT sigla_uf as uf, 
               SUM(total_despesas) as totalGasto, 
               COUNT(*) as numDeputados, 
               AVG(total_despesas) as mediaPorDeputado 
        FROM deputados 
        WHERE sigla_uf IS NOT NULL
        GROUP BY sigla_uf 
        ORDER BY totalGasto DESC
    `).all() as any[];

    // 4. Resumo Anual (Evolução)
    const resumoAnual = db.prepare(`
        SELECT ano, SUM(valor_liquido) as total 
        FROM despesas 
        WHERE ano IS NOT NULL
        GROUP BY ano 
        ORDER BY ano
    `).all() as any[];

    return {
      data: deputados.map((d, index) => ({ ...d, id: String(d.id), posicao: index + 1 })),
      pagination: { page: 1, pageSize: 10, totalItems: stats?.totalDeputados || 0, totalPages: Math.ceil((stats?.totalDeputados || 0) / 10) },
      aggregates: {
        stats: {
          totalDeputados: totalDeputados,
          totalFornecedores: stats?.totalFornecedores || 0,
          totalGasto: totalGasto,
          totalTransacoes: stats?.totalTransacoes || 0,
          mediaPorDeputado: totalDeputados > 0 ? totalGasto / totalDeputados : 0
        },
        topFornecedores: {
          items: topFornecedores,
          pagination: { page: 1, pageSize: 5, totalItems: 5, totalPages: 1 }
        },
        partidos: {
          items: partidos,
          pagination: { page: 1, pageSize: 10, totalItems: partidos.length, totalPages: Math.ceil(partidos.length / 10) }
        },
        ufs: {
          items: ufs,
          pagination: { page: 1, pageSize: 10, totalItems: ufs.length, totalPages: Math.ceil(ufs.length / 10) }
        },
        resumoAnual: resumoAnual
      },
      metadata: {
        availableFilters: {
          anos: resumoAnual.map(r => r.ano),
          partidos: partidos.map(p => p.partido),
          ufs: ufs.map(u => u.uf)
        },
        lastUpdate: new Date().toISOString()
      },
      appliedFilters: params
    };
  } catch (err) {
    console.error('getDashboardData error:', err);
    // Fallback safely
    return {
      data: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
      aggregates: {
        stats: { totalDeputados: 0, totalFornecedores: 0, totalGasto: 0, totalTransacoes: 0, mediaPorDeputado: 0 },
        topFornecedores: { items: [], pagination: { page: 1, pageSize: 1, totalItems: 0, totalPages: 0 } },
        partidos: { items: [], pagination: { page: 1, pageSize: 1, totalItems: 0, totalPages: 0 } },
        ufs: { items: [], pagination: { page: 1, pageSize: 1, totalItems: 0, totalPages: 0 } },
        resumoAnual: []
      },
      metadata: { availableFilters: {}, lastUpdate: new Date().toISOString() },
      appliedFilters: params
    };
  }
}
