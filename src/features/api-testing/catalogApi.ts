import { hubJson } from '../../api/client';
import type { ApiCollection, ApiRequest } from '../../lib/base44';

export interface CatalogEnvironment {
    id: string;
    name: string;
    variables: Record<string, string>;
}

export interface CatalogFile {
    version: number;
    source?: string;
    environments: CatalogEnvironment[];
    collections: ApiCollection[];
}

export function fetchCatalog(): Promise<CatalogFile> {
    return hubJson<CatalogFile>('/api/catalog');
}

export function saveCollection(collection: ApiCollection): Promise<ApiCollection> {
    if (collection.id) {
        return hubJson<ApiCollection>(`/api/catalog/collections/${collection.id}`, {
            method: 'PUT',
            body: JSON.stringify(collection)
        });
    }
    return hubJson<ApiCollection>('/api/catalog/collections', {
        method: 'POST',
        body: JSON.stringify(collection)
    });
}

export function saveRequest(collectionId: string, request: ApiRequest): Promise<ApiRequest> {
    if (request.id) {
        return hubJson<ApiRequest>(`/api/catalog/collections/${collectionId}/requests/${request.id}`, {
            method: 'PUT',
            body: JSON.stringify(request)
        });
    }
    return hubJson<ApiRequest>(`/api/catalog/collections/${collectionId}/requests`, {
        method: 'POST',
        body: JSON.stringify(request)
    });
}

export function createCollection(input: { name: string; description?: string; base_url?: string; kind?: string }): Promise<ApiCollection> {
    return hubJson<ApiCollection>('/api/catalog/collections', {
        method: 'POST',
        body: JSON.stringify({
            name: input.name,
            description: input.description || '',
            base_url: input.base_url || '',
            kind: input.kind || 'proxy',
            requests: []
        })
    });
}

export function createRequest(collectionId: string, request: ApiRequest): Promise<ApiRequest> {
    return hubJson<ApiRequest>(`/api/catalog/collections/${collectionId}/requests`, {
        method: 'POST',
        body: JSON.stringify(request)
    });
}

export function saveEnvironment(environment: CatalogEnvironment): Promise<CatalogEnvironment> {
    if (environment.id) {
        return hubJson<CatalogEnvironment>(`/api/catalog/environments/${environment.id}`, {
            method: 'PUT',
            body: JSON.stringify(environment)
        });
    }
    return hubJson<CatalogEnvironment>('/api/catalog/environments', {
        method: 'POST',
        body: JSON.stringify(environment)
    });
}

export function importCatalog(part: {
    environments?: CatalogEnvironment[];
    collections?: ApiCollection[];
}): Promise<CatalogFile> {
    return hubJson<CatalogFile>('/api/catalog/import', {
        method: 'POST',
        body: JSON.stringify(part)
    });
}
