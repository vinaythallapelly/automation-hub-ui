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
    custom?: boolean;
};

export type HubEnvironmentCard = Environment & {
    hac_url?: string;
    backoffice_url?: string;
    commerce_url?: string;
    custom?: boolean;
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
        backoffice_url: item.backofficeUrl,
        commerce_url: item.commerceUrl,
        wechatEnabled: item.wechatEnabled === true,
        custom: item.custom === true
    }));
}

export type HubSettings = {
    playwrightHeadless: boolean;
    playwrightSlowMo: number;
    playwrightEvidencePauseMs: number;
    storefrontBaseUrl: string;
    hacUrl: string;
};

export async function saveEnvironment(id: string, payload: {
    name?: string;
    description?: string;
    baseUrl?: string;
    hacUrl?: string;
    backofficeUrl?: string;
    commerceUrl?: string;
}): Promise<HubEnvironmentCard> {
    const item = await hubJson<HubEnvironment>(`/api/system/environments/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
    });
    return {
        id: item.id,
        name: item.name,
        slug: item.slug,
        base_url: item.baseUrl,
        sap_commerce_url: item.backofficeUrl || item.hacUrl || '',
        status: (item.status as Environment['status']) || 'online',
        description: item.description || '',
        is_active: item.active !== false,
        hac_url: item.hacUrl,
        backoffice_url: item.backofficeUrl,
        commerce_url: item.commerceUrl,
        wechatEnabled: item.wechatEnabled === true,
        custom: item.custom === true
    };
}

export async function createEnvironment(payload: {
    id: string;
    name?: string;
    description?: string;
    baseUrl?: string;
    hacUrl?: string;
    backofficeUrl?: string;
    commerceUrl?: string;
}): Promise<HubEnvironmentCard> {
    const item = await hubJson<HubEnvironment>('/api/system/environments', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
    return {
        id: item.id,
        name: item.name,
        slug: item.slug,
        base_url: item.baseUrl,
        sap_commerce_url: item.backofficeUrl || item.hacUrl || '',
        status: (item.status as Environment['status']) || 'online',
        description: item.description || '',
        is_active: item.active !== false,
        hac_url: item.hacUrl,
        backoffice_url: item.backofficeUrl,
        commerce_url: item.commerceUrl,
        wechatEnabled: item.wechatEnabled === true,
        custom: item.custom === true
    };
}

export function getSystemSettings(): Promise<HubSettings> {
    return hubJson<HubSettings>('/api/system/settings');
}
