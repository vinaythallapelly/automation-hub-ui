import { hubJson } from '../../../api/client';

export type HacEmailType = {
    id: string;
    label: string;
    needs: string;
    fields: string[];
};

export type HacEmailPayload = {
    env: string;
    hacUrl?: string;
    hacUsername?: string;
    hacPassword?: string;
    dryRun: boolean;
    commit: boolean;
    forceEnableEmail: boolean;
    restoreNonProdAfterSend: boolean;
    headless: boolean;
    waitSeconds: number;
    baseStoreUid: string;
    emails: string[];
    langs: string[];
    orderCode: string;
    cartCode: string;
    shopTogetherId: string;
    productCode: string;
    consignmentCode: string;
    returnCode: string;
};

export type HacEmailResult = {
    ok: boolean;
    env: string;
    hacUrl: string;
    dryRun: boolean;
    commit: boolean;
    emails: string[];
    script?: string;
    output?: string;
    error?: string;
};

export const getHacEmailTypes = () => hubJson<HacEmailType[]>('/api/hac/emails/types');

export const previewHacEmails = (payload: HacEmailPayload) =>
    hubJson<HacEmailResult>('/api/hac/emails/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const runHacEmails = (payload: HacEmailPayload) =>
    hubJson<HacEmailResult>('/api/hac/emails/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });
