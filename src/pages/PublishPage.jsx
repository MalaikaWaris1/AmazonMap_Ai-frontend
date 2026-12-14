import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  History,
  Info,
  Loader2,
  PackageCheck,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Store,
  Wrench,
  X,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import { useAmazonListing } from "../context/AmazonListingContext.jsx";
import "./PublishPage.css";

// Constants for status tabs and lifecycle steps in the Amazon listing submission process
const STATUS_TABS = [
  { id: "", label: "All Tracked" },
  { id: "APPROVED", label: "Ready to Submit" },
  { id: "PROCESSING", label: "Processing" },
  { id: "LISTED", label: "Listed" },
  { id: "ACTION_REQUIRED", label: "Action Required" },
];

const LIFECYCLE_STEPS = [
  { key: "APPROVED", label: "Seller Approved" },
  { key: "SUBMITTED", label: "Submitted to SP-API" },
  { key: "PROCESSING", label: "Amazon Processing" },
  { key: "FINAL", label: "Listed / Outcome" },
];

function getLifecycleStageIndex(status) {
  if (status === "APPROVED") return 0;
  if (status === "SUBMITTED") return 1;
  if (status === "PROCESSING") return 2;
  if (status === "LISTED" || status === "ACTION_REQUIRED") return 3;
  return 0;
}

function readStoredBatchIds(storageKey) {
  try {
    const raw = sessionStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

function writeStoredBatchIds(storageKey, ids) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(Array.from(ids)));
  } catch {
    // Ignore sessionStorage errors
  }
}

function StatusBadge({ status }) {
  switch (status) {
    case "LISTED":
      return (
        <span className="pub-badge is-listed">
          <CheckCircle2 size={12} /> Listed
        </span>
      );
    case "PROCESSING":
      return (
        <span className="pub-badge is-processing">
          <Loader2 size={12} className="pub-spin" /> Processing
        </span>
      );
    case "SUBMITTED":
      return (
        <span className="pub-badge is-submitted">
          <Send size={12} /> Submitted
        </span>
      );
    case "ACTION_REQUIRED":
      return (
        <span className="pub-badge is-action">
          <AlertTriangle size={12} /> Action Required
        </span>
      );
    case "APPROVED":
    default:
      return (
        <span className="pub-badge is-approved">
          <ShieldCheck size={12} /> Ready to Submit
        </span>
      );
  }
}

export default function PublishPage() {
  const navigate = useNavigate();
  const { activeWorkspace } = useWorkspace();
  const {
    listings,
    statusFilter,
    setStatusFilter,
    selectedListingId,
    setSelectedListingId,
    historyData,
    loadingOverview,
    loadingHistory,
    submittingId,
    pollingId,
    reopeningId,
    batchSubmitting,
    popups,
    dismissPopup,
    loadOverview,
    submitListing,
    pollStatus,
    submitAllApproved,
    reopenForCorrection,
  } = useAmazonListing();

  const workspaceId = activeWorkspace?._id || "ws_demo_active";
  const batchStorageKey = `amazonmap_publish_batch_${workspaceId}`;

  const [searchQuery, setSearchQuery] = useState("");
  const [showPayloadJson, setShowPayloadJson] = useState(false);
  const [trackedBatchIds, setTrackedBatchIds] = useState(() =>
    readStoredBatchIds(batchStorageKey)
  );
  const [cachedBatchMetrics, setCachedBatchMetrics] = useState(null);
  const initializedSelectionRef = useRef(false);

  // Sync tracked batch IDs when workspace changes
  useEffect(() => {
    setTrackedBatchIds(readStoredBatchIds(batchStorageKey));
    setCachedBatchMetrics(null);
    initializedSelectionRef.current = false;
  }, [batchStorageKey]);

  useEffect(() => {
    loadOverview({ status: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Track current pipeline batch items so old previously-listed items don't pollute Step 10
  useEffect(() => {
    if (!Array.isArray(listings) || listings.length === 0) return;

    const currentIds = new Set(trackedBatchIds.map(String));
    const nonListedItems = listings.filter((item) => item.status !== "LISTED");
    const newApprovedItems = listings.filter(
      (item) =>
        item.status === "APPROVED" && !currentIds.has(String(item._id))
    );

    // If a brand-new APPROVED batch arrived after an earlier batch finished, scope to the new batch
    const hasOnlyOldListedInTracked =
      currentIds.size > 0 &&
      listings.every(
        (item) =>
          !currentIds.has(String(item._id)) || item.status === "LISTED"
      );

    if (newApprovedItems.length > 0 && hasOnlyOldListedInTracked) {
      const freshBatch = new Set(
        nonListedItems.map((item) => String(item._id))
      );
      setTrackedBatchIds(Array.from(freshBatch));
      writeStoredBatchIds(batchStorageKey, freshBatch);
      return;
    }

    let changed = false;
    for (const item of nonListedItems) {
      const id = String(item._id);
      if (!currentIds.has(id)) {
        currentIds.add(id);
        changed = true;
      }
    }

    if (changed) {
      setTrackedBatchIds(Array.from(currentIds));
      writeStoredBatchIds(batchStorageKey, currentIds);
    }
  }, [listings, trackedBatchIds, batchStorageKey]);

  // Scope listings to current pipeline batch (falls back to all listings only if no active batch exists)
  const activeBatchListings = useMemo(() => {
    if (trackedBatchIds.length === 0) return listings;
    const idSet = new Set(trackedBatchIds.map(String));
    const matched = listings.filter((item) => idSet.has(String(item._id)));
    return matched.length > 0 ? matched : listings;
  }, [listings, trackedBatchIds]);

  // Compute KPI metrics scoped strictly to the current pipeline batch
  useEffect(() => {
    if (statusFilter === "") {
      setCachedBatchMetrics({
        readyToSubmit: activeBatchListings.filter(
          (l) => l.status === "APPROVED"
        ).length,
        inProgress: activeBatchListings.filter((l) =>
          ["SUBMITTED", "PROCESSING"].includes(l.status)
        ).length,
        listed: activeBatchListings.filter((l) => l.status === "LISTED").length,
        actionRequired: activeBatchListings.filter(
          (l) => l.status === "ACTION_REQUIRED"
        ).length,
      });
    }
  }, [activeBatchListings, statusFilter]);

  const batchMetrics = cachedBatchMetrics || {
    readyToSubmit: activeBatchListings.filter((l) => l.status === "APPROVED")
      .length,
    inProgress: activeBatchListings.filter((l) =>
      ["SUBMITTED", "PROCESSING"].includes(l.status)
    ).length,
    listed: activeBatchListings.filter((l) => l.status === "LISTED").length,
    actionRequired: activeBatchListings.filter(
      (l) => l.status === "ACTION_REQUIRED"
    ).length,
  };

  // Auto-select an active batch listing (prioritizing APPROVED / ACTION_REQUIRED / PROCESSING)
  useEffect(() => {
    if (activeBatchListings.length === 0) return;

    const isCurrentInBatch = activeBatchListings.some(
      (l) => String(l._id) === String(selectedListingId)
    );

    if (!isCurrentInBatch || !initializedSelectionRef.current) {
      const preferred =
        activeBatchListings.find((l) => l.status === "APPROVED") ||
        activeBatchListings.find((l) => l.status === "ACTION_REQUIRED") ||
        activeBatchListings.find((l) =>
          ["SUBMITTED", "PROCESSING"].includes(l.status)
        ) ||
        activeBatchListings[0];

      if (preferred && String(preferred._id) !== String(selectedListingId)) {
        setSelectedListingId(preferred._id);
      }
      initializedSelectionRef.current = true;
    }
  }, [activeBatchListings, selectedListingId, setSelectedListingId]);

  const filteredListings = useMemo(() => {
    if (!searchQuery.trim()) return activeBatchListings;
    const q = searchQuery.trim().toLowerCase();
    return activeBatchListings.filter((item) => {
      const title = (
        item.candidatePayload?.item_name ||
        item.productId?.title ||
        item.title ||
        ""
      ).toLowerCase();
      const sku = (item.sku || "").toLowerCase();
      const pt = (item.productType || "").toLowerCase();
      return title.includes(q) || sku.includes(q) || pt.includes(q);
    });
  }, [activeBatchListings, searchQuery]);

  const activeListing = useMemo(
    () =>
      activeBatchListings.find(
        (l) => String(l._id) === String(selectedListingId)
      ) || null,
    [activeBatchListings, selectedListingId]
  );

  // Poll active listing first, or any other SUBMITTED/PROCESSING listing in the current batch
  useEffect(() => {
    if (pollingId) return undefined;

    const targetToPoll =
      activeListing &&
      ["SUBMITTED", "PROCESSING"].includes(activeListing.status)
        ? activeListing
        : activeBatchListings.find((item) =>
            ["SUBMITTED", "PROCESSING"].includes(item.status)
          );

    if (!targetToPoll) return undefined;

    const timer = setTimeout(() => {
      pollStatus(targetToPoll._id);
    }, 3500);
    return () => clearTimeout(timer);
  }, [activeListing, activeBatchListings, pollingId, pollStatus]);

  const handleTabChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadOverview({
      status: nextStatus,
      silent: activeBatchListings.length > 0,
    });
  };

  const handleReopenAndRedirect = async (listingId) => {
    const res = await reopenForCorrection(listingId);
    if (res) {
      setTimeout(() => {
        navigate(`/dashboard/validate?listingId=${encodeURIComponent(listingId)}`, {
          state: { focusListingId: listingId },
        });
      }, 900);
    }
  };

  const latestJob =
    activeListing?.latestSubmissionJobId ||
    historyData?.attempts?.[0] ||
    null;

  const activeIssues =
    activeListing?.amazonIssues?.length > 0
      ? activeListing.amazonIssues
      : latestJob?.amazonIssues || [];

  const stageIndex = getLifecycleStageIndex(activeListing?.status);

  // Render the PublishPage component with submission queue, inspector, and action controls
  return (
    <AppShell
      title="Amazon Listing Submission"
      breadcrumb={["Pipeline", "Step 10", "SP-API submission"]}
    >
      {/* PROFESSIONAL FLOATING POPUP STACK (Exceptions, Idempotency & Live Status) */}
      {popups.length > 0 && (
        <div
          className="pub-toast-stack"
          role="region"
          aria-live="polite"
          aria-label="Submission notifications"
        >
          {popups.map((p) => (
            <div
              key={p.id}
              className={`pub-toast pub-toast--${p.type}`}
              role="alert"
            >
              <div className="pub-toast-icon">
                {p.type === "error" ? (
                  <ShieldAlert size={18} />
                ) : p.type === "warning" ? (
                  <AlertTriangle size={18} />
                ) : p.type === "success" ? (
                  <CheckCircle2 size={18} />
                ) : (
                  <Info size={18} />
                )}
              </div>

              <div className="pub-toast-body">
                <strong className="pub-toast-title">{p.title}</strong>
                <p className="pub-toast-msg">{p.message}</p>
                {p.details && (
                  <code className="pub-toast-detail">{p.details}</code>
                )}
              </div>

              <button
                type="button"
                className="pub-toast-close"
                aria-label="Dismiss notification"
                onClick={() => dismissPopup(p.id)}
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="pub-page">
        {/* Top Action Bar */}
        <div className="pub-top-bar">
          <div>
            <div className="pub-title-row">
              <p className="pub-eyebrow">
                Module 10 · SP-API Listings Items v2021-08-01 Execution &amp;
                Tracking
              </p>
              <span className="pub-idemp-pill">
                <ShieldCheck size={12} /> Idempotency Protected
              </span>
            </div>
            <p className="pub-sub">
              Submit explicitly approved listings to Amazon SP-API, monitor
              catalog ingestion until confirmed <code>LISTED</code>, and manage
              any <code>ACTION_REQUIRED</code> issues.
            </p>
          </div>

          <div className="pub-top-actions">
            <button
              type="button"
              className="pub-btn-ghost"
              disabled={loadingOverview}
              onClick={() => loadOverview({ status: statusFilter })}
            >
              <RefreshCw
                size={14}
                className={loadingOverview ? "pub-spin" : ""}
              />
              <span>Refresh Queue</span>
            </button>

            <button
              type="button"
              className="pub-btn-primary"
              disabled={batchSubmitting || batchMetrics.readyToSubmit === 0}
              onClick={submitAllApproved}
            >
              {batchSubmitting ? (
                <Loader2 size={15} className="pub-spin" />
              ) : (
                <Send size={15} />
              )}
              <span>
                {batchSubmitting
                  ? "Submitting..."
                  : `Submit All Approved (${batchMetrics.readyToSubmit})`}
              </span>
            </button>
          </div>
        </div>

        {/* 4 KPI Cards */}
        <section className="pub-kpi-grid">
          <div className="pub-card pub-kpi-card">
            <span className="pub-caps">READY TO SUBMIT</span>
            <strong>{batchMetrics.readyToSubmit}</strong>
            <small>Explicitly approved in Step 9</small>
          </div>
          <div className="pub-card pub-kpi-card">
            <span className="pub-caps">IN PROGRESS</span>
            <strong className="txt-amber">{batchMetrics.inProgress}</strong>
            <small>Submitted / Amazon processing</small>
          </div>
          <div className="pub-card pub-kpi-card">
            <span className="pub-caps">LIVE ON AMAZON</span>
            <strong className="txt-green">{batchMetrics.listed}</strong>
            <small>Confirmed active (LISTED)</small>
          </div>
          <div className="pub-card pub-kpi-card">
            <span className="pub-caps">ACTION REQUIRED</span>
            <strong className="txt-red">{batchMetrics.actionRequired}</strong>
            <small>Amazon catalog issues to resolve</small>
          </div>
        </section>

        {/* 2-Column Workspace */}
        <section className="pub-workspace">
          {/* LEFT PANEL: STICKY PUBLISHING QUEUE */}
          <div className="pub-card pub-list-panel">
            <div className="pub-list-head">
              <div>
                <p className="pub-caps">SUBMISSION QUEUE</p>
                <p className="pub-sub">Select a listing to submit or track</p>
              </div>
              <span className="pub-count-tag">
                {filteredListings.length} items
              </span>
            </div>

            <div className="pub-filter-bar">
              <div className="pub-filter-pills">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`pub-filter-chip ${
                      statusFilter === tab.id ? "is-active" : ""
                    }`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="pub-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product title or SKU..."
                />
              </div>
            </div>

            {loadingOverview && activeBatchListings.length === 0 ? (
              <div className="pub-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={64} />
                ))}
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="pub-empty">
                <PackageCheck size={24} />
                <p>No listings in this publishing filter.</p>
                <button
                  type="button"
                  className="pub-btn-ghost"
                  onClick={() => navigate("/dashboard/review")}
                >
                  Go to Seller Review (Step 9)
                </button>
              </div>
            ) : (
              <div className="pub-product-list">
                {filteredListings.map((item) => {
                  const isSelected =
                    String(item._id) === String(selectedListingId);
                  const title =
                    item.candidatePayload?.item_name || item.sku;
                  const img = item.candidatePayload?.main_image_url;

                  return (
                    <button
                      key={item._id}
                      type="button"
                      className={`pub-product-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() => setSelectedListingId(item._id)}
                    >
                      {img ? (
                        <img
                          src={img}
                          alt={title}
                          className="pub-thumb"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="pub-thumb-placeholder">
                          <Store size={15} />
                        </div>
                      )}

                      <div className="pub-product-meta">
                        <strong className="truncate">{title}</strong>
                        <small>
                          {item.sku} · <code>{item.productType}</code>
                        </small>
                      </div>

                      <StatusBadge status={item.status} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: SUBMISSION INSPECTOR & AUDIT TRAIL */}
          <div className="pub-card pub-inspector-panel">
            {!activeListing ? (
              <div className="pub-empty">
                <p>
                  Select an approved or submitted listing from the queue to
                  inspect SP-API execution details.
                </p>
              </div>
            ) : (
              <>
                {/* Header */}
                <div className="pub-inspector-head">
                  <div className="pub-hero-left">
                    {activeListing.candidatePayload?.main_image_url ? (
                      <img
                        src={activeListing.candidatePayload.main_image_url}
                        alt={activeListing.sku}
                        className="pub-hero-img"
                      />
                    ) : (
                      <div className="pub-hero-placeholder">
                        <Store size={22} />
                      </div>
                    )}

                    <div style={{ minWidth: 0 }}>
                      <div className="pub-hero-title-row">
                        <h3>
                          {activeListing.candidatePayload?.item_name ||
                            activeListing.sku}
                        </h3>
                        <StatusBadge status={activeListing.status} />
                      </div>
                      <div className="pub-hero-meta">
                        <span>
                          SKU: <code>{activeListing.sku}</code>
                        </span>
                        <span>
                          Product Type: <code>{activeListing.productType}</code>
                        </span>
                        <span>
                          Marketplace:{" "}
                          <code>{activeListing.marketplaceId}</code>
                        </span>
                      </div>
                    </div>
                  </div>

                  {latestJob?.submittedPayload && (
                    <button
                      type="button"
                      className="pub-btn-ghost"
                      onClick={() => setShowPayloadJson((v) => !v)}
                    >
                      <Code2 size={14} />
                      <span>
                        {showPayloadJson ? "Hide SP-API JSON" : "SP-API JSON"}
                      </span>
                    </button>
                  )}
                </div>

                {/* Optional SP-API JSON Payload Viewer */}
                {showPayloadJson && latestJob?.submittedPayload && (
                  <pre className="pub-json-pre">
                    {JSON.stringify(latestJob.submittedPayload, null, 2)}
                  </pre>
                )}

                {/* FR-LIST-004: 4-Stage Lifecycle Stepper */}
                <div className="pub-stepper">
                  {LIFECYCLE_STEPS.map((step, idx) => {
                    const isCompleted = idx < stageIndex;
                    const isCurrent = idx === stageIndex;
                    const isErrorStage =
                      idx === 3 && activeListing.status === "ACTION_REQUIRED";
                    const isSuccessStage =
                      idx === 3 && activeListing.status === "LISTED";

                    return (
                      <div
                        key={step.key}
                        className={`pub-step ${
                          isErrorStage
                            ? "is-error"
                            : isSuccessStage || isCompleted
                            ? "is-done"
                            : isCurrent
                            ? "is-active"
                            : ""
                        }`}
                      >
                        <div className="pub-step-dot">
                          {isErrorStage ? (
                            <AlertCircle size={13} />
                          ) : isSuccessStage || isCompleted ? (
                            <CheckCircle2 size={13} />
                          ) : (
                            <span>{idx + 1}</span>
                          )}
                        </div>
                        <span className="pub-step-label">
                          {idx === 3
                            ? activeListing.status === "LISTED"
                              ? "Listed (Active)"
                              : activeListing.status === "ACTION_REQUIRED"
                              ? "Action Required"
                              : "Awaiting Result"
                            : step.label}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Latest SP-API Job Telemetry Card */}
                {latestJob && (
                  <div className="pub-job-box">
                    <div className="pub-job-grid">
                      <div>
                        <span className="pub-caps">SUBMISSION ID</span>
                        <code>{latestJob.spApiSubmissionId}</code>
                      </div>
                      <div>
                        <span className="pub-caps">ATTEMPT / VERSION</span>
                        <strong>
                          Attempt #{latestJob.attemptNumber} ·{" "}
                          {latestJob.productVersion}
                        </strong>
                      </div>
                      <div>
                        <span className="pub-caps">SUBMITTED AT</span>
                        <span>
                          {latestJob.submittedAt
                            ? new Date(latestJob.submittedAt).toLocaleString()
                            : "—"}
                        </span>
                      </div>
                    </div>
                    <p className="pub-job-msg">{latestJob.responseMessage}</p>
                  </div>
                )}

                {/* FR-LIST-005: Amazon Returned Issues (ACTION_REQUIRED) */}
                {activeListing.status === "ACTION_REQUIRED" && (
                  <div className="pub-issues-box">
                    <div className="pub-issues-head">
                      <AlertTriangle size={16} />
                      <strong>
                        Amazon Catalog Issues ({activeIssues.length}) — Action
                        Required
                      </strong>
                    </div>

                    <div className="pub-issue-list">
                      {activeIssues.map((iss, idx) => (
                        <div key={idx} className="pub-issue-card">
                          <div className="pub-issue-top">
                            <span className="pub-err-code">
                              Code {iss.code || "AMAZON_ERR"}
                            </span>
                            <code>{iss.attributeName || "general"}</code>
                          </div>
                          <p className="pub-issue-msg">{iss.message}</p>
                          {iss.suggestedFix && (
                            <p className="pub-issue-fix">
                              <strong>How to fix:</strong> {iss.suggestedFix}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>

                    <div className="pub-reopen-bar">
                      <p>
                        Per compliance rules, editing this listing requires
                        re-validation and explicit seller re-approval before
                        resubmitting.
                      </p>
                      <button
                        type="button"
                        className="pub-btn-reopen"
                        disabled={reopeningId === activeListing._id}
                        onClick={() =>
                          handleReopenAndRedirect(activeListing._id)
                        }
                      >
                        {reopeningId === activeListing._id ? (
                          <Loader2 size={14} className="pub-spin" />
                        ) : (
                          <Wrench size={14} />
                        )}
                        <span>Reopen, Fix &amp; Re-Validate</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Primary Action Bar */}
                <div className="pub-action-bar">
                  {activeListing.status === "APPROVED" && (
                    <button
                      type="button"
                      className="pub-btn-submit"
                      disabled={submittingId === activeListing._id}
                      onClick={() => submitListing(activeListing._id)}
                    >
                      {submittingId === activeListing._id ? (
                        <Loader2 size={15} className="pub-spin" />
                      ) : (
                        <Send size={15} />
                      )}
                      <span>
                        {submittingId === activeListing._id
                          ? "Submitting to Amazon SP-API..."
                          : "Submit Approved Listing to Amazon"}
                      </span>
                    </button>
                  )}

                  {["SUBMITTED", "PROCESSING"].includes(
                    activeListing.status
                  ) && (
                    <button
                      type="button"
                      className="pub-btn-poll"
                      disabled={pollingId === activeListing._id}
                      onClick={() => pollStatus(activeListing._id)}
                    >
                      {pollingId === activeListing._id ? (
                        <Loader2 size={15} className="pub-spin" />
                      ) : (
                        <RefreshCw size={15} />
                      )}
                      <span>
                        {pollingId === activeListing._id
                          ? "Polling Amazon Catalog Status..."
                          : "Check Amazon Processing Result Now"}
                      </span>
                    </button>
                  )}

                  {activeListing.status === "LISTED" && (
                    <div className="pub-listed-banner">
                      <CheckCircle2 size={17} />
                      <span>
                        Confirmed live on Amazon marketplace{" "}
                        <code>{activeListing.marketplaceId}</code>.
                      </span>
                      <a
                        href={`https://sellercentral.amazon.com/inventory?search=${encodeURIComponent(
                          activeListing.sku
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="pub-sc-link"
                      >
                        <span>Seller Central</span>
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>

                {/* FR-LIST-007: Complete Attempt & Status Transition Audit History */}
                <div className="pub-history-section">
                  <div className="pub-history-head">
                    <History size={14} />
                    <span className="pub-caps">
                      SUBMISSION &amp; STATUS TRANSITION AUDIT LOG
                    </span>
                  </div>

                  {loadingHistory ? (
                    <Skeleton height={80} />
                  ) : !historyData?.statusHistory?.length ? (
                    <p className="pub-sub">
                      No submission transitions recorded yet for this SKU.
                    </p>
                  ) : (
                    <div className="pub-history-list">
                      {historyData.statusHistory.map((h) => (
                        <div key={h._id} className="pub-history-row">
                          <div className="pub-hist-left">
                            <span className="pub-attempt-pill">
                              Attempt #{h.attemptNumber || 1}
                            </span>
                            <span className="pub-transition">
                              <code>{h.oldStatus}</code> →{" "}
                              <code>{h.newStatus}</code>
                            </span>
                          </div>

                          <span className="pub-hist-time">
                            <Clock size={12} />
                            {new Date(h.changedAt).toLocaleString()}
                          </span>

                          {h.note && <p className="pub-hist-note">{h.note}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        <StepFooter
          to="/dashboard"
          label="Finish & Return to Command Center"
          stepIndex={10}
          back={{
            to: "/dashboard/review",
            label: "Back to Seller Review",
          }}
        />
      </div>
    </AppShell>
  );
}