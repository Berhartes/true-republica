'use client'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Top5Fornecedores } from '@/features/Top5Fornecedores'
import DistribuicaoGastosPorCategoria from '@/features/DistribuicaoGastosPorCategoria'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import { formatCurrencyBRL } from '@/lib/formatters'

interface VisaoGeralContentProps {
    deputado: any // Using any for flexibility with the new enhanced type
}

export function VisaoGeralContent({ deputado }: VisaoGeralContentProps) {

    // Transform Top Suppliers for the component
    const topFornecedoresItems = deputado.topFornecedores?.map((f: any) => ({
        nome: f.nome,
        cnpj: f.cnpj,
        valor: f.valor,
        numeroTransacoes: f.transacoes,
        categoriaPrincipal: 'Geral' // We could join with category if needed
    })) || []

    // Transform Categories
    const categoriasData = deputado.gastosPorCategoria?.map((c: any) => ({
        categoria: c.categoria,
        valor: c.valor,
        percentual: (c.valor / deputado.totalDespesas) * 100
    })) || []

    // Transform Monthly Evolution
    const evolucaoData = deputado.evolucaoMensal?.map((e: any) => ({
        name: `${e.mes}/${e.ano}`,
        valor: e.valor
    })) || []

    return (
        <div className="space-y-6">
            {/* Top Row: Suppliers & Categories */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Top5Fornecedores
                    items={topFornecedoresItems}
                    title="Principais Fornecedores"
                    description="Maiores beneficiários das despesas"
                />
                <DistribuicaoGastosPorCategoria data={categoriasData} />
            </div>

            {/* Middle Row: Evolution Chart */}
            <Card>
                <CardHeader>
                    <CardTitle>Evolução de Gastos</CardTitle>
                </CardHeader>
                <CardContent className="h-[350px]">
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={evolucaoData}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="name" fontSize={12} tickLine={false} axisLine={false} />
                            <YAxis
                                fontSize={12}
                                tickLine={false}
                                axisLine={false}
                                tickFormatter={(value) => `R$ ${value / 1000}k`}
                            />
                            <Tooltip
                                cursor={{ fill: 'transparent' }}
                                formatter={(value: number) => [formatCurrencyBRL(value), 'Valor']}
                                contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                            />
                            <Bar dataKey="valor" radius={[4, 4, 0, 0]}>
                                {evolucaoData.map((entry: any, index: number) => (
                                    <Cell key={`cell-${index}`} fill="#3b82f6" />
                                ))}
                            </Bar>
                        </BarChart>
                    </ResponsiveContainer>
                </CardContent>
            </Card>
        </div>
    )
}
