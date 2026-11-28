import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useAiMapping } from "../context/AiMappingContext.jsx";
import {
  MARKETPLACE_ID,
  VALID_REQUIREMENTS,
} from "../api/aiMappingService.js";
import "./MappingPage.css";

const STATUS_FILTERS = [
  { id: "", label: "All" },
  { id: "mapped", label: "Mapped" },
  { id: "needs_review", label: "Needs Review" },
  { id: "approved", label: "Approved" },
  { id: "not_mapped", label: "Not Mapped" },
  { id: "failed", label: "Failed" },
];

const STATUS_META = {
  mapped: { label: "Mapped", cls: "map-pill--success" },
  approved: { label: "Approved", cls: "map-pill--approved" },
  needs_review: { label: "Needs Review", cls: "map-pill--warning" },
  queued: { label: "Queued", cls: "map-pill--info" },
  processing: { label: "Processing...", cls: "map-pill--info" },
  not_mapped: { label: "Not Mapped", cls: "map-pill--neutral" },
  failed: { label: "Failed", cls: "map-pill--danger" },
};

const ISSUE_LABELS = {
  unparseable_json: "Model returned invalid JSON — retry or fill fields manually",
  listing_not_object: "Invalid SP-API listing payload",
  missing_productType: "Product Type is required",
  bad_requirements: "Invalid listing requirements",
  missing_attributes: "Attributes object is missing",
  missing_item_name: "Item Name (Title) is missing",
  missing_brand: "Brand name is missing",
  missing_color: "Color attribute is required by Amazon",
  missing_recommended_browse_nodes: "Amazon Browse Node ID is missing",
  missing_standard_price: "Standard Price (USD) is missing",
  missing_size: "Size attribute is required for this item",
  bad_currency: "Currency must be USD for ATVPDKIKX0DER",
  price_not_numeric: "Price must be a valid number > 0",
  browse_node_bad_type: "Browse node must be a numeric or string ID",
  value_not_string_item_name: "Item Name must be text",
  value_not_string_brand: "Brand must be text",
  value_not_string_color: "Color must be text",
  value_not_string_size: "Size must be text",
  limited_source_data: "Mapped from limited Shopify fields",
};

export default function MappingPage() {
  const navigate = useNavigate();
  const {
    serviceHealth,
    statusCounts,
    products,
    pagination,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    selectedProductId,
    detail,
    startingJob,
    loadingList,
    loadingDetail,
    savingListing,
    error,
    detailError,
    feedback,
    checkHealth,
    loadStatus,
    loadProducts,
    loadDetail,
    triggerAiMapping,
    saveAndApproveMapping,
  } = useAiMapping();

  const [formState, setFormState] = useState({
    productType: "",
    requirements: "LISTING",
    item_name: "",
    brand: "",
    color: "",
    size: "",
    recommended_browse_nodes: "",
    standard_price: "",
  });

  useEffect(() => {
    let active = true;
    (async () => {
      await checkHealth();
      const counts = await loadStatus();
      if (!active) return;

      if (counts.total > 0 && counts.not_mapped === counts.total) {
        await triggerAiMapping({ force: false });
      } else {
        await loadProducts({ status: "", search: "", page: 1 });
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const listing = detail?.aiMapping?.amazonListing;
    const shopify = detail?.shopifyView || {};
    const attrs = listing?.attributes || {};

    setFormState({
      productType: listing?.productType || "",
      requirements: listing?.requirements || "LISTING",
      item_name: attrs.item_name?.[0]?.value ?? shopify.title ?? "",
      brand: attrs.brand?.[0]?.value ?? shopify.vendor ?? "",
      color: attrs.color?.[0]?.value ?? "",
      size: attrs.size?.[0]?.value ?? "",
      recommended_browse_nodes:
        attrs.recommended_browse_nodes?.[0]?.value !== undefined
          ? String(attrs.recommended_browse_nodes[0].value)
          : "",
      standard_price:
        attrs.standard_price?.[0]?.value !== undefined &&
        attrs.standard_price?.[0]?.value !== ""
          ? String(attrs.standard_price[0].value)
          : shopify.variants?.[0]?.price ?? "",
    });
  }, [detail]);

  const handleFilterChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadProducts({ status: nextStatus, search: searchQuery, page: 1 });
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    loadProducts({ status: statusFilter, search: val, page: 1 });
  };

  const handleFieldChange = (field, value) => {
    setFormState((prev) => ({ ...prev, [field]: value }));
  };

  const buildAmazonListingPayload = () => {
    const browseNodeVal = /^\d+$/.test(
      formState.recommended_browse_nodes.trim()
    )
      ? Number(formState.recommended_browse_nodes.trim())
      : formState.recommended_browse_nodes.trim();

    const numericPrice = parseFloat(formState.standard_price);
    const existingAttrs = detail?.aiMapping?.amazonListing?.attributes || {};

    const attributes = {
      ...existingAttrs,
      item_name: [
        { value: formState.item_name.trim(), marketplace_id: MARKETPLACE_ID },
      ],
      brand: [{ value: formState.brand.trim(), marketplace_id: MARKETPLACE_ID }],
      color: [{ value: formState.color.trim(), marketplace_id: MARKETPLACE_ID }],
      recommended_browse_nodes: [
        { value: browseNodeVal, marketplace_id: MARKETPLACE_ID },
      ],
      standard_price: [
        {
          value: Number.isNaN(numericPrice)
            ? ""
            : Number(numericPrice.toFixed(2)),
          currency: "USD",
          marketplace_id: MARKETPLACE_ID,
        },
      ],
    };

    if (formState.size.trim()) {
      attributes.size = [
        { value: formState.size.trim(), marketplace_id: MARKETPLACE_ID },
      ];
    } else {
      delete attributes.size;
    }

    return {
      productType: formState.productType.trim().toUpperCase(),
      requirements: formState.requirements,
      attributes,
    };
  };

  const handleSaveAndApprove = async (e) => {
    e.preventDefault();
    if (!selectedProductId) return;
    const listing = buildAmazonListingPayload();
    await saveAndApproveMapping(selectedProductId, listing);
  };

  const handleNextProduct = () => {
    if (!products.length) return;
    const idx = products.findIndex(
      (p) => String(p._id) === String(selectedProductId)
    );
    const nextIdx = (idx + 1) % products.length;
    loadDetail(products[nextIdx]._id);
  };

  const activeMapping = detail?.aiMapping || {};
  const activeIssues = activeMapping.issues || [];
  const filledSet = new Set(activeMapping.filledFields || []);
  const completedCount =
    statusCounts.mapped + statusCounts.approved + statusCounts.needs_review;
  const progressPct =
    statusCounts.total > 0
      ? Math.round((completedCount / statusCounts.total) * 100)
      : 0;

  return (
    <AppShell
      title="AI-Based Mapping"
      breadcrumb={["Pipeline", "Step 6", "AI-based mapping"]}
    >
      <div className="map-page">
        {/* Top AI Engine Control Header */}
        <div className="map-top-bar">
          <div>
            <div className="map-title-row">
              <p className="map-eyebrow">
                Module 5 · Fine-Tuned Qwen2.5-7B SP-API Mapper
              </p>
              <button
                type="button"
                onClick={checkHealth}
                title={serviceHealth.error || "Click to re-check Colab GPU status"}
                className={`map-health-badge ${
                  serviceHealth.connected ? "is-online" : "is-offline"
                }`}
              >
                <Cpu size={13} />
                {serviceHealth.checking
                  ? "Checking GPU..."
                  : serviceHealth.connected
                  ? `AI Online · ${serviceHealth.model}`
                  : "AI Service Offline (Click to Retry)"}
              </button>
            </div>
            <p className="map-sub">
              Maps cleaned Shopify products into Amazon US (
              <code>{MARKETPLACE_ID}</code>) SP-API schema.
            </p>
          </div>

          <div className="map-top-actions">
            <button
              type="button"
              className="map-btn-ghost"
              onClick={() => triggerAiMapping({ force: true })}
              disabled={startingJob || statusCounts.running}
            >
              <RefreshCw size={15} />
              <span>Re-map All (Force)</span>
            </button>

            <button
              type="button"
              className="map-btn-primary"
              onClick={() => triggerAiMapping({ force: false })}
              disabled={startingJob || statusCounts.running}
            >
              {startingJob || statusCounts.running ? (
                <Loader2 size={15} className="map-spin" />
              ) : (
                <Play size={15} />
              )}
              <span>
                {statusCounts.running
                  ? "GPU Queue Running..."
                  : "Run AI Mapping"}
              </span>
            </button>
          </div>
        </div>

        {/* Colab Offline Warning Strip */}
        {!serviceHealth.checking && !serviceHealth.connected && serviceHealth.error && (
          <div className="map-banner map-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="map-banner-text">{serviceHealth.error}</span>
            <button
              type="button"
              className="map-btn-ghost"
              onClick={checkHealth}
            >
              <RotateCcw size={13} /> Retry Health
            </button>
          </div>
        )}

        {/* Queue Status Summary Strip */}
        <section className="map-card map-status-strip">
          <div className="map-status-metrics">
            <div className="map-stat">
              <span>TOTAL</span>
              <strong>{statusCounts.total}</strong>
            </div>
            <div className="map-stat">
              <span>MAPPED</span>
              <strong className="txt-success">{statusCounts.mapped}</strong>
            </div>
            <div className="map-stat">
              <span>APPROVED</span>
              <strong className="txt-approved">{statusCounts.approved}</strong>
            </div>
            <div className="map-stat">
              <span>NEEDS REVIEW</span>
              <strong className="txt-warning">
                {statusCounts.needs_review}
              </strong>
            </div>
            <div className="map-stat">
              <span>NOT MAPPED</span>
              <strong>{statusCounts.not_mapped}</strong>
            </div>
            <div className="map-stat">
              <span>FAILED</span>
              <strong className="txt-danger">{statusCounts.failed}</strong>
            </div>
          </div>

          <div className="map-progress-wrap">
            <div className="map-progress-meta">
              <span>AI Mapping Coverage</span>
              <strong>{progressPct}%</strong>
            </div>
            <div className="map-progress-track">
              <div
                className="map-progress-fill"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </section>

        {/* Feedback / Error Banners */}
        {feedback && (
          <div className="map-banner map-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="map-banner map-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="map-banner-text">{error}</span>
            {error.toLowerCase().includes("import") && (
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => navigate("/import")}
              >
                <ShoppingBag size={14} /> Go to Shopify Import
              </button>
            )}
          </div>
        )}

        {/* Main 2-Column Split Workspace */}
        <section className="map-workspace">
          {/* LEFT PANEL: MAPPING QUEUE */}
          <div className="map-card map-list-panel">
            <div className="map-list-head">
              <div>
                <p className="map-caps">MAPPING QUEUE</p>
                <p className="map-sub">
                  Select a product to inspect AI-generated SP-API fields
                </p>
              </div>
              <span className="map-count-tag">{pagination.total} items</span>
            </div>

            <div className="map-filter-bar">
              <div className="map-filter-pills">
                {STATUS_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`map-filter-chip ${
                      statusFilter === f.id ? "is-active" : ""
                    }`}
                    onClick={() => handleFilterChange(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="map-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="Filter title or SKU..."
                />
              </div>
            </div>

            {loadingList ? (
              <div className="map-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={64} />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="map-empty">
                <Sparkles size={22} />
                <p>No products match the selected mapping filter.</p>
              </div>
            ) : (
              <>
                <div className="map-product-list">
                  {products.map((item) => {
                    const isSelected =
                      String(item._id) === String(selectedProductId);
                    const st = item.aiMapping?.status || "not_mapped";
                    const meta = STATUS_META[st] || STATUS_META.not_mapped;
                    const issueCount = item.aiMapping?.issues?.length || 0;

                    return (
                      <button
                        key={item._id}
                        type="button"
                        className={`map-product-row ${
                          isSelected ? "is-selected" : ""
                        }`}
                        onClick={() => loadDetail(item._id)}
                      >
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            className="map-thumb"
                          />
                        ) : (
                          <div className="map-thumb-placeholder">
                            {(item.title?.[0] || "P").toUpperCase()}
                          </div>
                        )}

                        <div className="map-product-meta">
                          <strong className="truncate">{item.title}</strong>
                          <small>
                            {item.sku} · {item.category || "Uncategorized"}
                          </small>
                        </div>

                        <div className="map-row-badges">
                          {issueCount > 0 && (
                            <span className="map-issue-count">
                              {issueCount}{" "}
                              {issueCount === 1 ? "issue" : "issues"}
                            </span>
                          )}
                          <span className={`map-pill ${meta.cls}`}>
                            {meta.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {pagination.totalPages > 1 && (
                  <div className="map-pagination">
                    <span>
                      Page {pagination.page} of {pagination.totalPages}
                    </span>
                    <div className="map-page-btns">
                      <button
                        type="button"
                        disabled={pagination.page <= 1}
                        onClick={() =>
                          loadProducts({
                            status: statusFilter,
                            search: searchQuery,
                            page: pagination.page - 1,
                          })
                        }
                      >
                        <ChevronLeft size={14} /> Prev
                      </button>
                      <button
                        type="button"
                        disabled={pagination.page >= pagination.totalPages}
                        onClick={() =>
                          loadProducts({
                            status: statusFilter,
                            search: searchQuery,
                            page: pagination.page + 1,
                          })
                        }
                      >
                        Next <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* RIGHT PANEL: SHOPIFY PAYLOAD VS AI AMAZON SP-API OUTPUT */}
          <div className="map-card map-editor-panel">
            {loadingDetail ? (
              <div className="map-skel-stack">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} height={52} />
                ))}
              </div>
            ) : detailError ? (
              <div className="map-banner map-banner--error">
                <AlertTriangle size={15} />
                <span>{detailError}</span>
              </div>
            ) : !detail ? (
              <div className="map-empty">
                <p>
                  Select a product on the left to inspect its AI Amazon mapping.
                </p>
              </div>
            ) : (
              <>
                {/* Source Payload Summary */}
                <div className="map-source-box">
                  <div className="map-source-head">
                    <span className="map-caps">
                      SHOPIFY INPUT PAYLOAD (
                      {activeMapping.sourceQuality || "full"} source)
                    </span>
                    <div className="map-source-meta-right">
                      {activeMapping.repairedJson && (
                        <span className="map-tag map-tag--filled">
                          JSON Auto-Repaired
                        </span>
                      )}
                      {activeMapping.durationMs > 0 && (
                        <span className="map-latency">
                          {(activeMapping.durationMs / 1000).toFixed(2)}s
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="map-source-grid">
                    <div>
                      <small>Shopify_Title</small>
                      <strong>{detail.shopifyView?.title || "—"}</strong>
                    </div>
                    <div>
                      <small>Shopify_Vendor</small>
                      <strong>{detail.shopifyView?.vendor || "N/A"}</strong>
                    </div>
                    <div>
                      <small>Shopify_Product_Type</small>
                      <strong>{detail.shopifyView?.product_type || "—"}</strong>
                    </div>
                    <div>
                      <small>Shopify_SKU / Price</small>
                      <strong>
                        {detail.shopifyView?.variants?.[0]?.sku || "—"} · $
                        {detail.shopifyView?.variants?.[0]?.price || "0"}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Failed Product Error Box (from aiMapping.controller.js catch block) */}
                {activeMapping.status === "failed" && (
                  <div className="map-failed-box">
                    <div className="map-failed-head">
                      <AlertTriangle size={15} />
                      <strong>AI Generation Failed</strong>
                    </div>
                    <p>
                      {activeMapping.error ||
                        "The AI service encountered an error while mapping this item."}
                    </p>
                    <button
                      type="button"
                      className="map-btn-ghost"
                      disabled={startingJob || statusCounts.running}
                      onClick={() =>
                        triggerAiMapping({
                          productIds: [selectedProductId],
                          force: true,
                        })
                      }
                    >
                      <RotateCcw size={13} /> Retry This Product
                    </button>
                  </div>
                )}

                {/* Validation Issues Banner (from postprocess.py) */}
                {activeIssues.length > 0 && (
                  <div className="map-issues-box">
                    <div className="map-issues-title">
                      <AlertTriangle size={15} />
                      <strong>
                        AI Schema Warnings ({activeIssues.length}) — Complete
                        missing fields below:
                      </strong>
                    </div>
                    <ul>
                      {activeIssues.map((code) => (
                        <li key={code}>{ISSUE_LABELS[code] || code}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Editable AI Amazon SP-API Listing Form */}
                <form onSubmit={handleSaveAndApprove} className="map-form">
                  <div className="map-form-toolbar">
                    <span className="map-caps">
                      AI-GENERATED SP-API SCHEMA ({MARKETPLACE_ID})
                    </span>
                  </div>

                  {/* productType & requirements */}
                  <div className="map-two-col">
                    <div className="map-field">
                      <div className="map-field-top">
                        <label>productType *</label>
                        <span className="map-tag map-tag--ai">
                          <Wand2 size={10} /> AI
                        </span>
                      </div>
                      <input
                        type="text"
                        value={formState.productType}
                        onChange={(e) =>
                          handleFieldChange("productType", e.target.value)
                        }
                        placeholder="e.g. HEADPHONES, SHOES"
                        className={
                          activeIssues.includes("missing_productType")
                            ? "is-invalid"
                            : ""
                        }
                      />
                    </div>

                    <div className="map-field">
                      <div className="map-field-top">
                        <label>requirements *</label>
                        <span className="map-tag map-tag--ai">SP-API</span>
                      </div>
                      <select
                        value={formState.requirements}
                        onChange={(e) =>
                          handleFieldChange("requirements", e.target.value)
                        }
                      >
                        {VALID_REQUIREMENTS.map((req) => (
                          <option key={req} value={req}>
                            {req}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* item_name */}
                  <div className="map-field">
                    <div className="map-field-top">
                      <label>attributes.item_name *</label>
                      <span
                        className={`map-tag ${
                          filledSet.has("item_name")
                            ? "map-tag--filled"
                            : "map-tag--ai"
                        }`}
                      >
                        {filledSet.has("item_name") ? "AUTO-FILLED" : "AI"}
                      </span>
                    </div>
                    <input
                      type="text"
                      value={formState.item_name}
                      onChange={(e) =>
                        handleFieldChange("item_name", e.target.value)
                      }
                      className={
                        activeIssues.includes("missing_item_name")
                          ? "is-invalid"
                          : ""
                      }
                    />
                  </div>

                  {/* brand & color */}
                  <div className="map-two-col">
                    <div className="map-field">
                      <div className="map-field-top">
                        <label>attributes.brand *</label>
                        <span
                          className={`map-tag ${
                            filledSet.has("brand")
                              ? "map-tag--filled"
                              : "map-tag--ai"
                          }`}
                        >
                          {filledSet.has("brand") ? "AUTO-FILLED" : "AI"}
                        </span>
                      </div>
                      <input
                        type="text"
                        value={formState.brand}
                        onChange={(e) =>
                          handleFieldChange("brand", e.target.value)
                        }
                        placeholder="Enter Amazon Brand"
                        className={
                          activeIssues.includes("missing_brand")
                            ? "is-invalid"
                            : ""
                        }
                      />
                    </div>

                    <div className="map-field">
                      <div className="map-field-top">
                        <label>attributes.color *</label>
                        <span className="map-tag map-tag--ai">AI</span>
                      </div>
                      <input
                        type="text"
                        value={formState.color}
                        onChange={(e) =>
                          handleFieldChange("color", e.target.value)
                        }
                        placeholder="e.g. Matte Black"
                        className={
                          activeIssues.includes("missing_color")
                            ? "is-invalid"
                            : ""
                        }
                      />
                    </div>
                  </div>

                  {/* recommended_browse_nodes & standard_price */}
                  <div className="map-two-col">
                    <div className="map-field">
                      <div className="map-field-top">
                        <label>recommended_browse_nodes *</label>
                        <span className="map-tag map-tag--ai">AI</span>
                      </div>
                      <input
                        type="text"
                        value={formState.recommended_browse_nodes}
                        onChange={(e) =>
                          handleFieldChange(
                            "recommended_browse_nodes",
                            e.target.value
                          )
                        }
                        placeholder="e.g. 172541"
                        className={
                          activeIssues.includes(
                            "missing_recommended_browse_nodes"
                          )
                            ? "is-invalid"
                            : ""
                        }
                      />
                    </div>

                    <div className="map-field">
                      <div className="map-field-top">
                        <label>standard_price (USD) *</label>
                        <span
                          className={`map-tag ${
                            filledSet.has("standard_price")
                              ? "map-tag--filled"
                              : "map-tag--ai"
                          }`}
                        >
                          {filledSet.has("standard_price")
                            ? "AUTO-FILLED · USD"
                            : "AI · USD"}
                        </span>
                      </div>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={formState.standard_price}
                        onChange={(e) =>
                          handleFieldChange("standard_price", e.target.value)
                        }
                        className={
                          activeIssues.includes("missing_standard_price") ||
                          activeIssues.includes("price_not_numeric")
                            ? "is-invalid"
                            : ""
                        }
                      />
                    </div>
                  </div>

                  {/* Optional size attribute */}
                  <div className="map-field">
                    <div className="map-field-top">
                      <label>attributes.size (if applicable)</label>
                      <span className="map-tag map-tag--ai">AI</span>
                    </div>
                    <input
                      type="text"
                      value={formState.size}
                      onChange={(e) =>
                        handleFieldChange("size", e.target.value)
                      }
                      placeholder="Leave empty if product has no size"
                      className={
                        activeIssues.includes("missing_size")
                          ? "is-invalid"
                          : ""
                      }
                    />
                  </div>

                  {/* Actions */}
                  <div className="map-editor-actions">
                    <button
                      type="submit"
                      className="map-btn-save"
                      disabled={savingListing}
                    >
                      {savingListing ? (
                        <Loader2 size={15} className="map-spin" />
                      ) : (
                        <Save size={15} />
                      )}
                      <span>
                        {savingListing
                          ? "Validating..."
                          : "Save & Approve AI Mapping"}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="map-btn-next"
                      onClick={handleNextProduct}
                      disabled={products.length <= 1}
                    >
                      <span>Next Product</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </section>

        <StepFooter
          to="/dashboard/transform"
          label="Continue to Rule Transformation"
          stepIndex={6}
          back={{ to: "/dashboard/clean", label: "Back to Data Cleaning" }}
        />
      </div>
    </AppShell>
  );
}