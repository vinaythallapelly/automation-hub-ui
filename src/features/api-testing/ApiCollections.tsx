import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FilePlus,
  FolderGit2,
  FolderPlus,
  PlaySquare,
  Save,
  Send,
  ShieldCheck,
  Terminal,
  Upload
} from 'lucide-react';
import { ApiCollection, ApiRequest } from '../../lib/base44';
import { toast } from '../../components/ui/Toast';
import { Skeleton } from '../../components/ui/Skeleton';
import {
  createCollection,
  createRequest,
  fetchCatalog,
  importCatalog,
  saveCollection,
  saveEnvironment,
  saveRequest,
  type CatalogEnvironment
} from './catalogApi';
import {
  captureTokenFromResponse,
  collectionVars,
  downloadJson,
  groupByFolder,
  previewCollectionRequest,
  sendCollectionRequest,
  toPostmanCollection
} from './apiCollectionsClient';
import {
  curlToRequest,
  looksLikeCurl,
  parseCurl,
  parseImport,
  toCurlCommand,
  type ImportedCollection
} from './apiCollectionsImport';
import { CatalogEnvSwitcher } from './CatalogEnvSwitcher';
import { CatalogImportModal } from './CatalogImportModal';

function methodBadge(method: string) {
  switch (method) {
    case 'GET': return 'bg-sky-500/10 text-sky-500 border-sky-500/25';
    case 'POST': return 'bg-emerald-500/10 text-emerald-500 border-emerald-500/25';
    case 'PUT': return 'bg-amber-500/10 text-amber-500 border-amber-500/25';
    case 'PATCH': return 'bg-violet-500/10 text-violet-500 border-violet-500/25';
    case 'DELETE': return 'bg-rose-500/10 text-rose-500 border-rose-500/25';
    default: return 'bg-slate-500/10 text-slate-500 border-slate-500/25';
  }
}

function parseHeaders(raw: string): Record<string, string> {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {};
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export const ApiCollections: React.FC = () => {
  const queryClient = useQueryClient();
  const [selectedCol, setSelectedCol] = useState<ApiCollection | null>(null);
  const [selectedReq, setSelectedReq] = useState<ApiRequest | null>(null);
  const [reqPath, setWorkspacePath] = useState('');
  const [reqBody, setReqBody] = useState('');
  const [reqHeaders, setReqHeaders] = useState('{}');
  const [baseUrl, setBaseUrl] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [responseBody, setResponseBody] = useState('');
  const [responseUrl, setResponseUrl] = useState('');
  const [createColOpen, setCreateColOpen] = useState(false);
  const [createReqOpen, setCreateReqOpen] = useState(false);
  const [colName, setColName] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [newReqName, setNewReqName] = useState('');
  const [newReqMethod, setNewReqMethod] = useState<ApiRequest['method']>('GET');
  const [newReqPath, setNewReqPath] = useState('');
  const [newReqExpectedStatus, setNewReqExpectedStatus] = useState(200);
  const [openFolders, setOpenFolders] = useState<Record<string, boolean>>({});
  const [requestOpen, setRequestOpen] = useState(() => localStorage.getItem('hub.api.requestOpen') !== 'false');
  const [envId, setEnvId] = useState(localStorage.getItem('hub.apiCatalog.env') || 'uat');
  const [search, setSearch] = useState('');
  const [importOpen, setImportOpen] = useState(false);
  const [requestTab, setRequestTab] = useState<'builder' | 'curl'>('builder');
  const [curlOverride, setCurlOverride] = useState<string | null>(null);
  const [tokenTick, setTokenTick] = useState(0);
  const [secretDraft, setSecretDraft] = useState({
    trexApiKey: localStorage.getItem('hub.trexApiKey') || '',
    atlasApiKey: localStorage.getItem('hub.atlasApiKey') || localStorage.getItem('hub.atlasToken') || '',
    mwApiKey: localStorage.getItem('hub.mwApiKey') || '',
    ciamClientSecret: localStorage.getItem('hub.ciamClientSecret') || ''
  });

  const { data: catalog, isLoading } = useQuery({
    queryKey: ['apiCatalog'],
    queryFn: fetchCatalog
  });
  const collections = catalog?.collections ?? [];
  const environments: CatalogEnvironment[] = catalog?.environments ?? [];
  const envVars = useMemo(() => {
    const active = environments.find(item => item.id === envId);
    const variables = active?.variables || {};
    return ['local', 'uat', 'sit'].includes(envId) ? { ...variables, env: envId } : variables;
  }, [environments, envId]);
  const vars = useMemo(() => collectionVars(envVars), [envVars, selectedReq, isSending, tokenTick]);
  const generatedCurl = useMemo(() => {
    if (!selectedCol || !selectedReq) {
      return '';
    }
    const path = looksLikeCurl(reqPath) ? (selectedReq.url || selectedReq.path) : reqPath;
    const preview = previewCollectionRequest({
      collection: { ...selectedCol, base_url: baseUrl },
      request: selectedReq,
      path,
      body: reqBody,
      headers: parseHeaders(reqHeaders),
      vars
    });
    const url = preview.url.startsWith('/') ? `${window.location.origin}${preview.url}` : preview.url;
    return toCurlCommand({ ...preview, url });
  }, [selectedCol, selectedReq, baseUrl, reqPath, reqBody, reqHeaders, vars]);
  const curlText = curlOverride ?? generatedCurl;

  useEffect(() => {
    setCurlOverride(null);
    setRequestTab('builder');
  }, [selectedReq?.id, selectedCol?.id]);

  useEffect(() => {
    if (collections.length > 0 && !selectedCol) {
      const first = collections[0];
      setSelectedCol(first);
      if (first.requests.length > 0) {
        handleSelectRequest(first, first.requests[0]);
      } else {
        setBaseUrl(first.base_url || '');
      }
    }
  }, [collections, selectedCol]);

  const handleSelectCollection = (col: ApiCollection) => {
    setSelectedCol(col);
    setBaseUrl(col.base_url || '');
    if (col.requests[0]) {
      handleSelectRequest(col, col.requests[0]);
    } else {
      setSelectedReq(null);
    }
  };

  const handleSelectRequest = (col: ApiCollection, req: ApiRequest) => {
    setSelectedCol(col);
    setSelectedReq(req);
    setBaseUrl(col.base_url || '');
    setWorkspacePath(req.url || req.path);
    setReqBody(req.body || '');
    setReqHeaders(JSON.stringify(req.headers || {}, null, 2));
    setResponseStatus(null);
    setResponseBody('');
    setResponseUrl('');
  };

  const saveBaseUrl = async () => {
    if (!selectedCol) {
      return;
    }
    const updated = await saveCollection({ ...selectedCol, base_url: baseUrl });
    setSelectedCol(updated);
    queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
    toast.success('Saved to backend catalog.json');
  };

  const saveCurrentRequest = async () => {
    if (!selectedCol || !selectedReq) {
      return;
    }
    try {
      const saved = await saveRequest(selectedCol.id, {
        ...selectedReq,
        path: reqPath,
        url: reqPath,
        body: reqBody,
        headers: parseHeaders(reqHeaders)
      });
      setSelectedReq(saved);
      queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
      toast.success('Request saved to catalog.json');
    } catch (error) {
      toast.error((error as Error).message || 'Save failed');
    }
  };

  const applyCurlToEditor = (raw: string) => {
    const parsed = curlToRequest(parseCurl(raw));
    setWorkspacePath(parsed.url);
    setReqBody(parsed.body);
    setReqHeaders(JSON.stringify(parsed.headers || {}, null, 2));
    setCurlOverride(null);
    setSelectedReq(prev => prev ? {
      ...prev,
      method: parsed.method,
      path: parsed.path,
      url: parsed.url,
      headers: parsed.headers,
      body: parsed.body
    } : prev);
    return parsed;
  };

  const executeRequestMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCol || !selectedReq) {
        return;
      }
      setIsSending(true);
      let request = selectedReq;
      let path = reqPath;
      let body = reqBody;
      let headers = parseHeaders(reqHeaders);
      const curlSource = requestTab === 'curl' && curlOverride
        ? curlOverride
        : (looksLikeCurl(reqPath) ? reqPath : '');
      if (curlSource) {
        const parsed = applyCurlToEditor(curlSource);
        request = {
          ...selectedReq,
          method: parsed.method,
          path: parsed.path,
          url: parsed.url,
          headers: parsed.headers,
          body: parsed.body
        };
        path = parsed.url;
        body = parsed.body;
        headers = parsed.headers;
      }
      return sendCollectionRequest({
        collection: { ...selectedCol, base_url: baseUrl },
        request,
        path,
        body,
        headers,
        vars
      });
    },
    onSuccess: (data) => {
      setIsSending(false);
      if (!data) {
        return;
      }
      setResponseStatus(data.status);
      setResponseBody(data.body);
      setResponseUrl(data.url);
      if (data.status >= 200 && data.status < 300) {
        const tokenCall = /token/i.test(`${selectedReq?.folder || ''} ${selectedReq?.name || ''}`);
        if (tokenCall && captureTokenFromResponse(data.body, { name: selectedReq?.name, body: reqBody })) {
          setTokenTick(n => n + 1);
          toast.success(`Request completed: ${data.status} · token stored for later calls`);
        } else {
          toast.success(`Request completed: ${data.status}`);
        }
      } else {
        toast.error(`Request returned ${data.status}`);
      }
    },
    onError: (error: Error) => {
      setIsSending(false);
      setResponseStatus(0);
      setResponseBody(error.message || 'Request failed');
      toast.error(error.message || 'Request failed');
    }
  });

  const runAllMutation = useMutation({
    mutationFn: async () => {
      if (!selectedCol || selectedCol.requests.length === 0) {
        return;
      }
      setIsSending(true);
      const lines: string[] = [`Running ${selectedCol.name} (${selectedCol.requests.length} requests)\n`];
      setResponseBody(lines.join('\n'));
      let failed = 0;
      for (const req of selectedCol.requests) {
        try {
          const result = await sendCollectionRequest({
            collection: { ...selectedCol, base_url: baseUrl },
            request: req,
            vars: collectionVars(envVars)
          });
          const ok = req.expected_status ? result.status === req.expected_status : result.status >= 200 && result.status < 300;
          const tokenCall = /token/i.test(`${req.folder || ''} ${req.name}`);
          if (result.status >= 200 && result.status < 300 && tokenCall) {
            if (captureTokenFromResponse(result.body, { name: req.name, body: req.body })) {
              setTokenTick(n => n + 1);
            }
          }
          if (!ok) {
            failed += 1;
          }
          const expected = !ok && req.expected_status ? ` (expected ${req.expected_status})` : '';
          lines.push(`${ok ? 'OK' : 'FAIL'} ${result.status}${expected} ${req.method} ${req.name}`);
        } catch (error) {
          failed += 1;
          lines.push(`FAIL ${req.method} ${req.name}  ${(error as Error).message}`);
        }
        setResponseBody(lines.join('\n'));
      }
      lines.push(`\nDone. ${selectedCol.requests.length - failed} passed, ${failed} failed.`);
      return { status: failed === 0 ? 200 : 500, body: lines.join('\n') };
    },
    onSuccess: (data) => {
      setIsSending(false);
      if (data) {
        setResponseStatus(data.status);
        setResponseBody(data.body);
        if (data.status === 200) {
          toast.success('Collection run passed');
        } else {
          toast.error('Collection run finished with failures');
        }
      }
    },
    onError: (error: Error) => {
      setIsSending(false);
      toast.error(error.message || 'Collection run failed');
    }
  });

  const createColMutation = useMutation({
    mutationFn: async (newCol: Omit<ApiCollection, 'id'>) => createCollection(newCol),
    onSuccess: (data) => {
      toast.success(`Collection "${data.name}" created in catalog.json`);
      queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
      setCreateColOpen(false);
      setColName('');
      setColDesc('');
      handleSelectCollection(data);
    },
    onError: (error: Error) => toast.error(error.message || 'Failed to create collection')
  });

  const addRequestMutation = useMutation({
    mutationFn: async (newReq: ApiRequest) => {
      if (!selectedCol) {
        throw new Error('No collection');
      }
      return createRequest(selectedCol.id, newReq);
    },
    onSuccess: (data) => {
      toast.success(`Request "${newReqName}" added to catalog.json`);
      queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
      setCreateReqOpen(false);
      setNewReqName('');
      setNewReqPath('');
      setNewReqExpectedStatus(200);
      if (selectedCol) {
        handleSelectRequest({ ...selectedCol, requests: [...selectedCol.requests, data] }, data);
      }
    },
    onError: (error: Error) => toast.error(error.message || 'Failed to add request')
  });

  const handleCreateCol = (e: React.FormEvent) => {
    e.preventDefault();
    if (!colName.trim()) {
      toast.warning('Collection name is required');
      return;
    }
    createColMutation.mutate({
      name: colName,
      description: colDesc,
      base_url: '',
      environment_id: 'hub',
      kind: 'hub',
      requests: []
    });
  };

  const handleAddRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReqName.trim() || !newReqPath.trim()) {
      toast.warning('Request name and path are required');
      return;
    }
    addRequestMutation.mutate({
      name: newReqName,
      method: newReqMethod,
      path: newReqPath,
      url: newReqPath,
      expected_status: newReqExpectedStatus,
      headers: { 'Content-Type': 'application/json' },
      folder: 'Requests'
    });
  };

  const handleExport = () => {
    const payload = toPostmanCollection(collections, {
      ...vars,
      hubBaseUrl: window.location.origin
    });
    downloadJson('BCRS-Automation-Hub.shared.postman_collection.json', payload);
    toast.success('Postman v2.1 collection downloaded');
  };

  const toApiCollection = (col: ImportedCollection): ApiCollection => ({
    id: col.id || '',
    name: col.name,
    description: col.description,
    base_url: col.base_url,
    environment_id: col.environment_id,
    kind: col.kind,
    requests: col.requests
  });

  const handleImport = async (raw: string) => {
    const parsed = parseImport(raw);
    if (parsed.kind === 'curl') {
      let col = selectedCol;
      if (!col) {
        col = await createCollection({ name: 'Imported', description: 'Requests pasted from cURL', kind: 'proxy' });
      }
      const saved = await createRequest(col.id, {
        name: parsed.request.name,
        method: parsed.request.method,
        path: parsed.request.path,
        url: parsed.request.url,
        headers: parsed.request.headers,
        body: parsed.request.body,
        folder: parsed.request.folder,
        expected_status: parsed.request.expected_status,
        description: parsed.request.description
      });
      await queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
      handleSelectRequest({ ...col, requests: [...(col.requests || []), saved] }, saved);
      toast.success(`cURL saved to ${col.name} in catalog.json`);
      return;
    }
    if (parsed.kind === 'environment') {
      const saved = await saveEnvironment(parsed.environment);
      await queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
      setEnvId(saved.id);
      localStorage.setItem('hub.apiCatalog.env', saved.id);
      toast.success(`Environment "${saved.name}" saved to catalog.json`);
      return;
    }
    const incomingCollections = parsed.collections.map(toApiCollection);
    const incomingEnvironments = parsed.kind === 'catalog' ? parsed.environments : [];
    const updated = await importCatalog({
      collections: incomingCollections,
      environments: incomingEnvironments
    });
    await queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
    const importedName = incomingCollections[0]?.name;
    const first = updated.collections.find(col => col.name === importedName) || updated.collections[0];
    if (first?.requests[0]) {
      handleSelectRequest(first, first.requests[0]);
    } else if (first) {
      handleSelectCollection(first);
    }
    const count = incomingCollections.reduce((n, col) => n + col.requests.length, 0);
    toast.success(`Imported ${incomingCollections.length} collection(s), ${count} request(s) into catalog.json`);
  };

  const saveSecrets = () => {
    localStorage.setItem('hub.trexApiKey', secretDraft.trexApiKey);
    localStorage.setItem('hub.atlasApiKey', secretDraft.atlasApiKey);
    localStorage.setItem('hub.atlasToken', secretDraft.atlasApiKey);
    localStorage.setItem('hub.mwApiKey', secretDraft.mwApiKey);
    localStorage.setItem('hub.ciamClientSecret', secretDraft.ciamClientSecret);
    toast.success('Keys saved in this browser only (not catalog.json)');
  };

  const sessionChips = [
    ['env', vars.env],
    ['userId', vars.userId],
    ['cartId', vars.cartId],
    ['orderCode', vars.orderCode],
    ['consignment', vars.consignmentCode]
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <FolderGit2 className="w-5 h-5 text-primary" />
            <span>API Collections</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Live catalog from automation-be/src/main/resources/api-collections/catalog.json. Save writes that file.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start flex-wrap">
          <CatalogEnvSwitcher
            environments={environments}
            envId={envId}
            onSelect={id => {
              setEnvId(id);
              localStorage.setItem('hub.apiCatalog.env', id);
            }}
            onSave={async environment => {
              const saved = await saveEnvironment(environment);
              await queryClient.invalidateQueries({ queryKey: ['apiCatalog'] });
              toast.success(`Environment "${saved.name}" saved to catalog.json`);
              return saved;
            }}
          />
          <button
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border rounded-lg hover:bg-accent text-xs font-semibold text-foreground"
          >
            <Upload className="w-4 h-4" />
            Import
          </button>
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 px-3 py-1.5 border rounded-lg hover:bg-accent text-xs font-semibold text-foreground"
          >
            <Download className="w-4 h-4" />
            Export Postman
          </button>
          <button
            onClick={() => setCreateColOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 border rounded-lg hover:bg-accent text-xs font-semibold text-foreground"
          >
            <FolderPlus className="w-4 h-4" />
            New Collection
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 items-start">
        <div className="lg:col-span-1 border rounded-xl bg-card p-4 space-y-4 shadow-sm min-h-[580px] max-h-[78vh] overflow-y-auto flex flex-col">
          <div className="flex justify-between items-center border-b pb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Collections</span>
            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-muted text-muted-foreground uppercase">
              {collections.reduce((n, col) => n + col.requests.length, 0)} APIs
            </span>
          </div>
          <input
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Filter requests..."
            className="w-full p-2 text-xs border rounded-lg bg-background"
          />
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          ) : (
            <div className="space-y-2.5">
              {collections.map(col => {
                const isColActive = selectedCol?.id === col.id;
                const folders = groupByFolder(
                  search.trim()
                    ? col.requests.filter(req =>
                        `${req.name} ${req.path} ${req.folder}`.toLowerCase().includes(search.trim().toLowerCase())
                      )
                    : col.requests
                );
                return (
                  <div key={col.id} className="space-y-1">
                    <div
                      onClick={() => handleSelectCollection(col)}
                      className={`flex items-center gap-2 p-2 rounded-lg text-xs cursor-pointer hover:bg-accent/40 select-none font-bold ${
                        isColActive ? 'text-primary bg-primary/5' : 'text-foreground/90'
                      }`}
                    >
                      {isColActive ? <ChevronDown className="w-4 h-4 text-primary" /> : <ChevronRight className="w-4 h-4" />}
                      <FolderGit2 className="w-4 h-4 text-primary/75" />
                      <span className="truncate">{col.name}</span>
                    </div>
                    {isColActive && (
                      <div className="pl-3 border-l ml-4 space-y-1">
                        {folders.map(([folder, requests]) => {
                          const folderKey = `${col.id}:${folder}`;
                          const open = openFolders[folderKey] !== false;
                          return (
                            <div key={folderKey}>
                              <button
                                type="button"
                                onClick={() => setOpenFolders(prev => ({ ...prev, [folderKey]: !open }))}
                                className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground py-1"
                              >
                                {open ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                {folder}
                              </button>
                              {open && requests.map((req, rIdx) => (
                                <div
                                  key={`${req.name}-${rIdx}`}
                                  onClick={() => handleSelectRequest(col, req)}
                                  className={`flex items-center gap-1.5 p-1.5 rounded-md text-[11px] cursor-pointer hover:bg-accent/50 ${
                                    selectedReq?.name === req.name && selectedReq.path === req.path
                                      ? 'text-primary bg-primary/5 font-semibold'
                                      : 'text-muted-foreground'
                                  }`}
                                >
                                  <span className={`text-[9px] font-bold px-1.5 rounded border uppercase flex-shrink-0 ${methodBadge(req.method)}`}>
                                    {req.method}
                                  </span>
                                  <span className="truncate">{req.name}</span>
                                </div>
                              ))}
                            </div>
                          );
                        })}
                        <button
                          onClick={() => setCreateReqOpen(true)}
                          className="w-full text-left p-2 text-[10px] text-primary font-semibold hover:bg-accent/40 rounded flex items-center gap-1 mt-1"
                        >
                          <FilePlus className="w-3.5 h-3.5" />
                          Add Request
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {selectedCol && selectedCol.requests.length > 0 && (
            <button
              onClick={() => runAllMutation.mutate()}
              disabled={isSending}
              className="mt-auto w-full py-2 bg-primary hover:bg-primary/95 text-primary-foreground text-xs font-semibold rounded-lg shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <PlaySquare className="w-3.5 h-3.5" />
              Run collection
            </button>
          )}
        </div>

        <div className="lg:col-span-3 space-y-4">
          {selectedReq && selectedCol ? (
            <div className="space-y-4">
              <div className="border rounded-xl bg-card p-5 space-y-4 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b pb-3">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border uppercase ${methodBadge(selectedReq.method)}`}>
                        {selectedReq.method}
                      </span>
                      {selectedReq.name}
                    </h3>
                    {selectedReq.description && (
                      <p className="text-[11px] text-muted-foreground mt-1">{selectedReq.description}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 self-start">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !requestOpen;
                      setRequestOpen(next);
                      localStorage.setItem('hub.api.requestOpen', String(next));
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-semibold hover:bg-accent"
                  >
                    {requestOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                    {requestOpen ? 'Collapse request' : 'Expand request'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(curlText);
                      toast.success('cURL copied');
                    }}
                    className="flex items-center gap-1.5 px-3 py-2 border rounded-lg text-xs font-semibold hover:bg-accent"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy cURL
                  </button>
                  <button
                    disabled={isSending}
                    onClick={() => executeRequestMutation.mutate()}
                    className="flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary/95 text-primary-foreground text-xs font-semibold rounded-lg shadow-sm disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isSending ? 'Sending...' : 'Send'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveCurrentRequest()}
                    className="flex items-center gap-1.5 px-4 py-2 border rounded-lg text-xs font-semibold hover:bg-accent"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save to catalog
                  </button>
                  </div>
                </div>

                {requestOpen && (
                <div className="space-y-4">
                <div className="flex flex-wrap gap-1.5">
                  {sessionChips.map(([label, value]) => (
                    <span key={label} className="text-[10px] font-mono px-2 py-1 rounded-md bg-muted text-muted-foreground">
                      {label}={value || '—'}
                    </span>
                  ))}
                </div>

                <div className="flex items-center gap-1 border-b">
                  <button
                    type="button"
                    onClick={() => setRequestTab('builder')}
                    className={`px-3 py-1.5 text-[11px] font-semibold border-b-2 -mb-px ${
                      requestTab === 'builder' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'
                    }`}
                  >
                    Request
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestTab('curl')}
                    className={`px-3 py-1.5 text-[11px] font-semibold border-b-2 -mb-px flex items-center gap-1 ${
                      requestTab === 'curl' ? 'border-primary text-primary' : 'border-transparent text-muted-foreground'
                    }`}
                  >
                    <Terminal className="w-3 h-3" />
                    cURL
                  </button>
                </div>

                {requestTab === 'curl' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] text-muted-foreground">
                        Copy to a terminal, or paste a curl command here and Send. Variables are already substituted for the active environment.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(curlText);
                          toast.success('cURL copied');
                        }}
                        className="flex items-center gap-1 px-2 py-1 border rounded-md text-[10px] font-semibold hover:bg-accent"
                      >
                        <Copy className="w-3 h-3" />
                        Copy
                      </button>
                    </div>
                    <textarea
                      value={curlText}
                      onChange={e => setCurlOverride(e.target.value)}
                      className="w-full p-3 font-mono text-[11px] bg-slate-950 text-slate-100 border rounded-lg h-56 resize-y"
                    />
                  </div>
                ) : (
                <>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Base URL</span>
                  <div className="flex gap-2">
                    <input
                      value={baseUrl}
                      onChange={e => setBaseUrl(e.target.value)}
                      placeholder="empty = this hub · https://… for Atlas / TREX"
                      className="flex-1 p-2 text-xs font-mono border rounded-lg bg-background"
                    />
                    <button
                      type="button"
                      onClick={saveBaseUrl}
                      className="px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent"
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Path</span>
                  <input
                    value={reqPath}
                    onChange={e => setWorkspacePath(e.target.value)}
                    placeholder="{{occWs}}/cag/... or paste curl and Send"
                    className="w-full p-2 text-xs font-mono border rounded-lg bg-background"
                  />
                </div>

                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Headers (JSON)</span>
                  <textarea
                    value={reqHeaders}
                    onChange={e => setReqHeaders(e.target.value)}
                    className="w-full p-2 font-mono text-[11px] bg-muted/40 border rounded-lg h-20 resize-none"
                  />
                </div>

                {selectedReq.method !== 'GET' && (
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Body</span>
                    <textarea
                      value={reqBody}
                      onChange={e => setReqBody(e.target.value)}
                      className="w-full p-3 font-mono text-xs bg-slate-950 text-slate-100 border rounded-lg h-36 resize-y"
                    />
                  </div>
                )}

                {selectedCol.kind === 'proxy' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">TREX x-api-key</span>
                      <input
                        type="password"
                        value={secretDraft.trexApiKey}
                        onChange={e => setSecretDraft(prev => ({ ...prev, trexApiKey: e.target.value }))}
                        className="w-full p-2 text-xs border rounded-lg bg-background"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Atlas x-api-key</span>
                      <input
                        type="password"
                        value={secretDraft.atlasApiKey}
                        onChange={e => setSecretDraft(prev => ({ ...prev, atlasApiKey: e.target.value }))}
                        className="w-full p-2 text-xs border rounded-lg bg-background"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">MW API key</span>
                      <input
                        type="password"
                        value={secretDraft.mwApiKey}
                        onChange={e => setSecretDraft(prev => ({ ...prev, mwApiKey: e.target.value }))}
                        className="w-full p-2 text-xs border rounded-lg bg-background"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">CIAM secret</span>
                      <input
                        type="password"
                        value={secretDraft.ciamClientSecret}
                        onChange={e => setSecretDraft(prev => ({ ...prev, ciamClientSecret: e.target.value }))}
                        className="w-full p-2 text-xs border rounded-lg bg-background"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={saveSecrets}
                      className="sm:col-span-2 justify-self-start px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent"
                    >
                      Save keys in this browser
                    </button>
                  </div>
                )}
                </>
                )}
                </div>
                )}
              </div>

              <div className={`border rounded-xl bg-slate-950 p-4 font-mono text-slate-200 flex flex-col shadow-inner ${
                requestOpen ? 'min-h-[420px] h-[min(70vh,720px)]' : 'min-h-[70vh] h-[calc(100vh-220px)]'
              }`}>
                <div className="flex items-center justify-between border-b border-slate-800 pb-2 mb-2 gap-2">
                  <span className="font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1 min-w-0 text-[10px]">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    Response
                    {responseUrl && <span className="normal-case font-normal text-slate-500 truncate">· {responseUrl}</span>}
                  </span>
                  <div className="flex items-center gap-2 flex-shrink-0">
                  {responseBody && (
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(responseBody);
                        toast.success('Response copied');
                      }}
                      className="px-2 py-0.5 rounded border border-slate-700 text-[10px] text-slate-300 hover:bg-slate-800 flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      Copy
                    </button>
                  )}
                  {responseStatus !== null && (
                    <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                      responseStatus >= 200 && responseStatus < 300
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25'
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/25'
                    }`}>
                      STATUS: {responseStatus}
                    </span>
                  )}
                  </div>
                </div>
                <div className="flex-grow overflow-auto whitespace-pre-wrap break-words leading-relaxed text-[12px]">
                  {isSending && !responseBody ? (
                    <div className="space-y-2 py-4">
                      <div className="h-3 bg-slate-800 rounded w-2/3 animate-pulse" />
                      <div className="h-3 bg-slate-800 rounded w-1/2 animate-pulse" />
                    </div>
                  ) : responseBody ? (
                    responseBody
                  ) : (
                    <div className="text-slate-500 italic py-6 text-center text-xs">
                      Send to inspect the live response. Collapse the request above to give this pane more room.
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="border border-dashed rounded-xl p-12 text-center flex flex-col items-center justify-center bg-card/25 min-h-[400px]">
              <FolderGit2 className="w-10 h-10 text-muted-foreground/45 stroke-[1.5]" />
              <h4 className="text-sm font-semibold mt-3 text-foreground/80">No request selected</h4>
              <p className="text-xs text-muted-foreground mt-1 max-w-[320px]">
                Open a collection and pick an endpoint. Third-party hosts (Atlas, TREX) need a real base URL before Send.
              </p>
            </div>
          )}
        </div>
      </div>

      <CatalogImportModal
        open={importOpen}
        collectionName={selectedCol?.name}
        onClose={() => setImportOpen(false)}
        onImport={handleImport}
      />

      {createColOpen && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setCreateColOpen(false)}>
          <div className="w-full max-w-sm rounded-xl border bg-card shadow-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div>
              <h3 className="text-sm font-bold text-foreground">New API Collection</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">Empty base URL sends through this hub. Use https:// for Atlas / TREX.</p>
            </div>
            <form onSubmit={handleCreateCol} className="space-y-3">
              <input
                placeholder="Collection name"
                value={colName}
                onChange={e => setColName(e.target.value)}
                className="w-full p-2 text-xs border rounded-lg bg-background"
              />
              <textarea
                placeholder="Description"
                value={colDesc}
                onChange={e => setColDesc(e.target.value)}
                rows={2}
                className="w-full p-2 text-xs border rounded-lg bg-background resize-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateColOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold">Create</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {createReqOpen && (
        <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center p-4" onClick={() => setCreateReqOpen(false)}>
          <div className="w-full max-w-sm rounded-xl border bg-card shadow-2xl p-5 space-y-4" onClick={e => e.stopPropagation()}>
            <div>
              <h3 className="text-sm font-bold text-foreground">Add request</h3>
              <p className="text-[10px] text-muted-foreground mt-0.5">{selectedCol?.name}</p>
            </div>
            <form onSubmit={handleAddRequest} className="space-y-3">
              <input
                placeholder="Request name"
                value={newReqName}
                onChange={e => setNewReqName(e.target.value)}
                className="w-full p-2 text-xs border rounded-lg bg-background"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={newReqMethod}
                  onChange={e => setNewReqMethod(e.target.value as ApiRequest['method'])}
                  className="p-2 text-xs border rounded-lg bg-background"
                >
                  <option value="GET">GET</option>
                  <option value="POST">POST</option>
                  <option value="PUT">PUT</option>
                  <option value="PATCH">PATCH</option>
                  <option value="DELETE">DELETE</option>
                </select>
                <input
                  type="number"
                  value={newReqExpectedStatus}
                  onChange={e => setNewReqExpectedStatus(Number(e.target.value))}
                  className="col-span-2 p-2 text-xs border rounded-lg bg-background"
                />
              </div>
              <input
                placeholder="/api/..."
                value={newReqPath}
                onChange={e => setNewReqPath(e.target.value)}
                className="w-full p-2 text-xs border rounded-lg bg-background font-mono"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setCreateReqOpen(false)} className="px-3 py-1.5 rounded-lg border text-xs font-semibold">Cancel</button>
                <button type="submit" className="px-3 py-1.5 rounded-lg bg-primary text-primary-foreground text-xs font-semibold">Add</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
