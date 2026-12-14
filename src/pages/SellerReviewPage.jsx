import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Info,
  Loader2,
  Lock,
  PackageCheck,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  ThumbsDown,
  ThumbsUp,
  Unlock,
  X,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useSellerReview } from "../context/SellerReviewContext.jsx";
import "./SellerReviewPage.css";

// Constants for status tabs in the seller review queue
const QUEUE_TABS = [
  { id: "", label: "Pending Review" },
  { id: "READY_FOR_REVIEW", label: "Ready" },
  { id: "VALIDATION_FAILED", label: "Needs Input" },
  { id: "APPROVED", label: "Approved" },
  { id: "REJECTED", label: "Rejected" },
];

// Utility function to format display values for missing fields, handling undefined, null, empty strings, and objects
function formatDisplayValue(val) {
  if (val === null || val === undefined || val === "") return "—";
  if (typeof val === "boolean") return val ? "Yes" : "No";
  if (Array.isArray(val)) return val.length ? val.join(" • ") : "—";
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

// FR-REV-003: Icon + Text badge (never relies on color alone)
function StatusBadge({ badge }) {
  if (!badge) return null;
  const code = badge.code || "AUTO_MAPPED";

  if (code === "NEEDS_INPUT") {
    return (
      <span className="rev-field-badge is-input">
        <Edit3 size={12} aria-hidden="true" />
        <span>{badge.text || "Needs input"}</span>
      </span>
    );
  }
  if (code === "NEEDS_REVIEW") {
    return (
      <span className="rev-field-badge is-review">
        <AlertTriangle size={12} aria-hidden="true" />
        <span>{badge.text || "Needs review"}</span>
      </span>
    );
  }
  return (
    <span className="rev-field-badge is-mapped">
      <CheckCircle2 size={12} aria-hidden="true" />
      <span>{badge.text || "Auto-mapped"}</span>
    </span>
  );
}
// SellerReviewPage component that displays the seller review dashboard with queue, inspector, and action controls
export default function SellerReviewPage() {
  const {
    queue,
    statusFilter,
    setStatusFilter,
    selectedListingId,
    setSelectedListingId,
    reviewDetails,
    approvalSummary,
    setApprovalSummary,
    loadingQueue,
    loadingDetails,
    savingField,
    loadingSummary,
    submittingDecision,
    error,
    actionError,
    feedback,
    loadQueue,
    saveFieldEdit,
    fetchApprovalSummary,
    submitDecision,
  } = useSellerReview();

  const [searchQuery, setSearchQuery] = useState("");
  const [attributeFilter, setAttributeFilter] = useState("all"); // "all" | "attention"
  const [draftValues, setDraftValues] = useState({});
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [unsavedNotice, setUnsavedNotice] = useState(null);

  // Load the initial queue when the component mounts
  useEffect(() => {
    loadQueue({ status: "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reset attribute sub-filter when switching to a different listing
  useEffect(() => {
    setAttributeFilter("all");
    setUnsavedNotice(null);
  }, [selectedListingId]);

  // Sync draft form values whenever active listing reviewDetails updates
  useEffect(() => {
    if (!reviewDetails?.fields) return;
    const nextDrafts = {};
    for (const f of reviewDetails.fields) {
      if (f.controlType === "list_text") {
        nextDrafts[f.field] = Array.isArray(f.currentValue)
          ? f.currentValue.join("\n")
          : String(f.currentValue || "");
      } else if (
        f.controlType === "dropdown" &&
        typeof f.currentValue === "boolean"
      ) {
        nextDrafts[f.field] = String(f.currentValue);
      } else {
        nextDrafts[f.field] =
          f.currentValue === null || f.currentValue === undefined
            ? ""
            : String(f.currentValue);
      }
    }
    setDraftValues(nextDrafts);
    setUnsavedNotice(null);
  }, [reviewDetails]);

  // Allow closing modals with Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape" && !submittingDecision) {
        if (approvalSummary) setApprovalSummary(null);
        if (rejectModalOpen) setRejectModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [approvalSummary, rejectModalOpen, submittingDecision, setApprovalSummary]);

  const filteredQueue = useMemo(() => {
    if (!searchQuery.trim()) return queue;
    const q = searchQuery.trim().toLowerCase();
    return queue.filter((item) => {
      const title = (
        item.candidatePayload?.item_name ||
        item.productId?.title ||
        ""
      ).toLowerCase();
      const sku = (item.sku || "").toLowerCase();
      const pt = (item.productType || "").toLowerCase();
      return title.includes(q) || sku.includes(q) || pt.includes(q);
    });
  }, [queue, searchQuery]);

  const attentionCount = useMemo(() => {
    return (reviewDetails?.fields || []).filter(
      (f) =>
        f.statusBadge?.code === "NEEDS_INPUT" ||
        f.statusBadge?.code === "NEEDS_REVIEW"
    ).length;
  }, [reviewDetails]);

  // Track any edited fields that haven't been saved yet
  const dirtyFields = useMemo(() => {
    return (reviewDetails?.fields || []).filter((f) => {
      const currentDraft = draftValues[f.field] ?? "";
      const normalizedCurrent =
        f.controlType === "list_text" && Array.isArray(f.currentValue)
          ? f.currentValue.join("\n")
          : f.currentValue === null || f.currentValue === undefined
          ? ""
          : String(f.currentValue);
      return currentDraft !== normalizedCurrent;
    });
  }, [reviewDetails, draftValues]);

  const visibleFields = useMemo(() => {
    const fields = reviewDetails?.fields || [];
    if (attributeFilter === "attention") {
      return fields.filter(
        (f) =>
          f.statusBadge?.code === "NEEDS_INPUT" ||
          f.statusBadge?.code === "NEEDS_REVIEW"
      );
    }
    return fields;
  }, [reviewDetails, attributeFilter]);

  const handleTabChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadQueue({ status: nextStatus });
  };

  const handleDraftChange = (fieldKey, value) => {
    setUnsavedNotice(null);
    setDraftValues((prev) => ({ ...prev, [fieldKey]: value }));
  };

  // Convert plain form input into exact typed value expected by backend validation
  const coerceFieldValue = (fieldObj, rawDraft) => {
    if (fieldObj.controlType === "number") {
      if (rawDraft === "" || rawDraft === null) return "";
      const num = Number(rawDraft);
      return Number.isNaN(num) ? rawDraft : num;
    }
    if (fieldObj.controlType === "list_text") {
      return String(rawDraft || "")
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
    }
    if (fieldObj.controlType === "dropdown" && Array.isArray(fieldObj.options)) {
      const matched = fieldObj.options.find(
        (opt) => String(opt.value) === String(rawDraft)
      );
      if (matched) return matched.value;
    }
    return typeof rawDraft === "string" ? rawDraft.trim() : rawDraft;
  };

  const handleSaveSingleField = async (fieldObj) => {
    if (!reviewDetails?.listingId) return;
    setUnsavedNotice(null);
    const typedValue = coerceFieldValue(fieldObj, draftValues[fieldObj.field]);
    await saveFieldEdit({
      listingId: reviewDetails.listingId,
      field: fieldObj.field,
      newValue: typedValue,
      label: fieldObj.label,
    });
  };

  const handleOpenApprovalModal = async () => {
    if (!reviewDetails?.listingId) return;
    if (dirtyFields.length > 0) {
      const names = dirtyFields.map((f) => f.label).join(", ");
      setUnsavedNotice(
        `Please save your unsaved edit(s) first (${names}) before opening the approval summary.`
      );
      return;
    }
    setUnsavedNotice(null);
    await fetchApprovalSummary(reviewDetails.listingId);
  };

  const handleConfirmApprove = async () => {
    if (!reviewDetails?.listingId) return;
    await submitDecision({
      listingId: reviewDetails.listingId,
      decision: "APPROVED",
    });
  };

  const handleConfirmReject = async (e) => {
    e.preventDefault();
    if (!reviewDetails?.listingId) return;
    await submitDecision({
      listingId: reviewDetails.listingId,
      decision: "REJECTED",
      rejectionReason: rejectionReason.trim() || undefined,
    });
    setRejectModalOpen(false);
    setRejectionReason("");
  };

  const canApproveCurrent =
    reviewDetails?.canApprove === true &&
    reviewDetails?.status === "READY_FOR_REVIEW";

  const isAlreadyDecided =
    reviewDetails?.status === "APPROVED" || reviewDetails?.status === "REJECTED";

  return (
    <AppShell
      title="Seller Review & Approval"
      breadcrumb={["Pipeline", "Step 9", "Seller review"]}
    >
      <div className="rev-page">
        {/* Top Header */}
        <div className="rev-top-bar">
          <div>
            <div className="rev-title-row">
              <p className="rev-eyebrow">
                Module 8 · Non-Technical Seller Verification &amp; Sign-Off
              </p>
              {reviewDetails?.productVersion && (
                <span className="rev-version-pill">
                  <ShieldCheck size={12} />
                  Version {reviewDetails.productVersion}
                </span>
              )}
            </div>
            <p className="rev-sub">
              Compare Shopify original values against AI-mapped attributes,
              adjust any field inline if needed, and explicitly approve each
              listing before Amazon submission.
            </p>
          </div>
        </div>

        {/* Success / Error Feedback Banners */}
        {feedback && (
          <div className="rev-banner rev-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="rev-banner rev-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="rev-banner-text">{error}</span>
            <button
              type="button"
              className="rev-btn-ghost"
              onClick={() => loadQueue({ status: statusFilter })}
            >
              <RotateCcw size={13} /> Retry
            </button>
          </div>
        )}

        {/* 2-Column Workspace */}
        <section className="rev-workspace">
          {/* LEFT PANEL: STICKY REVIEW QUEUE */}
          <div className="rev-card rev-list-panel">
            <div className="rev-list-head">
              <div>
                <p className="rev-caps">SELLER REVIEW QUEUE</p>
                <p className="rev-sub">Select a product to inspect &amp; sign off</p>
              </div>
              <span className="rev-count-tag">{filteredQueue.length} items</span>
            </div>

            <div className="rev-filter-bar">
              <div className="rev-filter-pills">
                {QUEUE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`rev-filter-chip ${
                      statusFilter === tab.id ? "is-active" : ""
                    }`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="rev-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search product title or SKU..."
                />
              </div>
            </div>

            {loadingQueue && queue.length === 0 ? (
              <div className="rev-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={68} />
                ))}
              </div>
            ) : filteredQueue.length === 0 ? (
              <div className="rev-empty">
                <PackageCheck size={22} />
                <p>No listings found in this review queue filter.</p>
              </div>
            ) : (
              <div
                className={`rev-product-list ${
                  loadingQueue ? "is-refreshing" : ""
                }`}
              >
                {filteredQueue.map((item) => {
                  const isSelected =
                    String(item._id) === String(selectedListingId);
                  const title =
                    item.candidatePayload?.item_name ||
                    item.productId?.title ||
                    item.sku;
                  const img =
                    item.candidatePayload?.main_image_url ||
                    item.productId?.imageUrl;

                  return (
                    <button
                      key={item._id}
                      type="button"
                      className={`rev-product-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() => setSelectedListingId(item._id)}
                    >
                      {img ? (
                        <img
                          src={img}
                          alt={title}
                          className="rev-thumb"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <div className="rev-thumb-placeholder">
                          <Store size={15} />
                        </div>
                      )}

                      <div className="rev-product-meta">
                        <strong className="truncate">{title}</strong>
                        <small>
                          {item.sku} · <code>{item.productType}</code>
                        </small>
                      </div>

                      <span
                        className={`rev-status-pill ${
                          item.status === "APPROVED"
                            ? "is-approved"
                            : item.status === "REJECTED"
                            ? "is-rejected"
                            : item.status === "READY_FOR_REVIEW"
                            ? "is-ready"
                            : "is-failed"
                        }`}
                      >
                        {item.status === "APPROVED"
                          ? "Approved"
                          : item.status === "REJECTED"
                          ? "Rejected"
                          : item.status === "READY_FOR_REVIEW"
                          ? "Ready"
                          : "Needs Input"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: NON-TECHNICAL REVIEW & PROVENANCE INSPECTOR */}
          <div
            className={`rev-card rev-inspector-panel ${
              loadingDetails ? "is-refreshing" : ""
            }`}
          >
            {loadingDetails && !reviewDetails ? (
              <div className="rev-skel-stack">
                <Skeleton height={90} />
                <Skeleton height={160} />
                <Skeleton height={220} />
              </div>
            ) : !reviewDetails ? (
              <div className="rev-empty">
                <p>Select a listing from the queue to begin seller review.</p>
              </div>
            ) : (
              <>
                {/* FR-REV-001: Product Header with Image, Title, SKU & Decision Status */}
                <div className="rev-product-banner">
                  {reviewDetails.header?.imageUrl ? (
                    <img
                      src={reviewDetails.header.imageUrl}
                      alt={reviewDetails.header.title}
                      className="rev-hero-img"
                    />
                  ) : (
                    <div className="rev-hero-placeholder">
                      <Store size={24} />
                    </div>
                  )}

                  <div className="rev-hero-info">
                    <div className="rev-hero-top">
                      <h3>{reviewDetails.header?.title}</h3>
                      <span
                        className={`rev-gate-badge ${
                          reviewDetails.status === "APPROVED"
                            ? "is-approved"
                            : reviewDetails.status === "REJECTED"
                            ? "is-rejected"
                            : canApproveCurrent
                            ? "is-unlocked"
                            : "is-locked"
                        }`}
                      >
                        {reviewDetails.status === "APPROVED" ? (
                          <>
                            <CheckCircle2 size={12} /> Approved &amp; Released
                          </>
                        ) : reviewDetails.status === "REJECTED" ? (
                          <>
                            <ThumbsDown size={12} /> Rejected
                          </>
                        ) : canApproveCurrent ? (
                          <>
                            <Unlock size={12} /> Ready for Sign-Off
                          </>
                        ) : (
                          <>
                            <Lock size={12} /> Approval Locked
                          </>
                        )}
                      </span>
                    </div>

                    <div className="rev-hero-meta">
                      <span>
                        SKU: <code>{reviewDetails.sku}</code>
                      </span>
                      <span>
                        Category: <code>{reviewDetails.productType}</code>
                      </span>
                      <span>
                        Marketplace: <code>{reviewDetails.marketplaceId}</code>
                      </span>
                      <span>
                        Edits Applied:{" "}
                        <strong>
                          {reviewDetails.reviewAudit?.totalSellerEdits || 0}
                        </strong>
                      </span>
                    </div>
                  </div>
                </div>

                {/* Action / Unsaved Edit Alerts */}
                {actionError && (
                  <div className="rev-banner rev-banner--error" role="alert">
                    <AlertCircle size={16} />
                    <span className="rev-banner-text">{actionError}</span>
                  </div>
                )}

                {unsavedNotice && (
                  <div className="rev-banner rev-banner--warn" role="alert">
                    <AlertTriangle size={16} />
                    <span className="rev-banner-text">{unsavedNotice}</span>
                  </div>
                )}

                {/* FR-REV-002 to FR-REV-005: Plain-English Attribute Cards with Provenance */}
                <div className="rev-fields-section">
                  <div className="rev-fields-head">
                    <div>
                      <p className="rev-caps">
                        LISTING ATTRIBUTES &amp; SOURCE COMPARISON
                      </p>
                      <span className="rev-sub">
                        Seller edits are saved separately from Shopify &amp; AI
                        suggestions
                      </span>
                    </div>

                    <div className="rev-attr-filter-pills">
                      <button
                        type="button"
                        className={`rev-filter-chip ${
                          attributeFilter === "all" ? "is-active" : ""
                        }`}
                        onClick={() => setAttributeFilter("all")}
                      >
                        All ({(reviewDetails.fields || []).length})
                      </button>
                      <button
                        type="button"
                        className={`rev-filter-chip ${
                          attributeFilter === "attention" ? "is-active" : ""
                        }`}
                        onClick={() => setAttributeFilter("attention")}
                      >
                        Needs Attention ({attentionCount})
                      </button>
                    </div>
                  </div>

                  {visibleFields.length === 0 ? (
                    <div className="rev-empty">
                      <CheckCircle2 size={20} />
                      <p>No attributes need attention on this listing.</p>
                    </div>
                  ) : (
                    <div className="rev-field-cards">
                      {visibleFields.map((f) => {
                        const currentDraft = draftValues[f.field] ?? "";
                        const normalizedCurrent =
                          f.controlType === "list_text" &&
                          Array.isArray(f.currentValue)
                            ? f.currentValue.join("\n")
                            : f.currentValue === null ||
                              f.currentValue === undefined
                            ? ""
                            : String(f.currentValue);
                        const isDirty = currentDraft !== normalizedCurrent;

                        return (
                          <div
                            key={f.field}
                            className={`rev-attr-card ${
                              f.statusBadge?.code === "NEEDS_INPUT"
                                ? "is-error"
                                : f.statusBadge?.code === "NEEDS_REVIEW"
                                ? "is-warn"
                                : ""
                            }`}
                          >
                            {/* Top Row: Plain Label + Icon+Text Status Badge */}
                            <div className="rev-attr-top">
                              <div className="rev-attr-label-group">
                                <strong>{f.label}</strong>
                                {f.provenance?.isEditedBySeller && (
                                  <span className="rev-edited-tag">
                                    Seller Edited
                                  </span>
                                )}
                                {isDirty && (
                                  <span className="rev-unsaved-tag">
                                    Unsaved
                                  </span>
                                )}
                              </div>
                              <StatusBadge badge={f.statusBadge} />
                            </div>

                            {/* FR-REV-005: Separate Provenance Strip (Shopify vs AI vs Seller) */}
                            <div className="rev-provenance-strip">
                              <div className="rev-prov-item">
                                <span className="rev-prov-lbl">
                                  Shopify Original:
                                </span>
                                <span className="rev-prov-val">
                                  {formatDisplayValue(
                                    f.provenance?.shopifyValue
                                  )}
                                </span>
                              </div>

                              <div className="rev-prov-item">
                                <span className="rev-prov-lbl">
                                  <Sparkles size={11} /> AI Suggested:
                                </span>
                                <span className="rev-prov-val">
                                  {formatDisplayValue(
                                    f.provenance?.aiSuggestedValue
                                  )}
                                </span>
                              </div>

                              {f.provenance?.isEditedBySeller && (
                                <div className="rev-prov-item is-seller">
                                  <span className="rev-prov-lbl">
                                    Seller Override:
                                  </span>
                                  <span className="rev-prov-val">
                                    {formatDisplayValue(
                                      f.provenance?.sellerCorrectedValue
                                    )}
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Plain Form Control */}
                            <div className="rev-attr-control">
                              {f.controlType === "dropdown" &&
                              Array.isArray(f.options) ? (
                                <select
                                  value={currentDraft}
                                  onChange={(e) =>
                                    handleDraftChange(f.field, e.target.value)
                                  }
                                >
                                  {f.options.map((opt) => (
                                    <option
                                      key={String(opt.value)}
                                      value={String(opt.value)}
                                    >
                                      {opt.label}
                                    </option>
                                  ))}
                                </select>
                              ) : f.controlType === "textarea" ||
                                f.controlType === "list_text" ? (
                                <textarea
                                  rows={f.controlType === "list_text" ? 2 : 2}
                                  value={currentDraft}
                                  onChange={(e) =>
                                    handleDraftChange(f.field, e.target.value)
                                  }
                                />
                              ) : (
                                <input
                                  type={
                                    f.controlType === "number"
                                      ? "number"
                                      : "text"
                                  }
                                  step={
                                    f.field === "standard_price"
                                      ? "0.01"
                                      : undefined
                                  }
                                  value={currentDraft}
                                  onChange={(e) =>
                                    handleDraftChange(f.field, e.target.value)
                                  }
                                />
                              )}

                              <button
                                type="button"
                                className={`rev-btn-save-sm ${
                                  isDirty ? "is-highlighted" : ""
                                }`}
                                disabled={
                                  savingField === f.field ||
                                  (!isDirty &&
                                    f.statusBadge?.code !== "NEEDS_INPUT")
                                }
                                onClick={() => handleSaveSingleField(f)}
                              >
                                {savingField === f.field ? (
                                  <Loader2 size={13} className="rev-spin" />
                                ) : (
                                  <Save size={13} />
                                )}
                                <span>
                                  {savingField === f.field
                                    ? "Saving..."
                                    : "Save"}
                                </span>
                              </button>
                            </div>

                            {/* FR-REV-004: Short AI & Validation Rationale */}
                            {Array.isArray(f.reasons) &&
                              f.reasons.length > 0 && (
                                <div className="rev-reasons-list">
                                  {f.reasons.map((r, idx) => (
                                    <p key={idx} className="rev-reason-line">
                                      <Info size={12} />
                                      <span>{r}</span>
                                    </p>
                                  ))}
                                </div>
                              )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* FR-REV-007: Audit Metadata if Already Approved/Rejected */}
                {isAlreadyDecided && reviewDetails.reviewAudit?.reviewedAt && (
                  <div className="rev-audit-box">
                    <History size={15} />
                    <span>
                      Decision:{" "}
                      <strong>{reviewDetails.reviewAudit.decision}</strong> ·
                      Version <code>{reviewDetails.productVersion}</code> ·
                      Recorded at{" "}
                      <Clock
                        size={12}
                        style={{ display: "inline", verticalAlign: "-2px" }}
                      />{" "}
                      {new Date(
                        reviewDetails.reviewAudit.reviewedAt
                      ).toLocaleString()}
                    </span>
                  </div>
                )}

                {/* Sticky Bottom Explicit Seller Decision Bar */}
                <div className="rev-decision-bar">
                  <button
                    type="button"
                    className="rev-btn-reject"
                    disabled={
                      submittingDecision || reviewDetails.status === "REJECTED"
                    }
                    onClick={() => setRejectModalOpen(true)}
                  >
                    <ThumbsDown size={15} />
                    <span>
                      {reviewDetails.status === "REJECTED"
                        ? "Listing Rejected"
                        : "Reject Listing"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className="rev-btn-approve"
                    disabled={
                      !canApproveCurrent ||
                      loadingSummary ||
                      submittingDecision
                    }
                    title={
                      canApproveCurrent
                        ? "Review final key values and approve for Amazon submission"
                        : "Resolve all blocking issues before approving"
                    }
                    onClick={handleOpenApprovalModal}
                  >
                    {loadingSummary ? (
                      <Loader2 size={15} className="rev-spin" />
                    ) : (
                      <ThumbsUp size={15} />
                    )}
                    <span>
                      {reviewDetails.status === "APPROVED"
                        ? "Approved for Submission"
                        : "Review Summary & Approve"}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Queue Status Hint */}
        <div className="rev-gate-summary">
          <span>
            Switch to the <strong>Approved</strong> queue tab above to view all
            listings released for Step 10 Amazon Submission.
          </span>
        </div>

        <StepFooter
          to="/dashboard/publish"
          label="Continue to Amazon Submission"
          stepIndex={9}
          back={{
            to: "/dashboard/validate",
            label: "Back to Validation Gate",
          }}
        />
      </div>

      {/* FR-REV-008: Final Pre-Approval Summary Confirmation Modal (Viewport-Constrained & Scrollable) */}
      {approvalSummary && (
        <div
          className="rev-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rev-modal-title"
          onClick={() => {
            if (!submittingDecision) setApprovalSummary(null);
          }}
        >
          <div className="rev-modal" onClick={(e) => e.stopPropagation()}>
            <div className="rev-modal-head">
              <div>
                <p className="rev-caps">FINAL PRE-APPROVAL SUMMARY (FR-REV-008)</p>
                <h3 id="rev-modal-title">
                  Confirm Listing Release for Amazon Submission
                </h3>
              </div>
              <button
                type="button"
                className="rev-icon-close"
                disabled={submittingDecision}
                onClick={() => setApprovalSummary(null)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="rev-modal-body">
              <div className="rev-modal-product">
                {approvalSummary.imageUrl && (
                  <img
                    src={approvalSummary.imageUrl}
                    alt={approvalSummary.sku}
                    className="rev-modal-img"
                  />
                )}
                <div>
                  <p className="rev-modal-sku">
                    SKU: <code>{approvalSummary.sku}</code> · Marketplace:{" "}
                    <code>{approvalSummary.marketplaceId}</code>
                  </p>
                  <p className="rev-modal-ver">
                    Product Version:{" "}
                    <strong>{approvalSummary.productVersion}</strong> · Seller
                    Edits Applied:{" "}
                    <strong>{approvalSummary.totalSellerEditsApplied}</strong>
                  </p>
                </div>
              </div>

              <div className="rev-summary-table">
                {(approvalSummary.keyValues || []).map((kv) => (
                  <div key={kv.field} className="rev-summary-row">
                    <span className="rev-summary-lbl">{kv.label}</span>
                    <strong className="rev-summary-val">
                      {formatDisplayValue(kv.value)}
                    </strong>
                  </div>
                ))}
              </div>

              <p className="rev-modal-note">
                By confirming, your user ID, timestamp, and product version{" "}
                <code>{approvalSummary.productVersion}</code> will be recorded in
                the audit trail and this listing will be unlocked for Amazon
                submission.
              </p>
            </div>

            <div className="rev-modal-actions">
              <button
                type="button"
                className="rev-btn-ghost"
                disabled={submittingDecision}
                onClick={() => setApprovalSummary(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rev-btn-approve"
                disabled={submittingDecision}
                onClick={handleConfirmApprove}
              >
                {submittingDecision ? (
                  <Loader2 size={15} className="rev-spin" />
                ) : (
                  <CheckCircle2 size={15} />
                )}
                <span>
                  {submittingDecision
                    ? "Recording Approval..."
                    : "Confirm & Approve Listing"}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Listing Modal */}
      {rejectModalOpen && (
        <div
          className="rev-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="rev-reject-title"
          onClick={() => {
            if (!submittingDecision) setRejectModalOpen(false);
          }}
        >
          <form
            className="rev-modal"
            onSubmit={handleConfirmReject}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rev-modal-head">
              <div>
                <p className="rev-caps">HOLD FROM AMAZON SUBMISSION</p>
                <h3 id="rev-reject-title">Reject Listing</h3>
              </div>
              <button
                type="button"
                className="rev-icon-close"
                disabled={submittingDecision}
                onClick={() => setRejectModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <div className="rev-modal-body">
              <div className="rev-field">
                <label>Rejection Reason (optional)</label>
                <textarea
                  rows={3}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="e.g. Need updated supplier product photos before publishing..."
                />
              </div>
            </div>

            <div className="rev-modal-actions">
              <button
                type="button"
                className="rev-btn-ghost"
                disabled={submittingDecision}
                onClick={() => setRejectModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rev-btn-reject-solid"
                disabled={submittingDecision}
              >
                {submittingDecision ? (
                  <Loader2 size={15} className="rev-spin" />
                ) : (
                  <ThumbsDown size={15} />
                )}
                <span>Confirm Rejection</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}