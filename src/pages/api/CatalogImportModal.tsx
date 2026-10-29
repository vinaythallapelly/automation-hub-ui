import React, { useRef, useState } from 'react';
import { Upload } from 'lucide-react';

interface CatalogImportModalProps {
  open: boolean;
  collectionName?: string;
  onClose: () => void;
  onImport: (raw: string) => Promise<void>;
}

export const CatalogImportModal: React.FC<CatalogImportModalProps> = ({
  open,
  collectionName,
  onClose,
  onImport
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [raw, setRaw] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!open) {
    return null;
  }

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!raw.trim()) {
      setError('Paste cURL or choose a Postman JSON file');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onImport(raw);
      setRaw('');
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl border bg-card shadow-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
        <div>
          <h3 className="text-sm font-bold text-foreground">Import</h3>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            cURL becomes a request in {collectionName || 'a new Imported collection'}. Postman collection or environment JSON is merged into catalog.json (existing Hub/OCC requests are kept).
          </p>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <textarea
            value={raw}
            onChange={e => setRaw(e.target.value)}
            placeholder={'curl --request GET --url "{{occWs}}/cag/..."\n\nor paste Postman collection / environment JSON'}
            className="w-full h-48 p-2 text-[11px] font-mono border rounded-lg bg-background resize-y"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent"
            >
              <Upload className="w-3.5 h-3.5" />
              Choose file
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,.txt,.curl,application/json,text/plain"
              className="hidden"
              onChange={async e => {
                const file = e.target.files?.[0];
                if (!file) {
                  return;
                }
                setRaw(await file.text());
                e.target.value = '';
              }}
            />
            <div className="flex gap-2">
              <button type="button" onClick={onClose} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
              <button type="submit" disabled={busy} className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold disabled:opacity-50">
                {busy ? 'Importing…' : 'Import to catalog'}
              </button>
            </div>
          </div>
          {error && <p className="text-[11px] text-rose-500">{error}</p>}
        </form>
      </div>
    </div>
  );
};
