import { HacFilePayload } from '../files/hacFileApi';
import { hubJson } from '../../../api/client';

export type PromoNotifyType = {
    id: string;
    label: string;
    needs: string;
    populate?: string;
    fields?: string[];
};

export type PromoNotifyPayload = {
    env: string;
    hacUrl?: string;
    dryRun: boolean;
    commit: boolean;
    forceEnableEmail: boolean;
    restoreNonProdAfterSend: boolean;
    generatePdfs: boolean;
    presign: boolean;
    headless: boolean;
    waitSeconds: number;
    orderScan: number;
    baseStoreUid: string;
    testerEmail: string;
    orderCode: string;
    emails: string[];
    documents: string[];
    langs: string[];
};

export type PromoNotifyResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    dryRun: boolean;
    commit: boolean;
    testerEmail?: string;
    orderCode?: string;
    emails?: string[];
    documents?: string[];
    script?: string;
    output?: string;
    error?: string;
    files?: HacFilePayload[];
};

export const promoNotifyPath = (orderId?: string) => {
    const code = (orderId || '').trim();
    return code ? `/sap/promo-notify?order=${encodeURIComponent(code)}` : '/sap/promo-notify';
};

export const getPromoNotifyEmails = () =>
    hubJson<PromoNotifyType[]>('/api/hac/promo-notify/emails');

export const getPromoNotifyDocuments = () =>
    hubJson<PromoNotifyType[]>('/api/hac/promo-notify/documents');

export const previewPromoNotify = (payload: PromoNotifyPayload) =>
    hubJson<PromoNotifyResult>('/api/hac/promo-notify/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const runPromoNotify = (payload: PromoNotifyPayload) =>
    hubJson<PromoNotifyResult>('/api/hac/promo-notify/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export function promoPdfUrl(file: HacFilePayload): string {
    const content = file.content || '';
    const match = content.match(/^url=(https?:\/\/\S+)/m);
    if (match) {
        return match[1];
    }
    const s3 = (file.s3 || '').trim();
    if (s3.startsWith('http://') || s3.startsWith('https://')) {
        return s3;
    }
    return '';
}
