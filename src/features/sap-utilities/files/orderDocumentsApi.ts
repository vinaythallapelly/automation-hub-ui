import { HacFilePayload, HacFileResult } from './hacFileApi';
import { hubJson } from '../../../api/client';

export type OrderDocumentType = {
    id: string;
    label: string;
    needs: string;
    fields?: string[];
};

export type OrderDocumentPayload = {
    env: string;
    hacUrl?: string;
    orderCode: string;
    documents: string[];
    presign?: boolean;
    headless?: boolean;
};

export const orderDocumentsPath = (orderId?: string, auto = false) => {
    const params = new URLSearchParams();
    const code = (orderId || '').trim();
    if (code) {
        params.set('order', code);
    }
    if (auto) {
        params.set('auto', '1');
    }
    const query = params.toString();
    return query ? `/sap/documents?${query}` : '/sap/documents';
};

export const getOrderDocumentTypes = () =>
    hubJson<OrderDocumentType[]>('/api/hac/documents/types');

export const previewOrderDocuments = (payload: OrderDocumentPayload) =>
    hubJson<HacFileResult>('/api/hac/documents/preview', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export const findOrderDocuments = (payload: OrderDocumentPayload) =>
    hubJson<HacFileResult>('/api/hac/documents/run', {
        method: 'POST',
        body: JSON.stringify(payload)
    });

export function documentOpenUrl(file: HacFilePayload): string {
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
