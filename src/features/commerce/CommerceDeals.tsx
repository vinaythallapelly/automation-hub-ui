import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from '../../components/ui/Toast';
import { useCommerceSession } from './CommerceSessionBar';
import { CommerceFrame, ShopperModeToggle } from './CommerceFrame';
import { DealTermsModal, dealBadgeClass } from './VoucherDealsModal';
import {
    DealCard,
    DealKind,
    DealTabId,
    DEAL_TAB_QUERY,
    asDeals,
    commerceDeals,
    loadShopperMode,
    parseCommerceError,
    ShopperMode
} from './commerceApi';

const TABS: { id: DealTabId; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'foryou', label: 'For You' },
    { id: 'platform', label: 'Platform' },
    { id: 'seller', label: 'Seller' },
    { id: 'brands', label: 'Brands' },
    { id: 'partners', label: 'Partners & Others' }
];

const QUERY_GROUP: Record<string, DealCard['group']> = {
    platform: 'platform',
    isc: 'platform',
    seller: 'seller',
    brands: 'brands',
    partners: 'partners'
};

function stampGroup(cards: DealCard[], tabs: string): DealCard[] {
    const group = QUERY_GROUP[tabs];
    if (!group) {
        return cards;
    }
    return cards.map(card => (card.group === 'other' ? { ...card, group } : card));
}

const GROUPS: { id: DealCard['group']; title: string }[] = [
    { id: 'platform', title: 'Platform' },
    { id: 'seller', title: 'Seller' },
    { id: 'brands', title: 'Brands' },
    { id: 'partners', title: 'Partners & Others' },
    { id: 'other', title: 'More' }
];

function DealTile({
    deal,
    onUseNow,
    onTerms
}: {
    deal: DealCard;
    onUseNow: (deal: DealCard) => void;
    onTerms: (deal: DealCard) => void;
}) {
    return (
        <article className="relative rounded-xl border bg-card p-4 min-h-[148px] flex flex-col">
            {deal.badge && (
                <span className={`absolute top-3 right-3 rounded-full px-2 py-0.5 text-[9px] font-bold ${dealBadgeClass(deal.badge)}`}>
                    {deal.badge}
                </span>
            )}
            <h3 className="text-lg font-bold pr-24">{deal.title}</h3>
            {deal.subtitle && <p className="text-xs text-muted-foreground mt-1 pr-8">{deal.subtitle}</p>}
            {deal.voucherCode && deal.voucherCode !== deal.title && (
                <p className="text-xs mt-1 pr-8">
                    <span className="text-muted-foreground">Code </span>
                    <span className="font-mono font-semibold tracking-wide">{deal.voucherCode}</span>
                </p>
            )}
            <p className="text-[11px] text-muted-foreground mt-2">
                {deal.validUntil ? <>Valid till {deal.validUntil}. </> : null}
                {deal.terms ? (
                    <button type="button" onClick={() => onTerms(deal)} className="underline decoration-dotted">
                        T&C
                    </button>
                ) : null}
                {deal.useIn ? <span className="block mt-1">Use in: {deal.useIn}</span> : null}
            </p>
            <div className="mt-auto pt-3 flex justify-end">
                <button
                    type="button"
                    onClick={() => onUseNow(deal)}
                    className="px-3 py-1.5 rounded-full border border-rose-400 text-rose-600 text-[11px] font-bold uppercase tracking-wide hover:bg-rose-50"
                >
                    Use now
                </button>
            </div>
        </article>
    );
}

export const CommerceDeals: React.FC = () => {
    const hook = useCommerceSession();
    const { session } = hook;
    const navigate = useNavigate();
    const [mode, setMode] = useState<ShopperMode>(loadShopperMode);
    const [pane, setPane] = useState<DealKind>('voucher');
    const [tab, setTab] = useState<DealTabId>('all');
    const [deals, setDeals] = useState<DealCard[]>([]);
    const [busy, setBusy] = useState(false);
    const [termsDeal, setTermsDeal] = useState<DealCard | null>(null);

    const load = async (nextTab: DealTabId) => {
        if (!session?.token) {
            return;
        }
        setBusy(true);
        try {
            const query = DEAL_TAB_QUERY[nextTab];
            let payload = await commerceDeals(session, query);
            let cards = stampGroup(asDeals(payload), query);
            if (nextTab === 'all' && cards.length === 0) {
                const extras = await Promise.all(
                    (['platform', 'seller', 'brands', 'partners'] as const).map(async tabs => {
                        try {
                            return stampGroup(asDeals(await commerceDeals(session, tabs)), tabs);
                        } catch {
                            return [] as DealCard[];
                        }
                    })
                );
                cards = extras.flat();
            }
            setDeals(cards);
        } catch (error) {
            setDeals([]);
            toast.error('Deals failed', parseCommerceError(error));
        } finally {
            setBusy(false);
        }
    };

    useEffect(() => {
        if (!session?.token) {
            return;
        }
        void load(tab);
    }, [session?.token, tab]);

    const filtered = useMemo(() => {
        const byPane = deals.filter(deal => (pane === 'offer' ? deal.kind === 'offer' : deal.kind !== 'offer'));
        if (tab === 'all' || tab === 'foryou') {
            return byPane;
        }
        if (tab === 'platform') {
            return byPane.filter(deal => deal.group === 'platform');
        }
        return byPane.filter(deal => deal.group === tab);
    }, [deals, pane, tab]);

    const sections = GROUPS
        .map(group => ({ ...group, items: filtered.filter(deal => deal.group === group.id) }))
        .filter(section => section.items.length > 0);

    const useNow = (deal: DealCard) => {
        const url = deal.shopNowUrl;
        if (!url) {
            navigate('/commerce/cart');
            return;
        }
        const query = url.startsWith('promotionCode=') ? url : url.split('?')[1];
        const promotionCode = query ? new URLSearchParams(query).get('promotionCode') : null;
        if (promotionCode) {
            navigate(`/commerce/search?${new URLSearchParams({ promotion: promotionCode, listingName: deal.title })}`);
            return;
        }
        if (url.startsWith('/') && !url.startsWith('//')) {
            navigate(url);
            return;
        }
        window.open(url, '_blank', 'noopener');
    };

    const emptyLabel = pane === 'offer' ? 'No offers available right now.' : 'No vouchers available right now.';

    return (
        <CommerceFrame
            hook={hook}
            title="Deals"
            subtitle="OCC GET /deals?tabs=&deliveryType=HOMETRAVELLER. Guest uses the catalog token; login unlocks For You."
            requireLogin={false}
        >
            <div className="space-y-4">
                <ShopperModeToggle value={mode} onChange={next => { if (next !== 'shopTogether') setMode(next); }} />

                <div className="flex items-end justify-between border-b">
                    <button
                        type="button"
                        onClick={() => setPane('voucher')}
                        className={`px-4 py-2 text-sm font-bold ${pane === 'voucher' ? 'text-foreground border-b-2 border-rose-600' : 'text-muted-foreground'}`}
                    >
                        Vouchers
                    </button>
                    <button
                        type="button"
                        onClick={() => setPane('offer')}
                        className={`px-4 py-2 text-sm font-bold ${pane === 'offer' ? 'text-foreground border-b-2 border-rose-600' : 'text-muted-foreground'}`}
                    >
                        Offers
                    </button>
                </div>

                <div className="flex flex-wrap gap-5 text-sm border-b">
                    {TABS.map(item => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setTab(item.id)}
                            className={`pb-2 ${tab === item.id ? 'text-foreground font-semibold border-b-2 border-rose-600' : 'text-muted-foreground'}`}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>

                {busy ? (
                    <p className="text-sm text-muted-foreground py-16 text-center">Loading deals…</p>
                ) : filtered.length === 0 ? (
                    <p className="text-sm text-muted-foreground py-16 text-center">{emptyLabel}</p>
                ) : (
                    <div className="space-y-8">
                        {sections.map(section => (
                            <section key={section.id} className="space-y-3">
                                <h2 className="text-base font-bold">{section.title}</h2>
                                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">
                                    {section.items.map(deal => (
                                        <DealTile
                                            key={deal.id}
                                            deal={deal}
                                            onUseNow={useNow}
                                            onTerms={setTermsDeal}
                                        />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>
                )}
            </div>
            {termsDeal?.terms && (
                <DealTermsModal
                    title={termsDeal.title}
                    terms={termsDeal.terms}
                    onClose={() => setTermsDeal(null)}
                />
            )}
        </CommerceFrame>
    );
};
