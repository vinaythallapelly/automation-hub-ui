import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Pencil, Plus, Search } from 'lucide-react';
import type { CatalogEnvironment } from '../../api/catalogApi';
import { catalogSlug } from '../../api/apiCollectionsImport';

interface CatalogEnvSwitcherProps {
  environments: CatalogEnvironment[];
  envId: string;
  onSelect: (id: string) => void;
  onSave: (environment: CatalogEnvironment) => Promise<CatalogEnvironment>;
}

function rowsFromVars(variables: Record<string, string>): Array<{ key: string; value: string }> {
  const rows = Object.entries(variables || {}).map(([key, value]) => ({ key, value }));
  return rows.length > 0 ? rows : [{ key: '', value: '' }];
}

function varsFromRows(rows: Array<{ key: string; value: string }>): Record<string, string> {
  const variables: Record<string, string> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (key) {
      variables[key] = row.value;
    }
  }
  return variables;
}

export const CatalogEnvSwitcher: React.FC<CatalogEnvSwitcherProps> = ({
  environments,
  envId,
  onSelect,
  onSave
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [editor, setEditor] = useState<'create' | 'edit' | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftRows, setDraftRows] = useState<Array<{ key: string; value: string }>>([{ key: '', value: '' }]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selected = environments.find(item => item.id === envId);
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return environments;
    }
    return environments.filter(item => `${item.name} ${item.id}`.toLowerCase().includes(needle));
  }, [environments, query]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
        setEditor(null);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onPointer);
    return () => document.removeEventListener('mousedown', onPointer);
  }, [open]);

  const openCreate = () => {
    setEditor('create');
    setDraftName('');
    setDraftRows(rowsFromVars(selected?.variables || {}));
    setError('');
  };

  const openEdit = (environment: CatalogEnvironment) => {
    setEditor('edit');
    setDraftName(environment.name);
    setDraftRows(rowsFromVars(environment.variables || {}));
    setError('');
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draftName.trim()) {
      setError('Environment name is required');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const current = editor === 'edit' ? selected : undefined;
      const saved = await onSave({
        id: editor === 'edit' ? envId : catalogSlug(draftName),
        name: draftName.trim(),
        variables: varsFromRows(draftRows)
      });
      onSelect(saved.id || current?.id || catalogSlug(draftName));
      setEditor(null);
      setOpen(false);
      setQuery('');
    } catch (err) {
      setError((err as Error).message || 'Could not save environment');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen(prev => !prev);
          setEditor(null);
        }}
        className="flex items-center gap-2 px-3 py-1.5 border rounded-lg text-xs font-semibold bg-background hover:bg-accent min-w-[180px]"
      >
        <span className="truncate flex-1 text-left">{selected?.name || 'No environment'}</span>
        <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
      </button>
      {open && (
        <div className="absolute right-0 mt-1 z-40 w-[320px] rounded-xl border bg-card shadow-2xl overflow-hidden">
          {editor ? (
            <form onSubmit={submit} className="p-3 space-y-3">
              <div className="text-xs font-bold">{editor === 'create' ? 'Create new environment' : 'Edit environment'}</div>
              <input
                autoFocus
                value={draftName}
                onChange={e => setDraftName(e.target.value)}
                placeholder="Environment name"
                className="w-full p-2 text-xs border rounded-lg bg-background"
              />
              <div className="space-y-1 max-h-56 overflow-auto">
                {draftRows.map((row, index) => (
                  <div key={index} className="grid grid-cols-2 gap-1">
                    <input
                      value={row.key}
                      onChange={e => setDraftRows(prev => prev.map((item, i) => i === index ? { ...item, key: e.target.value } : item))}
                      placeholder="variable"
                      className="p-1.5 text-[11px] font-mono border rounded-md bg-background"
                    />
                    <input
                      value={row.value}
                      onChange={e => setDraftRows(prev => prev.map((item, i) => i === index ? { ...item, value: e.target.value } : item))}
                      placeholder="value"
                      className="p-1.5 text-[11px] font-mono border rounded-md bg-background"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setDraftRows(prev => [...prev, { key: '', value: '' }])}
                className="text-[11px] font-semibold text-primary"
              >
                Add variable
              </button>
              {error && <p className="text-[11px] text-rose-500">{error}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setEditor(null)} className="px-2 py-1 border rounded-md text-[11px] font-semibold">Back</button>
                <button type="submit" disabled={saving} className="px-2 py-1 rounded-md bg-primary text-primary-foreground text-[11px] font-semibold disabled:opacity-50">
                  {saving ? 'Saving…' : 'Save to catalog'}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="p-2 border-b">
                <div className="flex items-center gap-1.5 px-2 py-1.5 border rounded-lg bg-background">
                  <Search className="w-3.5 h-3.5 text-muted-foreground" />
                  <input
                    autoFocus
                    value={query}
                    onChange={e => setQuery(e.target.value)}
                    placeholder="Search"
                    className="flex-1 bg-transparent text-xs outline-none"
                  />
                </div>
              </div>
              <div className="max-h-64 overflow-auto py-1">
                {filtered.length === 0 ? (
                  <div className="px-3 py-4 text-[11px] text-muted-foreground">No environments match “{query}”.</div>
                ) : filtered.map(item => (
                  <div key={item.id} className="flex items-center group">
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        setOpen(false);
                        setQuery('');
                      }}
                      className="flex-1 flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-accent"
                    >
                      <span className="w-4 flex justify-center">
                        {item.id === envId ? <Check className="w-3.5 h-3.5 text-primary" /> : null}
                      </span>
                      <span className="truncate">{item.name}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(item.id);
                        openEdit(item);
                      }}
                      className="p-2 text-muted-foreground hover:text-foreground"
                      title="Edit variables"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={openCreate}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-primary border-t hover:bg-accent"
              >
                <Plus className="w-3.5 h-3.5" />
                Create new environment
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
