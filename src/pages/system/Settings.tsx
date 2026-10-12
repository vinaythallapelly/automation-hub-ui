import React, { useEffect, useState } from 'react';
import { Settings2, Bell, Shield, Server, HardDrive } from 'lucide-react';
import { toast } from '../../components/ui/Toast';
import { getSystemSettings, HubSettings } from '../../api/systemApi';

const SlackIcon = (props: React.SVGProps<SVGSVGElement>) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <rect width="3" height="8" x="13" y="2" rx="1.5"/>
    <path d="M19 8.5a1.5 1.5 0 0 1-1.5 1.5H16V7a1.5 1.5 0 1 1 3 1.5z"/>
    <rect width="3" height="8" x="8" y="14" rx="1.5"/>
    <path d="M5 15.5A1.5 1.5 0 0 1 6.5 14H8v3a1.5 1.5 0 1 1-3-1.5z"/>
    <rect width="8" height="3" x="2" y="8" rx="1.5"/>
    <path d="M8.5 5A1.5 1.5 0 0 1 10 6.5V8H7A1.5 1.5 0 1 1 8.5 5z"/>
    <rect width="8" height="3" x="14" y="13" rx="1.5"/>
    <path d="M15.5 19a1.5 1.5 0 0 1-1.5-1.5V16h3a1.5 1.5 0 1 1-1.5 3z"/>
  </svg>
);

export const Settings: React.FC = () => {
  const [slackEnabled, setSlackEnabled] = useState(false);
  const [slackUrl, setSlackUrl] = useState('');
  const [notifyOnFailure, setNotifyOnFailure] = useState(true);
  const [retentionDays, setRetentionDays] = useState(30);
  const [hub, setHub] = useState<HubSettings | null>(null);
  const [hubLoading, setHubLoading] = useState(true);

  useEffect(() => {
    setSlackEnabled(localStorage.getItem('hub_setting_slack_enabled') === 'true');
    setSlackUrl(localStorage.getItem('hub_setting_slack_url') || '');
    setNotifyOnFailure(localStorage.getItem('hub_setting_notify_failure') !== 'false');
    setRetentionDays(Number(localStorage.getItem('hub_setting_retention_days') || 30));
    getSystemSettings()
      .then(setHub)
      .catch(() => setHub(null))
      .finally(() => setHubLoading(false));
  }, []);

  const handleSaveSettings = () => {
    localStorage.setItem('hub_setting_slack_enabled', String(slackEnabled));
    localStorage.setItem('hub_setting_slack_url', slackUrl);
    localStorage.setItem('hub_setting_notify_failure', String(notifyOnFailure));
    localStorage.setItem('hub_setting_retention_days', String(retentionDays));
    toast.success('Settings saved', 'Notification preferences are stored in this browser.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
          <Settings2 className="w-5 h-5 text-primary" />
          <span>Settings</span>
        </h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Live Playwright values come from automation-be. Slack and retention stay in this browser.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start text-left">
        <div className="lg:col-span-2 space-y-6">
          <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
              <Server className="w-4 h-4 text-primary" />
              Playwright (from automation-be)
            </span>
            {hubLoading ? (
              <p className="text-xs text-muted-foreground">Loading Playwright settings…</p>
            ) : hub ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <Info label="Headless" value={hub.playwrightHeadless ? 'Yes' : 'No (headed Chromium)'} />
                <Info label="Slow motion" value={`${hub.playwrightSlowMo} ms`} />
                <Info label="Evidence pause" value={`${hub.playwrightEvidencePauseMs} ms`} />
                <Info label="Storefront" value={hub.storefrontBaseUrl} />
                <Info label="HAC" value={hub.hacUrl} />
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Could not load backend settings. Is automation-be running on port 8083?</p>
            )}
          </div>

          <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
              <Bell className="w-4 h-4 text-primary" />
              Notifications
            </span>
            <div className="flex items-center justify-between p-3 border rounded-lg bg-background/50 text-xs">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded bg-sky-500/10 text-sky-500 border border-sky-500/20">
                  <SlackIcon className="w-4 h-4" />
                </div>
                <div>
                  <span className="font-bold text-foreground block">Slack webhook</span>
                  <span className="text-[9px] text-muted-foreground">Optional. Stored locally, not sent to SAP.</span>
                </div>
              </div>
              <input
                type="checkbox"
                checked={slackEnabled}
                onChange={e => setSlackEnabled(e.target.checked)}
                className="h-4 w-4 accent-primary cursor-pointer"
              />
            </div>
            {slackEnabled && (
              <div className="space-y-3 text-xs">
                <input
                  type="text"
                  placeholder="https://hooks.slack.com/services/..."
                  value={slackUrl}
                  onChange={e => setSlackUrl(e.target.value)}
                  className="w-full p-2 border rounded-lg bg-background font-mono"
                />
                <label className="flex items-center justify-between p-2 border rounded-lg">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground">Only on failed tests</span>
                  <input
                    type="checkbox"
                    checked={notifyOnFailure}
                    onChange={e => setNotifyOnFailure(e.target.checked)}
                    className="h-4 w-4 accent-primary"
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <div className="border rounded-xl bg-card p-5 shadow-sm space-y-4">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block border-b pb-2 flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-primary" />
              Artifact retention
            </span>
            <select
              value={retentionDays}
              onChange={e => setRetentionDays(Number(e.target.value))}
              className="w-full p-2 text-xs border rounded-lg bg-background"
            >
              <option value={15}>Keep 15 days</option>
              <option value={30}>Keep 30 days</option>
              <option value={60}>Keep 60 days</option>
              <option value={90}>Keep 90 days</option>
            </select>
            <p className="text-[10px] text-muted-foreground">
              Files live under automation-be/artifacts. Deleting a run in Runs History removes its database row; disk cleanup is still manual.
            </p>
          </div>
          <button
            onClick={handleSaveSettings}
            className="w-full py-3 bg-primary text-primary-foreground text-xs font-bold rounded-xl flex items-center justify-center gap-1.5"
          >
            <Shield className="w-4 h-4" />
            Save settings
          </button>
        </div>
      </div>
    </div>
  );
};

const Info: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="p-3 border rounded-lg bg-background/50">
    <span className="text-[9px] font-bold uppercase text-muted-foreground block">{label}</span>
    <span className="text-foreground font-mono text-[11px] break-all">{value}</span>
  </div>
);
