import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import { getWorkspaceListingsOverviewApi } from "../api/amazonListingService.js";
import { useAiMapping } from "../context/AiMappingContext.jsx";
import { MARKETPLACE_ID } from "../api/aiMappingService.js";
import "./MappingPage.css";

// MappingPage component that displays the AI-based mapping dashboard with queue, inspector, and controls
const STATUS_FILTERS = [
  { id: "", label: "All" },
  { id: "mapped", label: "Mapped" },
  { id: "needs_review", label: "Needs Review" },
  { id: "approved", label: "Approved" },
  { id: "not_mapped", label: "Not Mapped" },
  { id: "failed", label: "Failed" },
];

// Metadata for mapping statuses, including labels and CSS classes for styling
const STATUS_META = {
  mapped: { label: "Mapped", cls: "map-pill--success" },
  approved: { label: "Approved", cls: "map-pill--approved" },
  needs_review: { label: "Needs Review", cls: "map-pill--warning" },
  queued: { label: "Queued", cls: "map-pill--info" },
  processing: { label: "Processing...", cls: "map-pill--info" },
  not_mapped: { label: "Not Mapped", cls: "map-pill--neutral" },
  failed: { label: "Failed", cls: "map-pill--danger" },
};

// MappingPage component that displays the AI-based mapping dashboard with queue, inspector, and controls
const ISSUE_LABELS = {
  unparseable_json: "Model returned invalid JSON — queued for retry",
  listing_not_object: "Invalid SP-API listing payload",
  missing_productType: "Product Type not resolved from catalog",
  bad_requirements: "Listing requirements flagged",
  missing_attributes: "Attributes object incomplete",
  missing_item_name: "Item Name (Title) missing",
  missing_brand: "Brand name missing in source catalog",
  missing_color: "Color attribute required by Amazon schema",
  missing_recommended_browse_nodes: "Amazon Browse Node ID unresolved",
  missing_standard_price: "Standard Price (USD) missing",
  missing_size: "Size attribute required for this category",
  bad_currency: "Currency normalization required for ATVPDKIKX0DER",
  price_not_numeric: "Price formatting flagged",
  browse_node_bad_type: "Browse node ID format flagged",
  value_not_string_item_name: "Item Name format flagged",
  value_not_string_brand: "Brand format flagged",
  value_not_string_color: "Color format flagged",
  value_not_string_size: "Size format flagged",
  limited_source_data: "Mapped from limited Shopify attributes",
};

function readLocalListedItems(workspaceId) {
  const items = [];
  try {
    const all = JSON.parse(
      localStorage.getItem("amazonmap_amazon_listings") || "{}"
    );
    const list =
      workspaceId && Array.isArray(all[workspaceId])
        ? all[workspaceId]
        : Object.values(all).flat();

    list.forEach((l) => {
      if (
        l &&
        ["LISTED", "PUBLISHED"].includes(String(l.status || "").toUpperCase())
      ) {
        items.push(l);
      }
    });
  } catch {
    // Ignore storage read errors
  }
  return items;
}

function getMatchedListedTimestamp(product, listedItems) {
  const prodId = String(product._id || "").trim();
  const shopifyId = String(
    product.shopifyProductId || product.originalData?.shopifyProductId || ""
  ).trim();
  const prodSkus = [
    product.cleanedData?.sku,
    product.originalData?.sku,
    product.sku,
  ]
    .filter(Boolean)
    .map((s) => String(s).trim().toUpperCase())
    .filter((s) => s !== "N/A");

  const prodTitle = String(
    product.cleanedData?.title ||
      product.originalData?.title ||
      product.title ||
      ""
  )
    .trim()
    .toLowerCase();

  for (const l of listedItems) {
    const lProdId = String(l.productId?._id || l.productId || "").trim();
    const lShopifyId = String(l.shopifyProductId || "").trim();
    const lSku = String(l.sku || "").trim().toUpperCase();
    const lTitle = String(l.candidatePayload?.item_name || l.title || "")
      .trim()
      .toLowerCase();

    const isMatch =
      (prodId && lProdId && prodId === lProdId) ||
      (shopifyId && lShopifyId && shopifyId === lShopifyId) ||
      (lSku && lSku !== "N/A" && prodSkus.includes(lSku)) ||
      (prodTitle && lTitle && prodTitle === lTitle);

    if (isMatch) {
      return new Date(
        l.listedAt || l.updatedAt || l.createdAt || 0
      ).getTime();
    }
  }

  return null;
}

// MappingPage component that displays the AI-based mapping dashboard with queue, inspector, and controls
export default function MappingPage() {
  const navigate = useNavigate();
  const inspectorRef = useRef(null);
  const { accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();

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
    error,
    detailError,
    feedback,
    checkHealth,
    loadStatus,
    loadProducts,
    loadDetail,
    triggerAiMapping,
  } = useAiMapping();

  const [remoteListedItems, setRemoteListedItems] = useState([]);
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  // Fetch already-listed items so previously published products do not reappear in the queue
  useEffect(() => {
    let active = true;
    getWorkspaceListingsOverviewApi({ workspaceId }, accessToken)
      .then((res) => {
        if (!active) return;
        const listed = (res?.listings || []).filter((l) =>
          ["LISTED", "PUBLISHED"].includes(String(l.status || "").toUpperCase())
        );
        setRemoteListedItems(listed);
      })
      .catch(() => {
        if (active) setRemoteListedItems([]);
      });

    return () => {
      active = false;
    };
  }, [workspaceId, accessToken, products.length]);

  const allListedItems = [
    ...readLocalListedItems(workspaceId),
    ...remoteListedItems,
  ];

  // Exclude already-live products (unless explicitly re-imported) & show newest first
  const activeProducts = products
    .filter((p) => {
      const prodStatus = String(p.status || "").toUpperCase();
      if (["LISTED", "PUBLISHED"].includes(prodStatus)) return false;

      const listedAt = getMatchedListedTimestamp(p, allListedItems);
      if (listedAt !== null) {
        if (prodStatus === "IMPORTED") return true;
        const reimportedAt = p.importedAt ? new Date(p.importedAt).getTime() : 0;
        if (reimportedAt > listedAt) return true;
        return false;
      }

      return true;
    })
    .slice()
    .sort((a, b) => {
      const tA = new Date(a.importedAt || a.createdAt || 0).getTime();
      const tB = new Date(b.importedAt || b.createdAt || 0).getTime();
      return tB - tA;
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

  // Ensure the inspector automatically focuses on the newly imported/active product
  useEffect(() => {
    if (
      activeProducts.length > 0 &&
      !activeProducts.some((p) => String(p._id) === String(selectedProductId))
    ) {
      loadDetail(activeProducts[0]._id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProducts.length, selectedProductId]);

  const handleFilterChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadProducts({ status: nextStatus, search: searchQuery, page: 1 });
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    loadProducts({ status: statusFilter, search: val, page: 1 });
  };

  const handleSelectProduct = (productId) => {
    loadDetail(productId);
    if (inspectorRef.current) {
      inspectorRef.current.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    }
  };

  const currentIdx = activeProducts.findIndex(
    (p) => String(p._id) === String(selectedProductId)
  );

  const handlePrevProduct = () => {
    if (activeProducts.length <= 1) return;
    const prevIdx =
      currentIdx <= 0 ? activeProducts.length - 1 : currentIdx - 1;
    loadDetail(activeProducts[prevIdx]._id);
  };

  const handleNextProduct = () => {
    if (activeProducts.length <= 1) return;
    const nextIdx = (currentIdx + 1) % activeProducts.length;
    loadDetail(activeProducts[nextIdx]._id);
  };

  const activeMapping = detail?.aiMapping || {};
  const listing = activeMapping.amazonListing || {};
  const shopify = detail?.shopifyView || {};
  const attrs = listing.attributes || {};
  const activeIssues = activeMapping.issues || [];
  const filledSet = new Set(activeMapping.filledFields || []);

  const activeStatusKey = activeMapping.status || "not_mapped";
  const activeStatusMeta = STATUS_META[activeStatusKey] || STATUS_META.not_mapped;

  const completedCount =
    statusCounts.mapped + statusCounts.approved + statusCounts.needs_review;
  const progressPct =
    statusCounts.total > 0
      ? Math.round((completedCount / statusCounts.total) * 100)
      : 0;

  const itemNameVal = attrs.item_name?.[0]?.value ?? shopify.title ?? "";
  const brandVal = attrs.brand?.[0]?.value ?? shopify.vendor ?? "";
  const colorVal = attrs.color?.[0]?.value ?? "";
  const sizeVal = attrs.size?.[0]?.value ?? "";
  const browseNodeVal =
    attrs.recommended_browse_nodes?.[0]?.value !== undefined
      ? String(attrs.recommended_browse_nodes[0].value)
      : "";
  const rawPrice =
    attrs.standard_price?.[0]?.value !== undefined &&
    attrs.standard_price?.[0]?.value !== ""
      ? attrs.standard_price[0].value
      : shopify.variants?.[0]?.price ?? "";
  const priceDisplay =
    rawPrice !== "" && !Number.isNaN(Number(rawPrice))
      ? `$${Number(rawPrice).toFixed(2)} USD`
      : "";

  const spApiSchemaRows = [
    {
      key: "productType",
      label: "productType",
      value: listing.productType || "",
      sourceTag: "AI INFERRED",
      tagTone: "ai",
      missing: activeIssues.includes("missing_productType") || !listing.productType,
    },
    {
      key: "requirements",
      label: "requirements",
      value: listing.requirements || "LISTING",
      sourceTag: "SP-API",
      tagTone: "neutral",
      missing: false,
    },
    {
      key: "item_name",
      label: "attributes.item_name",
      value: itemNameVal,
      sourceTag: filledSet.has("item_name") ? "AUTO-FILLED" : "AI MAPPED",
      tagTone: filledSet.has("item_name") ? "filled" : "ai",
      missing: activeIssues.includes("missing_item_name") || !itemNameVal,
    },
    {
      key: "brand",
      label: "attributes.brand",
      value: brandVal,
      sourceTag: filledSet.has("brand") ? "AUTO-FILLED" : "AI MAPPED",
      tagTone: filledSet.has("brand") ? "filled" : "ai",
      missing: activeIssues.includes("missing_brand") || !brandVal,
    },
    {
      key: "color",
      label: "attributes.color",
      value: colorVal,
      sourceTag: "AI EXTRACTED",
      tagTone: "ai",
      missing: activeIssues.includes("missing_color") || !colorVal,
    },
    {
      key: "browse_node",
      label: "recommended_browse_nodes",
      value: browseNodeVal,
      sourceTag: "AI TAXONOMY",
      tagTone: "ai",
      missing:
        activeIssues.includes("missing_recommended_browse_nodes") ||
        !browseNodeVal,
    },
    {
      key: "standard_price",
      label: "standard_price (USD)",
      value: priceDisplay,
      sourceTag: filledSet.has("standard_price")
        ? "AUTO-FILLED · USD"
        : "AI · USD",
      tagTone: filledSet.has("standard_price") ? "filled" : "ai",
      missing:
        activeIssues.includes("missing_standard_price") ||
        activeIssues.includes("price_not_numeric") ||
        !priceDisplay,
    },
    {
      key: "size",
      label: "attributes.size",
      value: sizeVal || "Not applicable for this item",
      sourceTag: "OPTIONAL",
      tagTone: "neutral",
      missing: activeIssues.includes("missing_size"),
      isMuted: !sizeVal && !activeIssues.includes("missing_size"),
    },
  ];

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
              Automatically maps cleaned Shopify products into Amazon US (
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
              onClick={() =>
                triggerAiMapping({
                  ...(activeProducts.length > 0
                    ? { productIds: activeProducts.map((p) => p._id) }
                    : {}),
                  force: false,
                })
              }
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
        {!serviceHealth.checking &&
          !serviceHealth.connected &&
          serviceHealth.error && (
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
              <strong className="txt-shopify">{statusCounts.mapped}</strong>
            </div>
            <div className="map-stat">
              <span>APPROVED</span>
              <strong className="txt-approved">{statusCounts.approved}</strong>
            </div>
            <div className="map-stat">
              <span>NEEDS REVIEW</span>
              <strong className="txt-amazon">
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
                className="map-btn-shopify-sm"
                onClick={() => navigate("/dashboard/import")}
              >
                <ShoppingBag size={14} /> Go to Shopify Import
              </button>
            )}
          </div>
        )}

        {/* STACKED WORKSPACE (TOP: MAPPING QUEUE, BOTTOM: READ-ONLY SP-API INSPECTOR) */}
        <section className="map-stacked-workspace">
          {/* BLOCK 1 (TOP): MAPPING QUEUE (FIXED HEIGHT, NEVER EXPANDS ON CLICK) */}
          <div className="map-card map-list-panel">
            <div className="map-list-head">
              <div>
                <p className="map-caps">1 · AI MAPPING QUEUE</p>
                <p className="map-sub">
                  Select a product below to view its generated Amazon SP-API schema in the inspector
                </p>
              </div>
              <span className="map-count-tag">
                {activeProducts.length}{" "}
                {activeProducts.length === 1 ? "item" : "items"}
              </span>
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
                  placeholder="Search by title or SKU..."
                />
              </div>
            </div>

            {loadingList ? (
              <div className="map-skel-stack">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={60} />
                ))}
              </div>
            ) : activeProducts.length === 0 ? (
              <div className="map-empty">
                <Sparkles size={22} />
                <p>No newly imported products pending AI mapping.</p>
              </div>
            ) : (
              <>
                <div className="map-product-list">
                  {activeProducts.map((item) => {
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
                        onClick={() => handleSelectProduct(item._id)}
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
                          <small className="truncate">
                            {item.sku} · {item.category || "Uncategorized"}
                          </small>
                        </div>

                        <div className="map-row-badges">
                          {isSelected && (
                            <span className="map-viewing-tag">Selected</span>
                          )}
                          {issueCount > 0 && (
                            <span className="map-issue-count">
                              {issueCount}{" "}
                              {issueCount === 1 ? "flag" : "flags"}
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
                      Page <strong>{pagination.page}</strong> of{" "}
                      <strong>{pagination.totalPages}</strong>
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

          {/* BLOCK 2 (BOTTOM): DEDICATED READ-ONLY SP-API SCHEMA INSPECTOR */}
          <div ref={inspectorRef} className="map-card map-inspector-panel">
            {loadingDetail ? (
              <div className="map-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={54} />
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
                  Select a product from the queue above to inspect its AI-generated Amazon SP-API schema.
                </p>
              </div>
            ) : (
              <>
                {/* Inspector Header */}
                <div className="map-inspector-head">
                  <div className="map-inspector-title-block">
                    <span className="map-caps">
                      2 · AI-GENERATED SP-API OUTPUT (READ-ONLY)
                    </span>
                    <h3 className="map-inspector-heading">
                      {shopify.title || itemNameVal || "Mapped Product"}
                    </h3>
                    <div className="map-inspector-pills">
                      <span className="map-sku-badge">
                        SKU: {shopify.variants?.[0]?.sku || "—"}
                      </span>
                      <span className={`map-pill ${activeStatusMeta.cls}`}>
                        {activeStatusMeta.label}
                      </span>
                      {activeMapping.repairedJson && (
                        <span className="map-tag map-tag--filled">
                          JSON Auto-Repaired
                        </span>
                      )}
                      {activeMapping.durationMs > 0 && (
                        <span className="map-latency">
                          {(activeMapping.durationMs / 1000).toFixed(2)}s inference
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Read-Only System Note */}
                <div className="map-auto-note">
                  <ShieldCheck size={16} className="map-auto-note-icon" />
                  <span>
                    Generated automatically by Qwen2.5-7B. No manual editing is required here — any missing fields or seller questions are resolved in the next pipeline stages.
                  </span>
                </div>

                {/* Failed Product Error Box */}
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

                {/* Read-Only Schema Flags Notice */}
                {activeIssues.length > 0 && (
                  <div className="map-issues-box">
                    <div className="map-issues-title">
                      <AlertTriangle size={15} />
                      <strong>
                        Schema Flags ({activeIssues.length}) — Queued for downstream resolution:
                      </strong>
                    </div>
                    <ul>
                      {activeIssues.map((code) => (
                        <li key={code}>{ISSUE_LABELS[code] || code}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Two-Part Comparison: Shopify Source vs Amazon SP-API Schema */}
                <div className="map-compare-columns">
                  {/* Left Sub-Card: Shopify Source Payload */}
                  <div className="map-source-box">
                    <div className="map-subcard-head">
                      <span className="map-dot map-dot--shopify" />
                      <span className="map-caps">
                        SHOPIFY INPUT PAYLOAD ({activeMapping.sourceQuality || "full"})
                      </span>
                    </div>

                    <div className="map-source-list">
                      <div className="map-source-row">
                        <small>Shopify_Title</small>
                        <strong>{shopify.title || "—"}</strong>
                      </div>
                      <div className="map-source-row">
                        <small>Shopify_Vendor (Brand)</small>
                        <strong>{shopify.vendor || "Not provided"}</strong>
                      </div>
                      <div className="map-source-row">
                        <small>Shopify_Product_Type</small>
                        <strong>{shopify.product_type || "Uncategorized"}</strong>
                      </div>
                      <div className="map-source-row">
                        <small>Shopify_SKU &amp; Price</small>
                        <strong>
                          {shopify.variants?.[0]?.sku || "—"} · $
                          {shopify.variants?.[0]?.price || "0.00"}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* Right Sub-Card: Read-Only Amazon SP-API Output */}
                  <div className="map-schema-box">
                    <div className="map-subcard-head">
                      <span className="map-dot map-dot--amazon" />
                      <span className="map-caps">
                        AMAZON SP-API OUTPUT ({MARKETPLACE_ID})
                      </span>
                    </div>

                    <div className="map-schema-grid">
                      {spApiSchemaRows.map((field) => (
                        <div
                          key={field.key}
                          className={`map-schema-item ${
                            field.missing ? "is-flagged" : ""
                          }`}
                        >
                          <div className="map-schema-item-top">
                            <span className="map-schema-label">
                              {field.label}
                            </span>
                            <span
                              className={`map-tag map-tag--${field.tagTone}`}
                            >
                              {field.tagTone === "ai" && <Wand2 size={10} />}
                              {field.sourceTag}
                            </span>
                          </div>

                          <div
                            className={`map-schema-val ${
                              field.isMuted ? "is-muted" : ""
                            }`}
                          >
                            {field.value ? (
                              field.value
                            ) : (
                              <span className="map-flagged-text">
                                Flagged for next stage
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Bottom Product Stepper */}
                <div className="map-inspector-footer">
                  <span className="map-inspector-count">
                    {currentIdx >= 0
                      ? `Inspecting item ${currentIdx + 1} of ${activeProducts.length}`
                      : `${activeProducts.length} items in queue`}
                  </span>

                  <div className="map-inspector-nav">
                    <button
                      type="button"
                      className="map-btn-nav"
                      onClick={handlePrevProduct}
                      disabled={activeProducts.length <= 1}
                    >
                      <ArrowLeft size={15} />
                      <span>Previous Product</span>
                    </button>

                    <button
                      type="button"
                      className="map-btn-nav map-btn-nav--primary"
                      onClick={handleNextProduct}
                      disabled={activeProducts.length <= 1}
                    >
                      <span>Next Product</span>
                      <ArrowRight size={15} />
                    </button>
                  </div>
                </div>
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