
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { getDeputadoById, getTransacoesDeputado } from '@/actions/data-actions';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, MapPin, Building2, Calendar, FileText, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { formatCurrencyBRL } from '@/lib/formatters';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { VisaoGeralContent } from '../../deputados/VisaoGeralContent';
import { FilterProvider } from '@/contexts/FilterContext';

interface PageProps {
    params: {
        id: string;
    };
}

export default async function PerfilDeputadoPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    const deputado = await getDeputadoById(id);

    if (!deputado) {
        notFound();
    }

    // Fetch initial expenses (e.g., first 20)
    const { transacoes, total } = await getTransacoesDeputado({
        deputadoId: id,
        pageSize: 20
    });

    return (
        <div className="container mx-auto px-4 py-8 max-w-7xl animate-in fade-in duration-500">
            <div className="mb-6">
                <Link
                    href="/monitor/features/deputados"
                    className="inline-flex items-center text-sm text-muted-foreground hover:text-primary transition-colors mb-4"
                >
                    <ArrowLeft className="h-4 w-4 mr-1" />
                    Voltar para Lista
                </Link>
            </div>

            {/* Header Profile */}
            <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-8 mb-10">
                <div className="relative">
                    <div className="h-40 w-40 rounded-full overflow-hidden border-4 border-white shadow-xl bg-gray-100">
                        <img
                            src={deputado.urlFoto}
                            alt={deputado.nomeEleitoral}
                            className="w-full h-full object-cover"
                        />
                    </div>
                    <Badge className="absolute -bottom-3 left-1/2 -translate-x-1/2 text-base px-4 py-1 shadow-md">
                        {deputado.siglaPartido}
                    </Badge>
                </div>

                <div className="flex flex-col justify-center space-y-4">
                    <div>
                        <h1 className="text-4xl font-bold tracking-tight text-gray-900">{deputado.nomeEleitoral}</h1>
                        <div className="flex items-center gap-4 mt-2 text-gray-600">
                            <span className="flex items-center gap-1">
                                <MapPin className="h-4 w-4" />
                                {deputado.siglaUf}
                            </span>
                            <span className="h-4 w-px bg-gray-300" />
                            <span className="flex items-center gap-1">
                                <Building2 className="h-4 w-4" />
                                Deputado Federal
                            </span>
                        </div>
                    </div>

                    <div className="flex gap-4">
                        <Card className="bg-primary/5 border-none shadow-none">
                            <CardContent className="p-4 flex items-center gap-3">
                                <div className="p-2 bg-primary/10 rounded-full">
                                    <TrendingUp className="h-5 w-5 text-primary" />
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground font-medium uppercase">Total Gasto</p>
                                    <p className="text-xl font-bold text-primary">{formatCurrencyBRL(deputado.totalDespesas)}</p>
                                </div>
                            </CardContent>
                        </Card>
                        <Card className="bg-muted/30 border-none shadow-none">
                            <CardContent className="p-4 flex items-center gap-3">
                                <div className="p-2 bg-muted rounded-full">
                                    <FileText className="h-5 w-5 text-muted-foreground" />
                                </div>
                                <div>
                                    <p className="text-xs text-muted-foreground font-medium uppercase">Despesas</p>
                                    <p className="text-xl font-bold text-gray-700">{deputado.numeroDespesas}</p>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </div>
            </div>

            {/* Navigation Tabs */}
            <Tabs defaultValue="visao-geral" className="space-y-6">
                <TabsList className="grid w-full grid-cols-3 max-w-md">
                    <TabsTrigger value="visao-geral">Visão Geral</TabsTrigger>
                    <TabsTrigger value="despesas">Despesas</TabsTrigger>
                    <TabsTrigger value="fornecedores">Fornecedores</TabsTrigger>
                </TabsList>

                <TabsContent value="visao-geral" className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <FilterProvider>
                        <VisaoGeralContent deputado={deputado} />
                    </FilterProvider>
                </TabsContent>

                <TabsContent value="despesas" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <Card className="border shadow-sm">
                        <CardHeader className="border-b bg-muted/10">
                            <div className="flex items-center justify-between">
                                <CardTitle>Histórico de Despesas</CardTitle>
                                <Badge variant="outline">{total} registros encontrados</Badge>
                            </div>
                        </CardHeader>
                        <CardContent className="p-0">
                            {/* Reusing existing table logic */}
                            <div className="overflow-x-auto">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-muted/50 text-muted-foreground font-medium">
                                        <tr>
                                            <th className="px-4 py-3">Data</th>
                                            <th className="px-4 py-3">Fornecedor</th>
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
                                                    <td className="px-4 py-3 max-w-[250px] truncate" title={t.nomeFornecedor}>
                                                        {t.nomeFornecedor}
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
                                                    Nenhuma despesa encontrada.
                                                </td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                <TabsContent value="fornecedores" className="animate-in fade-in slide-in-from-bottom-2 duration-500">
                    <Card>
                        <CardHeader>
                            <CardTitle>Todos os Fornecedores</CardTitle>
                        </CardHeader>
                        <CardContent>
                            {/* Simple list of top suppliers for now, can be paginated later */}
                            <div className="grid grid-cols-1 gap-4">
                                {deputado.topFornecedores?.map((f: any, i: number) => (
                                    <div key={i} className="flex items-center justify-between p-4 border rounded-lg hover:bg-muted/50">
                                        <div>
                                            <p className="font-semibold">{f.nome}</p>
                                            <p className="text-xs text-muted-foreground">CNPJ: {f.cnpj}</p>
                                        </div>
                                        <div className="text-right">
                                            <p className="font-bold">{formatCurrencyBRL(f.valor)}</p>
                                            <p className="text-xs text-muted-foreground">{f.transacoes} transações</p>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>
            </Tabs>
        </div>
    );
}
