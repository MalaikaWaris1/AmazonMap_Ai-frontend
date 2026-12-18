import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, useInView } from "framer-motion";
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
import { getShopifyStatusApi } from "../../api/shopifyService.js";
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

const ULTRA_SMOOTH_EASE = [0.16, 1, 0.3, 1];

const STRICT_VIEWPORT = {
  once: true,
  amount: 0.35,
  margin: "-70px",
};

const gpuLayerStyle = {
  willChange: "transform, opacity",
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
};

const calmSpring = {
  type: "spring",
  stiffness: 180,
  damping: 26,
  mass: 0.9,
};

const headerStaggerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.18,
      delayChildren: 0.08,
    },
  },
};

const headerItemVariants = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 1.05,
      ease: ULTRA_SMOOTH_EASE,
    },
  },
};

const metricsGridVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.18,
      delayChildren: 0.15,
    },
  },
};

const metricCardVariants = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 1.05,
      ease: ULTRA_SMOOTH_EASE,
    },
  },
};

const stagesGridVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.14,
      delayChildren: 0.12,
    },
  },
};

const stageCardVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 1.05,
      ease: ULTRA_SMOOTH_EASE,
    },
  },
};

const activityListVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
      delayChildren: 0.2,
    },
  },
};

const activityItemVariants = {
  hidden: { opacity: 0, x: -16 },
  visible: {
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.9,
      ease: ULTRA_SMOOTH_EASE,
    },
  },
};

const accountsGridVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.18,
      delayChildren: 0.15,
    },
  },
};

const accountCardVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 1.0,
      ease: ULTRA_SMOOTH_EASE,
    },
  },
};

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

const API_BASE_URL = (
  import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1"
)
  .trim()
  .replace(/\/+$/, "");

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

// Higher rank = further along in the pipeline (prevents stale records overwriting LISTED items)
const STATUS_RANK = {
  IMPORTED: 1,
  CLEANED: 2,
  MAPPED: 3,
  TRANSFORMED: 4,
  VALIDATION_FAILED: 5,
  READY_FOR_REVIEW: 6,
  REJECTED: 6,
  APPROVED: 7,
  SUBMITTED: 8,
  PROCESSING: 9,
  ACTION_REQUIRED: 9,
  LISTED: 10,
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
        localStorage.getItem("amazonmap_access_token") ||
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
      if (Array.isArray(raw)) {
        const filtered = raw.filter(
          (p) => !p.workspaceId || p.workspaceId === workspaceId
        );
        if (filtered.length > 0) return filtered;
      }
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

function mergeUniqueListings(localListings, remoteListings) {
  const listingsMap = new Map();

  for (const item of [...localListings, ...remoteListings]) {
    if (!item) continue;
    // Normalize by SKU first so local & MongoDB records for the same product never duplicate
    const rawKey = item.sku || item._id || item.listingId;
    if (!rawKey) continue;
    const key = String(rawKey).trim().toUpperCase();

    const existing = listingsMap.get(key);
    if (!existing) {
      listingsMap.set(key, item);
      continue;
    }

    const existingTime = new Date(
      existing.updatedAt || existing.createdAt || 0
    ).getTime();
    const itemTime = new Date(item.updatedAt || item.createdAt || 0).getTime();

    if (itemTime > existingTime) {
      listingsMap.set(key, item);
    } else if (itemTime === existingTime) {
      const existingRank = STATUS_RANK[existing.status] || 0;
      const itemRank = STATUS_RANK[item.status] || 0;
      if (itemRank >= existingRank) {
        listingsMap.set(key, item);
      }
    }
  }

  return Array.from(listingsMap.values());
}

export default function DashboardPage() {
  const [range, setRange] = useState("weekly");
  const [insights, setInsights] = useState(null);
  const [activity, setActivity] = useState(null);
  const [connectedAccounts, setConnectedAccounts] = useState(null);
  const [accountsError, setAccountsError] = useState(false);
  const [refresh, setRefresh] = useState(0);

  const throughputRef = useRef(null);
  const healthRef = useRef(null);
  const stagesSectionRef = useRef(null);
  const categoryCardRef = useRef(null);
  const activityCardRef = useRef(null);
  const accountsSectionRef = useRef(null);

  const isThroughputInView = useInView(throughputRef, STRICT_VIEWPORT);
  const isHealthInView = useInView(healthRef, STRICT_VIEWPORT);
  const isStagesInView = useInView(stagesSectionRef, {
    once: true,
    amount: 0.2,
    margin: "-60px",
  });
  const isCategoryInView = useInView(categoryCardRef, STRICT_VIEWPORT);
  const isActivityInView = useInView(activityCardRef, STRICT_VIEWPORT);
  const isAccountsInView = useInView(accountsSectionRef, STRICT_VIEWPORT);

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

    const realWorkspaceId = activeWorkspace?._id || null;
    const workspaceId = realWorkspaceId || "ws_demo_active";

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

        const listings = mergeUniqueListings(localListings, remoteListings);

        const totalImported = Math.max(products.length, listings.length);

        const cleanedProductsCount = products.filter((p) =>
          [
            "CLEANED",
            "MAPPED",
            "TRANSFORMED",
            "READY_FOR_REVIEW",
            "APPROVED",
            "LISTED",
          ].includes(p.status)
        ).length;
        // Any product that already produced an Amazon listing has also passed cleaning
        const cleanedCount = Math.min(
          totalImported,
          Math.max(cleanedProductsCount, listings.length)
        );

        const mappedProductsCount = products.filter((p) =>
          ["MAPPED", "TRANSFORMED", "APPROVED", "LISTED"].includes(p.status)
        ).length;
        const mappedCount = Math.min(
          totalImported,
          Math.max(listings.length, mappedProductsCount)
        );

        const transformedCount = listings.filter((l) =>
          [
            "TRANSFORMED",
            "VALIDATION_FAILED",
            "READY_FOR_REVIEW",
            "REJECTED",
            "APPROVED",
            "SUBMITTED",
            "PROCESSING",
            "ACTION_REQUIRED",
            "LISTED",
          ].includes(l.status)
        ).length;

        const validatedCount = listings.filter((l) =>
          [
            "READY_FOR_REVIEW",
            "REJECTED",
            "APPROVED",
            "SUBMITTED",
            "PROCESSING",
            "ACTION_REQUIRED",
            "LISTED",
          ].includes(l.status)
        ).length;

        const approvedCount = listings.filter((l) =>
          [
            "APPROVED",
            "SUBMITTED",
            "PROCESSING",
            "ACTION_REQUIRED",
            "LISTED",
          ].includes(l.status)
        ).length;

        const localListedCount = listings.filter(
          (l) => l.status === "LISTED"
        ).length;
        const listedCount = Math.max(
          Number(overviewRes?.metrics?.listed || 0),
          localListedCount
        );

        const localInProgressCount = listings.filter((l) =>
          ["SUBMITTED", "PROCESSING"].includes(l.status)
        ).length;
        const inProgressCount = Math.max(
          Number(overviewRes?.metrics?.inProgress || 0),
          localInProgressCount
        );

        const needsAttentionCount = listings.filter((l) =>
          ["VALIDATION_FAILED", "ACTION_REQUIRED", "REJECTED"].includes(
            l.status
          )
        ).length;

        const readyForReviewCount = listings.filter((l) =>
          ["READY_FOR_REVIEW", "APPROVED"].includes(l.status)
        ).length;

        // Top 4 KPI Summary Cards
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

        // Throughput Area Chart Data (Based on real product/listing timestamps)
        const now = new Date();
        const buckets = [];

        if (range === "weekly") {
          for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i);
            const endOfDay = new Date(
              d.getFullYear(),
              d.getMonth(),
              d.getDate(),
              23,
              59,
              59,
              999
            ).getTime();

            const dayName = d.toLocaleDateString("en-US", { weekday: "short" });
            buckets.push({
              label: i === 0 ? `${dayName} (Today)` : dayName,
              cutoff: endOfDay,
            });
          }
        } else {
          for (let i = 3; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(now.getDate() - i * 7);
            const endOfWeek = new Date(
              d.getFullYear(),
              d.getMonth(),
              d.getDate(),
              23,
              59,
              59,
              999
            ).getTime();

            buckets.push({
              label: i === 0 ? "This Week" : `Week ${4 - i}`,
              cutoff: endOfWeek,
            });
          }
        }

        const getTimeMs = (item) => {
          const ts = new Date(
            item?.updatedAt || item?.importedAt || item?.createdAt || Date.now()
          ).getTime();
          return Number.isNaN(ts) ? Date.now() : ts;
        };

        const cleanedStatuses = [
          "CLEANED",
          "MAPPED",
          "TRANSFORMED",
          "READY_FOR_REVIEW",
          "APPROVED",
          "LISTED",
        ];

        const throughput = buckets.map((bucket, idx) => {
          const isLastBucket = idx === buckets.length - 1;
          if (isLastBucket) {
            return {
              label: bucket.label,
              imported: totalImported,
              cleaned: cleanedCount,
              published: listedCount,
            };
          }

          const prodUpToDay = products.filter(
            (p) => getTimeMs(p) <= bucket.cutoff
          );
          const listUpToDay = listings.filter(
            (l) => getTimeMs(l) <= bucket.cutoff
          );

          return {
            label: bucket.label,
            imported: Math.max(prodUpToDay.length, listUpToDay.length),
            cleaned: Math.max(
              prodUpToDay.filter((p) => cleanedStatuses.includes(p.status)).length,
              listUpToDay.length
            ),
            published: listUpToDay.filter((l) => l.status === "LISTED").length,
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

        // 7 Pipeline Workflow Stage Cards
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

        // Recent Activity Feed built from real listing transitions (newest first)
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
            } else if (item.status === "READY_FOR_REVIEW") {
              message = `${title} (${item.sku}) passed validation and awaits sign-off.`;
              tone = "shopifyLime";
            } else if (
              item.status === "VALIDATION_FAILED" ||
              item.status === "ACTION_REQUIRED" ||
              item.status === "REJECTED"
            ) {
              message = `${title} (${item.sku}) flagged as ${item.status}.`;
              tone = "destructive";
            } else if (
              item.status === "PROCESSING" ||
              item.status === "SUBMITTED"
            ) {
              message = `${title} (${item.sku}) submitted to SP-API (${item.status}).`;
              tone = "warning";
            } else if (item.status === "TRANSFORMED") {
              message = `${title} (${item.sku}) transformed into Amazon schema.`;
              tone = "amazonDark";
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

    // 2. Load real connected Shopify & Amazon accounts independently from backend
    const loadWorkspaceConnections = async () => {
      try {
        const liveAccounts = [];
        let hasShopify = false;
        let hasAmazon = false;

        if (realWorkspaceId) {
          const [shopifyResult, amazonResult] = await Promise.allSettled([
            getShopifyStatusApi({ workspaceId: realWorkspaceId }, accessToken),
            getAmazonStatusApi({ workspaceId: realWorkspaceId }, accessToken),
          ]);

          if (
            shopifyResult.status === "fulfilled" &&
            shopifyResult.value?.connected &&
            shopifyResult.value?.store
          ) {
            hasShopify = true;
            liveAccounts.push({
              name: "Shopify",
              apiLabel: "Admin GraphQL API",
              detail: shopifyResult.value.store.shopDomain,
              connected: true,
            });
          }

          if (
            amazonResult.status === "fulfilled" &&
            amazonResult.value?.connected
          ) {
            const amzStatus = amazonResult.value;
            hasAmazon = true;
            liveAccounts.push({
              name: "Amazon SP-API",
              apiLabel: "Selling Partner API (SP-API)",
              detail: `${amzStatus.nickname || "Sandbox Store"} · ${
                amzStatus.marketplaceId
              }`,
              connected: true,
            });
          }
        }

        if (!hasShopify || !hasAmazon) {
          const settingsRes = await apiService
            .getSettings()
            .catch(() => ({ accounts: [] }));
          const fallbackAccounts = Array.isArray(settingsRes?.accounts)
            ? settingsRes.accounts
            : [];

          for (const account of fallbackAccounts) {
            if (!account.connected) continue;
            const lowerName = account.name.toLowerCase();

            if (!hasShopify && lowerName.includes("shopify")) {
              hasShopify = true;
              liveAccounts.push({
                ...account,
                apiLabel: "Admin GraphQL API",
              });
            } else if (!hasAmazon && lowerName.includes("amazon")) {
              hasAmazon = true;
              liveAccounts.push({
                ...account,
                apiLabel: "Selling Partner API (SP-API)",
              });
            }
          }
        }

        if (active) {
          setConnectedAccounts(liveAccounts);
        }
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
    const step = idx >= 0 ? idx + 3 : 3;

    if (step > unlocked) unlock(step);
    navigate(path);
  };

  return (
    <AppShell
      title="Command Center"
      breadcrumb={["Pipeline", "Step 3", "Dashboard overview"]}
    >
      <div className="dash-page">
        {/* 1. Command Center Header */}
        <motion.div
          className="dash-heading"
          variants={headerStaggerVariants}
          initial="hidden"
          animate="visible"
        >
          <div>
            <motion.div
              className="dash-channel-bridge"
              style={gpuLayerStyle}
              variants={headerItemVariants}
            >
              <span className="dash-brand-pill is-shopify">
                <ShopifyBrandIcon height={18} />
                <span>Shopify</span>
              </span>
              <ArrowRight size={14} className="dash-bridge-arrow" />
              <span className="dash-brand-pill is-amazon">
                <AmazonBrandIcon height={18} />
                <span>Amazon SP-API</span>
              </span>
            </motion.div>
            <motion.h2 style={gpuLayerStyle} variants={headerItemVariants}>
              Shopify → Amazon at a glance
            </motion.h2>
            <motion.p
              className="text-muted"
              style={gpuLayerStyle}
              variants={headerItemVariants}
            >
              Your catalog, from Shopify GraphQL import through live Amazon
              listings.
            </motion.p>
          </div>
          <motion.button
            className="btn btn-outline dash-icon-btn"
            aria-label="Refresh dashboard"
            title="Refresh dashboard"
            onClick={() => setRefresh((n) => n + 1)}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.94 }}
            transition={calmSpring}
          >
            <motion.span
              style={{ display: "inline-flex" }}
              animate={{ rotate: refresh * 360 }}
              transition={{ duration: 0.9, ease: ULTRA_SMOOTH_EASE }}
            >
              <RefreshCw size={16} />
            </motion.span>
          </motion.button>
        </motion.div>

        {/* 2. Live Status & Period Toolbar */}
        <motion.div
          className="dash-toolbar"
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1.0, delay: 0.25, ease: ULTRA_SMOOTH_EASE }}
        >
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
        </motion.div>

        {/* 3. Top 4 KPI Metric Cards */}
        {insights ? (
          <motion.section
            className="dash-metrics"
            aria-label="Key metrics"
            variants={metricsGridVariants}
            initial="hidden"
            animate="visible"
          >
            {insights.summary.map((metric) => (
              <motion.div
                className={`card pad dash-metric dash-metric--${metric.tone}`}
                key={metric.label}
                style={gpuLayerStyle}
                variants={metricCardVariants}
                whileHover={{ y: -4 }}
                transition={calmSpring}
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
              </motion.div>
            ))}
          </motion.section>
        ) : (
          <section className="dash-metrics" aria-label="Key metrics">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} height={144} />
            ))}
          </section>
        )}

        {/* 4. Performance Charts Grid */}
        <section className="dash-chart-grid" aria-label="Performance charts">
          <motion.div
            ref={throughputRef}
            className="card pad dash-chart"
            style={gpuLayerStyle}
            initial={{ opacity: 0, y: 28 }}
            animate={
              isThroughputInView
                ? { opacity: 1, y: 0 }
                : { opacity: 0, y: 28 }
            }
            transition={{ duration: 1.1, ease: ULTRA_SMOOTH_EASE }}
          >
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
              {insights && isThroughputInView ? (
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
                    <YAxis
                      allowDecimals={false}
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                    />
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
                      strokeOpacity={0.45}
                      fill="url(#dashboard-shopify-import)"
                      strokeWidth={4}
                      animationDuration={1200}
                      animationEasing="ease-out"
                    />
                    <Area
                      type="monotone"
                      dataKey="cleaned"
                      name="Cleaned & Mapped"
                      stroke="#96bf48"
                      strokeDasharray="4 4"
                      fill="transparent"
                      strokeWidth={2}
                      animationDuration={1350}
                      animationEasing="ease-out"
                    />
                    <Area
                      type="monotone"
                      dataKey="published"
                      name="Published (Amazon)"
                      stroke="#ff9900"
                      fill="url(#dashboard-amazon-publish)"
                      strokeWidth={2.2}
                      animationDuration={1500}
                      animationEasing="ease-out"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton height="100%" />
              )}
            </div>
          </motion.div>

          <motion.div
            ref={healthRef}
            className="card pad dash-health"
            style={gpuLayerStyle}
            initial={{ opacity: 0, y: 28 }}
            animate={
              isHealthInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 28 }
            }
            transition={{ duration: 1.1, delay: 0.16, ease: ULTRA_SMOOTH_EASE }}
          >
            <p className="label-caps">Listing health</p>
            <h3>Publication mix</h3>
            <p className="text-muted">Current workspace snapshot</p>
            <div className="dash-donut">
              {insights && isHealthInView ? (
                (() => {
                  const healthTotal = insights.health.reduce(
                    (sum, item) => sum + item.value,
                    0
                  );
                  const nonZeroSlices = insights.health.filter(
                    (item) => item.value > 0
                  ).length;

                  return (
                    <>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={
                              healthTotal > 0
                                ? insights.health
                                : [{ name: "No listings yet", value: 1 }]
                            }
                            dataKey="value"
                            nameKey="name"
                            innerRadius={62}
                            outerRadius={83}
                            paddingAngle={nonZeroSlices > 1 ? 3 : 0}
                            stroke="none"
                            animationDuration={1250}
                            animationEasing="ease-out"
                          >
                            {healthTotal > 0 ? (
                              insights.health.map((item) => (
                                <Cell
                                  key={item.name}
                                  fill={colors[item.tone] || "#008060"}
                                />
                              ))
                            ) : (
                              <Cell fill="#e2e8f0" />
                            )}
                          </Pie>
                          {healthTotal > 0 && (
                            <Tooltip contentStyle={tooltipStyle} />
                          )}
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="dash-donut-center">
                        <strong>{healthTotal}</strong>
                        <span className="text-xs text-muted">listings</span>
                      </div>
                    </>
                  );
                })()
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
          </motion.div>
        </section>

        {/* 5. 7 Pipeline Workflow Stage Cards */}
        <section ref={stagesSectionRef} aria-label="Pipeline stages">
          <motion.div
            className="dash-section-title"
            style={gpuLayerStyle}
            initial={{ opacity: 0, y: 20 }}
            animate={
              isStagesInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }
            }
            transition={{ duration: 1.0, ease: ULTRA_SMOOTH_EASE }}
          >
            <p className="label-caps">Workflow status</p>
            <h3>Every step, in one view</h3>
          </motion.div>

          {insights ? (
            <motion.div
              className="dash-stages"
              variants={stagesGridVariants}
              initial="hidden"
              animate={isStagesInView ? "visible" : "hidden"}
            >
              {insights.stages.map((stage, i) => {
                const progressPct = Math.min(
                  100,
                  (stage.count / stage.total) * 100
                );
                return (
                  <motion.div
                    className={`card pad dash-stage dash-stage--${stage.tone}`}
                    key={stage.label}
                    style={gpuLayerStyle}
                    variants={stageCardVariants}
                    whileHover={{ y: -4 }}
                    transition={calmSpring}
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
                      <motion.div
                        initial={{ width: "0%" }}
                        animate={{
                          width: isStagesInView ? `${progressPct}%` : "0%",
                        }}
                        transition={{
                          duration: 1.35,
                          delay: 0.25 + i * 0.1,
                          ease: ULTRA_SMOOTH_EASE,
                        }}
                        style={{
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
                  </motion.div>
                );
              })}
            </motion.div>
          ) : (
            <div className="dash-stages">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                <Skeleton key={i} height={225} />
              ))}
            </div>
          )}
        </section>

        {/* 6. Bottom Analytics (Listings by Category) & Recent Activity Feed */}
        <section className="dash-bottom-grid" aria-label="Catalog and activity">
          <motion.div
            ref={categoryCardRef}
            className="card pad dash-chart"
            style={gpuLayerStyle}
            initial={{ opacity: 0, y: 28 }}
            animate={
              isCategoryInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 28 }
            }
            transition={{ duration: 1.15, ease: ULTRA_SMOOTH_EASE }}
          >
            <p className="label-caps">Catalog distribution</p>
            <h3>Listings by category</h3>
            <p className="text-muted">Mapped Amazon product types</p>
            <div className="dash-bars">
              {insights && isCategoryInView ? (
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
                      animationBegin={180}
                      animationDuration={1300}
                      animationEasing="ease-out"
                    />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <Skeleton height="100%" />
              )}
            </div>
          </motion.div>

          <motion.div
            ref={activityCardRef}
            className="card pad dash-activity"
            style={gpuLayerStyle}
            initial={{ opacity: 0, y: 28 }}
            animate={
              isActivityInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 28 }
            }
            transition={{ duration: 1.15, delay: 0.16, ease: ULTRA_SMOOTH_EASE }}
          >
            <p className="label-caps">Recent activity</p>
            <h3>What changed lately</h3>
            {activity ? (
              <motion.div
                variants={activityListVariants}
                initial="hidden"
                animate={isActivityInView ? "visible" : "hidden"}
              >
                {activity.map((event) => (
                  <motion.div
                    className="dash-event"
                    key={event.id}
                    style={gpuLayerStyle}
                    variants={activityItemVariants}
                  >
                    <i className={`tone tone-${event.tone}`} />
                    <div>
                      <p>{event.message}</p>
                      <p className="text-xs text-muted">{event.time}</p>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            ) : (
              <div>
                {[0, 1, 2, 3, 4].map((i) => (
                  <Skeleton key={i} height={40} />
                ))}
              </div>
            )}
          </motion.div>
        </section>

        {/* 7. Account Connections */}
        <motion.section
          ref={accountsSectionRef}
          className="account-section"
          aria-label="Account connections"
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 26 }}
          animate={
            isAccountsInView ? { opacity: 1, y: 0 } : { opacity: 0, y: 26 }
          }
          transition={{ duration: 1.1, ease: ULTRA_SMOOTH_EASE }}
        >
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
            <motion.button
              type="button"
              className="account-manage"
              onClick={() => navigate("/dashboard/settings")}
              whileHover={{ x: 3 }}
              whileTap={{ scale: 0.98 }}
              transition={calmSpring}
            >
              Manage accounts <ArrowUpRight size={16} />
            </motion.button>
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
            <motion.div
              className="account-grid"
              variants={accountsGridVariants}
              initial="hidden"
              animate={isAccountsInView ? "visible" : "hidden"}
            >
              {connectedAccounts.map((account) => {
                const isShopify = account.name
                  .toLowerCase()
                  .includes("shopify");

                return (
                  <motion.article
                    className={`account-item ${
                      isShopify
                        ? "account-item--shopify"
                        : "account-item--amazon"
                    }`}
                    key={account.name}
                    style={gpuLayerStyle}
                    variants={accountCardVariants}
                    whileHover={{ y: -3 }}
                    transition={calmSpring}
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
                  </motion.article>
                );
              })}
            </motion.div>
          )}
        </motion.section>

        {/* 8. Step Footer */}
        <motion.div
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 1.0, ease: ULTRA_SMOOTH_EASE }}
        >
          <StepFooter
            to="/dashboard/import"
            label="Continue to Shopify Import"
            stepIndex={3}
          />
        </motion.div>
      </div>
    </AppShell>
  );
}