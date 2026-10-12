import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Image,
  Video,
  FileJson,
  FileText,
  Download,
  Eye,
  Calendar,
  HardDrive,
  RefreshCw,
  Search,
  Trash2,
  Files
} from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { ArtifactCard, deleteArtifacts, getArtifacts } from '../../api/artifactApi';

type ArtifactType = ArtifactCard['type'] | 'all';

function dayStart(isoDate: string): number {
  return new Date(`${isoDate}T00:00:00`).getTime();
}

function dayEnd(isoDate: string): number {
  return new Date(`${isoDate}T23:59:59.999`).getTime();
}

export const ArtifactsList: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [artifacts, setArtifacts] = useState<ArtifactCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactCard | null>(null);
  const [previewText, setPreviewText] = useState('');
  const [search, setSearch] = useState('');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<ArtifactType>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [environment, setEnvironment] = useState('all');
  const [suite, setSuite] = useState('all');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [deleting, setDeleting] = useState(false);

  const routeType = useMemo((): ArtifactType => {
    const path = location.pathname;
    if (path.includes('screenshots')) return 'screenshot';
    if (path.includes('videos')) return 'video';
    if (path.includes('har')) return 'har';
    if (path.includes('logs')) return 'log';
    return 'all';
  }, [location.pathname]);

  useEffect(() => {
    setTypeFilter(routeType);
  }, [routeType]);

  const loadArtifacts = async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const items = await getArtifacts(routeType);
      setArtifacts(items);
      setSelectedIds(new Set());
    } catch (e) {
      setArtifacts([]);
      setLoadError(e instanceof Error ? e.message : 'Could not load artifacts from automation-be.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadArtifacts();
    setSelectedArtifact(null);
    setPreviewText('');
    setSearch('');
    setFromDate('');
    setToDate('');
    setEnvironment('all');
    setSuite('all');
  }, [routeType]);

  useEffect(() => {
    if (!selectedArtifact) {
      setPreviewText('');
      return;
    }
    if (selectedArtifact.type !== 'log' && selectedArtifact.type !== 'har') {
      setPreviewText('');
      return;
    }
    let cancelled = false;
    fetch(selectedArtifact.file_url)
      .then(response => response.text())
      .then(text => {
        if (cancelled) return;
        try {
          setPreviewText(JSON.stringify(JSON.parse(text), null, 2));
        } catch {
          setPreviewText(text);
        }
      })
      .catch(() => {
        if (!cancelled) setPreviewText('Could not load this file.');
      });
    return () => {
      cancelled = true;
    };
  }, [selectedArtifact]);

  const environments = useMemo(
    () => Array.from(new Set(artifacts.map(item => item.environment_name).filter(Boolean))).sort(),
    [artifacts]
  );
  const suites = useMemo(
    () => Array.from(new Set(artifacts.map(item => item.suite_name).filter(Boolean))).sort(),
    [artifacts]
  );

  const filtered = artifacts.filter(art => {
    if (typeFilter !== 'all' && art.type !== typeFilter) {
      return false;
    }
    if (environment !== 'all' && art.environment_name !== environment) {
      return false;
    }
    if (suite !== 'all' && art.suite_name !== suite) {
      return false;
    }
    const created = new Date(art.created_at).getTime();
    if (fromDate && created < dayStart(fromDate)) {
      return false;
    }
    if (toDate && created > dayEnd(toDate)) {
      return false;
    }
    const q = search.trim().toLowerCase();
    if (!q) {
      return true;
    }
    return [art.name, art.run_id, art.suite_name, art.environment_name, art.type]
      .join(' ')
      .toLowerCase()
      .includes(q);
  });

  const allFilteredSelected = filtered.length > 0 && filtered.every(item => selectedIds.has(item.id));

  const toggleOne = (id: string) => {
    setSelectedIds(current => {
      const next = new Set(current);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      setSelectedIds(current => {
        const next = new Set(current);
        filtered.forEach(item => next.delete(item.id));
        return next;
      });
      return;
    }
    setSelectedIds(current => {
      const next = new Set(current);
      filtered.forEach(item => next.add(item.id));
      return next;
    });
  };

  const handleDelete = async (ids: string[]) => {
    if (ids.length === 0) {
      return;
    }
    const confirmed = window.confirm(`Delete ${ids.length} artifact${ids.length === 1 ? '' : 's'} from disk? This cannot be undone.`);
    if (!confirmed) {
      return;
    }
    setDeleting(true);
    try {
      const result = await deleteArtifacts(ids);
      const deleted = result.deleted?.length || 0;
      const skipped = result.skipped?.length || 0;
      toast.success(`Deleted ${deleted}${skipped ? `, skipped ${skipped}` : ''}`);
      if (selectedArtifact && ids.includes(selectedArtifact.id)) {
        setSelectedArtifact(null);
      }
      await loadArtifacts();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Delete failed');
    } finally {
      setDeleting(false);
    }
  };

  const handleDownload = (art: ArtifactCard) => {
    const link = document.createElement('a');
    link.href = art.file_url;
    link.download = art.name;
    link.target = '_blank';
    link.rel = 'noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();
    toast.success('Download started', art.name);
  };

  const formatSize = (bytes: number): string => {
    if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${bytes} B`;
  };

  const getTypeTitle = () => {
    if (routeType === 'screenshot') return 'Screenshots';
    if (routeType === 'video') return 'Videos';
    if (routeType === 'har') return 'HAR Files';
    if (routeType === 'log') return 'Logs';
    return 'All artifacts';
  };

  const getTypeIcon = (type: string) => {
    if (type === 'screenshot') return <Image className="w-5 h-5 text-primary" />;
    if (type === 'video') return <Video className="w-5 h-5 text-primary" />;
    if (type === 'har') return <FileJson className="w-5 h-5 text-primary" />;
    if (type === 'all') return <Files className="w-5 h-5 text-primary" />;
    return <FileText className="w-5 h-5 text-primary" />;
  };

  const emptyCopy = () => {
    if (artifacts.length > 0) {
      return 'No artifacts match the current filters. Clear the date or type filters to see more.';
    }
    if (routeType === 'har') {
      return 'HAR capture is not enabled yet. Screenshots, videos, and JSON evidence from Playwright runs show on the other artifact pages.';
    }
    if (routeType === 'video') {
      return 'No Playwright videos yet. Run a suite with video capture enabled and files will appear under artifacts/videos.';
    }
    if (routeType === 'screenshot') {
      return 'No screenshots yet. Passed and failed Playwright steps write PNG files under artifacts/screenshots.';
    }
    if (routeType === 'log') {
      return 'No log files yet. Step evidence JSON is written under artifacts/logs after a suite run.';
    }
    return 'No artifacts yet. Playwright writes screenshots, videos, and logs under automation-be/artifacts.';
  };

  const goType = (type: ArtifactType) => {
    if (type === 'screenshot') navigate('/artifacts/screenshots');
    else if (type === 'video') navigate('/artifacts/videos');
    else if (type === 'har') navigate('/artifacts/har');
    else if (type === 'log') navigate('/artifacts/logs');
    else navigate('/artifacts/all');
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-start gap-4">
        <div>
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            {getTypeIcon(routeType)}
            <span>{getTypeTitle()}</span>
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Filter by type and created date, then delete selected files from disk.
          </p>
        </div>
        <button
          onClick={loadArtifacts}
          className="px-3 py-1.5 border rounded-lg text-xs font-semibold hover:bg-accent flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="border rounded-xl bg-card p-3 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-2">
          <select
            value={typeFilter}
            onChange={e => {
              const next = e.target.value as ArtifactType;
              setTypeFilter(next);
              goType(next);
            }}
            className="p-2 text-xs border rounded-lg bg-background"
          >
            <option value="all">All types</option>
            <option value="screenshot">Screenshots</option>
            <option value="video">Videos</option>
            <option value="har">HAR</option>
            <option value="log">Logs</option>
          </select>
          <label className="flex items-center gap-2 text-[10px] text-muted-foreground border rounded-lg px-2">
            From
            <input type="date" value={fromDate} onChange={e => setFromDate(e.target.value)} className="flex-1 bg-transparent text-xs text-foreground py-1.5 focus:outline-none" />
          </label>
          <label className="flex items-center gap-2 text-[10px] text-muted-foreground border rounded-lg px-2">
            To
            <input type="date" value={toDate} onChange={e => setToDate(e.target.value)} className="flex-1 bg-transparent text-xs text-foreground py-1.5 focus:outline-none" />
          </label>
          <select value={environment} onChange={e => setEnvironment(e.target.value)} className="p-2 text-xs border rounded-lg bg-background">
            <option value="all">All environments</option>
            {environments.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
          <select value={suite} onChange={e => setSuite(e.target.value)} className="p-2 text-xs border rounded-lg bg-background">
            <option value="all">All suites / runs</option>
            {suites.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
          <div className="flex items-center gap-2 border px-3 py-2 rounded-lg">
            <Search className="w-4 h-4 text-muted-foreground" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search name, run, suite"
              className="w-full bg-transparent text-xs text-foreground focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input type="checkbox" checked={allFilteredSelected} onChange={toggleSelectAll} />
            Select all ({filtered.length})
          </label>
          <div className="flex items-center gap-2">
            <span className="text-[11px] text-muted-foreground">{selectedIds.size} selected</span>
            <button
              disabled={deleting || selectedIds.size === 0}
              onClick={() => void handleDelete([...selectedIds])}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold disabled:opacity-40 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete selected
            </button>
          </div>
        </div>
      </div>

      {loadError && (
        <div className="p-3 rounded-lg border border-rose-500/30 bg-rose-500/10 text-rose-400 text-xs">
          {loadError}
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(n => (
            <div key={n} className="h-52 border rounded-xl bg-card animate-pulse" />
          ))}
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 text-left">
          {filtered.map(art => (
            <div key={art.id} className={`border rounded-xl bg-card overflow-hidden hover:border-primary/40 hover:shadow-sm transition-all group flex flex-col ${selectedIds.has(art.id) ? 'ring-2 ring-primary/40' : ''}`}>
              <div className="px-3 py-2 border-b flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[11px] font-semibold">
                  <input type="checkbox" checked={selectedIds.has(art.id)} onChange={() => toggleOne(art.id)} />
                  {art.type}
                </label>
                <button
                  onClick={() => void handleDelete([art.id])}
                  className="p-1 rounded hover:bg-rose-500/10 text-rose-500"
                  title="Delete"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              {art.type === 'screenshot' && (
                <button onClick={() => setSelectedArtifact(art)} className="h-36 bg-slate-950 overflow-hidden">
                  <img src={art.file_url} alt={art.name} className="w-full h-full object-cover object-top" />
                </button>
              )}
              {art.type === 'video' && (
                <button onClick={() => setSelectedArtifact(art)} className="h-36 bg-slate-950 relative">
                  <video src={art.file_url} muted className="w-full h-full object-cover" />
                  <span className="absolute inset-0 flex items-center justify-center">
                    <span className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold">
                      Play
                    </span>
                  </span>
                </button>
              )}
              <div className="p-4 flex flex-col justify-between gap-3 flex-1">
                <div>
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-semibold text-xs text-foreground line-clamp-2 group-hover:text-primary">
                      {art.name}
                    </span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-mono whitespace-nowrap">
                      {formatSize(art.size_bytes)}
                    </span>
                  </div>
                  <div className="flex gap-2 mt-2 flex-wrap">
                    <span className="text-[9px] px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 font-bold uppercase">
                      {art.environment_name}
                    </span>
                    <span className="text-[9px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground border font-bold uppercase truncate max-w-[160px]">
                      {art.suite_name}
                    </span>
                  </div>
                </div>
                <div className="border-t pt-3 flex justify-between items-center text-muted-foreground text-[10px]">
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5" />
                      {new Date(art.created_at).toLocaleString()}
                    </span>
                    <span className="flex items-center gap-1 font-mono uppercase text-[8px]">
                      <HardDrive className="w-3.5 h-3.5" />
                      {art.run_id}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setSelectedArtifact(art)}
                      className="p-1.5 border rounded hover:bg-accent text-foreground"
                      title="Preview"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => handleDownload(art)}
                      className="p-1.5 border rounded hover:bg-accent text-foreground"
                      title="Download"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="py-16 text-center text-muted-foreground space-y-2 border border-dashed rounded-xl bg-muted/10 px-8">
          {getTypeIcon(routeType)}
          <p className="text-xs max-w-lg mx-auto">{emptyCopy()}</p>
        </div>
      )}

      {selectedArtifact && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card border rounded-xl shadow-2xl w-full max-w-4xl overflow-hidden flex flex-col max-h-[90vh]">
            <div className="flex justify-between items-center px-5 py-4 border-b">
              <div className="flex items-center gap-2 text-left min-w-0">
                {getTypeIcon(selectedArtifact.type)}
                <div className="min-w-0">
                  <h3 className="text-xs font-bold text-foreground truncate">{selectedArtifact.name}</h3>
                  <span className="text-[9px] text-muted-foreground">
                    {selectedArtifact.run_id} · {selectedArtifact.suite_name} · {formatSize(selectedArtifact.size_bytes)}
                  </span>
                </div>
              </div>
              <button
                onClick={() => setSelectedArtifact(null)}
                className="text-muted-foreground hover:text-foreground text-xs font-bold px-2 py-1 rounded bg-muted hover:bg-accent"
              >
                Close
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-grow bg-muted/10">
              {selectedArtifact.type === 'screenshot' && (
                <img src={selectedArtifact.file_url} alt={selectedArtifact.name} className="w-full h-auto rounded-lg border" />
              )}
              {selectedArtifact.type === 'video' && (
                <video src={selectedArtifact.file_url} controls autoPlay className="w-full rounded-lg bg-black max-h-[70vh]" />
              )}
              {(selectedArtifact.type === 'log' || selectedArtifact.type === 'har') && (
                <pre className="border rounded-lg bg-slate-950 p-4 font-mono text-[10px] text-slate-200 overflow-auto max-h-[70vh] whitespace-pre-wrap">
                  {previewText || 'Loading…'}
                </pre>
              )}
            </div>
            <div className="px-5 py-4 border-t bg-muted/20 flex justify-end gap-2">
              <button
                onClick={() => void handleDelete([selectedArtifact.id])}
                className="px-3.5 py-1.5 border border-rose-500/40 text-rose-500 text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
              <button
                onClick={() => handleDownload(selectedArtifact)}
                className="px-3.5 py-1.5 bg-primary text-primary-foreground text-xs font-semibold rounded-lg flex items-center gap-1"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
