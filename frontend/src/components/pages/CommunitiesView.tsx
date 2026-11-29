import { useState, useEffect, useRef, type FormEvent, type ChangeEvent } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Hash,
  Megaphone,
  HelpCircle,
  MessagesSquare,
  Volume2,
  Compass,
  Plus,
  Search,
  Pin,
  Smile,
  Reply,
  MessageSquarePlus,
  Code2,
  Paperclip,
  Send,
  ShieldAlert,
  Award,
  Users,
  Trash2,
  Edit3,
  CheckCircle2,
  Flag,
  Sparkles,
  Lock,
  Mic,
  MicOff,
  Archive,
  LogOut,
  X,
} from 'lucide-react';
import { StudentAvatar } from '../ui/StudentAvatar';
import { ModalDialog } from '../ui/ModalDialog';
import { api } from '../../lib/api';
import { assetUrl, SPRINGS } from '../../lib/tokens';
import type {
  CommunitiesDashboardResponse,
  CommunityChannel,
  CommunityChannelType,
  CommunityDetailResponse,
  CommunityMessage,
  CommunityReportItem,
  CommunitySummary,
  UserAccount,
} from '../../types';

interface CommunitiesViewProps {
  user: UserAccount;
  onRefreshWalletBalance?: (nextBalance?: number) => void;
  onInspectMember?: (userId: string, fullName: string, avatar: string) => void;
}

const QUICK_REACTIONS = ['🚀', '🔥', '💡', '👏', '⚡'];

const ROLE_STYLES: Record<string, { label: string; badgeClass: string }> = {
  owner: {
    label: 'Founder',
    badgeClass: 'border-[#743BFF]/50 bg-[#743BFF]/20 text-[#C4B5FD]',
  },
  admin: {
    label: 'Admin',
    badgeClass: 'border-[#258BFF]/50 bg-[#258BFF]/20 text-[#93C5FD]',
  },
  moderator: {
    label: 'Mod',
    badgeClass: 'border-[#27D9D0]/50 bg-[#27D9D0]/18 text-[#27D9D0]',
  },
  member: {
    label: 'Builder',
    badgeClass: 'border-white/12 bg-white/6 text-[#A5A9BC]',
  },
};

function ChannelTypeIcon({ type, className = 'h-4 w-4' }: { type: CommunityChannelType; className?: string }) {
  if (type === 'announcement') return <Megaphone className={`${className} text-[#743BFF]`} />;
  if (type === 'qa') return <HelpCircle className={`${className} text-[#27D9D0]`} />;
  if (type === 'forum') return <MessagesSquare className={`${className} text-[#258BFF]`} />;
  if (type === 'voice') return <Volume2 className={`${className} text-emerald-400`} />;
  return <Hash className={`${className} text-[#A5A9BC]`} />;
}

export function CommunitiesView({
  user,
  onRefreshWalletBalance,
  onInspectMember,
}: CommunitiesViewProps) {
  const [dashboard, setDashboard] = useState<CommunitiesDashboardResponse | null>(null);
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [discoveryQuery, setDiscoveryQuery] = useState('');
  const [mode, setMode] = useState<'discover' | 'server'>('discover');
  const [activeServer, setActiveServer] = useState<CommunityDetailResponse | null>(null);
  const [activeChannelId, setActiveChannelId] = useState<string>('');
  const [messages, setMessages] = useState<CommunityMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageSearch, setMessageSearch] = useState('');
  const [pinnedOnly, setPinnedOnly] = useState(false);

  // Thread & Reply states
  const [replyTo, setReplyTo] = useState<CommunityMessage | null>(null);
  const [activeThreadParent, setActiveThreadParent] = useState<CommunityMessage | null>(null);
  const [threadMessages, setThreadMessages] = useState<CommunityMessage[]>([]);
  const [threadDraft, setThreadDraft] = useState('');

  // Composer states
  const [draft, setDraft] = useState('');
  const [codeMode, setCodeMode] = useState(false);
  const [codeLang, setCodeLang] = useState('typescript');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [attachmentName, setAttachmentName] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState('');
  const [sending, setSending] = useState(false);

  // Real-time typing & voice state
  const [typingUser, setTypingUser] = useState<string>('');
  const [voiceConnected, setVoiceConnected] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(true);
  const [showMembersDrawer, setShowMembersDrawer] = useState(true);

  // Modals & Moderation
  const [createServerOpen, setCreateServerOpen] = useState(false);
  const [srvName, setSrvName] = useState('');
  const [srvSlug, setSrvSlug] = useState('');
  const [srvCategory, setSrvCategory] = useState('Programming');
  const [srvDesc, setSrvDesc] = useState('');
  const [srvVisibility, setSrvVisibility] = useState<'public' | 'private' | 'verified_teens'>('public');
  const [srvRules, setSrvRules] = useState(
    '1. Be constructive and kind.\n2. Share reproducible student builds.\n3. Never share private credentials or IDs.'
  );
  const [srvApproval, setSrvApproval] = useState(false);

  const [createChannelOpen, setCreateChannelOpen] = useState(false);
  const [newChanName, setNewChanName] = useState('');
  const [newChanType, setNewChanType] = useState<CommunityChannelType>('text');
  const [newChanTopic, setNewChanTopic] = useState('');

  const [reportTarget, setReportTarget] = useState<{ messageId?: string; label: string } | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or Spam');
  const [reportDetails, setReportDetails] = useState('');

  const [modQueueOpen, setModQueueOpen] = useState(false);
  const [modReports, setModReports] = useState<CommunityReportItem[]>([]);

  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'err' } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeChannelIdRef = useRef(activeChannelId);
  activeChannelIdRef.current = activeChannelId;
  const lastTypingSentRef = useRef(0);

  const showToast = (text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 4200);
  };

  const loadDashboard = async (cat = selectedCategory, q = discoveryQuery) => {
    try {
      const res = await api.getCommunitiesDashboard({
        category: cat === 'All' ? '' : cat,
        q,
      });
      setDashboard(res);
    } catch (err: any) {
      showToast(err.message || 'Unable to load communities', 'err');
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCategory]);

  // Real-time SSE connection for instant community messages, reactions, edits, deletes & typing
  useEffect(() => {
    const es = api.openCommunitiesEventSource();
    if (!es) return;

    const onCreated = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { channelId: string; message: CommunityMessage };
        if (data.channelId === activeChannelIdRef.current) {
          if (data.message.parentMessageId) {
            setThreadMessages((prev) =>
              prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
            setMessages((prev) =>
              prev.map((m) =>
                m.id === data.message.parentMessageId
                  ? { ...m, threadRepliesCount: m.threadRepliesCount + 1 }
                  : m
              )
            );
          } else {
            setMessages((prev) =>
              prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
            );
          }
        }
      } catch {
        // ignore malformed event
      }
    };

    const onUpdated = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { channelId: string; message: CommunityMessage };
        if (data.channelId === activeChannelIdRef.current) {
          setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
          setThreadMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
        }
      } catch {
        // ignore
      }
    };

    const onDeleted = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { channelId: string; messageId: string };
        if (data.channelId === activeChannelIdRef.current) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.messageId ? { ...m, isDeleted: true, content: '[Message removed]', attachments: [] } : m
            )
          );
        }
      } catch {
        // ignore
      }
    };

    const onTyping = (ev: MessageEvent) => {
      try {
        const data = JSON.parse(ev.data) as { channelId: string; userId: string; username: string };
        if (data.channelId === activeChannelIdRef.current && data.userId !== user.id) {
          setTypingUser(`@${data.username}`);
          setTimeout(() => setTypingUser(''), 3200);
        }
      } catch {
        // ignore
      }
    };

    es.addEventListener('message.created', onCreated as EventListener);
    es.addEventListener('message.updated', onUpdated as EventListener);
    es.addEventListener('message.deleted', onDeleted as EventListener);
    es.addEventListener('channel.typing', onTyping as EventListener);

    return () => {
      es.close();
    };
  }, [user.id]);

  const openServer = async (communityIdOrSlug: string) => {
    try {
      const detail = await api.getCommunityDetail(communityIdOrSlug);
      setActiveServer(detail);
      setMode('server');
      setVoiceConnected(false);
      setActiveThreadParent(null);
      const firstText =
        detail.channels.find((c) => c.slug === 'general') ||
        detail.channels.find((c) => c.channelType !== 'voice') ||
        detail.channels[0];
      if (firstText) {
        setActiveChannelId(firstText.id);
      }
      loadDashboard();
    } catch (err: any) {
      showToast(err.message || 'Could not open community', 'err');
    }
  };

  const fetchMessages = async (chanId: string, q = messageSearch, pinned = pinnedOnly) => {
    if (!chanId) return;
    setLoadingMessages(true);
    try {
      const res = await api.getChannelMessages(chanId, {
        limit: 50,
        q: q.trim() || undefined,
        pinnedOnly: pinned || undefined,
      });
      setMessages(res.messages);
    } catch (err: any) {
      showToast(err.message || 'Could not load channel messages', 'err');
    } finally {
      setLoadingMessages(false);
    }
  };

  useEffect(() => {
    if (mode === 'server' && activeChannelId) {
      const ch = activeServer?.channels.find((c) => c.id === activeChannelId);
      if (ch && ch.channelType !== 'voice') {
        fetchMessages(activeChannelId, messageSearch, pinnedOnly);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChannelId, mode, pinnedOnly]);

  const openThreadDrawer = async (parentMsg: CommunityMessage) => {
    setActiveThreadParent(parentMsg);
    try {
      const res = await api.getChannelMessages(parentMsg.channelId, {
        parentMessageId: parentMsg.id,
        limit: 50,
      });
      setThreadMessages(res.messages);
    } catch {
      setThreadMessages([]);
    }
  };

  const handleJoinServer = async (comm: CommunitySummary) => {
    try {
      const detail = await api.joinCommunity(comm.id);
      setActiveServer(detail);
      setMode('server');
      const firstChan = detail.channels.find((c) => c.slug === 'general') || detail.channels[0];
      if (firstChan) setActiveChannelId(firstChan.id);
      loadDashboard();
      showToast(
        detail.community.membershipStatus === 'PENDING_APPROVAL'
          ? `Membership request sent to ${comm.name} moderators.`
          : `Joined ${comm.name}!`
      );
    } catch (err: any) {
      showToast(err.message || 'Unable to join community', 'err');
    }
  };

  const handleLeaveServer = async () => {
    if (!activeServer) return;
    try {
      await api.leaveCommunity(activeServer.community.id);
      showToast(`Left ${activeServer.community.name}`);
      setMode('discover');
      setActiveServer(null);
      loadDashboard();
    } catch (err: any) {
      showToast(err.message || 'Cannot leave community', 'err');
    }
  };

  const handleCreateServer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const created = await api.createCommunity({
        name: srvName,
        slug: srvSlug || undefined,
        description: srvDesc,
        category: srvCategory,
        visibility: srvVisibility,
        rulesText: srvRules,
        approvalRequired: srvApproval,
      });
      setCreateServerOpen(false);
      setSrvName('');
      setSrvSlug('');
      setSrvDesc('');
      setActiveServer(created);
      setMode('server');
      const gen = created.channels.find((c) => c.slug === 'general') || created.channels[0];
      if (gen) setActiveChannelId(gen.id);
      loadDashboard();
      showToast(`Created community "${created.community.name}"!`);
    } catch (err: any) {
      showToast(err.message || 'Could not create community', 'err');
    }
  };

  const handleCreateChannel = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeServer) return;
    try {
      const updated = await api.createCommunityChannel(activeServer.community.id, {
        name: newChanName,
        channelType: newChanType,
        topic: newChanTopic,
      });
      setActiveServer(updated);
      setCreateChannelOpen(false);
      setNewChanName('');
      setNewChanTopic('');
      const newest = updated.channels[updated.channels.length - 1];
      if (newest) setActiveChannelId(newest.id);
      showToast(`Channel #${newest?.name || 'new'} created!`);
    } catch (err: any) {
      showToast(err.message || 'Could not create channel', 'err');
    }
  };

  const handleFilePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 6 * 1024 * 1024) {
      showToast('Attachments must be 6 MB or smaller.', 'err');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setAttachmentDataUrl(String(reader.result || ''));
      setAttachmentName(file.name);
    };
    reader.readAsDataURL(file);
  };

  const handleSendMessage = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeChannelId || (!draft.trim() && !attachmentDataUrl) || sending) return;
    setSending(true);
    try {
      const res = await api.sendChannelMessage(activeChannelId, {
        content: draft.trim(),
        codeLanguage: codeMode ? codeLang : undefined,
        replyToId: replyTo?.id,
        attachmentDataUrl: attachmentDataUrl || undefined,
        attachmentName: attachmentName || undefined,
      });
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setDraft('');
      setReplyTo(null);
      setCodeMode(false);
      setAttachmentDataUrl('');
      setAttachmentName('');
    } catch (err: any) {
      showToast(err.message || 'Message blocked or failed', 'err');
    } finally {
      setSending(false);
    }
  };

  const handleSendThreadReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeThreadParent || !threadDraft.trim()) return;
    try {
      const res = await api.sendChannelMessage(activeThreadParent.channelId, {
        content: threadDraft.trim(),
        parentMessageId: activeThreadParent.id,
      });
      setThreadMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === activeThreadParent.id
            ? { ...m, threadRepliesCount: m.threadRepliesCount + 1 }
            : m
        )
      );
      setThreadDraft('');
    } catch (err: any) {
      showToast(err.message || 'Could not post reply', 'err');
    }
  };

  const handleSaveEdit = async (msgId: string) => {
    if (!editingContent.trim()) return;
    try {
      const res = await api.editChannelMessage(msgId, editingContent.trim());
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      setEditingMsgId(null);
      setEditingContent('');
    } catch (err: any) {
      showToast(err.message || 'Could not edit message', 'err');
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    try {
      await api.deleteCommunityMessage(msgId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msgId ? { ...m, isDeleted: true, content: '[Message removed]', attachments: [] } : m
        )
      );
    } catch (err: any) {
      showToast(err.message || 'Could not delete message', 'err');
    }
  };

  const handleToggleReaction = async (msgId: string, emoji: string) => {
    try {
      const res = await api.toggleCommunityReaction(msgId, emoji);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
    } catch (err: any) {
      showToast(err.message || 'Join community first to react', 'err');
    }
  };

  const handleTogglePin = async (msgId: string) => {
    try {
      const res = await api.togglePinCommunityMessage(msgId);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      showToast(res.message.isPinned ? 'Message pinned to channel' : 'Message unpinned');
    } catch (err: any) {
      showToast(err.message || 'Moderator role required to pin', 'err');
    }
  };

  const handleMarkHelpful = async (msgId: string) => {
    try {
      const res = await api.markHelpfulCommunityAnswer(msgId);
      setMessages((prev) => prev.map((m) => (m.id === msgId ? res.message : m)));
      if (res.rewardAwarded?.awardedToins) {
        showToast(`Marked Helpful! Author earned +${res.rewardAwarded.awardedToins} Ƭ Toins!`);
        onRefreshWalletBalance?.();
      } else {
        showToast('Marked as Verified Helpful Answer!');
      }
    } catch (err: any) {
      showToast(err.message || 'Could not mark helpful', 'err');
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeServer) return;
    try {
      await api.reportCommunityContent(activeServer.community.id, {
        messageId: reportTarget?.messageId,
        reasonCategory: reportReason,
        details: reportDetails,
      });
      setReportTarget(null);
      setReportDetails('');
      showToast('Safety report submitted to community & platform moderators.');
    } catch (err: any) {
      showToast(err.message || 'Could not submit report', 'err');
    }
  };

  const openModeratorQueue = async () => {
    if (!activeServer) return;
    try {
      const res = await api.getCommunityReports(activeServer.community.id);
      setModReports(res.reports);
      setModQueueOpen(true);
    } catch (err: any) {
      showToast(err.message || 'Moderator permissions required', 'err');
    }
  };

  const currentChannel: CommunityChannel | undefined = activeServer?.channels.find(
    (c) => c.id === activeChannelId
  );
  const myRole = activeServer?.community.myRole;
  const isMember = activeServer?.community.membershipStatus === 'ACTIVE';
  const canManageChannels =
    user.role === 'compliance_admin' || myRole === 'owner' || myRole === 'admin';
  const canModerate =
    canManageChannels || myRole === 'moderator';
  const isReadOnlyAnnouncement =
    currentChannel?.channelType === 'announcement' && !canModerate;

  return (
    <div className="space-y-4">
      {/* Toast Banner */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={`fixed top-4 right-4 z-50 flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-2xl backdrop-blur-md ${
              toast.tone === 'ok'
                ? 'border-[#27D9D0]/45 bg-[#111426]/95 text-[#27D9D0]'
                : 'border-rose-500/45 bg-[#191022]/95 text-rose-300'
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Discord-Inspired Shell */}
      <div className="ts-surface-elevated flex min-h-[76dvh] flex-col overflow-hidden rounded-3xl lg:flex-row">
        {/* 1. SERVER ICON RAIL */}
        <aside
          aria-label="Joined communities rail"
          className="flex shrink-0 items-center gap-2.5 overflow-x-auto border-b border-white/10 bg-[#080910]/90 p-3 lg:w-[74px] lg:flex-col lg:overflow-y-auto lg:border-r lg:border-b-0"
        >
          <button
            type="button"
            onClick={() => setMode('discover')}
            title="Discover Communities"
            className={`relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-all ${
              mode === 'discover'
                ? 'border-[#258BFF] bg-gradient-to-br from-[#258BFF] to-[#743BFF] text-white shadow-[0_0_20px_rgba(37,139,255,0.45)]'
                : 'border-white/10 bg-[#111426] text-[#A5A9BC] hover:border-[#27D9D0]/50 hover:text-white'
            }`}
          >
            <Compass className="h-5 w-5" />
          </button>

          <div className="hidden h-px w-8 bg-white/10 lg:block" />

          {(dashboard?.joinedCommunities || []).map((srv) => {
            const selected = mode === 'server' && activeServer?.community.id === srv.id;
            return (
              <button
                key={srv.id}
                type="button"
                onClick={() => openServer(srv.id)}
                title={`${srv.name} (${srv.category})`}
                className={`group relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border transition-all ${
                  selected
                    ? 'rounded-xl border-[#27D9D0] ring-2 ring-[#27D9D0]/40'
                    : 'border-white/10 bg-[#111426] hover:rounded-xl hover:border-[#743BFF]/60'
                }`}
              >
                <img
                  src={assetUrl(srv.iconUrl || 'images/avatars/arav.jpg')}
                  alt={srv.name}
                  className="h-full w-full rounded-[inherit] object-cover"
                />
                {srv.unreadCount > 0 && !selected && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#258BFF] px-1 text-[10px] font-bold text-white">
                    {srv.unreadCount}
                  </span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setCreateServerOpen(true)}
            title="Create a Student Community"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-dashed border-[#27D9D0]/45 bg-[#27D9D0]/10 text-[#27D9D0] hover:bg-[#27D9D0]/20"
          >
            <Plus className="h-5 w-5" />
          </button>
        </aside>

        {/* 2. DISCOVERY HUB OR ACTIVE SERVER WORKSPACE */}
        {mode === 'discover' ? (
          <div className="flex-1 space-y-6 p-4 sm:p-6">
            {/* Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl border border-[#258BFF]/30 bg-gradient-to-r from-[#0d1633] via-[#151236] to-[#0b1329] p-5 sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-[#27D9D0]/35 bg-[#27D9D0]/12 px-3 py-0.5 text-[11px] font-semibold text-[#27D9D0]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Moderated Student Guilds · Real-Time Channels · Q&A Rewards (+10 Ƭ)</span>
                  </div>
                  <h1 className="font-heading text-xl font-bold text-white sm:text-2xl">
                    TeenStack Student Communities
                  </h1>
                  <p className="max-w-2xl text-xs text-[#A5A9BC] sm:text-sm">
                    Collaborate on AI labs, robotics builds, hackathons, and school projects in safeguarded topic channels.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCreateServerOpen(true)}
                  className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-4 py-2.5 text-xs font-bold text-white shadow-[0_10px_28px_rgba(37,139,255,0.35)]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create Community</span>
                </button>
              </div>

              {/* Search Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadDashboard(selectedCategory, discoveryQuery);
                }}
                className="mt-4 flex gap-2"
              >
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#A5A9BC]" />
                  <input
                    type="search"
                    value={discoveryQuery}
                    onChange={(e) => setDiscoveryQuery(e.target.value)}
                    placeholder="Search AI, Robotics, Competitive Programming, Hackathons..."
                    className="h-10 w-full rounded-xl border border-white/12 bg-[#080910]/85 pr-3 pl-10 text-xs text-white placeholder-[#A5A9BC]/70"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl border border-white/14 bg-white/8 px-4 text-xs font-semibold text-white hover:bg-white/14"
                >
                  Search
                </button>
              </form>
            </div>

            {/* 14 Category Filter Pills */}
            <div className="ts-snap-scroller pb-1">
              {['All', ...(dashboard?.categories || [])].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    selectedCategory === cat
                      ? 'border-[#258BFF] bg-[#258BFF]/20 text-white'
                      : 'border-white/10 bg-[#080910]/70 text-[#A5A9BC] hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Joined Communities Quick Strip */}
            {(dashboard?.joinedCommunities.length || 0) > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-[#27D9D0]">
                    Joined Communities ({dashboard?.joinedCommunities.length})
                  </h2>
                  {dashboard && dashboard.totalUnreadCount > 0 && (
                    <span className="rounded-full bg-[#258BFF]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#93C5FD]">
                      {dashboard.totalUnreadCount} unread messages
                    </span>
                  )}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {dashboard?.joinedCommunities.map((comm) => (
                    <CommunityCard
                      key={comm.id}
                      comm={comm}
                      onOpen={() => openServer(comm.id)}
                      onJoin={() => handleJoinServer(comm)}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Trending & Recommended Communities */}
            <section className="space-y-2.5">
              <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-white">
                {selectedCategory === 'All' ? 'Trending & Recommended Guilds' : `${selectedCategory} Communities`}
              </h2>
              <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {(dashboard?.allCommunities || []).map((comm) => (
                  <CommunityCard
                    key={comm.id}
                    comm={comm}
                    onOpen={() => openServer(comm.id)}
                    onJoin={() => handleJoinServer(comm)}
                  />
                ))}
              </div>
            </section>

            {/* Student-Created Communities */}
            {(dashboard?.studentCreatedCommunities.length || 0) > 0 && (
              <section className="space-y-2.5">
                <h2 className="font-heading text-sm font-bold uppercase tracking-wider text-[#C4B5FD]">
                  Student-Created Communities
                </h2>
                <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                  {dashboard?.studentCreatedCommunities.map((comm) => (
                    <CommunityCard
                      key={comm.id}
                      comm={comm}
                      onOpen={() => openServer(comm.id)}
                      onJoin={() => handleJoinServer(comm)}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : activeServer ? (
          /* ACTIVE SERVER 3-COLUMN WORKSPACE */
          <div className="flex flex-1 flex-col lg:flex-row">
            {/* CHANNEL SIDEBAR */}
            <div className="flex w-full shrink-0 flex-col justify-between border-b border-white/10 bg-[#0d1021] lg:w-60 lg:border-r lg:border-b-0">
              <div>
                {/* Server Header */}
                <div className="border-b border-white/10 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate font-heading text-sm font-bold text-white">
                        {activeServer.community.name}
                      </h2>
                      <p className="truncate text-[11px] text-[#A5A9BC]">
                        {activeServer.community.membersCount} builders · {activeServer.community.category}
                      </p>
                    </div>
                    {myRole && (
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                          ROLE_STYLES[myRole]?.badgeClass || ROLE_STYLES.member.badgeClass
                        }`}
                      >
                        {ROLE_STYLES[myRole]?.label || myRole}
                      </span>
                    )}
                  </div>

                  {!isMember && (
                    <button
                      type="button"
                      onClick={() => handleJoinServer(activeServer.community)}
                      className="mt-2.5 w-full rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] py-2 text-xs font-bold text-white"
                    >
                      {activeServer.community.membershipStatus === 'PENDING_APPROVAL'
                        ? 'Approval Pending'
                        : 'Join Community to Chat'}
                    </button>
                  )}
                </div>

                {/* Channels List */}
                <div className="p-2.5">
                  <div className="mb-1.5 flex items-center justify-between px-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#A5A9BC]">
                      Channels
                    </span>
                    {canManageChannels && (
                      <button
                        type="button"
                        onClick={() => setCreateChannelOpen(true)}
                        title="Create Channel"
                        className="rounded-lg p-1 text-[#27D9D0] hover:bg-white/8"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                    {activeServer.channels.map((ch) => {
                      const active = ch.id === activeChannelId;
                      return (
                        <div key={ch.id} className="group flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveChannelId(ch.id);
                              setActiveThreadParent(null);
                            }}
                            className={`flex flex-1 items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                              active
                                ? 'bg-[#258BFF]/20 font-bold text-white'
                                : 'text-[#A5A9BC] hover:bg-white/5 hover:text-white'
                            }`}
                          >
                            <span className="flex items-center gap-2 truncate">
                              <ChannelTypeIcon type={ch.channelType} />
                              <span className="truncate">{ch.name}</span>
                            </span>
                            {ch.unreadCount > 0 && !active && (
                              <span className="h-2 w-2 rounded-full bg-[#27D9D0]" />
                            )}
                          </button>

                          {canManageChannels && ch.slug !== 'general' && ch.slug !== 'announcements' && (
                            <button
                              type="button"
                              title="Archive channel"
                              onClick={async () => {
                                try {
                                  const upd = await api.updateCommunityChannel(ch.id, { isArchived: true });
                                  setActiveServer(upd);
                                  if (active && upd.channels[0]) setActiveChannelId(upd.channels[0].id);
                                  showToast(`Archived #${ch.name}`);
                                } catch (err: any) {
                                  showToast(err.message || 'Could not archive channel', 'err');
                                }
                              }}
                              className="hidden rounded-lg p-1 text-[#A5A9BC] hover:text-rose-400 lg:group-hover:inline-flex"
                            >
                              <Archive className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Community Footer Controls */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/10 p-2.5 text-[11px]">
                {canModerate && (
                  <button
                    type="button"
                    onClick={openModeratorQueue}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#743BFF]/40 bg-[#743BFF]/15 px-2.5 py-1.5 font-semibold text-[#C4B5FD]"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" />
                    <span>Mod Queue ({activeServer.openReportsCount})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setReportTarget({ label: `Community: ${activeServer.community.name}` })
                  }
                  className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-[#A5A9BC] hover:bg-white/6 hover:text-white"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Report</span>
                </button>

                {isMember && myRole !== 'owner' && (
                  <button
                    type="button"
                    onClick={handleLeaveServer}
                    className="inline-flex items-center gap-1 rounded-xl px-2 py-1.5 text-rose-300 hover:bg-rose-500/15"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>Leave</span>
                  </button>
                )}
              </div>
            </div>

            {/* CENTRAL MESSAGE OR VOICE STREAM */}
            <div className="flex min-w-0 flex-1 flex-col bg-[#080910]/65">
              {/* Channel Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  {currentChannel && <ChannelTypeIcon type={currentChannel.channelType} className="h-4 w-4 shrink-0" />}
                  <h3 className="truncate font-heading text-sm font-bold text-white">
                    {currentChannel?.name || 'channel'}
                  </h3>
                  {currentChannel?.topic && (
                    <span className="hidden truncate text-xs text-[#A5A9BC] md:inline">
                      · {currentChannel.topic}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {currentChannel?.channelType !== 'voice' && (
                    <>
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          fetchMessages(activeChannelId, messageSearch, pinnedOnly);
                        }}
                        className="relative"
                      >
                        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#A5A9BC]" />
                        <input
                          type="search"
                          value={messageSearch}
                          onChange={(e) => {
                            setMessageSearch(e.target.value);
                            if (!e.target.value) fetchMessages(activeChannelId, '', pinnedOnly);
                          }}
                          placeholder="Search channel..."
                          className="h-8 w-36 rounded-xl border border-white/10 bg-[#111426] pr-2 pl-8 text-xs text-white sm:w-44"
                        />
                      </form>

                      <button
                        type="button"
                        onClick={() => setPinnedOnly((v) => !v)}
                        title="Toggle pinned messages"
                        className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold ${
                          pinnedOnly
                            ? 'border-[#27D9D0] bg-[#27D9D0]/15 text-[#27D9D0]'
                            : 'border-white/10 bg-[#111426] text-[#A5A9BC]'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Pinned</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowMembersDrawer((v) => !v)}
                    title="Toggle member list"
                    className="inline-flex h-8 items-center gap-1 rounded-xl border border-white/10 bg-[#111426] px-2.5 text-xs text-white"
                  >
                    <Users className="h-3.5 w-3.5 text-[#258BFF]" />
                    <span>{activeServer.members.length}</span>
                  </button>
                </div>
              </div>

              {/* Safeguarded Voice Room vs Real-Time Message Stream */}
              {currentChannel?.channelType === 'voice' ? (
                <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
                  <div className="max-w-md space-y-4 rounded-3xl border border-[#27D9D0]/30 bg-[#111426]/90 p-6">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                      <Volume2 className="h-7 w-7" />
                    </div>
                    <h4 className="font-heading text-lg font-bold text-white">
                      #{currentChannel.name} · Safeguarded Voice Study Room
                    </h4>
                    <p className="text-xs leading-relaxed text-[#A5A9BC]">
                      TeenStack voice rooms enforce moderated group participation, push-to-unmute defaults, and automatic DPDP minor safety controls (no unmoderated 1-on-1 stranger rooms).
                    </p>
                    <div className="flex items-center justify-center gap-3 pt-2">
                      {!voiceConnected ? (
                        <button
                          type="button"
                          disabled={!isMember}
                          onClick={() => {
                            setVoiceConnected(true);
                            setVoiceMuted(true);
                          }}
                          className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50"
                        >
                          {isMember ? 'Join Moderated Study Audio' : 'Join Community First'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setVoiceMuted((m) => !m)}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-4 py-2 text-xs font-bold ${
                              voiceMuted
                                ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
                                : 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {voiceMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                            <span>{voiceMuted ? 'Mic Muted (Safe Default)' : 'Speaking Live'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setVoiceConnected(false)}
                            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2 text-xs font-bold text-rose-300"
                          >
                            Disconnect
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  {/* Messages Scroll Container */}
                  <div className="max-h-[54dvh] flex-1 space-y-3 overflow-y-auto p-4">
                    {loadingMessages ? (
                      <div className="py-12 text-center text-xs text-[#A5A9BC]">
                        Loading channel messages...
                      </div>
                    ) : messages.length === 0 ? (
                      <div className="rounded-2xl border border-white/8 bg-[#111426]/60 p-6 text-center text-xs text-[#A5A9BC]">
                        No messages match this view yet. Start the conversation in #{currentChannel?.name}!
                      </div>
                    ) : (
                      messages.map((msg) => {
                        const isMine = msg.senderId === user.id;
                        const roleMeta = ROLE_STYLES[msg.senderRole] || ROLE_STYLES.member;
                        return (
                          <div
                            key={msg.id}
                            className={`group rounded-2xl border p-3.5 transition-colors ${
                              msg.isHelpfulAnswer
                                ? 'border-[#27D9D0]/45 bg-[#0f1f2c]/70'
                                : msg.isPinned
                                ? 'border-[#743BFF]/40 bg-[#151530]/75'
                                : 'border-white/7 bg-[#111426]/65 hover:border-white/14'
                            }`}
                          >
                            {/* Quoted Reply Preview */}
                            {msg.replyPreview && (
                              <div className="mb-2 flex items-center gap-1.5 border-l-2 border-[#258BFF] pl-2.5 text-[11px] text-[#A5A9BC]">
                                <Reply className="h-3 w-3 text-[#258BFF]" />
                                <span className="font-semibold text-white/90">{msg.replyPreview.senderName}:</span>
                                <span className="truncate">{msg.replyPreview.content}</span>
                              </div>
                            )}

                            <div className="flex items-start gap-3">
                              <button
                                type="button"
                                onClick={() =>
                                  onInspectMember?.(msg.senderId, msg.senderName, msg.senderAvatar)
                                }
                                className="shrink-0"
                              >
                                <StudentAvatar
                                  presetOrUrl={msg.senderAvatar}
                                  name={msg.senderName}
                                  size="sm"
                                />
                              </button>

                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-heading text-xs font-bold text-white">
                                    {msg.senderName}
                                  </span>
                                  <span className="text-[11px] text-[#A5A9BC]">{msg.senderHandle}</span>
                                  <span
                                    className={`rounded-full border px-2 py-0.2 text-[10px] font-semibold ${roleMeta.badgeClass}`}
                                  >
                                    {roleMeta.label}
                                  </span>
                                  {msg.senderBadge && (
                                    <span
                                      className="inline-flex items-center gap-1 rounded-full border border-[#27D9D0]/35 bg-[#27D9D0]/12 px-2 py-0.2 text-[10px] font-semibold"
                                      style={{ color: msg.senderBadge.color || '#27D9D0' }}
                                    >
                                      <span>{msg.senderBadge.icon}</span>
                                      <span>{msg.senderBadge.label}</span>
                                    </span>
                                  )}
                                  {msg.isPinned && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#C4B5FD]">
                                      <Pin className="h-3 w-3" /> Pinned
                                    </span>
                                  )}
                                  {msg.isHelpfulAnswer && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-[#27D9D0]/20 px-2 py-0.5 text-[10px] font-bold text-[#27D9D0]">
                                      <Award className="h-3 w-3" /> Helpful Answer (+10 Ƭ)
                                    </span>
                                  )}
                                  <span className="text-[10px] text-[#A5A9BC]/70">
                                    {new Date(msg.createdAt).toLocaleTimeString([], {
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                    {msg.editedAt ? ' (edited)' : ''}
                                  </span>
                                </div>

                                {/* Content or Inline Editor */}
                                {editingMsgId === msg.id ? (
                                  <div className="mt-2 flex gap-2">
                                    <input
                                      type="text"
                                      value={editingContent}
                                      onChange={(e) => setEditingContent(e.target.value)}
                                      className="h-9 flex-1 rounded-xl border border-[#258BFF] bg-[#080910] px-3 text-xs text-white"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEdit(msg.id)}
                                      className="rounded-xl bg-[#258BFF] px-3 text-xs font-bold text-white"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingMsgId(null)}
                                      className="rounded-xl border border-white/10 px-2.5 text-xs text-[#A5A9BC]"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : msg.codeLanguage ? (
                                  <div className="mt-2 overflow-x-auto rounded-xl border border-[#743BFF]/30 bg-[#06070d] p-3 font-mono text-xs text-[#27D9D0]">
                                    <div className="mb-1 text-[10px] uppercase tracking-wider text-[#A5A9BC]">
                                      {msg.codeLanguage}
                                    </div>
                                    <pre className="whitespace-pre-wrap">{msg.content}</pre>
                                  </div>
                                ) : (
                                  <p
                                    className={`mt-1 whitespace-pre-wrap text-xs leading-relaxed ${
                                      msg.isDeleted ? 'italic text-[#A5A9BC]/60' : 'text-white/95'
                                    }`}
                                  >
                                    {msg.content}
                                  </p>
                                )}

                                {/* Attachments */}
                                {msg.attachments.length > 0 && (
                                  <div className="mt-2 flex flex-wrap gap-2">
                                    {msg.attachments.map((att) =>
                                      att.mimeType.startsWith('image/') ? (
                                        <img
                                          key={att.id}
                                          src={assetUrl(att.url)}
                                          alt={att.fileName}
                                          className="max-h-52 rounded-xl border border-white/12 object-cover"
                                        />
                                      ) : (
                                        <a
                                          key={att.id}
                                          href={assetUrl(att.url)}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#080910] px-3 py-1.5 text-xs text-[#27D9D0]"
                                        >
                                          <Paperclip className="h-3.5 w-3.5" />
                                          <span>{att.fileName}</span>
                                        </a>
                                      )
                                    )}
                                  </div>
                                )}

                                {/* Reactions Row */}
                                {!msg.isDeleted && (
                                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                    {msg.reactions.map((rx) => {
                                      const mine = rx.userIds.includes(user.id);
                                      return (
                                        <button
                                          key={rx.emoji}
                                          type="button"
                                          onClick={() => handleToggleReaction(msg.id, rx.emoji)}
                                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                                            mine
                                              ? 'border-[#258BFF] bg-[#258BFF]/20 text-white'
                                              : 'border-white/10 bg-[#080910]/70 text-[#A5A9BC]'
                                          }`}
                                        >
                                          <span>{rx.emoji}</span>
                                          <span>{rx.count}</span>
                                        </button>
                                      );
                                    })}

                                    {/* Quick Action Bar */}
                                    <div className="flex flex-wrap items-center gap-1 opacity-90 sm:opacity-0 sm:group-hover:opacity-100">
                                      {QUICK_REACTIONS.slice(0, 3).map((em) => (
                                        <button
                                          key={em}
                                          type="button"
                                          onClick={() => handleToggleReaction(msg.id, em)}
                                          className="rounded-lg px-1.5 py-0.5 text-xs hover:bg-white/10"
                                        >
                                          {em}
                                        </button>
                                      ))}

                                      <button
                                        type="button"
                                        onClick={() => setReplyTo(msg)}
                                        title="Quote reply"
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-[#A5A9BC] hover:bg-white/8 hover:text-white"
                                      >
                                        <Reply className="h-3 w-3" /> Reply
                                      </button>

                                      <button
                                        type="button"
                                        onClick={() => openThreadDrawer(msg)}
                                        className="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] text-[#93C5FD] hover:bg-white/8"
                                      >
                                        <MessageSquarePlus className="h-3 w-3" />
                                        <span>Thread ({msg.threadRepliesCount})</span>
                                      </button>

                                      {currentChannel?.channelType === 'qa' &&
                                        !msg.isHelpfulAnswer &&
                                        msg.senderId !== user.id &&
                                        isMember && (
                                          <button
                                            type="button"
                                            onClick={() => handleMarkHelpful(msg.id)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-[#27D9D0]/35 bg-[#27D9D0]/12 px-2 py-0.5 text-[11px] font-semibold text-[#27D9D0]"
                                          >
                                            <CheckCircle2 className="h-3 w-3" />
                                            <span>Mark Helpful (+10 Ƭ)</span>
                                          </button>
                                        )}

                                      {canModerate && (
                                        <button
                                          type="button"
                                          onClick={() => handleTogglePin(msg.id)}
                                          title="Pin or unpin"
                                          className="rounded-lg p-1 text-[#A5A9BC] hover:text-white"
                                        >
                                          <Pin className="h-3 w-3" />
                                        </button>
                                      )}

                                      {isMine && (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setEditingMsgId(msg.id);
                                            setEditingContent(msg.content);
                                          }}
                                          title="Edit message"
                                          className="rounded-lg p-1 text-[#A5A9BC] hover:text-white"
                                        >
                                          <Edit3 className="h-3 w-3" />
                                        </button>
                                      )}

                                      {(isMine || canModerate) && (
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteMsg(msg.id)}
                                          title="Delete message"
                                          className="rounded-lg p-1 text-[#A5A9BC] hover:text-rose-400"
                                        >
                                          <Trash2 className="h-3 w-3" />
                                        </button>
                                      )}

                                      {!isMine && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReportTarget({
                                              messageId: msg.id,
                                              label: `Message by ${msg.senderName}`,
                                            })
                                          }
                                          title="Report message"
                                          className="rounded-lg p-1 text-[#A5A9BC] hover:text-amber-300"
                                        >
                                          <Flag className="h-3 w-3" />
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* Typing Indicator */}
                  {typingUser && (
                    <div className="px-4 py-1 text-[11px] text-[#27D9D0]">
                      {typingUser} is typing...
                    </div>
                  )}

                  {/* Message Composer */}
                  <div className="border-t border-white/10 bg-[#0d1021] p-3">
                    {!isMember ? (
                      <div className="flex items-center justify-between rounded-xl border border-white/10 bg-[#111426] px-4 py-2.5 text-xs text-[#A5A9BC]">
                        <span>Join {activeServer.community.name} to post messages, share code, and react.</span>
                        <button
                          type="button"
                          onClick={() => handleJoinServer(activeServer.community)}
                          className="rounded-lg bg-[#258BFF] px-3 py-1.5 font-bold text-white"
                        >
                          Join
                        </button>
                      </div>
                    ) : isReadOnlyAnnouncement ? (
                      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#111426] px-4 py-2.5 text-xs text-[#A5A9BC]">
                        <Lock className="h-4 w-4 text-[#743BFF]" />
                        <span>Only community founders, admins, and moderators can post in #announcements.</span>
                      </div>
                    ) : (
                      <form onSubmit={handleSendMessage} className="space-y-2">
                        {replyTo && (
                          <div className="flex items-center justify-between rounded-xl bg-[#161a32] px-3 py-1.5 text-xs text-[#93C5FD]">
                            <span className="truncate">
                              Replying to <strong>{replyTo.senderName}</strong>: {replyTo.content}
                            </span>
                            <button type="button" onClick={() => setReplyTo(null)}>
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {attachmentName && (
                          <div className="flex items-center justify-between rounded-xl border border-[#27D9D0]/35 bg-[#27D9D0]/10 px-3 py-1.5 text-xs text-[#27D9D0]">
                            <span>Attached verified file: {attachmentName}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setAttachmentDataUrl('');
                                setAttachmentName('');
                              }}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {codeMode && (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-[#27D9D0]">Code Snippet Language:</span>
                            <select
                              value={codeLang}
                              onChange={(e) => setCodeLang(e.target.value)}
                              className="rounded-lg border border-white/12 bg-[#080910] px-2 py-1 text-xs text-white"
                            >
                              <option value="typescript">TypeScript</option>
                              <option value="python">Python</option>
                              <option value="cpp">C++ / Arduino</option>
                              <option value="sql">SQL</option>
                              <option value="glsl">GLSL Shader</option>
                            </select>
                          </div>
                        )}

                        <div className="flex items-end gap-2">
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            onChange={handleFilePick}
                            className="hidden"
                          />
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            title="Attach verified image"
                            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#111426] text-[#A5A9BC] hover:text-white"
                          >
                            <Paperclip className="h-4 w-4" />
                          </button>

                          <button
                            type="button"
                            onClick={() => setCodeMode((v) => !v)}
                            title="Toggle code snippet formatting"
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                              codeMode
                                ? 'border-[#27D9D0] bg-[#27D9D0]/15 text-[#27D9D0]'
                                : 'border-white/10 bg-[#111426] text-[#A5A9BC]'
                            }`}
                          >
                            <Code2 className="h-4 w-4" />
                          </button>

                          {codeMode ? (
                            <textarea
                              rows={3}
                              value={draft}
                              onChange={(e) => setDraft(e.target.value)}
                              placeholder={`Paste ${codeLang} snippet for #${currentChannel?.name}...`}
                              className="flex-1 rounded-xl border border-white/12 bg-[#080910] p-2.5 font-mono text-xs text-[#27D9D0]"
                            />
                          ) : (
                            <input
                              type="text"
                              value={draft}
                              onChange={(e) => {
                                setDraft(e.target.value);
                                const now = Date.now();
                                if (now - lastTypingSentRef.current > 3500) {
                                  lastTypingSentRef.current = now;
                                  api.sendChannelTyping(activeChannelId);
                                }
                              }}
                              placeholder={`Message #${currentChannel?.name || 'general'} (@username to mention)...`}
                              className="h-10 flex-1 rounded-xl border border-white/12 bg-[#080910] px-3.5 text-xs text-white placeholder-[#A5A9BC]/70"
                            />
                          )}

                          <button
                            type="submit"
                            disabled={sending || (!draft.trim() && !attachmentDataUrl)}
                            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-4 text-xs font-bold text-white disabled:opacity-45"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Send</span>
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </>
              )}
            </div>

            {/* RIGHT THREAD DRAWER OR MEMBER ROLE SIDEBAR */}
            {activeThreadParent ? (
              <aside className="flex w-full shrink-0 flex-col border-t border-white/10 bg-[#0d1021] p-3.5 lg:w-72 lg:border-t-0 lg:border-l">
                <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                  <span className="font-heading text-xs font-bold text-white">Thread Replies</span>
                  <button
                    type="button"
                    onClick={() => setActiveThreadParent(null)}
                    className="rounded-lg p-1 text-[#A5A9BC] hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="my-2.5 rounded-xl border border-white/10 bg-[#111426] p-2.5 text-xs">
                  <div className="font-bold text-white">{activeThreadParent.senderName}</div>
                  <p className="mt-1 text-white/90">{activeThreadParent.content}</p>
                </div>

                <div className="flex-1 space-y-2 overflow-y-auto py-1">
                  {threadMessages.map((tm) => (
                    <div key={tm.id} className="rounded-xl bg-[#080910]/80 p-2.5 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#27D9D0]">{tm.senderName}</span>
                        <span className="text-[10px] text-[#A5A9BC]">
                          {new Date(tm.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <p className="mt-1 text-white/90">{tm.content}</p>
                    </div>
                  ))}
                </div>

                {isMember && (
                  <form onSubmit={handleSendThreadReply} className="mt-2 flex gap-1.5">
                    <input
                      type="text"
                      value={threadDraft}
                      onChange={(e) => setThreadDraft(e.target.value)}
                      placeholder="Reply in thread..."
                      className="h-9 flex-1 rounded-xl border border-white/12 bg-[#080910] px-3 text-xs text-white"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-[#258BFF] px-3 text-xs font-bold text-white"
                    >
                      Reply
                    </button>
                  </form>
                )}
              </aside>
            ) : (
              showMembersDrawer && (
                <aside className="hidden w-60 shrink-0 space-y-4 overflow-y-auto border-l border-white/10 bg-[#0d1021] p-3.5 xl:block">
                  {activeServer.pendingRequests.length > 0 && canModerate && (
                    <div className="space-y-2 rounded-2xl border border-[#258BFF]/35 bg-[#258BFF]/10 p-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-[#93C5FD]">
                        Pending Requests ({activeServer.pendingRequests.length})
                      </div>
                      {activeServer.pendingRequests.map((req) => (
                        <div key={req.userId} className="flex items-center justify-between text-xs">
                          <span className="truncate text-white">@{req.username}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              const upd = await api.manageCommunityMember(activeServer.community.id, {
                                targetUserId: req.userId,
                                action: 'approve',
                              });
                              setActiveServer(upd);
                              showToast(`Approved @${req.username}`);
                            }}
                            className="rounded-lg bg-[#27D9D0] px-2 py-0.5 text-[10px] font-bold text-[#080910]"
                          >
                            Approve
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#A5A9BC]">
                      Members — {activeServer.members.length}
                    </div>
                    <div className="space-y-2">
                      {activeServer.members.map((mem) => (
                        <div
                          key={mem.userId}
                          className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-white/5"
                        >
                          <button
                            type="button"
                            onClick={() => onInspectMember?.(mem.userId, mem.fullName, mem.avatar)}
                            className="flex min-w-0 items-center gap-2 text-left"
                          >
                            <StudentAvatar
                              presetOrUrl={mem.avatar}
                              name={mem.fullName}
                              size="xs"
                              online={mem.online}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 truncate text-xs font-semibold text-white">
                                <span className="truncate">{mem.fullName}</span>
                                {mem.communityBadge && (
                                  <span title={mem.communityBadge.label}>{mem.communityBadge.icon}</span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#A5A9BC]">
                                {ROLE_STYLES[mem.role]?.label || mem.role}
                              </div>
                            </div>
                          </button>

                          {myRole === 'owner' && mem.userId !== user.id && (
                            <select
                              aria-label={`Change role for ${mem.fullName}`}
                              value={mem.role}
                              onChange={async (e) => {
                                try {
                                  const upd = await api.manageCommunityMember(activeServer.community.id, {
                                    targetUserId: mem.userId,
                                    action: 'set_role',
                                    role: e.target.value as 'admin' | 'moderator' | 'member',
                                  });
                                  setActiveServer(upd);
                                  showToast(`Updated ${mem.fullName}'s role`);
                                } catch (err: any) {
                                  showToast(err.message || 'Role update failed', 'err');
                                }
                              }}
                              className="rounded-lg border border-white/10 bg-[#080910] px-1 py-0.5 text-[10px] text-[#A5A9BC]"
                            >
                              <option value="member">Builder</option>
                              <option value="moderator">Mod</option>
                              <option value="admin">Admin</option>
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Community Rules Card */}
                  <div className="rounded-2xl border border-white/8 bg-[#080910]/70 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#27D9D0]">
                      Community Rules
                    </div>
                    <p className="mt-1.5 whitespace-pre-line text-[11px] leading-relaxed text-[#A5A9BC]">
                      {activeServer.community.rulesText}
                    </p>
                  </div>
                </aside>
              )
            )}
          </div>
        ) : null}
      </div>

      {/* CREATE COMMUNITY MODAL */}
      <ModalDialog
        open={createServerOpen}
        onClose={() => setCreateServerOpen(false)}
        title="Create a Student Community"
        subtitle="Launch a moderated TeenStack guild with custom channels, roles, and Q&A rewards."
      >
        <form onSubmit={handleCreateServer} className="space-y-3.5 text-xs">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-semibold text-white">Community Name *</span>
              <input
                required
                minLength={3}
                maxLength={60}
                value={srvName}
                onChange={(e) => setSrvName(e.target.value)}
                placeholder="e.g. Quantum Compute Teens"
                className="ts-input h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-white">Unique Slug</span>
              <input
                value={srvSlug}
                onChange={(e) => setSrvSlug(e.target.value)}
                placeholder="quantum-compute"
                className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="font-semibold text-white">Category</span>
              <select
                value={srvCategory}
                onChange={(e) => setSrvCategory(e.target.value)}
                className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
              >
                {(dashboard?.categories || ['Programming', 'Artificial Intelligence', 'Robotics']).map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-semibold text-white">Visibility</span>
              <select
                value={srvVisibility}
                onChange={(e) =>
                  setSrvVisibility(e.target.value as 'public' | 'private' | 'verified_teens')
                }
                className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
              >
                <option value="public">Public (All Verified Students)</option>
                <option value="verified_teens">Verified Teens Only</option>
                <option value="private">Private (Invite / Approval)</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold text-white">Description *</span>
            <textarea
              required
              rows={2}
              value={srvDesc}
              onChange={(e) => setSrvDesc(e.target.value)}
              placeholder="What projects, challenges, or skills will members build together?"
              className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-white">Community Safety Rules</span>
            <textarea
              rows={3}
              value={srvRules}
              onChange={(e) => setSrvRules(e.target.value)}
              className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
            />
          </label>

          <label className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#080910]/70 p-3">
            <input
              type="checkbox"
              checked={srvApproval}
              onChange={(e) => setSrvApproval(e.target.checked)}
              className="h-4 w-4 accent-[#258BFF]"
            />
            <span className="text-[#A5A9BC]">Require moderator approval before new members can post</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateServerOpen(false)}
              className="rounded-xl border border-white/12 px-4 py-2 font-semibold text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
            >
              Launch Community
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* CREATE CHANNEL MODAL */}
      <ModalDialog
        open={createChannelOpen}
        onClose={() => setCreateChannelOpen(false)}
        title="Add Community Channel"
        subtitle="Create a text, announcement, forum, Q&A, or safeguarded voice channel."
      >
        <form onSubmit={handleCreateChannel} className="space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-white">Channel Name *</span>
            <input
              required
              minLength={2}
              maxLength={28}
              value={newChanName}
              onChange={(e) => setNewChanName(e.target.value)}
              placeholder="e.g. ml-papers or demo-feedback"
              className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-white">Channel Type</span>
            <select
              value={newChanType}
              onChange={(e) => setNewChanType(e.target.value as CommunityChannelType)}
              className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            >
              <option value="text">Text Channel (#)</option>
              <option value="qa">Q&A Help Channel (+10 Ƭ Helpful Answers)</option>
              <option value="forum">Forum / Project Discussion</option>
              <option value="announcement">Announcement Channel (Mods Only)</option>
              <option value="voice">Safeguarded Voice Study Room</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-white">Channel Topic</span>
            <input
              value={newChanTopic}
              onChange={(e) => setNewChanTopic(e.target.value)}
              placeholder="Short topic shown in the channel header"
              className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateChannelOpen(false)}
              className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-5 py-2 font-bold text-white"
            >
              Create Channel
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* SAFETY REPORT MODAL */}
      <ModalDialog
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        title="Report Community Safety Issue"
        subtitle={reportTarget?.label}
      >
        <form onSubmit={handleSubmitReport} className="space-y-3.5 text-xs">
          <label className="block space-y-1">
            <span className="font-semibold text-white">Reason Category</span>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="h-10 w-full rounded-xl border border-white/14 bg-[#080910] px-3 text-white"
            >
              <option value="Harassment or Bullying">Harassment or Bullying</option>
              <option value="Spam or Phishing Link">Spam or Phishing Link</option>
              <option value="Age-Inappropriate Content">Age-Inappropriate Content</option>
              <option value="Personal Data / Doxxing">Sharing Personal Information</option>
            </select>
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-white">Additional Context</span>
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Optional details for the moderation & student safety team..."
              className="w-full rounded-xl border border-white/14 bg-[#080910] p-3 text-white"
            />
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setReportTarget(null)}
              className="rounded-xl border border-white/12 px-4 py-2 text-[#A5A9BC]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-rose-600 px-5 py-2 font-bold text-white"
            >
              Submit Report
            </button>
          </div>
        </form>
      </ModalDialog>

      {/* MODERATOR REVIEW QUEUE MODAL */}
      <ModalDialog
        open={modQueueOpen}
        onClose={() => setModQueueOpen(false)}
        title="Moderator Safety Review Queue"
        subtitle="Review reported messages, remove policy violations, or ban repeat offenders."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-3 text-xs">
          {modReports.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-[#080910] p-6 text-center text-[#A5A9BC]">
              Zero open reports — this community is clean!
            </div>
          ) : (
            modReports.map((rpt) => (
              <div
                key={rpt.id}
                className="space-y-2 rounded-2xl border border-white/12 bg-[#080910] p-3.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{rpt.reason_category}</span>
                  <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                    {rpt.status}
                  </span>
                </div>
                {rpt.message_excerpt && (
                  <div className="rounded-xl border border-white/8 bg-[#111426] p-2.5 text-[#A5A9BC]">
                    Excerpt: "{rpt.message_excerpt}"
                  </div>
                )}
                {rpt.details && <p className="text-[#A5A9BC]">{rpt.details}</p>}
                {rpt.status === 'OPEN' && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resolveCommunityReport(rpt.id, {
                          status: 'ACTIONED',
                          deleteMessage: true,
                          resolutionNote: 'Removed by community moderator',
                        });
                        openModeratorQueue();
                        showToast('Report actioned & offending message removed.');
                      }}
                      className="rounded-xl bg-rose-600 px-3 py-1.5 font-bold text-white"
                    >
                      Remove Message
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resolveCommunityReport(rpt.id, {
                          status: 'ACTIONED',
                          deleteMessage: true,
                          banAuthor: true,
                          resolutionNote: 'Removed message & banned user',
                        });
                        openModeratorQueue();
                        showToast('Removed message & banned offender from community.');
                      }}
                      className="rounded-xl border border-rose-500/50 bg-rose-500/15 px-3 py-1.5 font-bold text-rose-300"
                    >
                      Remove & Ban Author
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.resolveCommunityReport(rpt.id, {
                          status: 'DISMISSED',
                          resolutionNote: 'Reviewed — no violation found',
                        });
                        openModeratorQueue();
                      }}
                      className="rounded-xl border border-white/12 px-3 py-1.5 text-[#A5A9BC]"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </ModalDialog>
    </div>
  );
}

function CommunityCard({
  comm,
  onOpen,
  onJoin,
}: {
  comm: CommunitySummary;
  onOpen: () => void;
  onJoin: () => void;
}) {
  const joined = comm.membershipStatus === 'ACTIVE';
  return (
    <motion.article
      whileHover={{ y: -2 }}
      transition={SPRINGS.micro}
      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-white/12 bg-[#0d1021] shadow-lg"
    >
      <div>
        <div className="relative h-24 w-full overflow-hidden bg-[#161a32]">
          <img
            src={assetUrl(comm.bannerUrl || 'images/posts/shader-desk.jpg')}
            alt=""
            className="h-full w-full object-cover opacity-75"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d1021] via-transparent to-transparent" />
          <span className="absolute top-2.5 right-2.5 rounded-full border border-white/15 bg-[#080910]/80 px-2.5 py-0.5 text-[10px] font-semibold text-[#27D9D0] backdrop-blur-sm">
            {comm.category}
          </span>
        </div>

        <div className="-mt-6 px-4 pb-3">
          <div className="flex items-end justify-between">
            <img
              src={assetUrl(comm.iconUrl || 'images/avatars/arav.jpg')}
              alt={comm.name}
              className="h-12 w-12 rounded-2xl border-2 border-[#0d1021] bg-[#111426] object-cover shadow-md"
            />
            {comm.unreadCount > 0 && (
              <span className="rounded-full bg-[#258BFF] px-2 py-0.5 text-[10px] font-bold text-white">
                {comm.unreadCount} new
              </span>
            )}
          </div>

          <h3 className="mt-2 font-heading text-sm font-bold text-white">{comm.name}</h3>
          <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#A5A9BC]">
            {comm.description}
          </p>
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-white/8 px-4 py-2.5 text-xs">
        <span className="text-[11px] text-[#A5A9BC]">{comm.membersCount} builders</span>
        {joined ? (
          <button
            type="button"
            onClick={onOpen}
            className="rounded-xl border border-[#27D9D0]/45 bg-[#27D9D0]/14 px-3.5 py-1.5 text-xs font-bold text-[#27D9D0]"
          >
            Open Server
          </button>
        ) : (
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={onOpen}
              className="rounded-xl border border-white/12 px-2.5 py-1.5 text-xs text-white/85 hover:bg-white/6"
            >
              Preview
            </button>
            <button
              type="button"
              onClick={onJoin}
              className="rounded-xl bg-gradient-to-r from-[#258BFF] to-[#743BFF] px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Join
            </button>
          </div>
        )}
      </div>
    </motion.article>
  );
}
