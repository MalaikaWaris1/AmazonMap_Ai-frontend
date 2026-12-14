import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Home,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext.jsx";
import { useWorkspace } from "../../context/WorkspaceContext.jsx";
import { USE_MOCK_BACKEND } from "../../api/shopifyImportService.js";
import { AMAZON_LISTINGS_KEY } from "../../api/ruleTransformService.js";
import { getWorkspaceListingsOverviewApi } from "../../api/amazonListingService.js";
import { getReviewQueueApi } from "../../api/sellerReviewService.js";
import { getAmazonStatusApi } from "../../api/amazonService.js";
import "./DashboardHeader.css";

// Notification keys for managing user preferences and notification state
const READ_NOTIFS_KEY = "amazonmap_read_notifications";
const DISMISSED_NOTIFS_KEY = "amazonmap_dismissed_notifications";
const CHIMED_NOTIFS_KEY = "amazonmap_chimed_notifications";
const SOUND_PREF_KEY = "amazonmap_notif_sound_enabled";

let sharedAudioCtx = null;

function getAudioContext() {
  if (typeof window === "undefined") return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function getSessionChimedSet() {
  try {
    const raw = JSON.parse(sessionStorage.getItem(CHIMED_NOTIFS_KEY) || "[]");
    return new Set(Array.isArray(raw) ? raw : []);
  } catch {
    return new Set();
  }
}

function saveSessionChimedSet(setObj) {
  try {
    sessionStorage.setItem(
      CHIMED_NOTIFS_KEY,
      JSON.stringify(Array.from(setObj).slice(-100))
    );
  } catch {
    // Ignore storage quota errors
  }
}

async function playMerchantChime(tone = "info") {
  try {
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return false;

    const now = ctx.currentTime + 0.02;

    const notes =
      tone === "error"
        ? [880.0, 659.25, 523.25]
        : tone === "warning"
        ? [783.99, 587.33]
        : tone === "success"
        ? [523.25, 783.99]
        : [587.33, 880.0];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.13;
      const duration = 0.36;

      const oscMain = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      const gain = ctx.createGain();

      oscMain.type = "triangle";
      oscMain.frequency.setValueAtTime(freq, start);

      oscHarmonic.type = "sine";
      oscHarmonic.frequency.setValueAtTime(freq * 2, start);

      const harmonicGain = ctx.createGain();
      harmonicGain.gain.setValueAtTime(0.22, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.24, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      oscMain.connect(gain);
      oscHarmonic.connect(harmonicGain);
      harmonicGain.connect(gain);
      gain.connect(ctx.destination);

      oscMain.start(start);
      oscHarmonic.start(start);
      oscMain.stop(start + duration + 0.03);
      oscHarmonic.stop(start + duration + 0.03);
    });

    return true;
  } catch {
    return false;
  }
}

function formatTimeAgo(isoString) {
  if (!isoString) return "Just now";
  const diff = Date.now() - new Date(isoString).getTime();
  if (Number.isNaN(diff) || diff < 0) return "Just now";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function getItemTimestamp(item) {
  const raw =
    item?.latestValidationId?.validatedAt ||
    item?.updatedAt ||
    item?.createdAt ||
    0;
  const ts = new Date(raw).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function isActionableNotification(notif) {
  return notif.tone !== "success";
}

function mapListingsToNotifications(workspaceId, listings, amazonStatus) {
  const items = [];

  // 1. Amazon SP-API Connection / Reauthorization Error (Highest Priority)
  if (
    amazonStatus?.reauthorizationRequired ||
    amazonStatus?.status === "REAUTHORIZATION_REQUIRED"
  ) {
    items.push({
      id: `notif_amz_reauth_${workspaceId}`,
      tone: "error",
      code: "SP-API AUTH",
      title: "Amazon Reauthorization Required",
      message:
        amazonStatus.message ||
        "Your Amazon SP-API token expired or was revoked. Reconnect your store to resume publishing.",
      time: "Action needed",
      route: "/dashboard/settings",
    });
  }

  // Deduplicate merged listings & sort NEWEST FIRST so latest errors & timestamps are always on top
  const uniqueMap = new Map();
  for (const l of listings) {
    const key = String(l._id || l.listingId || l.sku);
    const existing = uniqueMap.get(key);
    if (!existing || getItemTimestamp(l) >= getItemTimestamp(existing)) {
      uniqueMap.set(key, l);
    }
  }
  const uniqueListings = Array.from(uniqueMap.values()).sort(
    (a, b) => getItemTimestamp(b) - getItemTimestamp(a)
  );

  // 2. Amazon Catalog / Submission Errors (Newest error first)
  for (const item of uniqueListings.filter(
    (l) => l.status === "ACTION_REQUIRED"
  )) {
    const jobIssues = item.latestSubmissionJobId?.amazonIssues || [];
    const primaryIssue = item.amazonIssues?.[0] || jobIssues[0] || null;
    const title = item.candidatePayload?.item_name || item.sku;

    items.push({
      id: `notif_action_${item._id || item.sku}_${item.updatedAt || ""}`,
      tone: "error",
      code: primaryIssue?.code ? `Error ${primaryIssue.code}` : "SP-API ERROR",
      title: `Amazon Rejected: ${title}`,
      message:
        primaryIssue?.message ||
        item.latestSubmissionJobId?.responseMessage ||
        `SKU ${item.sku} returned catalog errors during Amazon processing.`,
      time: formatTimeAgo(item.updatedAt),
      route: "/dashboard/publish",
    });
  }

  // 3. Validation Gate Blocking Errors (Newest validation failure first)
  for (const item of uniqueListings.filter(
    (l) => l.status === "VALIDATION_FAILED"
  )) {
    const valReport = item.latestValidationId;
    const firstErr =
      valReport?.localIssues?.find((i) => i.severity === "error") ||
      valReport?.amazonIssues?.find((i) => i.severity === "error") ||
      valReport?.localIssues?.[0] ||
      null;
    const title = item.candidatePayload?.item_name || item.sku;
    const errCount = valReport?.blockingErrorCount || 1;

    items.push({
      id: `notif_val_${item._id || item.sku}_${errCount}_${
        valReport?.validatedAt || item.updatedAt || ""
      }`,
      tone: "warning",
      code: firstErr?.field
        ? `Field: ${firstErr.field}`
        : `${errCount} Blocker(s)`,
      title: `Validation Blocked: ${title}`,
      message:
        firstErr?.reason ||
        `${errCount} blocking validation error(s) must be fixed before Seller Review.`,
      time: formatTimeAgo(valReport?.validatedAt || item.updatedAt),
      route: "/dashboard/validate",
    });
  }

  // 4. Ready for Seller Review (readyItems[0] is now guaranteed to be the latest item)
  const readyItems = uniqueListings.filter(
    (l) => l.status === "READY_FOR_REVIEW"
  );
  if (readyItems.length > 0) {
    items.push({
      id: `notif_rev_${workspaceId}_${readyItems.length}_${
        readyItems[0]?.updatedAt || ""
      }`,
      tone: "info",
      code: "STEP 9",
      title: `${readyItems.length} Listing${
        readyItems.length > 1 ? "s" : ""
      } Ready for Sign-Off`,
      message:
        "All validation rules passed. Verify details and approve for Amazon.",
      time: formatTimeAgo(readyItems[0]?.updatedAt),
      route: "/dashboard/review",
    });
  }

  // 5. Approved & Queued for Amazon Submission (approvedItems[0] is the latest item)
  const approvedItems = uniqueListings.filter((l) => l.status === "APPROVED");
  if (approvedItems.length > 0) {
    items.push({
      id: `notif_app_${workspaceId}_${approvedItems.length}_${
        approvedItems[0]?.updatedAt || ""
      }`,
      tone: "info",
      code: "STEP 10",
      title: `${approvedItems.length} Approved Listing${
        approvedItems.length > 1 ? "s" : ""
      } Ready to Submit`,
      message: "Seller sign-off recorded. Submit to Amazon SP-API.",
      time: formatTimeAgo(approvedItems[0]?.updatedAt),
      route: "/dashboard/publish",
    });
  }

  // 6. Confirmed Live on Amazon (3 most recently listed items)
  for (const item of uniqueListings
    .filter((l) => l.status === "LISTED")
    .slice(0, 3)) {
    const title = item.candidatePayload?.item_name || item.sku;
    items.push({
      id: `notif_listed_${item._id || item.sku}_${item.updatedAt || ""}`,
      tone: "success",
      code: "LISTED",
      title: `Live on Amazon: ${title}`,
      message: `SKU ${item.sku} is confirmed active in marketplace ${
        item.marketplaceId || "US"
      }.`,
      time: formatTimeAgo(item.updatedAt),
      route: "/dashboard/publish",
    });
  }

  return items;
}

export default function DashboardHeader({ title, breadcrumb }) {
  const navigate = useNavigate();
  const { user, accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();

  const [notifOpen, setNotifOpen] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [isRinging, setIsRinging] = useState(false);

  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      return saved === null ? true : saved === "true";
    } catch {
      return true;
    }
  });

  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(READ_NOTIFS_KEY) || "[]");
    } catch {
      return [];
    }
  });

  const [dismissedIds, setDismissedIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(DISMISSED_NOTIFS_KEY) || "[]");
    } catch {
      return [];
    }
  });

  const notifWrapRef = useRef(null);
  const ringTimerRef = useRef(null);
  const pendingChimeToneRef = useRef(null);

  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const triggerBellAlert = useCallback(
    async (tone = "info") => {
      setIsRinging(false);
      requestAnimationFrame(() => {
        setIsRinging(true);
      });
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
      ringTimerRef.current = setTimeout(() => {
        setIsRinging(false);
      }, 1300);

      if (soundEnabled) {
        const played = await playMerchantChime(tone);
        if (!played) {
          pendingChimeToneRef.current = tone;
        } else {
          pendingChimeToneRef.current = null;
        }
      }
    },
    [soundEnabled]
  );

  // Unlock Web Audio API on first user gesture & flush any queued alert chime
  useEffect(() => {
    const handleUserGesture = async () => {
      const ctx = getAudioContext();
      if (ctx && ctx.state === "suspended") {
        await ctx.resume().catch(() => {});
      }
      if (pendingChimeToneRef.current && soundEnabled) {
        const queuedTone = pendingChimeToneRef.current;
        pendingChimeToneRef.current = null;
        playMerchantChime(queuedTone);
      }
    };

    window.addEventListener("pointerdown", handleUserGesture);
    window.addEventListener("keydown", handleUserGesture);
    return () => {
      window.removeEventListener("pointerdown", handleUserGesture);
      window.removeEventListener("keydown", handleUserGesture);
    };
  }, [soundEnabled]);

  const refreshNotifications = useCallback(async () => {
    if (!workspaceId) return;
    setLoadingNotifs(true);
    try {
      let mapped = [];

      if (USE_MOCK_BACKEND) {
        const all = JSON.parse(
          localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}"
        );
        const localListings = Array.isArray(all[workspaceId])
          ? all[workspaceId]
          : [];
        mapped = mapListingsToNotifications(workspaceId, localListings, null);
      } else {
        const [overviewRes, reviewRes, amazonStatus] = await Promise.all([
          getWorkspaceListingsOverviewApi({ workspaceId }, accessToken).catch(
            () => ({ listings: [] })
          ),
          getReviewQueueApi({ workspaceId }, accessToken).catch(() => ({
            queue: [],
          })),
          getAmazonStatusApi({ workspaceId }, accessToken).catch(() => null),
        ]);

        const merged = [
          ...(overviewRes?.listings || []),
          ...(reviewRes?.queue || []),
        ];
        mapped = mapListingsToNotifications(workspaceId, merged, amazonStatus);
      }

      setNotifications(mapped);

      // Ring & chime once for any newly arrived non-dismissed item in this session
      const chimedSet = getSessionChimedSet();
      const unchimedNew = mapped.filter(
        (n) =>
          !dismissedIds.includes(n.id) &&
          !readIds.includes(n.id) &&
          !chimedSet.has(n.id)
      );

      if (unchimedNew.length > 0) {
        for (const n of unchimedNew) {
          chimedSet.add(n.id);
        }
        saveSessionChimedSet(chimedSet);

        const highestPriorityTone = unchimedNew.some((n) => n.tone === "error")
          ? "error"
          : unchimedNew.some((n) => n.tone === "warning")
          ? "warning"
          : unchimedNew.some((n) => n.tone === "info")
          ? "info"
          : "success";

        triggerBellAlert(highestPriorityTone);
      }
    } catch (err) {
      const errId = `notif_fetch_err_${workspaceId}`;
      setNotifications([
        {
          id: errId,
          tone: "error",
          code: "API ERROR",
          title: "Could Not Sync Live Alerts",
          message: err.message || "Backend server is unreachable.",
          time: "Just now",
          route: "/dashboard",
        },
      ]);

      const chimedSet = getSessionChimedSet();
      if (!dismissedIds.includes(errId) && !chimedSet.has(errId)) {
        chimedSet.add(errId);
        saveSessionChimedSet(chimedSet);
        triggerBellAlert("error");
      }
    } finally {
      setLoadingNotifs(false);
    }
  }, [workspaceId, accessToken, readIds, dismissedIds, triggerBellAlert]);

  // Initial fetch + fast background polling (8s) + instant reaction after user actions
  useEffect(() => {
    refreshNotifications();

    const interval = setInterval(refreshNotifications, 8000);

    let actionTimerA = null;
    let actionTimerB = null;
    const handleActionClick = (e) => {
      if (
        e.target.closest("button") &&
        !e.target.closest(".topbar-notif-wrap")
      ) {
        clearTimeout(actionTimerA);
        clearTimeout(actionTimerB);
        actionTimerA = setTimeout(refreshNotifications, 650);
        actionTimerB = setTimeout(refreshNotifications, 2200);
      }
    };

    const handleStorage = (e) => {
      if (!e.key || e.key === AMAZON_LISTINGS_KEY) {
        refreshNotifications();
      }
    };

    window.addEventListener("click", handleActionClick, true);
    window.addEventListener("storage", handleStorage);

    return () => {
      clearInterval(interval);
      clearTimeout(actionTimerA);
      clearTimeout(actionTimerB);
      window.removeEventListener("click", handleActionClick, true);
      window.removeEventListener("storage", handleStorage);
    };
  }, [refreshNotifications]);

  useEffect(() => {
    if (notifOpen) {
      refreshNotifications();
    }
  }, [notifOpen, refreshNotifications]);

  useEffect(() => {
    return () => {
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
    };
  }, []);

  // Filter out cleared/dismissed notifications
  const visibleNotifications = useMemo(
    () => notifications.filter((n) => !dismissedIds.includes(n.id)),
    [notifications, dismissedIds]
  );

  const unreadCount = useMemo(
    () =>
      visibleNotifications.filter(
        (n) => isActionableNotification(n) && !readIds.includes(n.id)
      ).length,
    [visibleNotifications, readIds]
  );

  const hasUrgentUnread = useMemo(
    () =>
      visibleNotifications.some(
        (n) =>
          isActionableNotification(n) &&
          !readIds.includes(n.id) &&
          (n.tone === "error" || n.tone === "warning")
      ),
    [visibleNotifications, readIds]
  );

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!notifOpen) return undefined;

    const handleClickOutside = (e) => {
      if (notifWrapRef.current && !notifWrapRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setNotifOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [notifOpen]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(SOUND_PREF_KEY, String(next));
    } catch {
      // Ignore
    }
    if (next) {
      playMerchantChime("warning");
    } else {
      pendingChimeToneRef.current = null;
    }
  };

  const persistReadIds = (nextIds) => {
    const trimmed = nextIds.slice(-200);
    setReadIds(trimmed);
    try {
      localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore
    }
  };

  const persistDismissedIds = (nextIds) => {
    const trimmed = nextIds.slice(-200);
    setDismissedIds(trimmed);
    try {
      localStorage.setItem(DISMISSED_NOTIFS_KEY, JSON.stringify(trimmed));
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = () => {
    const actionableIds = visibleNotifications
      .filter(isActionableNotification)
      .map((n) => n.id);
    const merged = Array.from(new Set([...readIds, ...actionableIds]));
    persistReadIds(merged);
    setIsRinging(false);
  };

  const handleClearAll = () => {
    const allCurrentIds = visibleNotifications.map((n) => n.id);
    persistDismissedIds(Array.from(new Set([...dismissedIds, ...allCurrentIds])));
    persistReadIds(Array.from(new Set([...readIds, ...allCurrentIds])));
    setIsRinging(false);
  };

  const handleNotificationClick = (notif) => {
    if (isActionableNotification(notif) && !readIds.includes(notif.id)) {
      persistReadIds([...readIds, notif.id]);
    }
    setNotifOpen(false);
    if (notif.route) {
      navigate(notif.route);
    }
  };

  const displayName = user?.fullName || "Malaika Waris";
  const initials = displayName
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <header className="topbar">
      {/* Left: Breadcrumb & Page Title */}
      <div className="topbar-title">
        {Array.isArray(breadcrumb) && breadcrumb.length > 0 && (
          <nav className="breadcrumb" aria-label="Breadcrumb">
            {breadcrumb.map((crumb, i) => (
              <span key={i} className="breadcrumb-item">
                <span>{crumb}</span>
                {i < breadcrumb.length - 1 && (
                  <ChevronRight size={13} className="breadcrumb-sep" />
                )}
              </span>
            ))}
          </nav>
        )}
        <h1>{title}</h1>
      </div>

      {/* Right: Home Link, Workspace Status, Notifications Popover & User Account */}
      <div className="topbar-actions">
        <button
          type="button"
          className="topbar-home-btn"
          onClick={() => navigate("/")}
          title="Back to website home page"
          aria-label="Back to website home page"
        >
          <Home size={15} />
          <span className="topbar-home-label">Home</span>
        </button>

        {activeWorkspace && (
          <button
            type="button"
            className="topbar-ws-pill"
            onClick={() => navigate("/dashboard/settings")}
            title="Manage workspace & store connections"
          >
            <span className="topbar-ws-dot" />
            <span className="topbar-ws-name">{activeWorkspace.name}</span>
          </button>
        )}

        {/* Notifications Bell + Dropdown */}
        <div className="topbar-notif-wrap" ref={notifWrapRef}>
          <button
            type="button"
            className={`topbar-icon-btn ${notifOpen ? "is-open" : ""} ${
              unreadCount > 0 ? "has-unread" : ""
            } ${hasUrgentUnread ? "is-urgent" : ""} ${
              isRinging ? "is-ringing" : ""
            }`}
            aria-label={
              unreadCount > 0
                ? `Notifications (${unreadCount} action items)`
                : "Notifications"
            }
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((prev) => !prev)}
          >
            <span className="topbar-bell-ring-halo" aria-hidden="true" />
            <Bell size={18} className="topbar-bell-svg" />
            {unreadCount > 0 && (
              <span
                className={`topbar-notif-badge ${
                  hasUrgentUnread ? "is-amber" : "is-shopify"
                }`}
              >
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div
              className="topbar-notif-popover"
              role="dialog"
              aria-label="Workspace notifications"
            >
              <div className="topbar-notif-brand-bar" aria-hidden="true" />

              <div className="topbar-notif-head">
                <div>
                  <strong>Live Alerts &amp; Activity</strong>
                  <span>{activeWorkspace?.name || "Active Workspace"}</span>
                </div>

                <div className="topbar-notif-head-actions">
                  <button
                    type="button"
                    className={`topbar-sound-btn ${
                      soundEnabled ? "is-on" : ""
                    }`}
                    onClick={toggleSound}
                    title={
                      soundEnabled
                        ? "Notification sound on (click to mute)"
                        : "Notification sound muted (click to test & enable)"
                    }
                    aria-label={
                      soundEnabled
                        ? "Mute notification sound"
                        : "Unmute notification sound"
                    }
                  >
                    {soundEnabled ? (
                      <Volume2 size={14} />
                    ) : (
                      <VolumeX size={14} />
                    )}
                  </button>

                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="topbar-mark-read"
                      onClick={handleMarkAllRead}
                      title="Mark all as read"
                    >
                      <CheckCheck size={13} />
                      <span>Mark read</span>
                    </button>
                  )}

                  {visibleNotifications.length > 0 && (
                    <button
                      type="button"
                      className="topbar-mark-read"
                      onClick={handleClearAll}
                      title="Remove all notifications"
                    >
                      <Trash2 size={13} />
                      <span>Clear all</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="topbar-notif-list">
                {loadingNotifs && visibleNotifications.length === 0 ? (
                  <div className="topbar-notif-empty">
                    <Loader2 size={20} className="topbar-spin" />
                    <p>Checking live pipeline alerts...</p>
                  </div>
                ) : visibleNotifications.length === 0 ? (
                  <div className="topbar-notif-empty">
                    <Sparkles size={20} className="topbar-empty-sparkle" />
                    <p>All caught up</p>
                    <span>
                      Validation blockers, Amazon SP-API rejections, and
                      published listings will appear here in real time.
                    </span>
                  </div>
                ) : (
                  visibleNotifications.map((n) => {
                    const isUnread =
                      isActionableNotification(n) && !readIds.includes(n.id);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className={`topbar-notif-item ${
                          isUnread ? "is-unread" : ""
                        }`}
                        onClick={() => handleNotificationClick(n)}
                      >
                        <span
                          className={`topbar-notif-icon is-${n.tone}`}
                          aria-hidden="true"
                        >
                          {n.tone === "error" ? (
                            <ShieldAlert size={15} />
                          ) : n.tone === "warning" ? (
                            <AlertTriangle size={15} />
                          ) : n.tone === "success" ? (
                            <CheckCircle2 size={15} />
                          ) : n.code === "STEP 10" ? (
                            <Send size={14} />
                          ) : (
                            <ShieldCheck size={15} />
                          )}
                        </span>

                        <div className="topbar-notif-content">
                          <div className="topbar-notif-row">
                            <strong>{n.title}</strong>
                            <small>{n.time}</small>
                          </div>
                          {n.code && (
                            <span
                              className={`topbar-notif-code is-${n.tone}`}
                            >
                              {n.code}
                            </span>
                          )}
                          <p>{n.message}</p>
                        </div>

                        {isUnread && <span className="topbar-unread-dot" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="topbar-divider" aria-hidden="true" />

        {/* User Account Chip */}
        <button
          type="button"
          className="topbar-account"
          onClick={() => navigate("/dashboard/settings")}
          title="Account & workspace settings"
        >
          <div className="topbar-avatar">{initials || "MW"}</div>
          <div className="topbar-account-text">
            <span className="topbar-account-name">{displayName}</span>
            <span className="topbar-account-role">
              {user?.role || "Workspace owner"}
            </span>
          </div>
        </button>
      </div>
    </header>
  );
}