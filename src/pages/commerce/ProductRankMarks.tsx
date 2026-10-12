import React from 'react';
import { Crown } from 'lucide-react';
import {
    ProductRanking,
    rankingChartLabel,
    rankingCompactLabel
} from '../../api/commerceApi';

export function TopSequenceBadge({ sequence }: { sequence?: number | null }) {
    if (!sequence) {
        return null;
    }
    return (
        <div className="absolute top-2 left-2 z-20 pointer-events-none w-11">
            <div className="flex w-full flex-col items-center drop-shadow-[0_3px_6px_rgba(91,33,182,0.16)]">
                <div className="w-full bg-[#EEE6FF] px-1 pt-1.5 pb-0.5 text-center rounded-t-[6px]">
                    <div className="text-[9px] font-extrabold tracking-[0.14em] leading-none text-[#7C3AED]">TOP</div>
                    <div className="mt-0.5 text-[18px] font-black leading-none tabular-nums text-[#5B21B6]">{sequence}</div>
                </div>
                <svg className="block w-full h-2.5" viewBox="0 0 44 10" preserveAspectRatio="none" aria-hidden>
                    <polygon points="0,0 44,0 22,10" fill="#EEE6FF" />
                </svg>
            </div>
        </div>
    );
}

export function RankingPill({ ranking, compact = false }: { ranking?: ProductRanking | null; compact?: boolean }) {
    const label = compact ? rankingCompactLabel(ranking) : rankingChartLabel(ranking);
    if (!label) {
        return null;
    }
    return (
        <div className={`inline-flex items-center gap-1.5 rounded-full bg-violet-50 text-violet-800 border border-violet-200 ${
            compact ? 'px-1.5 py-0.5 text-[9px]' : 'px-2.5 py-1 text-[11px]'
        }`}>
            <Crown className={compact ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} />
            <span className="font-semibold leading-tight">{label}</span>
        </div>
    );
}
