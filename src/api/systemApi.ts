import { hubJson } from './client';
import { Environment } from '../lib/base44';

type HubEnvironment = {
    id: string;
    name: string;
    slug: string;
    baseUrl: string;
    hacUrl?: string;
    backofficeUrl?: string;
    commerceUrl?: string;
    status?: string;
    description?: string;
    active?: boolean;
    wechatEnabled?: boolean;
};

export type HubEnvironmentCard = Environment & {
    hac_url?: string;
    commerce_url?: string;
};

export async function getEnvironments(): Promise<HubEnvironmentCard[]> {
    const items = await hubJson<HubEnvironment[]>('/api/system/environments');
    return (items || []).map(item => ({
        id: item.id,
        name: item.name,
        slug: item.slug,
        base_url: item.baseUrl,
        sap_commerce_url: item.backofficeUrl || item.hacUrl || '',
        status: (item.status as Environment['status']) || 'online',
        description: item.description || '',
        is_active: item.active !== false,
        hac_url: item.hacUrl,
        commerce_url: item.commerceUrl,
        wechatEnabled: item.wechatEnabled === true
    }));
}

export type HubSettings = {
    playwrightHeadless: boolean;
    playwrightSlowMo: number;
    playwrightEvidencePauseMs: number;
    storefrontBaseUrl: string;
    hacUrl: string;
};

export function getSystemSettings(): Promise<HubSettings> {
    return hubJson<HubSettings>('/api/system/settings');
}
