import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Mail,
  Send,
  Trash2,
  Unlink,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  deleteNotification,
  disconnectGmail,
  fetchGmailStatus,
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  saveGmailSettings,
  sendGmailEmail,
} from '../services/api';
import type { AppNotification, EmailLogEntry, GmailConnection } from '../types';

type Tab = 'notifications' | 'gmail' | 'compose';

export const NotificationsCenter: React.FC = () => {
  const { currentUser, token, mode } = useAuth();
  const navigate = useNavigate();
  const [tab, setTab] = useState<Tab>('notifications');
  const [filterUnread, setFilterUnread] = useState(false);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [gmailConn, setGmailConn] = useState<GmailConnection | null>(null);
  const [smtpConfigured, setSmtpConfigured] = useState(false);
  const [emailLogs, setEmailLogs] = useState<EmailLogEntry[]>([]);

  const [gmailForm, setGmailForm] = useState({
    gmailAddress: '',
    notifyOnEnquiry: true,
    notifyOnCosted: true,
    notifyOnQuote: true,
    notifyOnTeam: true,
  });

  const [compose, setCompose] = useState({ toEmail: '', subject: '', body: '' });
  const [lastComposeUrl, setLastComposeUrl] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = async () => {
    if (!currentUser) return;
    const [ntfRes, gmailRes] = await Promise.all([
      fetchNotifications(mode, token, currentUser).catch(() => ({
        notifications: [],
        unreadCount: 0,
      })),
      fetchGmailStatus(mode, token, currentUser).catch(() => ({
        connection: null,
        smtpConfigured: false,
        logs: [],
      })),
    ]);
    setNotifications(ntfRes.notifications);
    setUnreadCount(ntfRes.unreadCount);
    setGmailConn(gmailRes.connection);
    setSmtpConfigured(gmailRes.smtpConfigured);
    setEmailLogs(gmailRes.logs);
    setGmailForm({
      gmailAddress: gmailRes.connection?.gmailAddress ?? currentUser.email,
      notifyOnEnquiry: gmailRes.connection?.notifyOnEnquiry ?? true,
      notifyOnCosted: gmailRes.connection?.notifyOnCosted ?? true,
      notifyOnQuote: gmailRes.connection?.notifyOnQuote ?? true,
      notifyOnTeam: gmailRes.connection?.notifyOnTeam ?? true,
    });
  };

  useEffect(() => {
    void loadAll();
  }, [currentUser?.id, token, mode]);

  if (!currentUser) return null;

  const visibleNotifications = filterUnread
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  const handleSaveGmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setSaving(true);
    try {
      await saveGmailSettings(gmailForm, mode, token, currentUser);
      setNotice(`Gmail integration saved for ${gmailForm.gmailAddress}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save Gmail settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleDisconnect = async () => {
    setNotice(null);
    setError(null);
    try {
      await disconnectGmail(mode, token, currentUser);
      setNotice('Gmail account disconnected.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to disconnect.');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    setLastComposeUrl(null);
    setSaving(true);
    try {
      const res = await sendGmailEmail(compose, mode, token, currentUser);
      if (res.status === 'SENT') {
        setNotice(`Email sent directly via Gmail SMTP to ${compose.toEmail}.`);
        setCompose({ toEmail: '', subject: '', body: '' });
      } else if (res.status === 'FAILED') {
        setLastComposeUrl(res.composeUrl);
        setError(
          `Gmail SMTP failed (${res.error ?? 'delivery error'}). You can open the draft directly in Gmail below.`
        );
      } else {
        setLastComposeUrl(res.composeUrl);
        setNotice(
          `Logged in Email History. Click "Open in Gmail" below to dispatch directly from your Gmail account.`
        );
        setCompose({ toEmail: '', subject: '', body: '' });
      }
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send email.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-card">
          <button
            type="button"
            onClick={() => setTab('notifications')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === 'notifications'
                ? 'bg-nexora-navy text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Bell className="h-3.5 w-3.5" />
            Notifications ({unreadCount})
          </button>
          <button
            type="button"
            onClick={() => setTab('gmail')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === 'gmail' ? 'bg-nexora-blue text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Mail className="h-3.5 w-3.5" />
            Gmail Integration
          </button>
          <button
            type="button"
            onClick={() => setTab('compose')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === 'compose' ? 'bg-nexora-violet text-white' : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            <Send className="h-3.5 w-3.5" />
            Send &amp; History
          </button>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
            gmailConn?.isConnected
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
              : 'border-slate-200 bg-slate-50 text-slate-600'
          }`}
        >
          <Mail className="h-3.5 w-3.5" />
          {gmailConn?.isConnected ? `Linked: ${gmailConn.gmailAddress}` : 'Gmail Not Linked'}
        </span>
      </div>

      {notice && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            {notice}
          </span>
          {lastComposeUrl && (
            <a
              href={lastComposeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
            >
              Open in Gmail
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {/* TAB 1: NOTIFICATIONS */}
      {tab === 'notifications' && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterUnread(false)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  !filterUnread
                    ? 'border-nexora-navy bg-nexora-navy text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                All ({notifications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterUnread(true)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  filterUnread
                    ? 'border-nexora-blue bg-nexora-blue text-white'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Unread ({unreadCount})
              </button>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={async () => {
                  await markAllNotificationsRead(mode, token, currentUser);
                  await loadAll();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark all read
              </button>
            )}
          </div>

          <div className="divide-y divide-slate-100">
            {visibleNotifications.map((n) => (
              <div
                key={n.id}
                className={`flex items-start justify-between gap-4 px-5 py-4 ${
                  n.isRead ? 'bg-white' : 'bg-blue-50/35'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {!n.isRead && <span className="h-2 w-2 rounded-full bg-nexora-blue" />}
                    <p className="text-sm font-bold text-nexora-navy">{n.title}</p>
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-600">
                      {n.type}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600">{n.message}</p>
                  <p className="text-[11px] font-mono text-slate-400">
                    {new Date(n.createdAt).toLocaleString('en-IN')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {n.link && (
                    <button
                      type="button"
                      onClick={async () => {
                        if (!n.isRead) await markNotificationRead(n.id, mode, token, currentUser);
                        navigate(n.link!);
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-nexora-blue hover:bg-blue-50"
                    >
                      Open →
                    </button>
                  )}
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={async () => {
                        await markNotificationRead(n.id, mode, token, currentUser);
                        await loadAll();
                      }}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      Read
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteNotification(n.id, mode, token, currentUser);
                      await loadAll();
                    }}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    title="Dismiss notification"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {visibleNotifications.length === 0 && (
              <div className="px-5 py-12 text-center text-sm text-slate-500">
                You&apos;re all caught up — no notifications to display.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: GMAIL INTEGRATION */}
      {tab === 'gmail' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h3 className="text-base font-bold text-nexora-navy">
                Personal Gmail &amp; Alert Preferences
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Available to every role ({currentUser.role}). Configure where alerts go and send emails
                using Gmail.
              </p>
            </div>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                smtpConfigured
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {smtpConfigured ? 'Backend SMTP Active' : 'Gmail Compose Ready'}
            </span>
          </div>

          <form onSubmit={handleSaveGmail} className="space-y-4 max-w-xl">
            <div>
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-600">
                Gmail / Google Workspace Address
              </label>
              <input
                type="email"
                required
                value={gmailForm.gmailAddress}
                onChange={(e) => setGmailForm({ ...gmailForm, gmailAddress: e.target.value })}
                placeholder="you@gmail.com"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="space-y-2.5 pt-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Email Notification Triggers
              </p>
              {[
                { key: 'notifyOnEnquiry', label: 'New enquiries & RFQ assignments' },
                { key: 'notifyOnCosted', label: 'Step 7 costing finalized & ready to quote' },
                { key: 'notifyOnQuote', label: 'Step 8 quotation issued' },
                { key: 'notifyOnTeam', label: 'Team & workspace security updates' },
              ].map((item) => (
                <label
                  key={item.key}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-3.5 py-2.5 text-sm cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(gmailForm[item.key as keyof typeof gmailForm])}
                    onChange={(e) =>
                      setGmailForm({ ...gmailForm, [item.key]: e.target.checked })
                    }
                    className="h-4 w-4 rounded border-slate-300 text-nexora-blue focus:ring-nexora-blue"
                  />
                  <span className="text-slate-800">{item.label}</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-xl bg-nexora-blue px-5 py-2.5 text-sm font-bold text-white hover:bg-nexora-blueHover disabled:opacity-60"
              >
                <Mail className="h-4 w-4" />
                {gmailConn?.isConnected ? 'Update Gmail Settings' : 'Connect Gmail'}
              </button>
              {gmailConn?.isConnected && (
                <button
                  type="button"
                  onClick={handleDisconnect}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-4 py-2.5 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  <Unlink className="h-4 w-4" />
                  Disconnect
                </button>
              )}
            </div>

            {!smtpConfigured && (
              <p className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Direct background SMTP sends automatically when <code>GMAIL_SMTP_USER</code> and{' '}
                <code>GMAIL_SMTP_APP_PASSWORD</code> are set in <code>server/.env</code>. Without them,
                emails open pre-filled in your Gmail Compose tab so you can send in 1 click.
              </p>
            )}
          </form>
        </div>
      )}

      {/* TAB 3: COMPOSE & HISTORY */}
      {tab === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={handleSend}
            className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-card space-y-4"
          >
            <h3 className="text-base font-bold text-nexora-navy">Send Email via Gmail</h3>
            <div>
              <label className="text-xs font-semibold text-slate-600">Recipient Email</label>
              <input
                type="email"
                required
                value={compose.toEmail}
                onChange={(e) => setCompose({ ...compose, toEmail: e.target.value })}
                placeholder="buyer@customer.com"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Subject</label>
              <input
                required
                value={compose.subject}
                onChange={(e) => setCompose({ ...compose, subject: e.target.value })}
                placeholder="Quotation / Follow-up subject"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">Message</label>
              <textarea
                required
                rows={5}
                value={compose.body}
                onChange={(e) => setCompose({ ...compose, body: e.target.value })}
                placeholder="Write your message..."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-nexora-blue to-nexora-violet px-4 py-2.5 text-sm font-bold text-white hover:opacity-95 disabled:opacity-60"
            >
              <Send className="h-4 w-4" />
              {saving ? 'Preparing...' : smtpConfigured ? 'Send via Gmail SMTP' : 'Prepare & Open in Gmail'}
            </button>
          </form>

          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white shadow-card overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-sm font-bold text-nexora-navy">Workspace Email History</h3>
            </div>
            <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
              {emailLogs.map((l) => (
                <div key={l.id} className="px-5 py-3.5 space-y-1 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 truncate">{l.subject}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        l.status === 'SENT'
                          ? 'bg-emerald-50 text-emerald-700'
                          : l.status === 'FAILED'
                            ? 'bg-rose-50 text-rose-700'
                            : 'bg-blue-50 text-nexora-blue'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                  <p className="font-mono text-slate-500">To: {l.toEmail}</p>
                  <p className="text-slate-600 line-clamp-2">{l.bodyPreview}</p>
                  <p className="text-[10px] font-mono text-slate-400">
                    {new Date(l.createdAt).toLocaleString('en-IN')} • {l.provider}
                  </p>
                </div>
              ))}
              {emailLogs.length === 0 && (
                <div className="px-5 py-10 text-center text-xs text-slate-500">
                  No emails dispatched yet from this workspace.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
