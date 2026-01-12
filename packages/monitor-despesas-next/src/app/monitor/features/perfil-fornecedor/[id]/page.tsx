'use client'

import { useState, useEffect } from 'react';
import { getFornecedorByCnpj, getTransacoesFornecedor, getDeputadosFornecedor } from '@/actions/data-actions';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Building2, TrendingUp, Users, FileText, ChevronLeft, ChevronRight, MapPin, Loader2 } from 'lucide-react';
import Link from 'next/link';
import { formatCurrencyBRL } from '@/lib/formatters';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { use } from 'react';

export default function PerfilFornecedorPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);

    // State for page data
    const [fornecedor, setFornecedor] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('visao-geral');

    // State for transactions tab
    const [transacoes, setTransacoes] = useState<any[]>([]);
    const [transacoesTotal, setTransacoesTotal] = useState(0);
    const [transacoesPage, setTransacoesPage] = useState(1);
    const [transacoesLoading, setTransacoesLoading] = useState(false);

    // State for deputies tab
    const [deputados, setDeputados] = useState<any[]>([]);
    const [deputadosTotal, setDeputadosTotal] = useState(0);
    const [deputadosLoading, setDeputadosLoading] = useState(false);

    // Load fornecedor data on mount
    useEffect(() => {
        async function loadFornecedor() {
            setLoading(true);
            const data = await getFornecedorByCnpj(id);
            setFornecedor(data);
            setLoading(false);
        }
        loadFornecedor();
    }, [id]);

    // Load transactions when tab changes or page changes
    useEffect(() => {
        if (activeTab === 'transacoes' && fornecedor?.id) {
            loadTransacoes();
        }
    }, [activeTab, transacoesPage, fornecedor?.id]);

    // Load deputies when tab changes
    useEffect(() => {
        if (activeTab === 'deputados' && fornecedor?.id && deputados.length === 0) {
            loadDeputados();
        }
    }, [activeTab, fornecedor?.id]);

    async function loadTransacoes() {
        setTransacoesLoading(true);
        const result = await getTransacoesFornecedor({
            fornecedorId: fornecedor.id,
            page: transacoesPage,
            pageSize: 20
        });
        setTransacoes(result.transacoes);
        setTransacoesTotal(result.total);
        setTransacoesLoading(false);
    }

    async function loadDeputados() {
        setDeputadosLoading(true);
        const result = await getDeputadosFornecedor(fornecedor.id);
        setDeputados(result.deputados);
        setDeputadosTotal(result.total);
        setDeputadosLoading(false);
    }

    const totalTransacoesPages = Math.ceil(transacoesTotal / 20);

    // Loading state
    if (loading) {
        return (
            <div className="container mx-auto px-4 py-8 max-w-7xl">
                <Skeleton className="h-8 w-32 mb-6" />
                <div className="bg-card border rounded-xl p-8 mb-8">
                    <div className="flex gap-6">
                        <Skeleton className="h-24 w-24 rounded-lg" />
                        <div className="space-y-3">
                            <Skeleton className="h-8 w-64" />
                            <Skeleton className="h-4 w-48" />
                        </div>
                    </div>
                </div>
            </div>
        );
    }

    // Not found state
    if (!fornecedor) {
        return (
            <div className="container mx-auto px-4 py-8">
                <div className="flex flex-col items-center justify-center p-12 text-center space-y-4">
                    <Building2 className="h-16 w-16 text-muted-foreground" />
                    <h1 className="text-2xl font-bold">Fornecedor não encontrado</h1>
                    <p className="text-muted-foreground">Não foi possível localizar o fornecedor com o documento informado.</p>
                    <Button asChild variant="outline">
                        <Link href="/monitor/features/fornecedores">Voltar para Fornecedores</Link>
                    </Button>
                </div>
            </div>
        )
    }

    // Prepare data for charts
    const evolucaoData = fornecedor.anos?.map((a: any) => ({
        name: a.ano,
        valor: a.total
    })).sort((a: any, b: any) => a.name - b.name) || [];

    const topCategorias = fornecedor.categorias?.sort((a: any, b: any) => b.total - a.total).slice(0, 5) || [];

    return (
        <div className="container mx-auto px-4 py-8 max-w-7xl animate-in fade-in duration-500">
            <div className="mb-6">
                <Link
                    href="/monitor/features/fornecedores"
                    className="inline-flex items-center text-sm text-muted-foreground hover:text-primary transition-colors mb-4"
                >
                    <ArrowLeft className="h-4 w-4 mr-1" />
                    Voltar para Lista
                </Link>
            </div>

            {/* Header Card */}
            <div className="bg-card border rounded-xl p-8 mb-8 shadow-sm">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                    <div className="flex gap-6">
                        <div className="h-24 w-24 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                            <Building2 className="h-10 w-10 text-primary" />
                        </div>
                        <div className="space-y-2">
                            <h1 className="text-3xl font-bold tracking-tight text-foreground">{fornecedor.nome}</h1>
                            <div className="flex items-center gap-3 text-muted-foreground">
                                <span className="font-mono text-sm bg-muted px-2 py-0.5 rounded">{fornecedor.cnpjCpf}</span>
                                <span className="h-1 w-1 rounded-full bg-muted-foreground/30" />
                                <span>{fornecedor.tipoFornecedor}</span>
                            </div>
                            <div className="flex flex-wrap gap-2 mt-2">
                                {topCategorias.slice(0, 3).map((c: any, i: number) => (
                                    <Badge key={i} variant="secondary" className="text-xs">{c.categoria}</Badge>
                                ))}
                            </div>
                        </div>
                    </div>

                    <div className="flex flex-col gap-2 min-w-[200px] text-right md:items-end">
                        <p className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Total Recebido</p>
                        <p className="text-3xl font-bold text-primary">{formatCurrencyBRL(fornecedor.totalRecebido)}</p>
                        <p className="text-xs text-muted-foreground">{fornecedor.numeroTransacoes} transações registradas</p>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
                <TabsList className="grid w-full grid-cols-3 max-w-md">
                    <TabsTrigger value="visao-geral">Visão Geral</TabsTrigger>
                    <TabsTrigger value="transacoes">Transações</TabsTrigger>
                    <TabsTrigger value="deputados">Deputados</TabsTrigger>
                </TabsList>

                {/* Visão Geral Tab */}
                <TabsContent value="visao-geral" className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium">Rankings</CardTitle>
                                <TrendingUp className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">#{fornecedor.ranking || 'N/A'}</div>
                                <p className="text-xs text-muted-foreground">Entre os maiores recebedores</p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium">Deputados Atendidos</CardTitle>
                                <Users className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">{fornecedor.numeroDeputados}</div>
                                <p className="text-xs text-muted-foreground">Clientes parlamentares distintos</p>
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="flex flex-row items-center justify-between pb-2">
                                <CardTitle className="text-sm font-medium">Média por Transação</CardTitle>
                                <FileText className="h-4 w-4 text-muted-foreground" />
                            </CardHeader>
                            <CardContent>
                                <div className="text-2xl font-bold">
                                    {formatCurrencyBRL(fornecedor.totalRecebido / (fornecedor.numeroTransacoes || 1))}
                                </div>
                                <p className="text-xs text-muted-foreground">Ticket médio</p>
                            </CardContent>
                        </Card>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <Card className="col-span-1">
                            <CardHeader>
                                <CardTitle>Principais Serviços</CardTitle>
                                <CardDescription>Distribuição de receitas por categoria</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="space-y-4">
                                    {topCategorias.map((c: any, i: number) => (
                                        <div key={i} className="flex items-center justify-between">
                                            <div className="space-y-1 flex-1 mr-4">
                                                <p className="text-sm font-medium leading-none truncate">{c.categoria}</p>
                                                <div className="h-2 w-full bg-secondary overflow-hidden rounded-full mt-1">
                                                    <div
                                                        className="h-full bg-primary"
                                                        style={{ width: `${(c.total / fornecedor.totalRecebido) * 100}%` }}
                                                    />
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="text-sm font-bold">{formatCurrencyBRL(c.total)}</p>
                                                <p className="text-xs text-muted-foreground">{((c.total / fornecedor.totalRecebido) * 100).toFixed(1)}%</p>
                                            </div>
                                        </div>
                                    ))}
                                    {topCategorias.length === 0 && (
                                        <p className="text-sm text-muted-foreground text-center py-4">Nenhuma categoria encontrada</p>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        <Card className="col-span-1">
                            <CardHeader>
                                <CardTitle>Recebimentos por Ano</CardTitle>
                                <CardDescription>Histórico anual de valores</CardDescription>
                            </CardHeader>
                            <CardContent className="h-[300px]">
                                {evolucaoData.length > 0 ? (
                                    <ResponsiveContainer width="100%" height="100%">
                                        <BarChart data={evolucaoData}>
                                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                            <XAxis dataKey="name" />
                                            <YAxis tickFormatter={(val) => `R$${val / 1000}k`} />
                                            <Tooltip formatter={(value: number) => formatCurrencyBRL(value)} />
                                            <Bar dataKey="valor" fill="#8884d8" radius={[4, 4, 0, 0]} />
                                        </BarChart>
                                    </ResponsiveContainer>
                                ) : (
                                    <div className="flex items-center justify-center h-full text-muted-foreground">
                                        Nenhum dado disponível
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>

                {/* Transações Tab */}
                <TabsContent value="transacoes" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <Card className="border shadow-sm">
                        <CardHeader className="border-b bg-muted/10">
                            <div className="flex items-center justify-between">
                                <CardTitle>Histórico de Transações</CardTitle>
                                <Badge variant="outline">{transacoesTotal} registros encontrados</Badge>
                            </div>
                        </CardHeader>
                        <CardContent className="p-0">
                            {transacoesLoading ? (
                                <div className="flex items-center justify-center py-12">
                                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                                </div>
                            ) : (
                                <>
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-sm text-left">
                                            <thead className="bg-muted/50 text-muted-foreground font-medium">
                                                <tr>
                                                    <th className="px-4 py-3">Data</th>
                                                    <th className="px-4 py-3">Deputado</th>
                                                    <th className="px-4 py-3">Categoria</th>
                                                    <th className="px-4 py-3 text-right">Valor</th>
                                                    <th className="px-4 py-3 text-center">Doc</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y">
                                                {transacoes.length > 0 ? (
                                                    transacoes.map((t) => (
                                                        <tr key={t.id} className="hover:bg-muted/5 transition-colors">
                                                            <td className="px-4 py-3 whitespace-nowrap">
                                                                {(t.mes || 0).toString().padStart(2, '0')}/{t.ano}
                                                            </td>
                                                            <td className="px-4 py-3 max-w-[250px]">
                                                                <Link
                                                                    href={`/monitor/features/perfil/${t.deputadoId}`}
                                                                    className="hover:text-primary transition-colors"
                                                                >
                                                                    <span className="truncate block">{t.deputadoNome}</span>
                                                                    <span className="text-xs text-muted-foreground">
                                                                        {t.deputadoPartido}/{t.deputadoUf}
                                                                    </span>
                                                                </Link>
                                                            </td>
                                                            <td className="px-4 py-3 max-w-[200px] truncate text-xs text-muted-foreground">
                                                                {t.tipoDespesa}
                                                            </td>
                                                            <td className="px-4 py-3 text-right font-medium">
                                                                {formatCurrencyBRL(Number(t.valorLiquido))}
                                                            </td>
                                                            <td className="px-4 py-3 text-center">
                                                                {t.urlDocumento ? (
                                                                    <a
                                                                        href={t.urlDocumento}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="inline-flex items-center justify-center h-8 w-8 rounded-full hover:bg-muted text-blue-600 transition-colors"
                                                                    >
                                                                        <FileText className="h-4 w-4" />
                                                                    </a>
                                                                ) : (
                                                                    <span className="text-muted-foreground/30">-</span>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))
                                                ) : (
                                                    <tr>
                                                        <td colSpan={5} className="px-4 py-8 text-center text-muted-foreground">
                                                            Nenhuma transação encontrada.
                                                        </td>
                                                    </tr>
                                                )}
                                            </tbody>
                                        </table>
                                    </div>

                                    {/* Pagination */}
                                    {totalTransacoesPages > 1 && (
                                        <div className="flex items-center justify-between px-4 py-3 border-t">
                                            <p className="text-sm text-muted-foreground">
                                                Página {transacoesPage} de {totalTransacoesPages}
                                            </p>
                                            <div className="flex gap-2">
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setTransacoesPage(p => Math.max(1, p - 1))}
                                                    disabled={transacoesPage <= 1}
                                                >
                                                    <ChevronLeft className="h-4 w-4" />
                                                    Anterior
                                                </Button>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={() => setTransacoesPage(p => Math.min(totalTransacoesPages, p + 1))}
                                                    disabled={transacoesPage >= totalTransacoesPages}
                                                >
                                                    Próxima
                                                    <ChevronRight className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* Deputados Tab */}
                <TabsContent value="deputados" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <Card>
                        <CardHeader className="border-b bg-muted/10">
                            <div className="flex items-center justify-between">
                                <div>
                                    <CardTitle>Deputados Atendidos</CardTitle>
                                    <CardDescription>Parlamentares que contrataram este fornecedor</CardDescription>
                                </div>
                                <Badge variant="outline">{deputadosTotal} deputados</Badge>
                            </div>
                        </CardHeader>
                        <CardContent className="p-6">
                            {deputadosLoading ? (
                                <div className="flex items-center justify-center py-12">
                                    <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                                </div>
                            ) : deputados.length > 0 ? (
                                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                                    {deputados.map((d) => (
                                        <Link
                                            key={d.id}
                                            href={`/monitor/features/perfil/${d.id}`}
                                            className="flex items-center gap-4 p-4 border rounded-lg hover:bg-muted/50 transition-colors group"
                                        >
                                            <div className="h-12 w-12 rounded-full overflow-hidden bg-muted shrink-0">
                                                <img
                                                    src={d.urlFoto}
                                                    alt={d.nome}
                                                    className="w-full h-full object-cover"
                                                    onError={(e) => {
                                                        (e.target as HTMLImageElement).src = '/placeholder-avatar.png';
                                                    }}
                                                />
                                            </div>
                                            <div className="flex-1 min-w-0">
                                                <p className="font-semibold truncate group-hover:text-primary transition-colors">
                                                    {d.nome}
                                                </p>
                                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                                    <Badge variant="secondary" className="text-xs">{d.siglaPartido}</Badge>
                                                    <span className="flex items-center gap-0.5">
                                                        <MapPin className="h-3 w-3" />
                                                        {d.siglaUf}
                                                    </span>
                                                </div>
                                            </div>
                                            <div className="text-right shrink-0">
                                                <p className="font-bold text-primary">{formatCurrencyBRL(d.total)}</p>
                                                <p className="text-xs text-muted-foreground">{d.transacoes} transações</p>
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            ) : (
                                <div className="flex flex-col items-center justify-center py-12 text-center">
                                    <Users className="h-12 w-12 text-muted-foreground mb-4" />
                                    <p className="text-muted-foreground">Nenhum deputado encontrado para este fornecedor.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
