import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CloudCog,
  Code2,
  History,
  Loader2,
  Lock,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Unlock,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useValidation } from "../context/ValidationContext.jsx";
import { VALIDATION_SCHEMA_VERSION } from "../api/validationService.js";
import "./ValidationPage.css";

const STATUS_TABS = [
  { id: "", label: "All" },
  { id: "VALIDATION_FAILED", label: "Failed" },
  { id: "READY_FOR_REVIEW", label: "Ready for Review" },
  { id: "TRANSFORMED", label: "Pending" },
];

const PRODUCT_TYPE_OPTIONS = [
  "DEFAULT",
  "SHIRT",
  "SHOES",
  "ELECTRONICS",
  "HEADPHONES",
  "BACKPACK",
  "LAMP",
  "WATCH_BAND",
  "WEARABLE_COMPUTER",
];

const CONDITION_OPTIONS = [
  "new_new",
  "used_like_new",
  "used_very_good",
  "used_good",
  "refurbished",
];

const POWER_SOURCE_OPTIONS = [
  "",
  "battery_powered",
  "corded_electric",
  "usb_powered",
  "manual",
];

function ensureValidImageExt(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) {
    return "https://images.unsplash.com/photo-1505740420928-5e560c06d30e.jpg";
  }
  if (/^https?:\/\/.+\.(jpg|jpeg|png|webp)(\?.*)?$/i.test(trimmed)) {
    return trimmed;
  }
  const [base, query] = trimmed.split("?");
  const cleanBase = base.replace(/\/+$/, "");
  return query ? `${cleanBase}.jpg?${query}` : `${cleanBase}.jpg`;
}

export default function ValidationPage() {
  const navigate = useNavigate();
  const {
    metrics,
    listings,
    statusFilter,
    setStatusFilter,
    checkAmazonApi,
    setCheckAmazonApi,
    selectedListingId,
    setSelectedListingId,
    reportHistory,
    loadingReport,
    loadingOverview,
    runningBatch,
    revalidatingSingle,
    savingEdit,
    error,
    errorType,
    actionError,
    feedback,
    loadOverview,
    triggerWorkspaceValidation,
    revalidateSingle,
    editFieldAndRevalidate,
  } = useValidation();

  const [searchQuery, setSearchQuery] = useState("");
  const [showPayloadJson, setShowPayloadJson] = useState(false);

  const [formState, setFormState] = useState({
    productType: "DEFAULT",
    item_name: "",
    brand: "",
    external_product_id: "",
    standard_price: "",
    currency: "USD",
    quantity: "",
    main_image_url: "",
    product_description: "",
    condition_type: "new_new",
    condition_note: "",
    bullet_points_text: "",
    size: "",
    color: "",
    material_type: "",
    outer_material_type: "",
    department_name: "",
    model_number: "",
    manufacturer: "",
    is_batteries_required: false,
    battery_type: "",
    number_of_batteries: "",
    power_source_type: "",
    voltage: "",
  });

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await loadOverview({ status: "" });
      if (!active) return;
      if (
        res.metrics?.pendingValidation > 0 &&
        res.metrics?.readyForReview === 0 &&
        res.metrics?.validationFailed === 0
      ) {
        await triggerWorkspaceValidation();
      }
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeListing = useMemo(() => {
    return (
      listings.find(
        (l) => String(l._id || l.listingId) === String(selectedListingId)
      ) || null
    );
  }, [listings, selectedListingId]);

  useEffect(() => {
    if (!activeListing) return;
    const p = activeListing.candidatePayload || {};
    setFormState({
      productType: activeListing.productType || "DEFAULT",
      item_name: p.item_name ?? "",
      brand: p.brand ?? "",
      external_product_id: p.external_product_id ?? "",
      standard_price: p.standard_price ?? "",
      currency: p.currency || "USD",
      quantity: p.quantity ?? 0,
      main_image_url: p.main_image_url ?? "",
      product_description: p.product_description ?? "",
      condition_type: p.condition_type || "new_new",
      condition_note: p.condition_note ?? "",
      bullet_points_text: Array.isArray(p.bullet_points)
        ? p.bullet_points.join("\n")
        : "",
      size: p.size ?? "",
      color: p.color ?? "",
      material_type: p.material_type ?? "",
      outer_material_type: p.outer_material_type ?? "",
      department_name: p.department_name ?? "",
      model_number: p.model_number ?? "",
      manufacturer: p.manufacturer ?? "",
      is_batteries_required:
        p.is_batteries_required === true || p.is_batteries_required === "true",
      battery_type: p.battery_type ?? "",
      number_of_batteries: p.number_of_batteries ?? "",
      power_source_type: p.power_source_type ?? "",
      voltage: p.voltage ?? "",
    });
  }, [activeListing]);

  const filteredListings = useMemo(() => {
    if (!searchQuery.trim()) return listings;
    const q = searchQuery.trim().toLowerCase();
    return listings.filter((item) => {
      const title = (
        item.candidatePayload?.item_name ||
        item.title ||
        ""
      ).toLowerCase();
      const sku = (item.sku || "").toLowerCase();
      const pt = (item.productType || "").toLowerCase();
      return title.includes(q) || sku.includes(q) || pt.includes(q);
    });
  }, [listings, searchQuery]);

  const handleTabChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadOverview({ status: nextStatus });
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const buildPayloadFromForm = (overrides = {}) => {
    const merged = { ...formState, ...overrides };
    const bulletPoints = merged.bullet_points_text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    const parsedPrice = parseFloat(merged.standard_price);
    const parsedQty = parseInt(merged.quantity, 10);

    return {
      productType: merged.productType,
      updatedFields: {
        item_name: merged.item_name.trim(),
        brand: merged.brand.trim(),
        external_product_id: merged.external_product_id.trim(),
        standard_price: Number.isNaN(parsedPrice)
          ? merged.standard_price
          : parsedPrice,
        currency: merged.currency.trim().toUpperCase(),
        quantity: Number.isNaN(parsedQty) ? merged.quantity : parsedQty,
        main_image_url: merged.main_image_url.trim(),
        product_description: merged.product_description.trim(),
        condition_type: merged.condition_type,
        condition_note: merged.condition_note.trim(),
        bullet_points: bulletPoints,
        size: merged.size.trim(),
        color: merged.color.trim(),
        material_type: merged.material_type.trim(),
        outer_material_type: merged.outer_material_type.trim(),
        department_name: merged.department_name.trim(),
        model_number: merged.model_number.trim(),
        manufacturer: merged.manufacturer.trim(),
        is_batteries_required: Boolean(merged.is_batteries_required),
        battery_type: merged.battery_type.trim(),
        number_of_batteries: merged.number_of_batteries
          ? Number(merged.number_of_batteries) || merged.number_of_batteries
          : "",
        power_source_type: merged.power_source_type.trim(),
        voltage: merged.voltage.trim(),
      },
    };
  };

  const handleSaveAndRevalidate = async (e) => {
    e.preventDefault();
    if (!activeListing) return;
    const listingId = activeListing._id || activeListing.listingId;
    const { updatedFields, productType } = buildPayloadFromForm();
    await editFieldAndRevalidate({ listingId, updatedFields, productType });
  };

  // 1-Click Suggested Fix for common schema issues
  const handleQuickFixIssue = async (issue) => {
    if (!activeListing) return;
    const listingId = activeListing._id || activeListing.listingId;
    const overrides = {};

    if (issue.field === "main_image_url") {
      overrides.main_image_url = ensureValidImageExt(formState.main_image_url);
    } else if (issue.ruleCode === "COND_BRANDED_GTIN") {
      overrides.brand = "Generic";
    } else if (issue.field === "currency") {
      overrides.currency = "USD";
    } else if (issue.field === "bullet_points") {
      const existing = formState.bullet_points_text
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      while (existing.length < 3) {
        existing.push(
          `Durable premium quality ${
            formState.item_name || "product"
          } engineered for everyday performance.`
        );
      }
      overrides.bullet_points_text = existing.join("\n");
    } else {
      return;
    }

    setFormState((prev) => ({ ...prev, ...overrides }));
    const { updatedFields, productType } = buildPayloadFromForm(overrides);
    await editFieldAndRevalidate({ listingId, updatedFields, productType });
  };

  const handleNextListing = () => {
    if (filteredListings.length <= 1) return;
    const idx = filteredListings.findIndex(
      (l) => String(l._id || l.listingId) === String(selectedListingId)
    );
    const next = filteredListings[(idx + 1) % filteredListings.length];
    setSelectedListingId(next._id || next.listingId);
  };

  const latestReport = activeListing?.latestValidationId || null;
  const localIssues = latestReport?.localIssues || [];
  const amazonIssues = latestReport?.amazonIssues || [];
  const allIssues = [...localIssues, ...amazonIssues];

  const fieldErrorMap = useMemo(() => {
    const map = {};
    for (const issue of allIssues) {
      if (issue.severity === "error" && !map[issue.field]) {
        map[issue.field] = issue.reason;
      }
    }
    return map;
  }, [allIssues]);

  const showGtinField =
    Boolean(fieldErrorMap.external_product_id) ||
    (formState.brand.trim() !== "" &&
      formState.brand.trim().toLowerCase() !== "generic") ||
    Boolean(formState.external_product_id);

  const showConditionNote =
    Boolean(fieldErrorMap.condition_note) ||
    formState.condition_type !== "new_new" ||
    Boolean(formState.condition_note);

  const isElectronics =
    formState.productType.toUpperCase() === "ELECTRONICS" ||
    Boolean(fieldErrorMap.model_number) ||
    Boolean(fieldErrorMap.manufacturer) ||
    Boolean(fieldErrorMap.voltage);

  const showCategoryFields =
    ["SHIRT", "SHOES", "ELECTRONICS"].includes(
      formState.productType.toUpperCase()
    ) ||
    Boolean(fieldErrorMap.size) ||
    Boolean(fieldErrorMap.color) ||
    Boolean(fieldErrorMap.material_type) ||
    Boolean(fieldErrorMap.outer_material_type) ||
    Boolean(fieldErrorMap.department_name) ||
    isElectronics;

  const canQuickFix = (issue) =>
    issue.field === "main_image_url" ||
    issue.ruleCode === "COND_BRANDED_GTIN" ||
    issue.field === "currency" ||
    issue.field === "bullet_points";

  return (
    <AppShell
      title="Validation Gate"
      breadcrumb={["Pipeline", "Step 8", "Validation gate"]}
    >
      <div className="val-page">
        {/* Top Action Bar */}
        <div className="val-top-bar">
          <div>
            <div className="val-title-row">
              <p className="val-eyebrow">
                Module 7 · Pre-Approval SP-API Schema &amp; Conditional Gate
              </p>
              <span className="val-schema-pill">
                <ShieldCheck size={12} />
                Schema {VALIDATION_SCHEMA_VERSION}
              </span>
            </div>
            <p className="val-sub">
              Enforces mandatory attributes, formats, marketplace currency, and
              conditional rules. Listings remain locked (
              <code>canApprove: false</code>) until 0 blocking errors remain.
            </p>
          </div>

          <div className="val-top-actions">
            <label
              className="val-api-toggle"
              title="Also query Amazon SP-API Definitions 2020-09-01 endpoint"
            >
              <input
                type="checkbox"
                checked={checkAmazonApi}
                onChange={(e) => setCheckAmazonApi(e.target.checked)}
              />
              <CloudCog size={14} />
              <span>Amazon SP-API Check</span>
            </label>

            <button
              type="button"
              className="val-btn-primary"
              onClick={triggerWorkspaceValidation}
              disabled={runningBatch}
            >
              {runningBatch ? (
                <Loader2 size={15} className="val-spin" />
              ) : (
                <Play size={15} />
              )}
              <span>
                {runningBatch ? "Validating..." : "Run Workspace Validation"}
              </span>
            </button>
          </div>
        </div>

        {/* Success Feedback Banner */}
        {feedback && (
          <div className="val-banner val-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {/* Top-Level API / Exception Error Banner */}
        {error && (
          <div className="val-banner val-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="val-banner-text">{error}</span>

            {errorType === "no_candidates" ? (
              <button
                type="button"
                className="val-btn-ghost"
                onClick={() => navigate("/dashboard/transform")}
              >
                <Sliders size={14} /> Go to Rule Transformation
              </button>
            ) : (
              <button
                type="button"
                className="val-btn-ghost"
                onClick={() => loadOverview({ status: statusFilter })}
              >
                <RotateCcw size={13} /> Retry
              </button>
            )}
          </div>
        )}

        {/* 4-Card Gate KPI Strip */}
        <section className="val-kpi-grid">
          <div className="val-card val-kpi-card">
            <span className="val-caps">READY FOR REVIEW</span>
            <strong className="txt-green">{metrics.readyForReview}</strong>
            <small>
              <code>canApprove: true</code> · 0 blocking errors
            </small>
          </div>

          <div className="val-card val-kpi-card">
            <span className="val-caps">VALIDATION FAILED</span>
            <strong className="txt-red">{metrics.validationFailed}</strong>
            <small>
              <code>canApprove: false</code> · Blocking errors found
            </small>
          </div>

          <div className="val-card val-kpi-card">
            <span className="val-caps">PENDING VALIDATION</span>
            <strong className="txt-amber">{metrics.pendingValidation}</strong>
            <small>
              In <code>TRANSFORMED</code> state awaiting gate check
            </small>
          </div>

          <div className="val-card val-kpi-card">
            <span className="val-caps">GATE POLICY (FR-VAL-007)</span>
            <strong>Strict Zero-Error</strong>
            <small>AI confidence never bypasses blocking rules</small>
          </div>
        </section>

        {/* Main 2-Column Split Workspace */}
        <section className="val-workspace">
          {/* LEFT PANEL: VALIDATION QUEUE */}
          <div className="val-card val-list-panel">
            <div className="val-list-head">
              <div>
                <p className="val-caps">CANDIDATE VALIDATION QUEUE</p>
                <p className="val-sub">
                  Select a listing to inspect blocking errors &amp; repair fields
                </p>
              </div>
              <span className="val-count-tag">
                {filteredListings.length} items
              </span>
            </div>

            <div className="val-filter-bar">
              <div className="val-filter-pills">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`val-filter-chip ${
                      statusFilter === tab.id ? "is-active" : ""
                    }`}
                    onClick={() => handleTabChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="val-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, title, or productType..."
                />
              </div>
            </div>

            {loadingOverview ? (
              <div className="val-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={68} />
                ))}
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="val-empty">
                <ShieldAlert size={22} />
                <p>No listings found for the selected validation filter.</p>
              </div>
            ) : (
              <div className="val-product-list">
                {filteredListings.map((item) => {
                  const id = item._id || item.listingId;
                  const isSelected = String(id) === String(selectedListingId);
                  const rep = item.latestValidationId;
                  const errCount = rep?.blockingErrorCount ?? 0;
                  const warnCount = rep?.warningCount ?? 0;
                  const title =
                    item.candidatePayload?.item_name || item.title || item.sku;

                  return (
                    <button
                      key={id}
                      type="button"
                      className={`val-product-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() => setSelectedListingId(id)}
                    >
                      <div className="val-product-meta">
                        <strong className="truncate">{title}</strong>
                        <small>
                          {item.sku} · <code>{item.productType}</code>
                        </small>
                      </div>

                      <div className="val-row-badges">
                        {errCount > 0 && (
                          <span className="val-badge val-badge--error">
                            {errCount} {errCount === 1 ? "error" : "errors"}
                          </span>
                        )}
                        {warnCount > 0 && (
                          <span className="val-badge val-badge--warn">
                            {warnCount} warn
                          </span>
                        )}
                        <span
                          className={`val-badge ${
                            item.status === "READY_FOR_REVIEW"
                              ? "val-badge--ready"
                              : item.status === "VALIDATION_FAILED"
                              ? "val-badge--failed"
                              : "val-badge--pending"
                          }`}
                        >
                          {item.status === "READY_FOR_REVIEW"
                            ? "READY"
                            : item.status === "VALIDATION_FAILED"
                            ? "FAILED"
                            : "PENDING"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: VALIDATION REPORT + INLINE REPAIR EDITOR + AUDIT HISTORY */}
          <div className="val-card val-inspector-panel">
            {!activeListing ? (
              <div className="val-empty">
                <p>
                  Select a listing on the left to inspect its validation
                  report and fix any blocking issues.
                </p>
              </div>
            ) : (
              <>
                {/* Listing Gate Header */}
                <div className="val-inspector-head">
                  <div>
                    <div className="val-inspector-title-row">
                      <strong>{activeListing.sku}</strong>
                      <span
                        className={`val-lock-pill ${
                          activeListing.canApprove ? "is-unlocked" : "is-locked"
                        }`}
                      >
                        {activeListing.canApprove ? (
                          <>
                            <Unlock size={12} /> Approval Unlocked
                          </>
                        ) : (
                          <>
                            <Lock size={12} /> Approval Locked
                          </>
                        )}
                      </span>
                    </div>
                    <small className="val-sub">
                      Status: <code>{activeListing.status}</code> ·
                      Marketplace:{" "}
                      <code>{activeListing.marketplaceId || "ATVPDKIKX0DER"}</code>
                    </small>
                  </div>

                  <div className="val-head-btns">
                    <button
                      type="button"
                      className="val-btn-ghost"
                      onClick={() => setShowPayloadJson((v) => !v)}
                    >
                      <Code2 size={13} />
                      <span>{showPayloadJson ? "Hide JSON" : "Payload JSON"}</span>
                    </button>

                    <button
                      type="button"
                      className="val-btn-ghost"
                      disabled={revalidatingSingle}
                      onClick={() =>
                        revalidateSingle(
                          activeListing._id || activeListing.listingId
                        )
                      }
                    >
                      {revalidatingSingle ? (
                        <Loader2 size={13} className="val-spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      <span>Re-Check</span>
                    </button>
                  </div>
                </div>

                {/* Optional Live Candidate Payload JSON View */}
                {showPayloadJson && (
                  <pre className="val-json-pre">
                    {JSON.stringify(
                      {
                        status: activeListing.status,
                        canApprove: activeListing.canApprove,
                        productType: activeListing.productType,
                        candidatePayload: activeListing.candidatePayload,
                      },
                      null,
                      2
                    )}
                  </pre>
                )}

                {/* Action / Mutation Error Alert */}
                {actionError && (
                  <div className="val-banner val-banner--error" role="alert">
                    <AlertCircle size={16} />
                    <span className="val-banner-text">{actionError}</span>
                  </div>
                )}

                {/* Gate Passed Banner */}
                {activeListing.status === "READY_FOR_REVIEW" &&
                  allIssues.length === 0 && (
                    <div className="val-banner val-banner--success">
                      <CheckCircle2 size={16} />
                      <span>
                        0 blocking errors &amp; 0 warnings. This listing has
                        passed all schema and conditional rules.
                      </span>
                    </div>
                  )}

                {/* Section 1: Local Validation Issues (FR-VAL-002, 003, 004) */}
                {localIssues.length > 0 && (
                  <div className="val-issues-section">
                    <p className="val-caps">
                      LOCAL SCHEMA &amp; CONDITIONAL ISSUES ({localIssues.length})
                    </p>
                    <div className="val-issue-list">
                      {localIssues.map((iss, idx) => (
                        <div
                          key={`${iss.field}-${iss.ruleCode}-${idx}`}
                          className={`val-issue-card ${
                            iss.severity === "error"
                              ? "is-blocking"
                              : "is-warning"
                          }`}
                        >
                          <div className="val-issue-top">
                            <div className="val-issue-left">
                              <span
                                className={`val-sev-tag ${
                                  iss.severity === "error"
                                    ? "is-error"
                                    : "is-warn"
                                }`}
                              >
                                {iss.severity === "error"
                                  ? "BLOCKING ERROR"
                                  : "WARNING"}
                              </span>
                              <code>{iss.field}</code>
                            </div>
                            <span className="val-code-tag">{iss.ruleCode}</span>
                          </div>

                          <p className="val-issue-reason">{iss.reason}</p>
                          <p className="val-issue-fix">
                            <strong>Fix:</strong> {iss.suggestedFix}
                          </p>

                          <div className="val-issue-footer">
                            {Array.isArray(iss.dependentFields) &&
                              iss.dependentFields.length > 0 && (
                                <div className="val-deps-row">
                                  <span>Dependent fields:</span>
                                  {iss.dependentFields.map((dep) => (
                                    <code key={dep}>{dep}</code>
                                  ))}
                                </div>
                              )}

                            {canQuickFix(iss) && (
                              <button
                                type="button"
                                className="val-quickfix-btn"
                                disabled={savingEdit}
                                onClick={() => handleQuickFixIssue(iss)}
                              >
                                <Sparkles size={12} />
                                <span>
                                  {iss.ruleCode === "COND_BRANDED_GTIN"
                                    ? "Apply GTIN-Exempt (Generic)"
                                    : iss.field === "main_image_url"
                                    ? "Auto-Format Image URL (.jpg)"
                                    : iss.field === "currency"
                                    ? "Set Currency to USD"
                                    : "Auto-Expand to 3 Bullets"}
                                </span>
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 2: Amazon SP-API Sandbox Issues (FR-VAL-008) */}
                {amazonIssues.length > 0 && (
                  <div className="val-issues-section">
                    <p className="val-caps">
                      AMAZON SP-API SANDBOX CHECKS ({amazonIssues.length})
                    </p>
                    <div className="val-issue-list">
                      {amazonIssues.map((iss, idx) => (
                        <div
                          key={`amz-${iss.field}-${idx}`}
                          className="val-issue-card is-warning"
                        >
                          <div className="val-issue-top">
                            <div className="val-issue-left">
                              <span className="val-sev-tag is-warn">
                                AMAZON API WARNING
                              </span>
                              <code>{iss.field}</code>
                            </div>
                            <span className="val-code-tag">{iss.ruleCode}</span>
                          </div>
                          <p className="val-issue-reason">{iss.reason}</p>
                          <p className="val-issue-fix">
                            <strong>Fix:</strong> {iss.suggestedFix}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 3: Seller Inline Repair & Auto Dependency Re-Validation Form (FR-VAL-006) */}
                <form onSubmit={handleSaveAndRevalidate} className="val-form">
                  <div className="val-form-head">
                    <span className="val-caps">
                      CANDIDATE ATTRIBUTES EDITOR (AUTO RE-VALIDATES DEPENDENCIES)
                    </span>
                  </div>

                  {/* Product Type & Brand */}
                  <div className="val-two-col">
                    <div className="val-field">
                      <label>productType</label>
                      <select
                        value={formState.productType}
                        onChange={(e) =>
                          handleFieldChange("productType", e.target.value)
                        }
                      >
                        {!PRODUCT_TYPE_OPTIONS.includes(
                          formState.productType
                        ) && (
                          <option value={formState.productType}>
                            {formState.productType}
                          </option>
                        )}
                        {PRODUCT_TYPE_OPTIONS.map((pt) => (
                          <option key={pt} value={pt}>
                            {pt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="val-field">
                      <label>brand *</label>
                      <input
                        type="text"
                        value={formState.brand}
                        onChange={(e) =>
                          handleFieldChange("brand", e.target.value)
                        }
                        placeholder="Brand name or 'Generic' if GTIN-exempt"
                        className={fieldErrorMap.brand ? "is-invalid" : ""}
                      />
                      {fieldErrorMap.brand && (
                        <small className="val-field-err">
                          {fieldErrorMap.brand}
                        </small>
                      )}
                    </div>
                  </div>

                  {/* Conditional GTIN / Barcode (COND_BRANDED_GTIN) */}
                  {showGtinField && (
                    <div className="val-field">
                      <label>
                        external_product_id (8/12/13/14-digit UPC/EAN/GTIN)
                      </label>
                      <input
                        type="text"
                        value={formState.external_product_id}
                        onChange={(e) =>
                          handleFieldChange(
                            "external_product_id",
                            e.target.value
                          )
                        }
                        placeholder="e.g. 012345678905 (or set brand to Generic)"
                        className={
                          fieldErrorMap.external_product_id ? "is-invalid" : ""
                        }
                      />
                      {fieldErrorMap.external_product_id && (
                        <small className="val-field-err">
                          {fieldErrorMap.external_product_id}
                        </small>
                      )}
                    </div>
                  )}

                  {/* Item Name */}
                  <div className="val-field">
                    <label>item_name *</label>
                    <input
                      type="text"
                      value={formState.item_name}
                      onChange={(e) =>
                        handleFieldChange("item_name", e.target.value)
                      }
                      className={fieldErrorMap.item_name ? "is-invalid" : ""}
                    />
                    {fieldErrorMap.item_name && (
                      <small className="val-field-err">
                        {fieldErrorMap.item_name}
                      </small>
                    )}
                  </div>

                  {/* Price, Currency & Quantity */}
                  <div className="val-three-col">
                    <div className="val-field">
                      <label>standard_price *</label>
                      <input
                        type="number"
                        step="0.01"
                        value={formState.standard_price}
                        onChange={(e) =>
                          handleFieldChange("standard_price", e.target.value)
                        }
                        className={
                          fieldErrorMap.standard_price ? "is-invalid" : ""
                        }
                      />
                      {fieldErrorMap.standard_price && (
                        <small className="val-field-err">
                          {fieldErrorMap.standard_price}
                        </small>
                      )}
                    </div>

                    <div className="val-field">
                      <label>currency *</label>
                      <input
                        type="text"
                        maxLength={3}
                        value={formState.currency}
                        onChange={(e) =>
                          handleFieldChange("currency", e.target.value)
                        }
                        className={fieldErrorMap.currency ? "is-invalid" : ""}
                      />
                      {fieldErrorMap.currency && (
                        <small className="val-field-err">
                          {fieldErrorMap.currency}
                        </small>
                      )}
                    </div>

                    <div className="val-field">
                      <label>quantity *</label>
                      <input
                        type="number"
                        min="0"
                        value={formState.quantity}
                        onChange={(e) =>
                          handleFieldChange("quantity", e.target.value)
                        }
                        className={fieldErrorMap.quantity ? "is-invalid" : ""}
                      />
                      {fieldErrorMap.quantity && (
                        <small className="val-field-err">
                          {fieldErrorMap.quantity}
                        </small>
                      )}
                    </div>
                  </div>

                  {/* Main Image URL */}
                  <div className="val-field">
                    <label>main_image_url (.jpg, .jpeg, .png, .webp) *</label>
                    <input
                      type="text"
                      value={formState.main_image_url}
                      onChange={(e) =>
                        handleFieldChange("main_image_url", e.target.value)
                      }
                      placeholder="https://cdn.shopify.com/.../image.jpg"
                      className={
                        fieldErrorMap.main_image_url ? "is-invalid" : ""
                      }
                    />
                    {fieldErrorMap.main_image_url && (
                      <small className="val-field-err">
                        {fieldErrorMap.main_image_url}
                      </small>
                    )}
                  </div>

                  {/* Product Description */}
                  <div className="val-field">
                    <label>product_description (min 20 chars) *</label>
                    <textarea
                      rows={3}
                      value={formState.product_description}
                      onChange={(e) =>
                        handleFieldChange("product_description", e.target.value)
                      }
                      className={
                        fieldErrorMap.product_description ? "is-invalid" : ""
                      }
                    />
                    {fieldErrorMap.product_description && (
                      <small className="val-field-err">
                        {fieldErrorMap.product_description}
                      </small>
                    )}
                  </div>

                  {/* Condition Type & Conditional Note */}
                  <div className="val-two-col">
                    <div className="val-field">
                      <label>condition_type</label>
                      <select
                        value={formState.condition_type}
                        onChange={(e) =>
                          handleFieldChange("condition_type", e.target.value)
                        }
                        className={
                          fieldErrorMap.condition_type ? "is-invalid" : ""
                        }
                      >
                        {CONDITION_OPTIONS.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      {fieldErrorMap.condition_type && (
                        <small className="val-field-err">
                          {fieldErrorMap.condition_type}
                        </small>
                      )}
                    </div>

                    {showConditionNote && (
                      <div className="val-field">
                        <label>condition_note *</label>
                        <input
                          type="text"
                          value={formState.condition_note}
                          onChange={(e) =>
                            handleFieldChange("condition_note", e.target.value)
                          }
                          placeholder="Describe physical item condition"
                          className={
                            fieldErrorMap.condition_note ? "is-invalid" : ""
                          }
                        />
                        {fieldErrorMap.condition_note && (
                          <small className="val-field-err">
                            {fieldErrorMap.condition_note}
                          </small>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Category-Specific Fields (SHIRT / SHOES / ELECTRONICS) */}
                  {showCategoryFields && (
                    <div className="val-two-col">
                      <div className="val-field">
                        <label>size</label>
                        <input
                          type="text"
                          value={formState.size}
                          onChange={(e) =>
                            handleFieldChange("size", e.target.value)
                          }
                          className={fieldErrorMap.size ? "is-invalid" : ""}
                        />
                        {fieldErrorMap.size && (
                          <small className="val-field-err">
                            {fieldErrorMap.size}
                          </small>
                        )}
                      </div>

                      <div className="val-field">
                        <label>color</label>
                        <input
                          type="text"
                          value={formState.color}
                          onChange={(e) =>
                            handleFieldChange("color", e.target.value)
                          }
                          className={fieldErrorMap.color ? "is-invalid" : ""}
                        />
                        {fieldErrorMap.color && (
                          <small className="val-field-err">
                            {fieldErrorMap.color}
                          </small>
                        )}
                      </div>

                      <div className="val-field">
                        <label>material_type</label>
                        <input
                          type="text"
                          value={formState.material_type}
                          onChange={(e) =>
                            handleFieldChange("material_type", e.target.value)
                          }
                          className={
                            fieldErrorMap.material_type ? "is-invalid" : ""
                          }
                        />
                        {fieldErrorMap.material_type && (
                          <small className="val-field-err">
                            {fieldErrorMap.material_type}
                          </small>
                        )}
                      </div>

                      {formState.productType.toUpperCase() === "SHIRT" && (
                        <div className="val-field">
                          <label>
                            department_name (mens, womens, boys, girls,
                            unisex-adult)
                          </label>
                          <input
                            type="text"
                            value={formState.department_name}
                            onChange={(e) =>
                              handleFieldChange(
                                "department_name",
                                e.target.value
                              )
                            }
                            className={
                              fieldErrorMap.department_name ? "is-invalid" : ""
                            }
                          />
                          {fieldErrorMap.department_name && (
                            <small className="val-field-err">
                              {fieldErrorMap.department_name}
                            </small>
                          )}
                        </div>
                      )}

                      {formState.productType.toUpperCase() === "SHOES" && (
                        <div className="val-field">
                          <label>outer_material_type *</label>
                          <input
                            type="text"
                            value={formState.outer_material_type}
                            onChange={(e) =>
                              handleFieldChange(
                                "outer_material_type",
                                e.target.value
                              )
                            }
                            className={
                              fieldErrorMap.outer_material_type
                                ? "is-invalid"
                                : ""
                            }
                          />
                          {fieldErrorMap.outer_material_type && (
                            <small className="val-field-err">
                              {fieldErrorMap.outer_material_type}
                            </small>
                          )}
                        </div>
                      )}

                      {isElectronics && (
                        <>
                          <div className="val-field">
                            <label>model_number *</label>
                            <input
                              type="text"
                              value={formState.model_number}
                              onChange={(e) =>
                                handleFieldChange(
                                  "model_number",
                                  e.target.value
                                )
                              }
                              className={
                                fieldErrorMap.model_number ? "is-invalid" : ""
                              }
                            />
                            {fieldErrorMap.model_number && (
                              <small className="val-field-err">
                                {fieldErrorMap.model_number}
                              </small>
                            )}
                          </div>

                          <div className="val-field">
                            <label>manufacturer *</label>
                            <input
                              type="text"
                              value={formState.manufacturer}
                              onChange={(e) =>
                                handleFieldChange(
                                  "manufacturer",
                                  e.target.value
                                )
                              }
                              className={
                                fieldErrorMap.manufacturer ? "is-invalid" : ""
                              }
                            />
                            {fieldErrorMap.manufacturer && (
                              <small className="val-field-err">
                                {fieldErrorMap.manufacturer}
                              </small>
                            )}
                          </div>

                          <div className="val-field">
                            <label>power_source_type</label>
                            <select
                              value={formState.power_source_type}
                              onChange={(e) =>
                                handleFieldChange(
                                  "power_source_type",
                                  e.target.value
                                )
                              }
                            >
                              {POWER_SOURCE_OPTIONS.map((opt) => (
                                <option key={opt || "none"} value={opt}>
                                  {opt || "— Select power source —"}
                                </option>
                              ))}
                            </select>
                          </div>

                          {(formState.power_source_type ===
                            "corded_electric" ||
                            Boolean(fieldErrorMap.voltage)) && (
                            <div className="val-field">
                              <label>voltage (required for corded_electric) *</label>
                              <input
                                type="text"
                                value={formState.voltage}
                                onChange={(e) =>
                                  handleFieldChange("voltage", e.target.value)
                                }
                                placeholder="e.g. 110V or 220V"
                                className={
                                  fieldErrorMap.voltage ? "is-invalid" : ""
                                }
                              />
                              {fieldErrorMap.voltage && (
                                <small className="val-field-err">
                                  {fieldErrorMap.voltage}
                                </small>
                              )}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Bullet Points */}
                  <div className="val-field">
                    <label>
                      bullet_points (1 per line, max 5, recommended 3+)
                    </label>
                    <textarea
                      rows={3}
                      value={formState.bullet_points_text}
                      onChange={(e) =>
                        handleFieldChange("bullet_points_text", e.target.value)
                      }
                      placeholder="Enter bullet points (one per line)"
                      className={
                        fieldErrorMap.bullet_points ? "is-invalid" : ""
                      }
                    />
                    {fieldErrorMap.bullet_points && (
                      <small className="val-field-err">
                        {fieldErrorMap.bullet_points}
                      </small>
                    )}
                  </div>

                  {/* Battery Conditional Trigger (COND_BATTERY_DETAILS) */}
                  <div className="val-cond-box">
                    <label className="val-checkbox-row">
                      <input
                        type="checkbox"
                        checked={formState.is_batteries_required}
                        onChange={(e) =>
                          handleFieldChange(
                            "is_batteries_required",
                            e.target.checked
                          )
                        }
                      />
                      <span>
                        <code>is_batteries_required</code> (triggers battery
                        compliance rules)
                      </span>
                    </label>

                    {(formState.is_batteries_required ||
                      fieldErrorMap.battery_type ||
                      fieldErrorMap.number_of_batteries) && (
                      <div className="val-two-col">
                        <div className="val-field">
                          <label>battery_type *</label>
                          <input
                            type="text"
                            value={formState.battery_type}
                            onChange={(e) =>
                              handleFieldChange("battery_type", e.target.value)
                            }
                            placeholder="e.g. lithium_ion"
                            className={
                              fieldErrorMap.battery_type ? "is-invalid" : ""
                            }
                          />
                          {fieldErrorMap.battery_type && (
                            <small className="val-field-err">
                              {fieldErrorMap.battery_type}
                            </small>
                          )}
                        </div>

                        <div className="val-field">
                          <label>number_of_batteries *</label>
                          <input
                            type="number"
                            min="1"
                            value={formState.number_of_batteries}
                            onChange={(e) =>
                              handleFieldChange(
                                "number_of_batteries",
                                e.target.value
                              )
                            }
                            placeholder="e.g. 1"
                            className={
                              fieldErrorMap.number_of_batteries
                                ? "is-invalid"
                                : ""
                            }
                          />
                          {fieldErrorMap.number_of_batteries && (
                            <small className="val-field-err">
                              {fieldErrorMap.number_of_batteries}
                            </small>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Form Submit & Next */}
                  <div className="val-editor-actions">
                    <button
                      type="submit"
                      className="val-btn-save"
                      disabled={savingEdit}
                    >
                      {savingEdit ? (
                        <Loader2 size={15} className="val-spin" />
                      ) : (
                        <Save size={15} />
                      )}
                      <span>
                        {savingEdit
                          ? "Re-Validating..."
                          : "Save Fix & Re-Validate"}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="val-btn-next"
                      onClick={handleNextListing}
                      disabled={filteredListings.length <= 1}
                    >
                      <span>Next Listing</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </form>

                {/* Section 4: Validation Audit History (FR-VAL-008) */}
                <div className="val-history-section">
                  <div className="val-history-head">
                    <History size={14} />
                    <span className="val-caps">
                      VALIDATION AUDIT LOG ({reportHistory.length})
                    </span>
                  </div>

                  {loadingReport ? (
                    <Skeleton height={44} />
                  ) : reportHistory.length === 0 ? (
                    <p className="val-sub">No validation runs recorded yet.</p>
                  ) : (
                    <div className="val-history-list">
                      {reportHistory.map((entry, i) => (
                        <div
                          key={entry._id || i}
                          className="val-history-row"
                        >
                          <span
                            className={`val-badge ${
                              entry.isValid
                                ? "val-badge--ready"
                                : "val-badge--failed"
                            }`}
                          >
                            {entry.statusOutcome}
                          </span>
                          <span className="val-trigger-pill">
                            {entry.triggeredBy}
                          </span>
                          <span>
                            {entry.blockingErrorCount} error(s),{" "}
                            {entry.warningCount} warn
                          </span>
                          <span className="val-history-time">
                            <Clock size={12} />
                            {entry.validatedAt
                              ? new Date(entry.validatedAt).toLocaleTimeString()
                              : "—"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        {/* Gate Readiness Bar */}
        <div className="val-gate-summary">
          <span>
            <strong>{metrics.readyForReview}</strong> of{" "}
            <strong>
              {metrics.readyForReview +
                metrics.validationFailed +
                metrics.pendingValidation}
            </strong>{" "}
            listings unlocked (<code>canApprove: true</code>) for Seller Review
          </span>
        </div>

        <StepFooter
          to="/dashboard/review"
          label="Continue to Seller Review & Approval"
          stepIndex={8}
          back={{
            to: "/dashboard/transform",
            label: "Back to Rule Transformation",
          }}
        />
      </div>
    </AppShell>
  );
}