import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Loader2,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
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

const READ_NOTIFS_KEY = "amazonmap_read_notifications";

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

function mapListingsToNotifications(workspaceId, listings, amazonStatus) {
  const items = [];

  // 1. Amazon SP-API Connection / Reauthorization Error (FR-AMZ-009)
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

  // Deduplicate merged listings by _id or sku
  const uniqueMap = new Map();
  for (const l of listings) {
    const key = String(l._id || l.listingId || l.sku);
    uniqueMap.set(key, l);
  }
  const uniqueListings = Array.from(uniqueMap.values());

  // 2. Real Amazon Catalog / Submission Errors (ACTION_REQUIRED)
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

  // 3. Real Validation Gate Blocking Errors (VALIDATION_FAILED)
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
      id: `notif_val_${item._id || item.sku}_${errCount}`,
      tone: "warning",
      code: firstErr?.field ? `Field: ${firstErr.field}` : `${errCount} Blocker(s)`,
      title: `Validation Blocked: ${title}`,
      message:
        firstErr?.reason ||
        `${errCount} blocking validation error(s) must be fixed before Seller Review.`,
      time: formatTimeAgo(valReport?.validatedAt || item.updatedAt),
      route: "/dashboard/validate",
    });
  }

  // 4. Ready for Seller Review & Explicit Sign-Off (READY_FOR_REVIEW)
  const readyItems = uniqueListings.filter(
    (l) => l.status === "READY_FOR_REVIEW"
  );
  if (readyItems.length > 0) {
    items.push({
      id: `notif_rev_${workspaceId}_${readyItems.length}`,
      tone: "info",
      code: "STEP 9",
      title: `${readyItems.length} Listing${readyItems.length > 1 ? "s" : ""} Ready for Sign-Off`,
      message: "All validation rules passed. Verify details and approve for Amazon.",
      time: formatTimeAgo(readyItems[0]?.updatedAt),
      route: "/dashboard/review",
    });
  }

  // 5. Approved & Queued for Amazon Submission (APPROVED)
  const approvedItems = uniqueListings.filter((l) => l.status === "APPROVED");
  if (approvedItems.length > 0) {
    items.push({
      id: `notif_app_${workspaceId}_${approvedItems.length}`,
      tone: "info",
      code: "STEP 10",
      title: `${approvedItems.length} Approved Listing${approvedItems.length > 1 ? "s" : ""} Ready to Submit`,
      message: "Seller sign-off recorded. Submit to Amazon SP-API.",
      time: formatTimeAgo(approvedItems[0]?.updatedAt),
      route: "/dashboard/publish",
    });
  }

  // 6. Confirmed Live on Amazon (LISTED)
  for (const item of uniqueListings
    .filter((l) => l.status === "LISTED")
    .slice(0, 3)) {
    const title = item.candidatePayload?.item_name || item.sku;
    items.push({
      id: `notif_listed_${item._id || item.sku}`,
      tone: "success",
      code: "LISTED",
      title: `Live on Amazon: ${title}`,
      message: `SKU ${item.sku} is confirmed active in marketplace ${item.marketplaceId || "US"}.`,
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
  const [readIds, setReadIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(READ_NOTIFS_KEY) || "[]");
    } catch {
      return [];
    }
  });

  const notifWrapRef = useRef(null);
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  // Fetch real errors & pipeline statuses from backend (or localStorage in mock mode)
  const refreshNotifications = useCallback(async () => {
    if (!workspaceId) return;
    setLoadingNotifs(true);
    try {
      if (USE_MOCK_BACKEND) {
        const all = JSON.parse(
          localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}"
        );
        const localListings = Array.isArray(all[workspaceId])
          ? all[workspaceId]
          : [];
        setNotifications(
          mapListingsToNotifications(workspaceId, localListings, null)
        );
        return;
      }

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
      setNotifications(
        mapListingsToNotifications(workspaceId, merged, amazonStatus)
      );
    } catch (err) {
      // Surface API fetch failure itself as a real error notification
      setNotifications([
        {
          id: `notif_fetch_err_${Date.now()}`,
          tone: "error",
          code: "API ERROR",
          title: "Could Not Sync Live Alerts",
          message: err.message || "Backend server is unreachable.",
          time: "Just now",
          route: "/dashboard",
        },
      ]);
    } finally {
      setLoadingNotifs(false);
    }
  }, [workspaceId, accessToken]);

  // Load notifications on workspace change and whenever user opens the bell
  useEffect(() => {
    refreshNotifications();
  }, [refreshNotifications, notifOpen]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readIds.includes(n.id)).length,
    [notifications, readIds]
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

  const persistReadIds = (nextIds) => {
    setReadIds(nextIds);
    try {
      localStorage.setItem(READ_NOTIFS_KEY, JSON.stringify(nextIds));
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = () => {
    const merged = Array.from(
      new Set([...readIds, ...notifications.map((n) => n.id)])
    );
    persistReadIds(merged);
  };

  const handleNotificationClick = (notif) => {
    if (!readIds.includes(notif.id)) {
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

      {/* Right: Workspace Status, Notifications Popover & User Account */}
      <div className="topbar-actions">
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
            className={`topbar-icon-btn ${notifOpen ? "is-open" : ""}`}
            aria-label="Notifications"
            aria-expanded={notifOpen}
            onClick={() => setNotifOpen((prev) => !prev)}
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="topbar-notif-badge">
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
              <div className="topbar-notif-head">
                <div>
                  <strong>Live Alerts &amp; Errors</strong>
                  <span>{activeWorkspace?.name || "Active Workspace"}</span>
                </div>

                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="topbar-mark-read"
                    onClick={handleMarkAllRead}
                  >
                    <CheckCheck size={13} />
                    <span>Mark all read</span>
                  </button>
                )}
              </div>

              <div className="topbar-notif-list">
                {loadingNotifs && notifications.length === 0 ? (
                  <div className="topbar-notif-empty">
                    <Loader2 size={20} className="topbar-spin" />
                    <p>Checking live pipeline errors...</p>
                  </div>
                ) : notifications.length === 0 ? (
                  <div className="topbar-notif-empty">
                    <Sparkles size={20} />
                    <p>No active errors or alerts</p>
                    <span>
                      Validation blockers, Amazon SP-API rejections, and
                      listing updates will appear here in real time.
                    </span>
                  </div>
                ) : (
                  notifications.map((n) => {
                    const isUnread = !readIds.includes(n.id);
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