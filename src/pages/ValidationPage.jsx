import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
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
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Unlock,
  Wrench,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import { getWorkspaceListingsOverviewApi } from "../api/amazonListingService.js";
import { useValidation } from "../context/ValidationContext.jsx";
import { VALIDATION_SCHEMA_VERSION } from "../api/validationService.js";
import "./ValidationPage.css";

// ValidationPage component that manages the validation gate workflow, including listing queue, inspector panel, and action controls
const STATUS_TABS = [
  { id: "", label: "All" },
  { id: "VALIDATION_FAILED", label: "Failed" },
  { id: "READY_FOR_REVIEW", label: "Ready for Review" },
  { id: "TRANSFORMED", label: "Pending" },
];

const MAPPED_READY_STATUSES = new Set(["mapped", "approved", "needs_review"]);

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

function getMatchedListedTimestamp(item, listedItems) {
  const itemListingId = String(item._id || item.listingId || "").trim();
  const prodId = String(item.productId?._id || item.productId || "").trim();
  const shopifyId = String(
    item.shopifyProductId || item.originalData?.shopifyProductId || ""
  ).trim();
  const itemSkus = [
    item.sku,
    item.cleanedData?.sku,
    item.originalData?.sku,
  ]
    .filter(Boolean)
    .map((s) => String(s).trim().toUpperCase())
    .filter((s) => s !== "N/A");

  const itemTitle = String(
    item.candidatePayload?.item_name ||
      item.cleanedData?.title ||
      item.originalData?.title ||
      item.title ||
      ""
  )
    .trim()
    .toLowerCase();

  for (const l of listedItems) {
    const lId = String(l._id || l.listingId || "").trim();
    const lProdId = String(l.productId?._id || l.productId || "").trim();
    const lShopifyId = String(l.shopifyProductId || "").trim();
    const lSku = String(l.sku || "").trim().toUpperCase();
    const lTitle = String(l.candidatePayload?.item_name || l.title || "")
      .trim()
      .toLowerCase();

    const isMatch =
      (itemListingId && lId && itemListingId === lId) ||
      (prodId && lProdId && prodId === lProdId) ||
      (shopifyId && lShopifyId && shopifyId === lShopifyId) ||
      (lSku && lSku !== "N/A" && itemSkus.includes(lSku)) ||
      (itemTitle && lTitle && itemTitle === lTitle);

    if (isMatch) {
      return new Date(
        l.listedAt || l.updatedAt || l.createdAt || 0
      ).getTime();
    }
  }

  return null;
}

function filterActiveValidationListings(
  rawListings,
  listedItems,
  mappedProductIds,
  focusListingId = null,
  focusProductId = null
) {
  const mappedSet = Array.isArray(mappedProductIds)
    ? new Set(mappedProductIds)
    : null;

  return (rawListings || [])
    .filter((item) => {
      const itemListingId = String(item._id || item.listingId || "").trim();
      const itemProdId = String(
        item.productId?._id || item.productId || ""
      ).trim();

      if (
        (focusListingId && itemListingId === String(focusListingId)) ||
        (focusProductId && itemProdId === String(focusProductId))
      ) {
        return true;
      }

      const itemStatus = String(item.status || "").toUpperCase();
      if (["LISTED", "PUBLISHED"].includes(itemStatus)) return false;

      // Only include items that went through previous pipeline steps (AI Mapping + Rule Transformation)
      if (mappedSet !== null) {
        if (!itemProdId || !mappedSet.has(itemProdId)) return false;
      } else if (item.aiMapping?.status) {
        if (
          !MAPPED_READY_STATUSES.has(
            String(item.aiMapping.status).toLowerCase()
          )
        ) {
          return false;
        }
      }

      const listedAt = getMatchedListedTimestamp(item, listedItems);
      if (listedAt !== null) {
        const latestActivityAt = new Date(
          item.importedAt || item.transformedAt || item.updatedAt || 0
        ).getTime();
        if (latestActivityAt > listedAt) return true;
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
}

// Utility function to format attribute values for display in the inspector panel, handling undefined, null, empty strings, booleans, arrays, and objects
function formatAttributeValue(val) {
  if (val === undefined || val === null || val === "") return "— (Not provided)";
  if (typeof val === "boolean") return val ? "Yes (true)" : "No (false)";
  if (Array.isArray(val)) {
    return val.length > 0 ? `${val.length} item(s)` : "— (Empty list)";
  }
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

// ValidationPage component that manages the validation gate workflow, including listing queue, inspector panel, and action controls
export default function ValidationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const inspectorRef = useRef(null);

  const { accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();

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
    error,
    errorType,
    actionError,
    feedback,
    loadOverview,
    triggerWorkspaceValidation,
    revalidateSingle,
  } = useValidation();

  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [searchQuery, setSearchQuery] = useState("");
  const [showPayloadJson, setShowPayloadJson] = useState(false);
  const [remoteListedItems, setRemoteListedItems] = useState([]);
  const [mappedProductIds, setMappedProductIds] = useState(null);
  const [revalidatingActiveBatch, setRevalidatingActiveBatch] = useState(false);
  const [cachedActiveMetrics, setCachedActiveMetrics] = useState(null);

  const allListedItems = useMemo(
    () => [...readLocalListedItems(workspaceId), ...remoteListedItems],
    [workspaceId, remoteListedItems]
  );

  // Exclude already-live products & unmapped products so validation runs ONLY on the new pipeline items
  const activeListings = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const focusListingId =
      location.state?.focusListingId || params.get("listingId");
    const focusProductId =
      location.state?.focusProductId || params.get("productId");

    return filterActiveValidationListings(
      listings,
      allListedItems,
      mappedProductIds,
      focusListingId,
      focusProductId
    );
  }, [
    listings,
    allListedItems,
    mappedProductIds,
    location.search,
    location.state,
  ]);

  // Keep KPI counts scoped strictly to the active new products even when switching status tabs
  useEffect(() => {
    if (statusFilter === "") {
      setCachedActiveMetrics({
        readyForReview: activeListings.filter(
          (l) => l.status === "READY_FOR_REVIEW"
        ).length,
        validationFailed: activeListings.filter(
          (l) => l.status === "VALIDATION_FAILED"
        ).length,
        pendingValidation: activeListings.filter(
          (l) => l.status === "TRANSFORMED"
        ).length,
      });
    }
  }, [activeListings, statusFilter]);

  const activeMetrics = cachedActiveMetrics || {
    readyForReview: activeListings.filter(
      (l) => l.status === "READY_FOR_REVIEW"
    ).length,
    validationFailed: activeListings.filter(
      (l) => l.status === "VALIDATION_FAILED"
    ).length,
    pendingValidation: activeListings.filter(
      (l) => l.status === "TRANSFORMED"
    ).length,
  };

  // Sequential load + targeted validation ONLY on active new listings
  useEffect(() => {
    let active = true;

    (async () => {
      const params = new URLSearchParams(location.search);
      const focusListingId =
        location.state?.focusListingId || params.get("listingId");
      const focusProductId =
        location.state?.focusProductId || params.get("productId");
      const autoRevalidate = Boolean(
        location.state?.autoRevalidate || params.get("revalidate") === "1"
      );

      const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
      const headers = {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(workspaceId ? { "x-workspace-id": workspaceId } : {}),
      };

      setStatusFilter("");
      const [res, overviewRes, mappingRes] = await Promise.all([
        loadOverview({ status: "" }),
        getWorkspaceListingsOverviewApi({ workspaceId }, accessToken).catch(
          () => null
        ),
        fetch(`${apiBase}/api/v1/ai-mapping/products?page=1&limit=100`, {
          headers,
          credentials: "include",
        })
          .then((r) => (r.ok ? r.json() : null))
          .catch(() => null),
      ]);
      if (!active) return;

      const rawOverview =
        overviewRes?.listings ||
        overviewRes?.data?.listings ||
        (Array.isArray(overviewRes?.data) ? overviewRes.data : null) ||
        (Array.isArray(overviewRes) ? overviewRes : []);

      const listed = rawOverview.filter((l) =>
        ["LISTED", "PUBLISHED"].includes(String(l.status || "").toUpperCase())
      );
      setRemoteListedItems(listed);

      const rawMappedProducts =
        mappingRes?.products ||
        mappingRes?.data?.products ||
        (Array.isArray(mappingRes?.data) ? mappingRes.data : null) ||
        (Array.isArray(mappingRes) ? mappingRes : null);

      const readyIds = Array.isArray(rawMappedProducts)
        ? rawMappedProducts
            .filter((p) =>
              MAPPED_READY_STATUSES.has(
                String(p.aiMapping?.status || "").toLowerCase()
              )
            )
            .map((p) => String(p._id))
        : null;
      setMappedProductIds(readyIds);

      const combinedListed = [
        ...readLocalListedItems(workspaceId),
        ...listed,
      ];
      const freshListings = res?.listings || [];
      const freshActiveListings = filterActiveValidationListings(
        freshListings,
        combinedListed,
        readyIds,
        focusListingId,
        focusProductId
      );

      let matchedId = null;

      if (focusListingId || focusProductId) {
        const matched = freshActiveListings.find((item) => {
          const itemListingId = String(item._id || item.listingId || "");
          const itemProductId = String(item.productId || "");
          return (
            (focusListingId && itemListingId === String(focusListingId)) ||
            (focusProductId && itemProductId === String(focusProductId))
          );
        });

        if (matched) {
          matchedId = matched._id || matched.listingId;
          setSelectedListingId(matchedId);

          if (autoRevalidate && matchedId) {
            await revalidateSingle(matchedId);
            if (!active) return;
          }
        }
      }

      // Validate ONLY the pending (TRANSFORMED) listings among the new active products
      const pendingActiveItems = freshActiveListings.filter((item) => {
        const id = String(item._id || item.listingId || "");
        if (matchedId && id === String(matchedId)) return false;
        return item.status === "TRANSFORMED";
      });

      if (pendingActiveItems.length > 0) {
        setRevalidatingActiveBatch(true);
        try {
          for (const item of pendingActiveItems) {
            if (!active) return;
            const itemId = item._id || item.listingId;
            if (itemId) {
              await revalidateSingle(itemId);
            }
          }
          if (active) {
            await loadOverview({ status: "" });
          }
        } finally {
          if (active) setRevalidatingActiveBatch(false);
        }
        if (!active) return;
      }

      if (matchedId) {
        setSelectedListingId(matchedId);
        window.setTimeout(() => {
          inspectorRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 120);
      } else if (freshActiveListings.length > 0) {
        const firstActiveId =
          freshActiveListings[0]._id || freshActiveListings[0].listingId;
        if (firstActiveId) setSelectedListingId(firstActiveId);
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.key, workspaceId, accessToken]);

  // Keep selectedListingId pointed at an active new listing
  useEffect(() => {
    if (activeListings.length === 0) return;
    const isSelectedValid = activeListings.some(
      (l) => String(l._id || l.listingId) === String(selectedListingId)
    );
    if (!isSelectedValid) {
      const firstId = activeListings[0]._id || activeListings[0].listingId;
      if (firstId) setSelectedListingId(firstId);
    }
  }, [activeListings, selectedListingId, setSelectedListingId]);

  const activeListing = useMemo(() => {
    return (
      activeListings.find(
        (l) => String(l._id || l.listingId) === String(selectedListingId)
      ) || null
    );
  }, [activeListings, selectedListingId]);

  const filteredListings = useMemo(() => {
    if (!searchQuery.trim()) return activeListings;
    const q = searchQuery.trim().toLowerCase();
    return activeListings.filter((item) => {
      const title = (
        item.candidatePayload?.item_name ||
        item.title ||
        ""
      ).toLowerCase();
      const sku = (item.sku || "").toLowerCase();
      const pt = (item.productType || "").toLowerCase();
      return title.includes(q) || sku.includes(q) || pt.includes(q);
    });
  }, [activeListings, searchQuery]);

  const handleTabChange = (nextStatus) => {
    setStatusFilter(nextStatus);
    loadOverview({ status: nextStatus });
  };

  // Re-validates ONLY the active new products instead of older live products
  const handleRevalidateActiveCatalog = async () => {
    if (activeListings.length === 0) {
      await triggerWorkspaceValidation();
      return;
    }

    setRevalidatingActiveBatch(true);
    try {
      for (const item of activeListings) {
        const itemId = item._id || item.listingId;
        if (itemId) {
          await revalidateSingle(itemId);
        }
      }
      await loadOverview({ status: statusFilter });
    } finally {
      setRevalidatingActiveBatch(false);
    }
  };

  const latestReport = activeListing?.latestValidationId || null;
  const localIssues = latestReport?.localIssues || [];
  const amazonIssues = latestReport?.amazonIssues || [];
  const allIssues = [...localIssues, ...amazonIssues];
  const blockingIssuesCount = allIssues.filter(
    (iss) => iss.severity === "error"
  ).length;

  // Opens Step 7 (Rule Transformation) directly focused on this exact product & failing attribute
  const handleFixInRuleTransform = (issueObj = null) => {
    if (!activeListing) {
      navigate("/dashboard/transform");
      return;
    }

    const primaryIssue =
      issueObj ||
      allIssues.find((iss) => iss.severity === "error") ||
      allIssues[0] ||
      null;

    const targetListingId = activeListing._id || activeListing.listingId;
    const targetProductId = activeListing.productId || targetListingId;
    const params = new URLSearchParams();

    if (targetProductId) params.set("productId", String(targetProductId));
    if (targetListingId) params.set("listingId", String(targetListingId));
    if (primaryIssue?.field) params.set("field", String(primaryIssue.field));
    params.set("from", "validate");

    navigate(`/dashboard/transform?${params.toString()}`, {
      state: {
        focusProductId: targetProductId,
        focusListingId: targetListingId,
        focusSku: activeListing.sku,
        focusField: primaryIssue?.field || null,
        focusReason: primaryIssue?.reason || null,
        focusSuggestedFix: primaryIssue?.suggestedFix || null,
        fromValidation: true,
      },
    });
  };

  const handleNextListing = () => {
    if (filteredListings.length <= 1) return;
    const idx = filteredListings.findIndex(
      (l) => String(l._id || l.listingId) === String(selectedListingId)
    );
    const next = filteredListings[(idx + 1) % filteredListings.length];
    setSelectedListingId(next._id || next.listingId);
  };

  const fieldErrorMap = useMemo(() => {
    const map = {};
    for (const issue of allIssues) {
      if (issue.severity === "error" && !map[issue.field]) {
        map[issue.field] = issue.reason;
      }
    }
    return map;
  }, [allIssues]);

  const payload = activeListing?.candidatePayload || {};

  // Read-only attribute summary for diagnostic inspection
  const inspectedAttributes = useMemo(() => {
    if (!activeListing) return [];

    const baseAttrs = [
      { key: "item_name", label: "Product Title (item_name)", value: payload.item_name },
      { key: "brand", label: "Brand", value: payload.brand },
      {
        key: "external_product_id",
        label: "Barcode / GTIN (external_product_id)",
        value: payload.external_product_id,
      },
      {
        key: "standard_price",
        label: "Price & Currency",
        value:
          payload.standard_price !== undefined && payload.standard_price !== ""
            ? `${payload.standard_price} ${payload.currency || "USD"}`
            : "",
      },
      { key: "quantity", label: "Inventory Quantity", value: payload.quantity },
      { key: "condition_type", label: "Condition", value: payload.condition_type },
      {
        key: "main_image_url",
        label: "Main Image URL",
        value: payload.main_image_url,
      },
      {
        key: "bullet_points",
        label: "Bullet Points",
        value: Array.isArray(payload.bullet_points)
          ? `${payload.bullet_points.length} bullet(s) populated`
          : "",
      },
    ];

    const knownKeys = new Set(baseAttrs.map((a) => a.key));
    for (const issue of allIssues) {
      if (issue.field && !knownKeys.has(issue.field)) {
        knownKeys.add(issue.field);
        baseAttrs.push({
          key: issue.field,
          label: issue.field,
          value: payload[issue.field],
        });
      }
    }

    return baseAttrs;
  }, [activeListing, payload, allIssues]);

  const isBatchBusy = runningBatch || revalidatingActiveBatch;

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
                Module 7 · Automated SP-API Schema &amp; Compliance Checkpoint
              </p>
              <span className="val-schema-pill">
                <ShieldCheck size={12} />
                Schema {VALIDATION_SCHEMA_VERSION}
              </span>
            </div>
            <p className="val-sub">
              Read-only quality gate verifying Amazon schema rules before Seller
              Review. Listings stay locked (<code>canApprove: false</code>)
              until 0 blocking errors remain.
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
              onClick={handleRevalidateActiveCatalog}
              disabled={isBatchBusy}
            >
              {isBatchBusy ? (
                <Loader2 size={15} className="val-spin" />
              ) : (
                <Play size={15} />
              )}
              <span>
                {isBatchBusy ? "Re-Validating..." : "Re-Validate Catalog"}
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
            <strong className="txt-green">{activeMetrics.readyForReview}</strong>
            <small>
              <code>canApprove: true</code> · 0 blocking errors
            </small>
          </div>

          <div className="val-card val-kpi-card">
            <span className="val-caps">VALIDATION FAILED</span>
            <strong className="txt-red">{activeMetrics.validationFailed}</strong>
            <small>
              <code>canApprove: false</code> · Blocking errors found
            </small>
          </div>

          <div className="val-card val-kpi-card">
            <span className="val-caps">PENDING VALIDATION</span>
            <strong className="txt-amber">{activeMetrics.pendingValidation}</strong>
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
                  Select a listing to inspect why validation passed or failed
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

          {/* RIGHT PANEL: READ-ONLY VALIDATION REPORT + DIAGNOSTICS + AUDIT HISTORY */}
          <div ref={inspectorRef} className="val-card val-inspector-panel">
            {!activeListing ? (
              <div className="val-empty">
                <ShieldCheck size={24} />
                <p>
                  Select a listing on the left to view its schema &amp;
                  compliance diagnostic report.
                </p>
              </div>
            ) : (
              <>
                {/* Listing Gate Header */}
                <div className="val-inspector-head">
                  <div>
                    <div className="val-inspector-title-row">
                      <strong>
                        {payload.item_name ||
                          activeListing.title ||
                          activeListing.sku}
                      </strong>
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
                      SKU: <code>{activeListing.sku}</code> · Type:{" "}
                      <code>{activeListing.productType || "DEFAULT"}</code> ·
                      Status: <code>{activeListing.status}</code> · Marketplace:{" "}
                      <code>{activeListing.marketplaceId || "ATVPDKIKX0DER"}</code>
                    </small>
                  </div>

                  <div className="val-head-btns">
                    <button
                      type="button"
                      className="val-btn-ghost"
                      disabled={revalidatingSingle || isBatchBusy}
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
                      <span>Re-Validate</span>
                    </button>

                    <button
                      type="button"
                      className="val-btn-ghost"
                      onClick={handleNextListing}
                      disabled={filteredListings.length <= 1}
                    >
                      <span>Next</span>
                      <ArrowRight size={13} />
                    </button>
                  </div>
                </div>

                {/* Action / Mutation Error Alert */}
                {actionError && (
                  <div className="val-banner val-banner--error" role="alert">
                    <AlertCircle size={16} />
                    <span className="val-banner-text">{actionError}</span>
                  </div>
                )}

                {/* Gate Status Callout Banner */}
                {activeListing.status === "VALIDATION_FAILED" ||
                blockingIssuesCount > 0 ? (
                  <div className="val-diagnostic-callout is-failed">
                    <div className="val-diagnostic-copy">
                      <ShieldAlert size={18} />
                      <div>
                        <strong>
                          Validation Failed — {blockingIssuesCount} Blocking{" "}
                          {blockingIssuesCount === 1 ? "Error" : "Errors"} Found
                        </strong>
                        <p>
                          No manual edits are required on this screen. Fix the
                          missing or invalid attributes in{" "}
                          <strong>Rule Transformation</strong> and return here
                          to confirm pass status.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="val-btn-fix-redirect"
                      onClick={() => handleFixInRuleTransform()}
                    >
                      <Wrench size={14} />
                      <span>Fix in Rule Transformation</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                ) : activeListing.status === "READY_FOR_REVIEW" &&
                  allIssues.length === 0 ? (
                  <div className="val-banner val-banner--success">
                    <CheckCircle2 size={16} />
                    <span>
                      <strong>Gate Passed:</strong> 0 blocking errors &amp; 0
                      warnings. This listing is unlocked for Step 9 (Seller
                      Review).
                    </span>
                  </div>
                ) : null}

                {/* Section 1: Local Schema & Conditional Issues (Read-Only Diagnostics) */}
                {localIssues.length > 0 && (
                  <div className="val-issues-section">
                    <p className="val-caps">
                      SCHEMA &amp; CONDITIONAL FAILURE REASONS (
                      {localIssues.length})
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

                          <p className="val-issue-reason">
                            <strong>Why it failed:</strong> {iss.reason}
                          </p>

                          {iss.suggestedFix && (
                            <p className="val-issue-fix">
                              <strong>How to resolve:</strong>{" "}
                              {iss.suggestedFix}
                            </p>
                          )}

                          <div className="val-issue-footer">
                            {Array.isArray(iss.dependentFields) &&
                            iss.dependentFields.length > 0 ? (
                              <div className="val-deps-row">
                                <span>Related attributes:</span>
                                {iss.dependentFields.map((dep) => (
                                  <code key={dep}>{dep}</code>
                                ))}
                              </div>
                            ) : (
                              <span />
                            )}

                            <button
                              type="button"
                              className="val-fix-link-btn"
                              onClick={() => handleFixInRuleTransform(iss)}
                            >
                              <span>Fix in Rule Transformation</span>
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 2: Amazon SP-API Sandbox Issues (Read-Only Diagnostics) */}
                {amazonIssues.length > 0 && (
                  <div className="val-issues-section">
                    <p className="val-caps">
                      AMAZON SP-API SANDBOX DIAGNOSTICS ({amazonIssues.length})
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

                          <p className="val-issue-reason">
                            <strong>Why it flagged:</strong> {iss.reason}
                          </p>

                          {iss.suggestedFix && (
                            <p className="val-issue-fix">
                              <strong>How to resolve:</strong>{" "}
                              {iss.suggestedFix}
                            </p>
                          )}

                          <div className="val-issue-footer">
                            <span />
                            <button
                              type="button"
                              className="val-fix-link-btn"
                              onClick={() => handleFixInRuleTransform(iss)}
                            >
                              <span>Fix in Rule Transformation</span>
                              <ArrowRight size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section 3: Read-Only Validated Candidate Snapshot */}
                <div className="val-snapshot-section">
                  <div className="val-snapshot-head">
                    <div>
                      <span className="val-caps">
                        VALIDATED ATTRIBUTE SNAPSHOT (READ-ONLY)
                      </span>
                      <p className="val-sub">
                        Current transformed payload evaluated by the validation
                        engine
                      </p>
                    </div>

                    <button
                      type="button"
                      className="val-btn-ghost"
                      onClick={() => setShowPayloadJson((v) => !v)}
                    >
                      <Code2 size={13} />
                      <span>
                        {showPayloadJson ? "Attribute Cards" : "Raw JSON"}
                      </span>
                    </button>
                  </div>

                  {showPayloadJson ? (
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
                  ) : (
                    <div className="val-snapshot-grid">
                      {inspectedAttributes.map((attr) => {
                        const hasErr = Boolean(fieldErrorMap[attr.key]);
                        return (
                          <div
                            key={attr.key}
                            className={`val-snapshot-card ${
                              hasErr ? "has-issue" : ""
                            }`}
                          >
                            <div className="val-snapshot-card-top">
                              <small>{attr.label}</small>
                              {hasErr && (
                                <span className="val-snapshot-err-pill">
                                  Invalid / Missing
                                </span>
                              )}
                            </div>
                            <strong className="truncate">
                              {formatAttributeValue(attr.value)}
                            </strong>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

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
                        <div key={entry._id || i} className="val-history-row">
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
            <strong>{activeMetrics.readyForReview}</strong> of{" "}
            <strong>
              {activeMetrics.readyForReview +
                activeMetrics.validationFailed +
                activeMetrics.pendingValidation}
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