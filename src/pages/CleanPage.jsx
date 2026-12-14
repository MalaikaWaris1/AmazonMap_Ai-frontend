import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import { getWorkspaceListingsOverviewApi } from "../api/amazonListingService.js";
import { useDataCleaning } from "../context/DataCleaningContext.jsx";
import "./CleanPage.css";

// CleanPage component that displays the data cleaning dashboard with metrics, product list, and comparison inspector
const BADGE_FILTERS = [
  { id: "", label: "All Products" },
  { id: "Missing Value Detected", label: "Missing Value" },
  { id: "Normalized", label: "Normalized" },
  { id: "Unchanged", label: "Unchanged" },
];

const BAR_PATTERNS = {
  missing: [42, 68, 28, 86, 54],
  normalized: [44, 66, 54, 88, 72],
  reconciled: [84, 88, 86, 94, 90],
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
    product.cleanedData?.title || product.originalData?.title || product.title || ""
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

export default function CleanPage() {
  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const {
    metrics,
    products,
    pagination,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    selectedProductId,
    comparison,
    analyzing,
    loadingList,
    loadingCompare,
    error,
    compareError,
    feedback,
    loadMetrics,
    loadProducts,
    loadComparison,
    runCleaningPipeline,
  } = useDataCleaning();

  const [viewMode, setViewMode] = useState("side-by-side");
  const [remoteListedItems, setRemoteListedItems] = useState([]);

  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  // Fetch already-listed items so previously published products do not reappear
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

  // Exclude already-live products (unless newly/re-imported) & show newest first
  const activeProducts = products
    .filter((p) => {
      const prodStatus = String(p.status || "").toUpperCase();
      if (["LISTED", "PUBLISHED"].includes(prodStatus)) return false;

      const listedAt = getMatchedListedTimestamp(p, allListedItems);
      if (listedAt !== null) {
        if (prodStatus === "IMPORTED") return true;
        const latestProductTime = Math.max(
          p.importedAt ? new Date(p.importedAt).getTime() : 0,
          p.updatedAt ? new Date(p.updatedAt).getTime() : 0,
          p.createdAt ? new Date(p.createdAt).getTime() : 0
        );
        if (latestProductTime > listedAt) return true;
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
      const currentMetrics = await loadMetrics();
      if (!active) return;

      if (!currentMetrics || currentMetrics.totalProducts === 0) {
        await runCleaningPipeline();
        if (active) {
          await loadProducts({ status: "", search: "", page: 1, limit: 100 });
        }
      } else {
        const res = await loadProducts({
          status: "",
          search: "",
          page: 1,
          limit: 100,
        });
        if (!active) return;
        const loadedList = res?.products || res?.data?.products || [];
        const hasUncleanedImports = loadedList.some(
          (item) => String(item.status || "").toUpperCase() === "IMPORTED"
        );
        if (hasUncleanedImports) {
          await runCleaningPipeline();
          if (active) {
            await loadProducts({ status: "", search: "", page: 1, limit: 100 });
          }
        }
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ensure the comparison inspector always selects the newly imported/active product
  useEffect(() => {
    if (
      activeProducts.length > 0 &&
      !activeProducts.some((p) => String(p._id) === String(selectedProductId))
    ) {
      loadComparison(activeProducts[0]._id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProducts.length, selectedProductId]);

  const handleFilterClick = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadProducts({
      status: nextStatus,
      search: searchQuery,
      page: 1,
      limit: 100,
    });
  };

  const handleSearchChange = (e) => {
    const val = e.target.value;
    setSearchQuery(val);
    loadProducts({
      status: statusFilter,
      search: val,
      page: 1,
      limit: 100,
    });
  };

  const handlePageChange = (nextPage) => {
    if (nextPage < 1 || nextPage > pagination.totalPages) return;
    loadProducts({
      status: statusFilter,
      search: searchQuery,
      page: nextPage,
      limit: 100,
    });
  };

  const currentIndex = activeProducts.findIndex(
    (p) => String(p._id) === String(selectedProductId)
  );

  const handlePrevProduct = () => {
    if (activeProducts.length <= 1) return;
    const prevIndex =
      currentIndex <= 0 ? activeProducts.length - 1 : currentIndex - 1;
    loadComparison(activeProducts[prevIndex]._id);
  };

  const handleNextProduct = () => {
    if (activeProducts.length <= 1) return;
    const nextIndex = (currentIndex + 1) % activeProducts.length;
    loadComparison(activeProducts[nextIndex]._id);
  };

  const getBadgeClass = (badge) => {
    if (badge === "Missing Value Detected") return "cln-pill cln-pill--warning";
    if (badge === "Normalized") return "cln-pill cln-pill--success";
    return "cln-pill cln-pill--neutral";
  };

  const raw = comparison?.rawView || {};
  const cleaned = comparison?.cleanedView || {};

  const activeProductSummary =
    activeProducts.find((p) => String(p._id) === String(selectedProductId)) ||
    null;

  const isBrandMissing =
    !cleaned.brand ||
    !String(cleaned.brand).trim() ||
    cleaned.brand === "Standard Vendor/Generic";
  const isPriceMissing =
    cleaned.price === undefined ||
    cleaned.price === null ||
    Number.isNaN(parseFloat(cleaned.price)) ||
    parseFloat(cleaned.price) <= 0;

  const comparisonRows = [
    {
      key: "title",
      label: "PRODUCT TITLE",
      rawVal: raw.title,
      cleanVal: cleaned.title,
      status:
        raw.title && cleaned.title && raw.title !== cleaned.title
          ? "Normalized"
          : "Verified",
      tone: "success",
    },
    {
      key: "price",
      label: "PRICE (USD)",
      rawVal:
        raw.price !== undefined && raw.price !== null ? `${raw.price} USD` : null,
      cleanVal:
        !isPriceMissing ? `$${Number(cleaned.price).toFixed(2)} USD` : null,
      status: isPriceMissing ? "Missing Flagged" : "Normalized",
      tone: isPriceMissing ? "warn" : "success",
    },
    {
      key: "brand",
      label: "BRAND / VENDOR",
      rawVal: raw.brand,
      cleanVal: isBrandMissing ? null : cleaned.brand,
      status: isBrandMissing ? "Missing Flagged" : "Verified",
      tone: isBrandMissing ? "warn" : "success",
    },
    {
      key: "sku",
      label: "SKU IDENTIFIER",
      rawVal: raw.sku,
      cleanVal: cleaned.sku,
      status:
        raw.sku && cleaned.sku && raw.sku !== cleaned.sku
          ? "Reconciled"
          : "Verified",
      tone: "success",
    },
    {
      key: "category",
      label: "PRODUCT CATEGORY",
      rawVal: raw.category,
      cleanVal: cleaned.category || "Uncategorized",
      status: "Mapped",
      tone: "neutral",
    },
    {
      key: "weight",
      label: `WEIGHT (${(raw.weight_unit || "KG").toUpperCase()}) & STOCK`,
      rawVal: `${raw.weight ?? 0} ${raw.weight_unit || "kg"} · ${
        raw.inventoryCount ?? 0
      } units`,
      cleanVal: `${cleaned.weight ?? raw.weight ?? 0} ${
        raw.weight_unit || "kg"
      } · ${cleaned.inventoryCount ?? raw.inventoryCount ?? 0} units`,
      status: "Standardized",
      tone: "neutral",
    },
    {
      key: "tags",
      label: "CATALOG TAGS",
      rawVal: raw.tags,
      cleanVal: cleaned.tags,
      status: cleaned.tags ? "Sanitized" : "Empty",
      tone: "neutral",
    },
    {
      key: "description",
      label: "DESCRIPTION (HTML STRIPPED & SANITIZED)",
      rawVal: raw.description,
      cleanVal: cleaned.description,
      status: "HTML Cleaned",
      tone: "success",
      multiline: true,
    },
  ];

  // Render the data cleaning dashboard
  return (
    <AppShell
      title="Data Health & Cleaning"
      breadcrumb={["Pipeline", "Step 5", "Data cleaning"]}
    >
      <div className="cln">
        {/* Top Action Header */}
        <div className="cln-top-bar">
          <div>
            <p className="cln-eyebrow">Module 4 · Automated Normalization &amp; Audit</p>
            <p className="cln-sub">
              Backend pipeline automatically extracts Shopify REST fields, strips HTML markup, reconciles SKUs, and flags missing attributes.
            </p>
          </div>
          <button
            type="button"
            className="cln-btn-audit"
            onClick={runCleaningPipeline}
            disabled={analyzing}
          >
            {analyzing ? (
              <Loader2 size={15} className="cln-spin" />
            ) : (
              <RefreshCw size={15} />
            )}
            <span>{analyzing ? "Running Audit..." : "Re-run Data Audit"}</span>
          </button>
        </div>

        {/* Success or Error Banners */}
        {feedback && (
          <div className="cln-banner cln-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {error && (
          <div className="cln-banner cln-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="cln-banner-text">{error}</span>
            {error.toLowerCase().includes("no products") && (
              <button
                type="button"
                className="cln-banner-btn"
                onClick={() => navigate("/dashboard/import")}
              >
                <ShoppingBag size={14} /> Go to Shopify Import
              </button>
            )}
          </div>
        )}

        {/* 3 Top KPI Stat Cards */}
        <section className="cln-kpis" aria-label="Data health metrics">
          <div className="cln-card cln-kpi">
            <div className="cln-kpi-left">
              <span className="cln-caps">MISSING VALUES DETECTED</span>
              <strong className="cln-kpi-num">
                {metrics.missingValuesCount.toLocaleString()}
              </strong>
              <span className="cln-kpi-sub">
                {metrics.missingValuesPercent}% of catalog
              </span>
            </div>
            <div className="cln-mini-bars cln-mini-bars--amazon" aria-hidden="true">
              {BAR_PATTERNS.missing.map((h, idx) => (
                <span key={idx} style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>

          <div className="cln-card cln-kpi">
            <div className="cln-kpi-left">
              <span className="cln-caps">FORMATTING NORMALIZED</span>
              <strong className="cln-kpi-num">
                {metrics.formattingNormalizedCount.toLocaleString()}
              </strong>
              <span className="cln-kpi-sub">
                {metrics.formattingNormalizedPercent}% of catalog
              </span>
            </div>
            <div className="cln-mini-bars cln-mini-bars--shopify" aria-hidden="true">
              {BAR_PATTERNS.normalized.map((h, idx) => (
                <span key={idx} style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>

          <div className="cln-card cln-kpi">
            <div className="cln-kpi-left">
              <span className="cln-caps">SKUS RECONCILED</span>
              <strong className="cln-kpi-num">
                {metrics.skusReconciledCount.toLocaleString()}
              </strong>
              <span className="cln-kpi-sub">
                {metrics.skusReconciledPercent}% of catalog
              </span>
            </div>
            <div className="cln-mini-bars cln-mini-bars--slate" aria-hidden="true">
              {BAR_PATTERNS.reconciled.map((h, idx) => (
                <span key={idx} style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </section>

        {/* STACKED WORKSPACE (TOP: CATALOG LIST, BOTTOM: COMPARISON INSPECTOR) */}
        <section className="cln-stacked-workspace">
          {/* BLOCK 1 (TOP): CLEANING RESULTS LIST */}
          <div className="cln-card cln-list-panel">
            <div className="cln-list-head">
              <div>
                <p className="cln-caps">1 · CATALOG CLEANING RESULTS</p>
                <p className="cln-sub">
                  Click any product row to inspect its automated raw-to-cleaned transformation below
                </p>
              </div>
              <span className="cln-count-tag">
                {activeProducts.length}{" "}
                {activeProducts.length === 1 ? "item" : "items"}
              </span>
            </div>

            <div className="cln-filter-bar">
              <div className="cln-filter-pills">
                {BADGE_FILTERS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`cln-filter-chip ${
                      statusFilter === f.id ? "is-active" : ""
                    }`}
                    onClick={() => handleFilterClick(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="cln-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  placeholder="Search by product title or SKU..."
                />
              </div>
            </div>

            {loadingList || analyzing ? (
              <div className="cln-skel-stack">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={60} />
                ))}
              </div>
            ) : activeProducts.length === 0 ? (
              <div className="cln-empty">
                <Sparkles size={22} />
                <p>No newly imported products pending cleaning in this view.</p>
              </div>
            ) : (
              <div className="cln-product-list">
                {activeProducts.map((item) => {
                  const isSelected =
                    String(item._id) === String(selectedProductId);
                  const displayTitle =
                    item.cleanedData?.title ||
                    item.originalData?.title ||
                    item.title;
                  const displaySku =
                    item.cleanedData?.sku ||
                    item.originalData?.sku ||
                    item.sku;
                  const displayImg =
                    item.cleanedData?.imageUrl ||
                    item.originalData?.imageUrl ||
                    item.imageUrl;

                  return (
                    <button
                      key={item._id}
                      type="button"
                      className={`cln-product-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() => loadComparison(item._id)}
                    >
                      {displayImg ? (
                        <img
                          src={displayImg}
                          alt={displayTitle}
                          className="cln-thumb"
                        />
                      ) : (
                        <div className="cln-thumb-placeholder">
                          {(displayTitle?.[0] || "P").toUpperCase()}
                        </div>
                      )}

                      <div className="cln-product-meta">
                        <strong className="truncate">{displayTitle}</strong>
                        <small>{displaySku}</small>
                      </div>

                      <div className="cln-row-right">
                        {isSelected && (
                          <span className="cln-inspecting-tag">Inspecting</span>
                        )}
                        <span className={getBadgeClass(item.cleaningBadge)}>
                          {item.cleaningBadge || "Unchanged"}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {pagination.totalPages > 1 && (
              <div className="cln-pagination">
                <button
                  type="button"
                  className="cln-btn-page"
                  disabled={pagination.page <= 1}
                  onClick={() => handlePageChange(pagination.page - 1)}
                >
                  Previous
                </button>
                <span>
                  Page <strong>{pagination.page}</strong> of{" "}
                  <strong>{pagination.totalPages}</strong>
                </span>
                <button
                  type="button"
                  className="cln-btn-page"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() => handlePageChange(pagination.page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* BLOCK 2 (BOTTOM): READ-ONLY AUTOMATED DATA COMPARISON */}
          <div className="cln-card cln-compare-panel">
            <div className="cln-compare-top">
              <div className="cln-compare-title-wrap">
                <span className="cln-caps">
                  2 · AUTOMATED ATTRIBUTE COMPARISON (READ-ONLY)
                </span>
                <h3 className="cln-compare-heading">
                  {cleaned.title ||
                    raw.title ||
                    "Select a product above to inspect attributes"}
                </h3>
                {activeProductSummary && (
                  <div className="cln-compare-meta-row">
                    <span className="cln-sku-chip">
                      SKU: {cleaned.sku || raw.sku || "N/A"}
                    </span>
                    <span
                      className={getBadgeClass(
                        activeProductSummary.cleaningBadge
                      )}
                    >
                      {activeProductSummary.cleaningBadge || "Unchanged"}
                    </span>
                  </div>
                )}
              </div>

              <div className="cln-view-toggle" role="group" aria-label="Comparison view mode">
                <button
                  type="button"
                  className={viewMode === "side-by-side" ? "is-on" : ""}
                  onClick={() => setViewMode("side-by-side")}
                >
                  Side by Side
                </button>
                <button
                  type="button"
                  className={viewMode === "cleaned-only" ? "is-on" : ""}
                  onClick={() => setViewMode("cleaned-only")}
                >
                  Cleaned Only
                </button>
              </div>
            </div>

            <div className="cln-auto-note">
              <ShieldCheck size={16} className="cln-auto-note-icon" />
              <span>
                Processed automatically by the backend normalization engine. Any flagged gaps are resolved in Rule Transformation or Seller Review.
              </span>
            </div>

            {compareError && (
              <div className="cln-inline-alert cln-inline-alert--error">
                <AlertTriangle size={14} />
                <span>{compareError}</span>
              </div>
            )}

            {loadingCompare ? (
              <div className="cln-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={54} />
                ))}
              </div>
            ) : !comparison ? (
              <div className="cln-empty">
                <p>Select a product from the list above to view its cleaned attributes.</p>
              </div>
            ) : (
              <>
                {viewMode === "side-by-side" && (
                  <div className="cln-col-headers" aria-hidden="true">
                    <div className="cln-col-head cln-col-head--raw">
                      <span className="cln-dot cln-dot--shopify" />
                      Raw Shopify Source
                    </div>
                    <div className="cln-col-head cln-col-head--clean">
                      <span className="cln-dot cln-dot--amazon" />
                      Cleaned &amp; Normalized Output
                    </div>
                  </div>
                )}

                <div
                  className={`cln-fields-grid ${
                    viewMode === "cleaned-only" ? "is-cleaned-grid" : ""
                  }`}
                >
                  {comparisonRows.map((row) => (
                    <div key={row.key} className="cln-field-card">
                      <div className="cln-field-card-head">
                        <span className="cln-field-label">{row.label}</span>
                        <span
                          className={`cln-field-status cln-field-status--${row.tone}`}
                        >
                          {row.status}
                        </span>
                      </div>

                      <div
                        className={`cln-field-pair ${
                          viewMode === "cleaned-only" ? "is-single" : ""
                        }`}
                      >
                        {viewMode === "side-by-side" && (
                          <div
                            className={`cln-readonly-box cln-readonly-box--raw ${
                              row.multiline ? "is-multi" : ""
                            }`}
                          >
                            {row.rawVal ? (
                              row.rawVal
                            ) : (
                              <span className="cln-na">Not provided in Shopify</span>
                            )}
                          </div>
                        )}

                        <div
                          className={`cln-readonly-box cln-readonly-box--clean ${
                            row.tone === "warn" ? "is-warn" : ""
                          } ${row.multiline ? "is-multi" : ""}`}
                        >
                          {row.cleanVal ? (
                            row.cleanVal
                          ) : (
                            <span className="cln-na-warn">
                              Missing value — flagged for downstream review
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Bottom Interactive Product Stepper */}
                <div className="cln-inspector-footer">
                  <span className="cln-inspector-count">
                    {currentIndex >= 0
                      ? `Inspecting item ${currentIndex + 1} of ${activeProducts.length}`
                      : `${activeProducts.length} items in current view`}
                  </span>

                  <div className="cln-inspector-nav">
                    <button
                      type="button"
                      className="cln-btn-nav"
                      onClick={handlePrevProduct}
                      disabled={activeProducts.length <= 1}
                    >
                      <ArrowLeft size={15} />
                      <span>Previous Product</span>
                    </button>

                    <button
                      type="button"
                      className="cln-btn-nav cln-btn-nav--primary"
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
          to="/dashboard/mapping"
          label="Continue to AI-Based Mapping"
          stepIndex={5}
          back={{ to: "/dashboard/import", label: "Back to Shopify Import" }}
        />
      </div>
    </AppShell> 
  );
}