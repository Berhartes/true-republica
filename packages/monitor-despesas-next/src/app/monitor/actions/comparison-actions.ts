'use server'

import { getDb } from '@/lib/db'

interface ComparisonFilters {
    categoria?: string
    ano?: number
    mes?: number
}

interface DeputadoComparacaoDetalhado {
    id: string
    nome: string
    nomeEleitoral: string
    siglaPartido: string
    siglaUf: string
    urlFoto: string

    // Totais gerais
    totalGasto: number
    totalTransacoes: number
    mediaTransacao: number

    // Por ano
    gastosPorAno: Record<number, number>
    transacoesPorAno: Record<number, number>

    // Por mês (agregado de todos os anos)
    gastosPorMes: Record<number, number>
    transacoesPorMes: Record<number, number>

    // Por categoria
    gastosPorCategoria: Array<{ categoria: string; total: number; transacoes: number }>

    // Top fornecedores
    topFornecedores: Array<{ nome: string; total: number; transacoes: number }>

    // Métricas
    scoreSuspeicao: number
    numAlertas: number

    // Evolução mensal (últimos 12 meses visualmente, ou todos os meses)
    evolucaoMensal: Array<{ mes: string; total: number }>
}

export async function getDetailedComparisonData(
    ids: string[],
    filters: ComparisonFilters = {}
): Promise<DeputadoComparacaoDetalhado[]> {
    if (ids.length === 0) return []

    const db = getDb()

    // 1. Fetch Basic Info
    const placeholders = ids.map(() => '?').join(',')
    const deps = db.prepare(`SELECT * FROM deputados WHERE id IN (${placeholders})`).all(ids) as any[]

    const result: DeputadoComparacaoDetalhado[] = []

    for (const d of deps) {
        // Build base filters for aggregation
        let baseWhere = ` WHERE deputado_id = ?`
        const params: any[] = [d.id]

        if (filters.categoria) {
            baseWhere += ` AND tipo_despesa = ?`
            params.push(filters.categoria)
        }
        if (filters.ano) {
            baseWhere += ` AND ano = ?`
            params.push(filters.ano)
        }
        // Month filter usually applies to drill-down, but here we are fetching aggregates.
        // If specific month is selected, global stats might reflect it, but usually "gastosPorAno" should show all years?
        // Let's assume filters apply to the metrics calculation.

        // However, for "GastosPorAno", if we filter by Year 2023, we only see 2023.

        // 2. Aggregations via SQL

        // Ano
        const rowsAno = db.prepare(`SELECT ano, SUM(valor_liquido) as total, COUNT(*) as qtd FROM despesas ${baseWhere} GROUP BY ano`).all(params) as any[]
        const gastosPorAno: Record<number, number> = {}
        const transacoesPorAno: Record<number, number> = {}
        rowsAno.forEach(r => {
            gastosPorAno[r.ano] = r.total
            transacoesPorAno[r.ano] = r.qtd
        })

        // Mes
        const rowsMes = db.prepare(`SELECT mes, SUM(valor_liquido) as total, COUNT(*) as qtd FROM despesas ${baseWhere} GROUP BY mes`).all(params) as any[]
        const gastosPorMes: Record<number, number> = {}
        const transacoesPorMes: Record<number, number> = {}
        rowsMes.forEach(r => {
            gastosPorMes[r.mes] = r.total
            transacoesPorMes[r.mes] = r.qtd
        })

        // Categoria
        const rowsCat = db.prepare(`SELECT tipo_despesa, SUM(valor_liquido) as total, COUNT(*) as qtd FROM despesas ${baseWhere} GROUP BY tipo_despesa`).all(params) as any[]
        const gastosPorCategoria = rowsCat.map(r => ({
            categoria: r.tipo_despesa || 'Outros',
            total: r.total,
            transacoes: r.qtd
        }))

        // Top Fornecedores
        const rowsForn = db.prepare(`SELECT fornecedor_nome, SUM(valor_liquido) as total, COUNT(*) as qtd FROM despesas ${baseWhere} GROUP BY fornecedor_nome ORDER BY total DESC LIMIT 10`).all(params) as any[]
        const topFornecedores = rowsForn.map(r => ({
            nome: r.fornecedor_nome,
            total: r.total,
            transacoes: r.qtd
        }))

        // Totals
        const totalGasto = Object.values(gastosPorAno).reduce((a, b) => a + b, 0)
        const totalTransacoes = Object.values(transacoesPorAno).reduce((a, b) => a + b, 0)

        // Evolucao Mensal (Simplificado: 1..12 fixo)
        const mesesNomes = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
        const evolucaoMensal = mesesNomes.map((nome, idx) => ({
            mes: nome,
            total: gastosPorMes[idx + 1] || 0
        }))

        result.push({
            id: String(d.id),
            nome: d.nome,
            nomeEleitoral: d.nome,
            siglaPartido: d.sigla_partido,
            siglaUf: d.sigla_uf,
            urlFoto: `https://www.camara.leg.br/internet/deputado/bandep/${d.id}.jpg`,

            totalGasto,
            totalTransacoes,
            mediaTransacao: totalTransacoes > 0 ? totalGasto / totalTransacoes : 0,

            gastosPorAno,
            transacoesPorAno,
            gastosPorMes,
            transacoesPorMes,
            gastosPorCategoria,
            topFornecedores,

            scoreSuspeicao: 0, // Not in DB yet
            numAlertas: 0, // Not in DB yet

            evolucaoMensal
        })
    }

    return result
}

export async function getCategoriasDisponiveis(): Promise<string[]> {
    const db = getDb()
    const rows = db.prepare(`SELECT DISTINCT tipo_despesa FROM despesas`).all() as any[]
    return rows.map(r => r.tipo_despesa).filter(Boolean).sort()
}

export async function compareEstados(ufs: string[]): Promise<any[]> {
    if (ufs.length === 0) return []
    const db = getDb()

    // Aggregation from deputados table is faster and sufficient for TOTALS
    // If we wanted dynamic date filtering, we'd need to join despesas.
    // For now, mirroring old logic which used cached totals.
    const placeholders = ufs.map(() => '?').join(',')
    const rows = db.prepare(`
        SELECT 
            sigla_uf, 
            COUNT(*) as totalDeputados, 
            SUM(total_despesas) as totalGasto, 
            SUM(numero_despesas) as totalTransacoes 
        FROM deputados 
        WHERE sigla_uf IN (${placeholders}) 
        GROUP BY sigla_uf
    `).all(ufs) as any[]

    return rows.map(r => ({
        uf: r.sigla_uf,
        totalDeputados: r.totalDeputados,
        totalGasto: r.totalGasto,
        totalTransacoes: r.totalTransacoes,
        mediaGastoPorDeputado: r.totalDeputados > 0 ? r.totalGasto / r.totalDeputados : 0,
        mediaTransacaoPorDeputado: r.totalDeputados > 0 ? r.totalTransacoes / r.totalDeputados : 0
    }))
}

export async function comparePartidos(partidos: string[]): Promise<any[]> {
    if (partidos.length === 0) return []
    const db = getDb()

    const placeholders = partidos.map(() => '?').join(',')
    const rows = db.prepare(`
        SELECT 
            sigla_partido, 
            COUNT(*) as totalDeputados, 
            SUM(total_despesas) as totalGasto, 
            SUM(numero_despesas) as totalTransacoes 
        FROM deputados 
        WHERE sigla_partido IN (${placeholders}) 
        GROUP BY sigla_partido
    `).all(partidos) as any[]

    return rows.map(r => ({
        partido: r.sigla_partido,
        totalDeputados: r.totalDeputados,
        totalGasto: r.totalGasto,
        totalTransacoes: r.totalTransacoes,
        mediaGastoPorDeputado: r.totalDeputados > 0 ? r.totalGasto / r.totalDeputados : 0,
        mediaTransacaoPorDeputado: r.totalDeputados > 0 ? r.totalTransacoes / r.totalDeputados : 0
    }))
}
