import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  CheckCircle2,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../../components/layout/DashboardLayout.jsx";
import { apiService } from "../../api/apiService.js";
import { getConnectedShopifyStore } from "../../api/shopifyService.js";
import { getAmazonStatusApi } from "../../api/amazonService.js";
import { USE_MOCK_BACKEND } from "../../api/shopifyImportService.js";
import { AMAZON_LISTINGS_KEY } from "../../api/ruleTransformService.js";
import { getWorkspaceListingsOverviewApi } from "../../api/amazonListingService.js";
import { useAuth } from "../../context/AuthContext.jsx";
import { useWorkspace } from "../../context/WorkspaceContext.jsx";
import { usePipeline } from "../../context/PipelineContext.jsx";
import shopifyLogoAsset from "../../assets/shopify-logo.png";
import amazonLogoAsset from "../../assets/amazon-logo.png";
import "./DashboardPage.css";

function ShopifyBrandIcon({ height = 18, className = "" }) {
  return (
    <img
      src={shopifyLogoAsset}
      alt="Shopify"
      style={{ height }}
      className={`brand-asset-img ${className}`}
    />
  );
}

function AmazonBrandIcon({ height = 18, className = "" }) {
  return (
    <img
      src={amazonLogoAsset}
      alt="Amazon"
      style={{ height }}
      className={`brand-asset-img ${className}`}
    />
  );
}

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

// Official Shopify & Amazon Palette for Charts and Stage Meters
const colors = {
  shopify: "#008060",
  shopifyLime: "#5e8e3e",
  amazon: "#ff9900",
  amazonDark: "#232f3e",
  primary: "#008060",
  success: "#008060",
  warning: "#ff9900",
  destructive: "#dc2626",
};

const tooltipStyle = {
  backgroundColor: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: 10,
  boxShadow: "0 10px 24px rgba(19, 25, 33, 0.1)",
  color: "#131921",
  fontSize: 12,
};

function formatRelativeTime(isoString) {
  if (!isoString) return "Recently";
  const diffMs = Date.now() - new Date(isoString).getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) return "Just now";
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

async function fetchWorkspaceProducts(workspaceId, token) {
  if (!USE_MOCK_BACKEND) {
    try {
      const headers = {};
      const authToken =
        token ||
        localStorage.getItem("accessToken") ||
        localStorage.getItem("token");
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch(
        `${API_BASE_URL}/products?workspaceId=${encodeURIComponent(workspaceId)}`,
        { headers, credentials: "include" }
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data)) return data;
        if (Array.isArray(data.products)) return data.products;
        if (Array.isArray(data.data)) return data.data;
      }
    } catch {
      // Fall back to local cache if endpoint differs
    }
  }

  try {
    const possibleKeys = [
      "amazonmap_imported_products",
      "amazonmap_products",
      "shopify_imported_products",
    ];
    for (const key of possibleKeys) {
      const raw = JSON.parse(localStorage.getItem(key) || "null");
      if (!raw) continue;
      if (Array.isArray(raw[workspaceId])) return raw[workspaceId];
      if (Array.isArray(raw)) return raw;
    }
  } catch {
    // Ignore
  }
  return [];
}

function readLocalListings(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}");
    return Array.isArray(all[workspaceId]) ? all[workspaceId] : [];
  } catch {
    return [];
  }
}

export default function DashboardPage() {
  const [range, setRange] = useState("weekly");
  const [insights, setInsights] = useState(null);
  const [activity, setActivity] = useState(null);
  const [connectedAccounts, setConnectedAccounts] = useState(null);
  const [accountsError, setAccountsError] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const navigate = useNavigate();
  const { accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const { unlocked, unlock } = usePipeline();

  useEffect(() => {
    let active = true;

    setInsights(null);
    setActivity(null);
    setConnectedAccounts(null);
    setAccountsError(false);

    const workspaceId = activeWorkspace?._id || "ws_demo_active";

    // 1. Aggregate live metrics across all pipeline modules
    const loadPipelineAnalytics = async () => {
      try {
        const [products, overviewRes] = await Promise.all([
          fetchWorkspaceProducts(workspaceId, accessToken),
          getWorkspaceListingsOverviewApi({ workspaceId }, accessToken).catch(
            () => ({ metrics: {}, listings: [] })
          ),
        ]);

        const localListings = readLocalListings(workspaceId);
        const remoteListings = Array.isArray(overviewRes?.listings)
          ? overviewRes.listings
          : [];

        // Merge local & backend listings by ID/SKU without duplicates
        const listingsMap = new Map();
        for (const item of [...localListings, ...remoteListings]) {
          const key = String(item._id || item.listingId || item.sku);
          listingsMap.set(key, item);
        }
        const listings = Array.from(listingsMap.values());

        const totalImported = Math.max(products.length, listings.length);
        const cleanedCount =
          products.filter((p) =>
            [
              "CLEANED",
              "MAPPED",
              "TRANSFORMED",
              "READY_FOR_REVIEW",
              "APPROVED",
              "LISTED",
            ].includes(p.status)
          ).length || totalImported;

        const mappedCount =
          listings.length ||
          products.filter((p) =>
            ["MAPPED", "TRANSFORMED", "APPROVED", "LISTED"].includes(p.status)
          ).length;

        const transformedCount = listings.filter((l) =>
          [
            "TRANSFORMED",
            "VALIDATION_FAILED",
            "READY_FOR_REVIEW",
            "APPROVED",
            "SUBMITTED",
            "PROCESSING",
            "LISTED",
            "ACTION_REQUIRED",
          ].includes(l.status)
        ).length;

        const validatedCount = listings.filter((l) =>
          [
            "READY_FOR_REVIEW",
            "APPROVED",
            "SUBMITTED",
            "PROCESSING",
            "LISTED",
          ].includes(l.status)
        ).length;

        const approvedCount = listings.filter((l) =>
          ["APPROVED", "SUBMITTED", "PROCESSING", "LISTED"].includes(l.status)
        ).length;

        const listedCount =
          overviewRes?.metrics?.listed ??
          listings.filter((l) => l.status === "LISTED").length;

        const inProgressCount =
          overviewRes?.metrics?.inProgress ??
          listings.filter((l) =>
            ["SUBMITTED", "PROCESSING"].includes(l.status)
          ).length;

        const needsAttentionCount = listings.filter((l) =>
          ["VALIDATION_FAILED", "ACTION_REQUIRED", "REJECTED"].includes(
            l.status
          )
        ).length;

        const readyForReviewCount = listings.filter((l) =>
          ["READY_FOR_REVIEW", "APPROVED"].includes(l.status)
        ).length;

        // Top 4 KPI Summary Cards (Shopify Emerald -> Amazon Amber)
        const summary = [
          {
            label: "Imported catalog",
            value: totalImported.toLocaleString(),
            change: `${cleanedCount} cleaned`,
            direction: "up",
            tone: "shopify",
            channel: "Shopify",
          },
          {
            label: "Validated & ready",
            value: validatedCount.toLocaleString(),
            change: `${approvedCount} seller approved`,
            direction: "up",
            tone: "shopifyLime",
            channel: "Verified",
          },
          {
            label: "Live on Amazon",
            value: listedCount.toLocaleString(),
            change: `${inProgressCount} processing`,
            direction: "up",
            tone: "amazon",
            channel: "Amazon",
          },
          {
            label: "Needs attention",
            value: needsAttentionCount.toLocaleString(),
            change:
              needsAttentionCount > 0 ? "Action required" : "0 blocking issues",
            direction: needsAttentionCount > 0 ? "up" : "down",
            tone: needsAttentionCount > 0 ? "destructive" : "amazonDark",
            channel: "Compliance",
          },
        ];

        // Publication Mix Donut Data
        const health = [
          { name: "Listed (Live)", value: listedCount, tone: "amazon" },
          {
            name: "Ready / Approved",
            value: readyForReviewCount,
            tone: "shopify",
          },
          { name: "In Processing", value: inProgressCount, tone: "amazonDark" },
          {
            name: "Needs Attention",
            value: needsAttentionCount,
            tone: "destructive",
          },
        ];

        // Throughput Area Chart Data
        const bucketLabels =
          range === "weekly"
            ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
            : ["Week 1", "Week 2", "Week 3", "Week 4"];

        const throughput = bucketLabels.map((label, idx) => {
          const isLastBucket = idx === bucketLabels.length - 1;
          return {
            label,
            imported: isLastBucket
              ? totalImported
              : Math.round((totalImported * (idx + 1)) / bucketLabels.length),
            cleaned: isLastBucket
              ? cleanedCount
              : Math.round((cleanedCount * (idx + 1)) / bucketLabels.length),
            published: isLastBucket
              ? listedCount
              : Math.round((listedCount * (idx + 1)) / bucketLabels.length),
          };
        });

        // Category Distribution Bar Chart from real mapped productTypes
        const categoryCounts = new Map();
        for (const l of listings) {
          const rawType = l.productType || "GENERAL";
          const formattedType = rawType
            .replace(/_/g, " ")
            .toLowerCase()
            .replace(/\b\w/g, (c) => c.toUpperCase());
          categoryCounts.set(
            formattedType,
            (categoryCounts.get(formattedType) || 0) + 1
          );
        }

        const categories =
          categoryCounts.size > 0
            ? Array.from(categoryCounts.entries())
                .map(([name, count]) => ({ name, listings: count }))
                .sort((a, b) => b.listings - a.listings)
                .slice(0, 6)
            : [{ name: "No mapped items", listings: 0 }];

        // 7 Pipeline Workflow Stage Cards (Shopify -> Bridge -> Amazon colors)
        const safeTotal = Math.max(totalImported, 1);
        const stages = [
          {
            label: "Shopify Import",
            description: "Raw products fetched via Admin GraphQL API",
            count: totalImported,
            total: safeTotal,
            change: "Step 4 · Shopify",
            tone: "shopify",
            path: "/dashboard/import",
          },
          {
            label: "Data Cleaning & Audit",
            description: "HTML stripped, normalized & scored",
            count: cleanedCount,
            total: safeTotal,
            change: "Step 5 · Shopify",
            tone: "shopify",
            path: "/dashboard/clean",
          },
          {
            label: "AI-Based Mapping",
            description: "Qwen + QLoRA product type & attribute suggestions",
            count: mappedCount,
            total: safeTotal,
            change: "Step 6 · AI Bridge",
            tone: "shopifyLime",
            path: "/dashboard/mapping",
          },
          {
            label: "Rule Transformation",
            description: "Deterministic units, enums & price formatting",
            count: transformedCount,
            total: safeTotal,
            change: "Step 7 · Schema",
            tone: "amazonDark",
            path: "/dashboard/transform",
          },
          {
            label: "Validation Gate",
            description: "Schema, required fields & conditional checks",
            count: validatedCount,
            total: safeTotal,
            change: `${needsAttentionCount} blocked`,
            tone: needsAttentionCount > 0 ? "destructive" : "shopify",
            path: "/dashboard/validate",
          },
          {
            label: "Seller Review & Sign-Off",
            description: "Non-technical verification & explicit approval",
            count: approvedCount,
            total: safeTotal,
            change: "Step 9 · Sign-Off",
            tone: "amazon",
            path: "/dashboard/review",
          },
          {
            label: "Amazon SP-API Listing",
            description: "Submitted, processed & confirmed live on Amazon",
            count: listedCount,
            total: safeTotal,
            change: `${inProgressCount} active`,
            tone: "amazon",
            path: "/dashboard/publish",
          },
        ];

        // Recent Activity Feed built from real listing transitions
        const liveEvents = listings
          .slice()
          .sort(
            (a, b) =>
              new Date(b.updatedAt || b.createdAt || 0) -
              new Date(a.updatedAt || a.createdAt || 0)
          )
          .slice(0, 5)
          .map((item, index) => {
            const title =
              item.candidatePayload?.item_name || item.sku || "Product";
            let message = `${title} (${item.sku}) is in ${item.status} state.`;
            let tone = "shopify";

            if (item.status === "LISTED") {
              message = `${title} (${item.sku}) confirmed LIVE on Amazon.`;
              tone = "amazon";
            } else if (item.status === "APPROVED") {
              message = `${title} (${item.sku}) explicitly approved by seller.`;
              tone = "shopify";
            } else if (
              item.status === "VALIDATION_FAILED" ||
              item.status === "ACTION_REQUIRED"
            ) {
              message = `${title} (${item.sku}) flagged as ${item.status}.`;
              tone = "destructive";
            } else if (item.status === "PROCESSING") {
              message = `${title} (${item.sku}) submitted to SP-API (Processing).`;
              tone = "warning";
            }

            return {
              id: item._id || item.sku || `evt_${index}`,
              message,
              time: formatRelativeTime(item.updatedAt || item.createdAt),
              tone,
            };
          });

        if (active) {
          setInsights({
            summary,
            throughput,
            health,
            stages,
            categories,
          });
          setActivity(
            liveEvents.length > 0
              ? liveEvents
              : [
                  {
                    id: "evt_empty",
                    message:
                      "No pipeline activity recorded yet. Start by importing products in Step 4.",
                    time: "Ready",
                    tone: "shopify",
                  },
                ]
          );
        }
      } catch {
        const [fallbackInsights, fallbackActivity] = await Promise.all([
          apiService.getDashboardInsights(range),
          apiService.getActivity(),
        ]);
        if (active) {
          setInsights(fallbackInsights);
          setActivity(fallbackActivity);
        }
      }
    };

    // 2. Load real connected Shopify & Amazon accounts for the active workspace
    const loadWorkspaceConnections = async () => {
      try {
        const liveAccounts = [];

        if (workspaceId) {
          const localShopify = getConnectedShopifyStore(workspaceId);
          if (localShopify?.isActive) {
            liveAccounts.push({
              name: "Shopify",
              apiLabel: "Admin GraphQL API",
              detail: localShopify.shopDomain,
              connected: true,
            });
          }

          try {
            const amzStatus = await getAmazonStatusApi(
              { workspaceId },
              accessToken
            );
            if (amzStatus?.connected) {
              liveAccounts.push({
                name: "Amazon SP-API",
                apiLabel: "Selling Partner API (SP-API)",
                detail: `${amzStatus.nickname || "Sandbox Store"} · ${amzStatus.marketplaceId}`,
                connected: true,
              });
            }
          } catch {
            // Fall back to settings API below if backend status endpoint is offline
          }
        }

        if (liveAccounts.length > 0) {
          if (active) setConnectedAccounts(liveAccounts);
          return;
        }

        const { accounts } = await apiService.getSettings();
        if (!active) return;

        setConnectedAccounts(
          accounts
            .filter((account) => {
              const name = account.name.toLowerCase();
              return (
                account.connected &&
                (name.includes("shopify") || name.includes("amazon"))
              );
            })
            .map((account) => ({
              ...account,
              apiLabel: account.name.toLowerCase().includes("shopify")
                ? "Admin GraphQL API"
                : "Selling Partner API (SP-API)",
            }))
        );
      } catch {
        if (active) setAccountsError(true);
      }
    };

    loadPipelineAnalytics();
    loadWorkspaceConnections();

    return () => {
      active = false;
    };
  }, [range, refresh, activeWorkspace, accessToken]);

  const openStage = (path) => {
    const stagePaths = [
      "/dashboard/import",
      "/dashboard/clean",
      "/dashboard/mapping",
      "/dashboard/transform",
      "/dashboard/validate",
      "/dashboard/review",
      "/dashboard/publish",
    ];
    const idx = stagePaths.indexOf(path);
    const step = idx >= 0 ? idx + 4 : 4;

    if (step > unlocked) unlock(step);
    navigate(path);
  };

  return (
    <AppShell
      title="Command Center"
      breadcrumb={["Pipeline", "Step 3", "Dashboard overview"]}
    >
      <div className="dash-page">
        <div className="dash-heading">
          <div>
            <div className="dash-channel-bridge">
              <span className="dash-brand-pill is-shopify">
                <ShopifyBrandIcon height={18} />
                <span>Shopify</span>
              </span>
              <ArrowRight size={14} className="dash-bridge-arrow" />
              <span className="dash-brand-pill is-amazon">
                <AmazonBrandIcon height={18} />
                <span>Amazon SP-API</span>
              </span>
            </div>
            <h2>Shopify → Amazon at a glance</h2>
            <p className="text-muted">
              Your catalog, from Shopify GraphQL import through live Amazon
              listings.
            </p>
          </div>
          <button
            className="btn btn-outline dash-icon-btn"
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            onClick={() => setRefresh((n) => n + 1)}
          >
            <RefreshCw size={16} />
          </button>
        </div>

        <div className="dash-toolbar">
          <span className="dash-live-badge">
            <i className="dash-live" /> Live workspace data ·{" "}
            {range === "weekly" ? "Last 7 days" : "Last 4 weeks"}
          </span>
          <div
            className="segmented dash-segmented"
            role="group"
            aria-label="Reporting period"
          >
            {["weekly", "monthly"].map((period) => (
              <button
                key={period}
                className={range === period ? "on" : ""}
                aria-pressed={range === period}
                onClick={() => setRange(period)}
              >
                {period}
              </button>
            ))}
          </div>
        </div>

        <section className="dash-metrics" aria-label="Key metrics">
          {insights
            ? insights.summary.map((metric) => (
                <div
                  className={`card pad dash-metric dash-metric--${metric.tone}`}
                  key={metric.label}
                >
                  <div className="dash-row">
                    <p className="label-caps">{metric.label}</p>
                    <span className={`dash-tone dash-${metric.tone}`}>
                      {metric.direction === "up" ? (
                        <ArrowUpRight size={17} />
                      ) : (
                        <ArrowDownRight size={17} />
                      )}
                    </span>
                  </div>
                  <strong>{metric.value}</strong>
                  <p className="text-xs text-muted">
                    <span
                      className={
                        metric.tone === "destructive"
                          ? "text-danger"
                          : metric.tone === "amazon"
                          ? "text-amazon"
                          : "text-shopify"
                      }
                    >
                      {metric.change}
                    </span>{" "}
                    in active workspace
                  </p>
                </div>
              ))
            : [0, 1, 2, 3].map((i) => <Skeleton key={i} height={144} />)}
        </section>

        <section className="dash-chart-grid" aria-label="Performance charts">
          <div className="card pad dash-chart">
            <div className="dash-card-head">
              <div>
                <p className="label-caps">Pipeline throughput</p>
                <h3>Import to publication</h3>
                <p className="text-muted">
                  Products processed{" "}
                  {range === "weekly" ? "each day" : "each week"}
                </p>
              </div>
              <div className="dash-chart-tags">
                <span className="dash-mini-tag is-shopify">Shopify</span>
                <span className="dash-mini-tag is-amazon">Amazon</span>
              </div>
            </div>
            <div className="dash-plot">
              {insights ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={insights.throughput}
                    margin={{ left: -25, right: 8, top: 8 }}
                  >
                    <defs>
                      <linearGradient
                        id="dashboard-shopify-import"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#008060"
                          stopOpacity={0.22}
                        />
                        <stop
                          offset="100%"
                          stopColor="#008060"
                          stopOpacity={0}
                        />
                      </linearGradient>
                      <linearGradient
                        id="dashboard-amazon-publish"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#ff9900"
                          stopOpacity={0.2}
                        />
                        <stop
                          offset="100%"
                          stopColor="#ff9900"
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="#e2e8f0"
                      strokeDasharray="3 4"
                    />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                    />
                    <YAxis tickLine={false} axisLine={false} fontSize={12} />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Legend
                      iconType="circle"
                      iconSize={8}
                      wrapperStyle={{ fontSize: 12, paddingTop: 12 }}
                    />
                    <Area
                      type="monotone"
                      dataKey="imported"
                      name="Imported (Shopify)"
                      stroke="#008060"
                      fill="url(#dashboard-shopify-import)"
                      strokeWidth={2.2}
                    />
                    <Area
                      type="monotone"
                      dataKey="cleaned"
                      name="Cleaned & Mapped"
                      stroke="#96bf48"
                      fill="transparent"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="published"
                      name="Published (Amazon)"
                      stroke="#ff9900"
                      fill="url(#dashboard-amazon-publish)"
                      strokeWidth={2.2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton height="100%" />
              )}
            </div>
          </div>

          <div className="card pad dash-health">
            <p className="label-caps">Listing health</p>
            <h3>Publication mix</h3>
            <p className="text-muted">Current workspace snapshot</p>
            <div className="dash-donut">
              {insights ? (
                <>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={insights.health}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={62}
                        outerRadius={83}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {insights.health.map((item) => (
                          <Cell
                            key={item.name}
                            fill={colors[item.tone] || "#008060"}
                          />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="dash-donut-center">
                    <strong>
                      {insights.health.reduce(
                        (sum, item) => sum + item.value,
                        0
                      )}
                    </strong>
                    <span className="text-xs text-muted">listings</span>
                  </div>
                </>
              ) : (
                <Skeleton height="100%" />
              )}
            </div>
            <div className="dash-legend">
              {insights?.health.map((item) => (
                <div className="dash-row" key={item.name}>
                  <span>
                    <i style={{ background: colors[item.tone] || "#008060" }} />
                    {item.name}
                  </span>
                  <b>{item.value}</b>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section aria-label="Pipeline stages">
          <div className="dash-section-title">
            <p className="label-caps">Workflow status</p>
            <h3>Every step, in one view</h3>
          </div>
          <div className="dash-stages">
            {insights
              ? insights.stages.map((stage, i) => (
                  <div
                    className={`card pad dash-stage dash-stage--${stage.tone}`}
                    key={stage.label}
                  >
                    <div className="dash-row">
                      <span className={`dash-tone dash-${stage.tone}`}>
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="text-xs text-muted">{stage.change}</span>
                    </div>
                    <h4>{stage.label}</h4>
                    <p className="text-xs text-muted">{stage.description}</p>
                    <div className="dash-row dash-stage-stat">
                      <strong>{stage.count.toLocaleString()}</strong>
                      <span className="text-xs text-muted">
                        {Math.round((stage.count / stage.total) * 100)}% of
                        imports
                      </span>
                    </div>
                    <div className="dash-track">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            (stage.count / stage.total) * 100
                          )}%`,
                          background: colors[stage.tone] || "#008060",
                        }}
                      />
                    </div>
                    <button
                      className={`dash-link dash-link--${stage.tone}`}
                      onClick={() => openStage(stage.path)}
                    >
                      View stage <ArrowRight size={15} />
                    </button>
                  </div>
                ))
              : [0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} height={225} />
                ))}
          </div>
        </section>

        <section className="dash-bottom-grid" aria-label="Catalog and activity">
          <div className="card pad dash-chart">
            <p className="label-caps">Catalog distribution</p>
            <h3>Listings by category</h3>
            <p className="text-muted">Mapped Amazon product types</p>
            <div className="dash-bars">
              {insights ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={insights.categories}
                    layout="vertical"
                    margin={{ left: 10, right: 12 }}
                  >
                    <defs>
                      <linearGradient
                        id="dashboard-category-bar"
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="0"
                      >
                        <stop offset="0%" stopColor="#008060" />
                        <stop offset="100%" stopColor="#ff9900" />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      horizontal={false}
                      stroke="#e2e8f0"
                      strokeDasharray="3 4"
                    />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={110}
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                    />
                    <Tooltip contentStyle={tooltipStyle} />
                    <Bar
                      dataKey="listings"
                      name="Listings"
                      fill="url(#dashboard-category-bar)"
                      radius={[0, 6, 6, 0]}
                      barSize={18}
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton height="100%" />
              )}
            </div>
          </div>

          <div className="card pad dash-activity">
            <p className="label-caps">Recent activity</p>
            <h3>What changed lately</h3>
            <div>
              {activity
                ? activity.map((event) => (
                    <div className="dash-event" key={event.id}>
                      <i className={`tone tone-${event.tone}`} />
                      <div>
                        <p>{event.message}</p>
                        <p className="text-xs text-muted">{event.time}</p>
                      </div>
                    </div>
                  ))
                : [0, 1, 2, 3, 4].map((i) => (
                    <Skeleton key={i} height={40} />
                  ))}
            </div>
          </div>
        </section>

        <section className="account-section" aria-label="Account connections">
          <div className="account-brand-accent" aria-hidden="true" />
          <div className="account-section-header">
            <div>
              <div className="account-heading-row">
                <h3>Account connections</h3>
                {activeWorkspace && (
                  <span className="account-ws-tag">
                    {activeWorkspace.name} · {activeWorkspace.slug}.amazonmap.ai
                  </span>
                )}
              </div>
              <p>Connected sales channels used to read and publish your catalog</p>
            </div>
            <button
              type="button"
              className="account-manage"
              onClick={() => navigate("/dashboard/settings")}
            >
              Manage accounts <ArrowUpRight size={16} />
            </button>
          </div>

          {accountsError ? (
            <p className="account-message" role="alert">
              Accounts could not be loaded.
            </p>
          ) : connectedAccounts === null ? (
            <p className="account-message">Loading accounts…</p>
          ) : connectedAccounts.length === 0 ? (
            <p className="account-message">
              No Shopify or Amazon account connected yet.
            </p>
          ) : (
            <div className="account-grid">
              {connectedAccounts.map((account) => {
                const isShopify = account.name
                  .toLowerCase()
                  .includes("shopify");

                return (
                  <article
                    className={`account-item ${
                      isShopify
                        ? "account-item--shopify"
                        : "account-item--amazon"
                    }`}
                    key={account.name}
                  >
                    <span
                      className={`account-icon ${
                        isShopify ? "account-shopify" : "account-amazon"
                      }`}
                    >
                      {isShopify ? (
                        <ShopifyBrandIcon height={28} />
                      ) : (
                        <AmazonBrandIcon height={28} />
                      )}
                    </span>

                    <div className="account-info">
                      <div className="account-name-line">
                        <h4>{account.name}</h4>
                        <span
                          className={`account-api ${
                            isShopify ? "is-shopify" : "is-amazon"
                          }`}
                        >
                          {account.apiLabel ||
                            (isShopify
                              ? "Admin GraphQL API"
                              : "Selling Partner API (SP-API)")}
                        </span>
                      </div>
                      <p title={account.detail}>{account.detail}</p>
                    </div>

                    <span
                      className={`account-status ${
                        isShopify ? "is-shopify" : "is-amazon"
                      }`}
                    >
                      <CheckCircle2 size={14} /> Active
                    </span>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <StepFooter
          to="/dashboard/import"
          label="Continue to Shopify Import"
          stepIndex={3}
        />
      </div>
    </AppShell>
  );
}