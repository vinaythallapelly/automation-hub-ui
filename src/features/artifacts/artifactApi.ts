import { artifactUrl, hubJson } from '../../api/client';

export type HubArtifact = {
    id: string;
    runId: string;
    type: 'screenshot' | 'video' | 'har' | 'log' | string;
    name: string;
    path: string;
    sizeBytes: number;
    environmentName?: string;
    suiteName?: string;
    createdAt?: string;
};

export type ArtifactCard = {
    id: string;
    run_id: string;
    type: 'screenshot' | 'video' | 'har' | 'log';
    name: string;
    file_url: string;
    size_bytes: number;
    environment_name: string;
    suite_name: string;
    created_at: string;
};

function asType(type?: string): ArtifactCard['type'] {
    if (type === 'screenshot' || type === 'video' || type === 'har' || type === 'log') {
        return type;
    }
    return 'log';
}

export async function getArtifacts(type: ArtifactCard['type'] | 'all' = 'all'): Promise<ArtifactCard[]> {
    const items = await hubJson<HubArtifact[]>(`/api/artifacts?type=${encodeURIComponent(type)}`);
    return (items || []).map(item => ({
        id: item.id,
        run_id: item.runId,
        type: asType(item.type),
        name: item.name,
        file_url: artifactUrl(item.path) || '',
        size_bytes: item.sizeBytes || 0,
        environment_name: item.environmentName || 'UAT',
        suite_name: item.suiteName || item.runId,
        created_at: item.createdAt || new Date().toISOString()
    }));
}

export async function deleteArtifacts(ids: string[]): Promise<{ deleted: string[]; skipped: string[] }> {
    return hubJson('/api/artifacts/delete', {
        method: 'POST',
        body: JSON.stringify({ ids })
    });
}
