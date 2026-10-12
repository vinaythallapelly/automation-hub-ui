import { hubJson } from './client';
import { User } from '../lib/base44';

type HubUser = {
    id: string;
    email: string;
    name: string;
    role?: string;
};

function mapUser(user: HubUser): User {
    const role = String(user.role || 'USER').toLowerCase() === 'admin' ? 'admin' : 'user';
    return {
        id: user.id,
        email: user.email,
        name: user.name || user.email,
        role,
        status: 'active',
        created_at: new Date().toISOString()
    };
}

export async function getUsers(): Promise<User[]> {
    const users = await hubJson<HubUser[]>('/api/users');
    return (users || []).map(mapUser);
}

export async function inviteUser(email: string, role: 'admin' | 'user', password: string): Promise<User> {
    const created = await hubJson<HubUser>('/api/users', {
        method: 'POST',
        body: JSON.stringify({
            name: email.split('@')[0],
            email,
            password,
            role: role.toUpperCase()
        })
    });
    return mapUser(created);
}

export async function updateUserRole(id: string, role: 'admin' | 'user'): Promise<User> {
    const updated = await hubJson<HubUser>(`/api/users/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ role: role.toUpperCase() })
    });
    return mapUser(updated);
}
