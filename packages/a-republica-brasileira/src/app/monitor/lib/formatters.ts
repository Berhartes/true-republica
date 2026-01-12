export function formatCurrencyBRL(value: number): string {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
    }).format(value)
}

export function formatCompactCurrencyBRL(value: number): string {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL',
        notation: 'compact',
        maximumFractionDigits: 1,
    }).format(value)
}

export function formatNumberBR(value: number): string {
    return new Intl.NumberFormat('pt-BR').format(value)
}

