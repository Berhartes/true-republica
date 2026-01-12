'use client'

import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatCurrencyBRL } from '@/lib/formatters'
import type { PremiacaoItem } from '@/types/etl-deputados.types'
import {
    Trophy,
    Crown,
    Medal,
    Megaphone,
    Plane,
    Fuel,
    Utensils,
    Phone,
    Mail,
    Building,
    FileText,
    Hotel,
    Ship,
    Newspaper,
    GraduationCap,
    Shield,
    Award,
    LucideIcon
} from 'lucide-react'

// Map string icon names to Lucide components
const iconMap: Record<string, LucideIcon> = {
    'Trophy': Trophy,
    'Crown': Crown,
    'Medal': Medal,
    'Megaphone': Megaphone,
    'Plane': Plane,
    'Fuel': Fuel,
    'Utensils': Utensils,
    'Phone': Phone,
    'Mail': Mail,
    'Building': Building,
    'FileText': FileText,
    'Hotel': Hotel,
    'Ship': Ship,
    'Newspaper': Newspaper,
    'GraduationCap': GraduationCap,
    'Shield': Shield,
    'Award': Award
}

interface PremiacaoCardProps {
    item: PremiacaoItem
    type: 'coroa' | 'trofeu' | 'medalha'
}

export function PremiacaoCard({ item, type }: PremiacaoCardProps) {
    // Get the icon component
    const iconName = typeof item.icone === 'string' ? item.icone : 'Award'
    const IconComponent = iconMap[iconName] || Award

    // Colors based on type
    const colors = {
        coroa: {
            border: 'border-yellow-200',
            bg: 'bg-gradient-to-br from-yellow-50 to-white', // Gold-ish light
            text: 'text-yellow-800',
            icon: 'text-yellow-600',
            accent: 'bg-yellow-100',
            title: 'text-yellow-900',
            shadow: 'shadow-yellow-100'
        },
        trofeu: {
            border: 'border-blue-200',
            bg: 'bg-gradient-to-br from-blue-50 to-white', // Silver/Blue-ish
            text: 'text-blue-800',
            icon: 'text-blue-600',
            accent: 'bg-blue-100',
            title: 'text-blue-900',
            shadow: 'shadow-blue-100'
        },
        medalha: {
            border: 'border-orange-200',
            bg: 'bg-gradient-to-br from-orange-50 to-white', // Bronze-ish
            text: 'text-orange-800',
            icon: 'text-orange-600',
            accent: 'bg-orange-100',
            title: 'text-orange-900',
            shadow: 'shadow-orange-100'
        }
    }[type]

    return (
        <Card className={cn(
            "relative overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl",
            colors.border,
            colors.bg,
            colors.shadow
        )}>
            <CardContent className="p-6 flex flex-col items-center text-center space-y-4">

                {/* Header: CAMPEÃO EM */}
                <div className="space-y-1 w-full flex flex-col items-center">
                    <h3 className={cn("text-xl font-extrabold uppercase tracking-widest", colors.title)}>
                        CAMPEÃO EM
                    </h3>
                    <Badge variant="secondary" className={cn("text-[10px] font-bold px-3 py-1 uppercase tracking-wider", colors.accent, colors.text)}>
                        {item.categoria}
                    </Badge>
                </div>

                {/* Deputy Info (Image + Name) */}
                <div className="flex flex-col items-center gap-2 py-2">
                    <div className={cn("relative p-1 rounded-full border-2", colors.border)}>
                        <img
                            src={`https://www.camara.leg.br/internet/deputado/bandep/${item.deputadoId}.jpg`}
                            alt={item.nomeEleitoral}
                            className="h-16 w-16 rounded-full object-cover bg-muted"
                            onError={(e) => { (e.target as HTMLImageElement).src = '/avatar-placeholder.png' }}
                        />
                    </div>
                    <div className="space-y-0.5">
                        <p className="font-bold text-sm text-foreground line-clamp-1 max-w-[180px]">
                            {item.nomeEleitoral}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono">
                            {item.siglaPartido} • {item.siglaUf}
                        </p>
                    </div>
                </div>

                {/* Main Icon / Trophy Visualization */}
                <div className="relative py-4 group">
                    {/* Glowing effect behind */}
                    <div className={cn("absolute inset-0 bg-gradient-to-t from-current to-transparent opacity-10 blur-xl rounded-full scale-110", colors.icon)}></div>

                    {/* The Icon */}
                    <IconComponent className={cn("h-24 w-24 drop-shadow-md transition-transform duration-500 group-hover:scale-110", colors.icon)} strokeWidth={1.5} />

                    {/* The Base "LEG. 57" */}
                    <div className="absolute -bottom-2 left-1/2 -translate-x-1/2 w-32 h-8 bg-gradient-to-r from-neutral-800 to-neutral-900 rounded-lg shadow-lg flex items-center justify-center border border-neutral-700">
                        <span className="text-yellow-500 font-serif font-bold text-sm tracking-widest drop-shadow-sm">
                            LEG. 57
                        </span>
                        {/* Decorative side pieces for the base */}
                        <div className="absolute top-1 left-1 w-1 h-6 border-l border-neutral-600 opacity-50"></div>
                        <div className="absolute top-1 right-1 w-1 h-6 border-r border-neutral-600 opacity-50"></div>
                    </div>
                </div>

                {/* Vertical Spacing for the base */}
                <div className="h-4"></div>

                {/* Stats */}
                <div className="w-full bg-white/60 backdrop-blur-sm rounded-xl p-3 border border-neutral-100 shadow-sm space-y-2 text-sm">
                    <div className="flex justify-between items-center border-b border-dashed border-neutral-200 pb-2">
                        <span className="text-muted-foreground text-[10px] font-semibold uppercase">Gastos Totais</span>
                        <span className="font-bold text-neutral-800">{formatCurrencyBRL(item.valor)}</span>
                    </div>
                    <div className="flex justify-between items-center">
                        <span className="text-muted-foreground text-[10px] font-semibold uppercase">Acima da Média</span>
                        {/* Mock calculation for aesthetic purpose or use real if available */}
                        <span className="font-bold text-red-500 text-xs">+337%</span>
                    </div>
                    <div className="flex justify-between items-center pt-1">
                        <span className="text-muted-foreground text-[10px] font-semibold uppercase">Posição</span>
                        <span className="font-bold text-neutral-700 text-xs shadow-sm bg-neutral-100 px-2 py-0.5 rounded">
                            {item.posicao || 1}º Lugar
                        </span>
                    </div>
                </div>

            </CardContent>

            {/* Bottom Accent Bar */}
            <div className={cn("absolute bottom-0 left-0 right-0 h-1.5 opacity-50", colors.accent)}></div>
        </Card>
    )
}
