import React, { useEffect, useState } from 'react';
import { Users2, UserPlus, Shield, Mail } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { User as UserType } from '../../lib/base44';
import { getUsers, inviteUser, updateUserRole } from '../../api/userApi';

function randomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#';
  return Array.from({ length: 12 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

export const UsersRoles: React.FC = () => {
  const [users, setUsers] = useState<UserType[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'admin' | 'user'>('user');
  const [error, setError] = useState<string | null>(null);

  const loadUsers = async () => {
    setIsLoading(true);
    setError(null);
    try {
      setUsers(await getUsers());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load users.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast.error('Email required', 'Enter an email to create a hub user.');
      return;
    }
    const password = randomPassword();
    try {
      await inviteUser(email, role, password);
      toast.success('User created', `${email} can sign in with temporary password: ${password}`);
      setIsDialogOpen(false);
      setEmail('');
      setRole('user');
      loadUsers();
    } catch (err) {
      toast.error('Create failed', err instanceof Error ? err.message : 'Could not create user.');
    }
  };

  const handleRoleChange = async (user: UserType, nextRole: 'admin' | 'user') => {
    try {
      await updateUserRole(user.id, nextRole);
      toast.success('Role updated', `${user.email} is now ${nextRole}.`);
      loadUsers();
    } catch (err) {
      toast.error('Update failed', err instanceof Error ? err.message : 'Could not change role.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Users2 className="w-5 h-5 text-primary" />
            <span>Users & Roles</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Hub accounts from automation-be. These users can trigger runs and view artifacts.
          </p>
        </div>
        <button
          onClick={() => setIsDialogOpen(true)}
          className="px-3.5 py-2 bg-primary hover:bg-primary/95 text-primary-foreground text-xs font-semibold rounded-lg shadow-sm flex items-center gap-1.5"
        >
          <UserPlus className="w-4 h-4" />
          Add User
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs">{error}</div>
      )}

      <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4 text-left">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
          <Shield className="w-4 h-4 text-primary" />
          Hub members ({users.length})
        </span>

        {isLoading ? (
          <div className="space-y-3">
            {[1, 2].map(n => <div key={n} className="h-14 border rounded-xl bg-muted/20 animate-pulse" />)}
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {users.map(u => (
              <div key={u.id} className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-primary/10 border text-primary flex items-center justify-center font-bold text-xs uppercase">
                    {(u.name || u.email).charAt(0)}
                  </div>
                  <div className="min-w-0">
                    <span className="font-bold text-xs text-foreground block">{u.name}</span>
                    <span className="text-[10px] text-muted-foreground block truncate">{u.email}</span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <select
                    value={u.role}
                    onChange={e => handleRoleChange(u, e.target.value as 'admin' | 'user')}
                    className="px-2 py-1 rounded-lg text-[9px] font-bold uppercase border bg-background"
                  >
                    <option value="user">User</option>
                    <option value="admin">Admin</option>
                  </select>
                  <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/10 text-emerald-500 border border-emerald-500/20">
                    active
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {isDialogOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col text-left">
            <div className="flex justify-between items-center px-5 py-4 border-b">
              <h3 className="text-xs font-bold text-foreground flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-primary" />
                Create hub user
              </h3>
              <button
                onClick={() => setIsDialogOpen(false)}
                className="text-muted-foreground hover:text-foreground text-xs font-bold px-2 py-1 rounded bg-muted"
              >
                Cancel
              </button>
            </div>
            <form onSubmit={handleInvite} className="p-5 space-y-4 text-xs">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground block">Email</label>
                <div className="relative">
                  <Mail className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <input
                    type="email"
                    required
                    placeholder="qa@local.test"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    className="w-full p-2 pl-8 border rounded-lg bg-background text-foreground focus:outline-none"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">Role</label>
                <select
                  value={role}
                  onChange={e => setRole(e.target.value as 'admin' | 'user')}
                  className="w-full p-2 border rounded-lg bg-background text-foreground focus:outline-none"
                >
                  <option value="user">User</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              <p className="text-[10px] text-muted-foreground">A temporary password is generated and shown once after create.</p>
              <button
                type="submit"
                className="w-full py-2.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                Create user
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
