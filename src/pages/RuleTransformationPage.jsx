import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Code2,
  FlaskConical,
  HelpCircle,
  Layers,
  Loader2,
  MessageSquarePlus,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  Sliders,
  Store,
  X,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import { getWorkspaceListingsOverviewApi } from "../api/amazonListingService.js";
import { detectMissingFields } from "../api/ruleTransformService.js";
import { useRuleTransform } from "../context/RuleTransformContext.jsx";
import "./RuleTransformationPage.css";


// RuleTransformationPage component that manages the rule-based transformation workflow, including product selection, Q&A wizard, and completion tracking
const FILTER_TABS = [
  { id: "all", label: "All Products" },
  { id: "needs_input", label: "Needs Answers" },
  { id: "changed", label: "With Rule Changes" },
  { id: "warnings", label: "With Warnings" },
  { id: "clean", label: "Complete" },
];

const SAMPLE_TEST_PAYLOAD = JSON.stringify(
  {
    item_name: "<b>wireless led</b> running shoes for men - size xl",
    brand: "strideform sports",
    product_description: "<p>Breathable mesh upper with cushioned sole.</p>",
    bullet_point: ["<li>Lightweight <b>EVA</b> midsole</li>"],
    standard_price: { value: "96.5", currency: "usd" },
    department: "men",
    condition_type: "brand new",
    country_of_origin: "Pakistan",
  },
  null,
  2
);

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
  const itemListingId = String(item.listingId || item._id || "").trim();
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

// Utility function to format display values for missing fields, handling undefined, null, empty strings, and objects
function formatDisplayValue(val) {
  if (val === undefined) return "undefined";
  if (val === null) return "null";
  if (val === "") return '"" (empty)';
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

// Builds a fallback question descriptor if Validation Gate flagged a pre-filled field for correction
function createValidationRepairQuestion(field) {
  const presets = {
    bullet_points: {
      question: "Enter 3 to 5 key product bullet points (one per line):",
      helper:
        "Amazon requires concise feature highlights without promotional HTML.",
      placeholder:
        "Ergonomic lightweight design\nCompatible with standard devices",
      inputType: "bullets",
    },
    external_product_id: {
      question:
        "Enter a valid 8, 12, 13, or 14-digit UPC / EAN / GTIN barcode:",
      helper:
        "Required for branded items (or set brand to 'Generic' if GTIN-exempt).",
      placeholder: "e.g. 012345678905",
      inputType: "text",
    },
    brand: {
      question: "Confirm or update the Amazon brand name:",
      helper: "Use 'Generic' if the item is unbranded / GTIN-exempt.",
      placeholder: "e.g. Generic",
      quickOptions: ["Generic"],
      inputType: "text",
    },
    main_image_url: {
      question:
        "Provide a valid main product image URL (.jpg, .jpeg, .png, or .webp):",
      helper:
        "Must start with https:// and end with a supported image extension.",
      placeholder: "https://cdn.shopify.com/.../product.jpg",
      inputType: "text",
    },
    currency: {
      question: "Confirm the 3-letter marketplace currency code:",
      helper: "US marketplace listings require USD.",
      placeholder: "USD",
      quickOptions: ["USD"],
      inputType: "text",
    },
  };

  if (presets[field]) {
    return {
      field,
      required: true,
      ...presets[field],
    };
  }

  const readableLabel = field.replace(/_/g, " ");
  return {
    field,
    required: true,
    question: `Update "${readableLabel}" to satisfy Amazon validation rules:`,
    helper: "Correct the attribute value flagged by the Validation Gate.",
    placeholder: `Enter valid ${readableLabel}`,
    inputType: "text",
  };
}

// Always checks live candidatePayload so saved answers immediately reduce remaining counts
function getUnfilledMissingFields(item, forcedRepairField = null) {
  if (!item) return [];
  const payload = item.candidatePayload || {};
  const baseList =
    Array.isArray(item.missingFields) && item.missingFields.length > 0
      ? item.missingFields
      : detectMissingFields(payload);

  const unfilled = baseList.filter((meta) => {
    if (forcedRepairField && meta.field === forcedRepairField) {
      return true;
    }
    const val = payload[meta.field];
    if (Array.isArray(val)) {
      return (
        val.filter((entry) => String(entry || "").trim() !== "").length === 0
      );
    }
    return val === undefined || val === null || String(val).trim() === "";
  });

  if (
    forcedRepairField &&
    !unfilled.some((meta) => meta.field === forcedRepairField)
  ) {
    unfilled.unshift(createValidationRepairQuestion(forcedRepairField));
  }

  return unfilled;
}

// Finds the actual scrollable parent inside AppShell (or returns null for window scroll)
function getScrollParent(node) {
  let parent = node?.parentElement;
  while (
    parent &&
    parent !== document.body &&
    parent !== document.documentElement
  ) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY;
    if (
      (overflowY === "auto" ||
        overflowY === "scroll" ||
        overflowY === "overlay") &&
      parent.scrollHeight > parent.clientHeight + 2
    ) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

export default function RuleTransformationPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const wizardRef = useRef(null);
  const autoRanTransformRef = useRef(false);
  const appliedValidationFocusRef = useRef(false);
  const pendingValidationScrollRef = useRef(false);
  const scrollAnimRef = useRef(null);

  const { accessToken } = useAuth();
  const { activeWorkspace } = useWorkspace();

  const {
    rulesets,
    rulesetError,
    loadingRulesets,
    listings,
    runSummary,
    selectedProductId,
    setSelectedProductId,
    selectedDiff,
    loadingDiff,
    runningTransform,
    savingCompletionId,
    error,
    errorType,
    feedback,
    loadRuleSets,
    setSelectedVersion,
    runWorkspaceTransformation,
    saveMerchantCompletion,
    testSinglePayload,
  } = useRuleTransform();

  const workspaceId = activeWorkspace?._id || "ws_demo_active";
  const [remoteListedItems, setRemoteListedItems] = useState([]);
  const [mappedProductIds, setMappedProductIds] = useState(null);
  const [pipelineStateReady, setPipelineStateReady] = useState(false);

  // Check which products completed Step 6 (AI Mapping) & which are already live
  useEffect(() => {
    let active = true;
    const apiBase = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
    const headers = {
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(workspaceId ? { "x-workspace-id": workspaceId } : {}),
    };

    Promise.all([
      getWorkspaceListingsOverviewApi({ workspaceId }, accessToken).catch(
        () => null
      ),
      fetch(`${apiBase}/api/v1/ai-mapping/products?page=1&limit=100`, {
        headers,
        credentials: "include",
      })
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ]).then(([overviewRes, mappingRes]) => {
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

      if (Array.isArray(rawMappedProducts)) {
        const readyIds = rawMappedProducts
          .filter((p) =>
            MAPPED_READY_STATUSES.has(
              String(p.aiMapping?.status || "").toLowerCase()
            )
          )
          .map((p) => String(p._id));
        setMappedProductIds(readyIds);
      } else {
        setMappedProductIds(null);
      }

      setPipelineStateReady(true);
    });

    return () => {
      active = false;
    };
  }, [workspaceId, accessToken, listings.length]);

  const allListedItems = useMemo(
    () => [...readLocalListedItems(workspaceId), ...remoteListedItems],
    [workspaceId, remoteListedItems]
  );

  // Keep ONLY products where Step 6 (AI Mapping) was performed & exclude already-live products
  const activeListings = useMemo(() => {
    const searchParams = new URLSearchParams(location.search);
    const requestedId =
      location.state?.focusProductId ||
      location.state?.focusListingId ||
      searchParams.get("productId") ||
      searchParams.get("listingId");

    const mappedSet = Array.isArray(mappedProductIds)
      ? new Set(mappedProductIds)
      : null;

    return listings
      .filter((item) => {
        const itemProdId = String(
          item.productId?._id || item.productId || ""
        ).trim();

        if (
          requestedId &&
          (itemProdId === String(requestedId) ||
            String(item.listingId) === String(requestedId) ||
            String(item._id) === String(requestedId))
        ) {
          return true;
        }

        const itemStatus = String(item.status || "").toUpperCase();
        if (["LISTED", "PUBLISHED"].includes(itemStatus)) return false;

        // Only include products on which the previous step (AI Mapping) was performed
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

        const listedAt = getMatchedListedTimestamp(item, allListedItems);
        if (listedAt !== null) {
          if (itemStatus === "IMPORTED") return true;
          const reimportedAt = item.importedAt
            ? new Date(item.importedAt).getTime()
            : 0;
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
  }, [
    listings,
    mappedProductIds,
    allListedItems,
    location.search,
    location.state,
  ]);

  // Remembers if merchant jumped here from Step 8 (Validation Gate)
  const cameFromValidation = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return Boolean(
      location.state?.fromValidation || params.get("from") === "validate"
    );
  }, [location.search, location.state]);

  const [filterTab, setFilterTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showRawJson, setShowRawJson] = useState(false);

  // Focused One-Question-at-a-Time Wizard State
  const [questionDrafts, setQuestionDrafts] = useState({});
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(0);
  const [includeOptional, setIncludeOptional] = useState(false);
  const [stepNotice, setStepNotice] = useState(null);
  const [repairTarget, setRepairTarget] = useState(null);

  // Smooth In-Screen Completion Popup State
  const [completionPopup, setCompletionPopup] = useState(null);

  // Tracks whether user has scrolled down to/past the Q&A wizard
  const [isAtOrBelowWizard, setIsAtOrBelowWizard] = useState(false);

  // Live Rule Tester Modal State
  const [testerOpen, setTesterOpen] = useState(false);
  const [testerInput, setTesterInput] = useState(SAMPLE_TEST_PAYLOAD);
  const [testerResult, setTesterResult] = useState(null);
  const [testerError, setTesterError] = useState(null);
  const [testingNow, setTestingNow] = useState(false);

  useEffect(() => {
    loadRuleSets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Run rule transformation ONLY for newly mapped products if not yet loaded
  useEffect(() => {
    if (!pipelineStateReady || runningTransform) return;
    if (activeListings.length === 0 && !autoRanTransformRef.current) {
      autoRanTransformRef.current = true;
      if (Array.isArray(mappedProductIds) && mappedProductIds.length > 0) {
        runWorkspaceTransformation({ productIds: mappedProductIds });
      } else if (mappedProductIds === null) {
        runWorkspaceTransformation();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    pipelineStateReady,
    activeListings.length,
    mappedProductIds,
    runningTransform,
  ]);

  // Automatically focus requested product from Validation Gate OR active product needing answers
  useEffect(() => {
    if (activeListings.length === 0) return;

    const searchParams = new URLSearchParams(location.search);
    const requestedId =
      location.state?.focusProductId ||
      location.state?.focusListingId ||
      searchParams.get("productId") ||
      searchParams.get("listingId");
    const requestedField =
      location.state?.focusField || searchParams.get("field");

    if (requestedId && !appliedValidationFocusRef.current) {
      const matched = activeListings.find(
        (item) =>
          String(item.productId) === String(requestedId) ||
          String(item.listingId) === String(requestedId) ||
          String(item._id) === String(requestedId)
      );

      if (matched) {
        setSelectedProductId(matched.productId);
        if (requestedField) {
          setRepairTarget({
            productId: String(matched.productId),
            field: String(requestedField),
          });
        }
        pendingValidationScrollRef.current = true;
        return;
      }
    }

    const isSelectedValid = activeListings.some(
      (item) => String(item.productId) === String(selectedProductId)
    );

    if (!isSelectedValid) {
      const firstNeedingInput = activeListings.find((item) =>
        getUnfilledMissingFields(item).some((m) => m.required)
      );
      setSelectedProductId(
        (firstNeedingInput || activeListings[0]).productId
      );
    }
  }, [
    activeListings,
    selectedProductId,
    location.search,
    location.state,
    setSelectedProductId,
  ]);

  // Cancel programmatic scroll if user takes manual control via mouse wheel or touch
  useEffect(() => {
    const cancelAnimation = () => {
      if (scrollAnimRef.current) {
        cancelAnimationFrame(scrollAnimRef.current);
        scrollAnimRef.current = null;
      }
    };

    window.addEventListener("wheel", cancelAnimation, { passive: true });
    window.addEventListener("touchstart", cancelAnimation, { passive: true });

    return () => {
      cancelAnimation();
      window.removeEventListener("wheel", cancelAnimation);
      window.removeEventListener("touchstart", cancelAnimation);
    };
  }, []);

  // Capture-phase scroll listener works for BOTH window and AppShell inner scroll containers
  useEffect(() => {
    const updateScrollPosition = () => {
      const el = wizardRef.current;
      if (!el) {
        setIsAtOrBelowWizard(false);
        return;
      }

      const rect = el.getBoundingClientRect();
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight;

      setIsAtOrBelowWizard(rect.top <= viewportHeight * 0.72);
    };

    updateScrollPosition();

    document.addEventListener("scroll", updateScrollPosition, true);
    window.addEventListener("resize", updateScrollPosition, { passive: true });

    let observer;
    if (wizardRef.current && typeof IntersectionObserver !== "undefined") {
      observer = new IntersectionObserver(
        ([entry]) => {
          if (entry.isIntersecting) {
            setIsAtOrBelowWizard(true);
          } else {
            updateScrollPosition();
          }
        },
        { threshold: 0.15 }
      );
      observer.observe(wizardRef.current);
    }

    return () => {
      document.removeEventListener("scroll", updateScrollPosition, true);
      window.removeEventListener("resize", updateScrollPosition);
      if (observer) observer.disconnect();
    };
  }, [activeListings.length, selectedProductId, loadingDiff]);

  const activeListing = useMemo(() => {
    return (
      activeListings.find(
        (l) => String(l.productId) === String(selectedProductId)
      ) || null
    );
  }, [activeListings, selectedProductId]);

  const activeForcedField =
    activeListing &&
    repairTarget &&
    String(repairTarget.productId) === String(activeListing.productId)
      ? repairTarget.field
      : null;

  // Reset single-question wizard drafts whenever merchant switches product
  useEffect(() => {
    setStepNotice(null);

    if (!activeListing) {
      setQuestionDrafts({});
      setActiveQuestionIdx(0);
      setIncludeOptional(false);
      return;
    }

    const payload = activeListing.candidatePayload || {};
    const initial = {};
    const missing = getUnfilledMissingFields(activeListing, activeForcedField);

    for (const meta of missing) {
      const existingVal = payload[meta.field];
      if (meta.inputType === "bullets") {
        initial[meta.field] = Array.isArray(existingVal)
          ? existingVal.join("\n")
          : "";
      } else {
        initial[meta.field] = existingVal ?? "";
      }
    }
    setQuestionDrafts(initial);

    // Jump straight to the exact field flagged by Validation Gate on initial redirect
    if (activeForcedField && !appliedValidationFocusRef.current) {
      appliedValidationFocusRef.current = true;
      const reqList = missing.filter((m) => m.required);
      const optList = missing.filter((m) => !m.required);
      const reqIdx = reqList.findIndex((m) => m.field === activeForcedField);

      if (reqIdx !== -1) {
        setIncludeOptional(false);
        setActiveQuestionIdx(reqIdx);
        return;
      }

      const optIdx = optList.findIndex((m) => m.field === activeForcedField);
      if (optIdx !== -1) {
        setIncludeOptional(true);
        setActiveQuestionIdx(reqList.length + optIdx);
        return;
      }
    }

    setActiveQuestionIdx(0);
    setIncludeOptional(false);
  }, [activeListing, activeForcedField]);

  const filteredListings = useMemo(() => {
    return activeListings.filter((item) => {
      const changeCount = item.changesApplied ?? item.changes?.length ?? 0;
      const warnCount = item.warnings?.length ?? 0;
      const itemForcedField =
        repairTarget &&
        String(repairTarget.productId) === String(item.productId)
          ? repairTarget.field
          : null;
      const requiredMissingCount = getUnfilledMissingFields(
        item,
        itemForcedField
      ).filter((m) => m.required).length;

      if (filterTab === "needs_input" && requiredMissingCount === 0) {
        return false;
      }
      if (filterTab === "changed" && changeCount === 0) return false;
      if (filterTab === "warnings" && warnCount === 0) return false;
      if (filterTab === "clean" && requiredMissingCount > 0) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const title = (
          item.candidatePayload?.item_name ||
          item.title ||
          ""
        ).toLowerCase();
        const sku = (item.sku || "").toLowerCase();
        const pt = (item.productType || "").toLowerCase();
        if (!title.includes(q) && !sku.includes(q) && !pt.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [activeListings, filterTab, searchQuery, repairTarget]);

  const totalChanges = useMemo(
    () =>
      activeListings.reduce(
        (sum, item) =>
          sum + (item.changesApplied ?? item.changes?.length ?? 0),
        0
      ),
    [activeListings]
  );

  const productsNeedingInput = useMemo(
    () =>
      activeListings.filter((item) =>
        getUnfilledMissingFields(item).some((m) => m.required)
      ),
    [activeListings]
  );

  const totalNeedsInput = productsNeedingInput.length;
  const completedProductsCount = Math.max(
    0,
    activeListings.length - totalNeedsInput
  );

  const totalWarnings = useMemo(
    () =>
      activeListings.reduce((sum, item) => sum + (item.warnings?.length ?? 0), 0),
    [activeListings]
  );

  const isCurrentQuestionAnswered = (qMeta, draftsObj = questionDrafts) => {
    if (!qMeta) return false;
    const rawVal = draftsObj[qMeta.field];
    if (qMeta.inputType === "bullets") {
      return String(rawVal || "")
        .split("\n")
        .map((line) => line.trim())
        .some(Boolean);
    }
    return String(rawVal || "").trim() !== "";
  };

  // Total overall remaining required questions across ALL active products
  const totalRemainingQuestions = useMemo(() => {
    return activeListings.reduce((total, item) => {
      const reqFields = getUnfilledMissingFields(item).filter(
        (m) => m.required
      );

      if (String(item.productId) === String(selectedProductId)) {
        const unansweredInActive = reqFields.filter(
          (q) => !isCurrentQuestionAnswered(q, questionDrafts)
        ).length;
        return total + unansweredInActive;
      }

      return total + reqFields.length;
    }, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeListings, selectedProductId, questionDrafts]);

  const diffChanges = selectedDiff?.changes || [];
  const diffWarnings = selectedDiff?.warnings || activeListing?.warnings || [];
  const candidatePayload =
    activeListing?.candidatePayload || selectedDiff?.data || {};

  const activeMissingFields = useMemo(() => {
    if (!activeListing) return [];
    return getUnfilledMissingFields(activeListing, activeForcedField);
  }, [activeListing, activeForcedField]);

  const requiredQuestions = activeMissingFields.filter((m) => m.required);
  const optionalQuestions = activeMissingFields.filter((m) => !m.required);

  const wizardQuestions = useMemo(() => {
    if (requiredQuestions.length === 0) {
      return includeOptional ? optionalQuestions : [];
    }
    return includeOptional
      ? [...requiredQuestions, ...optionalQuestions]
      : requiredQuestions;
  }, [requiredQuestions, optionalQuestions, includeOptional]);

  const safeQuestionIdx = Math.min(
    activeQuestionIdx,
    Math.max(0, wizardQuestions.length - 1)
  );
  const currentQuestion = wizardQuestions[safeQuestionIdx] || null;
  const isLastQuestionInProduct =
    wizardQuestions.length > 0 &&
    safeQuestionIdx === wizardQuestions.length - 1;

  const findNextIncompleteProduct = (excludeProductId) => {
    if (activeListings.length <= 1) return null;
    const startIdx = activeListings.findIndex(
      (l) => String(l.productId) === String(excludeProductId)
    );

    for (let offset = 1; offset <= activeListings.length; offset += 1) {
      const candidate =
        activeListings[(startIdx + offset) % activeListings.length];
      if (String(candidate.productId) === String(excludeProductId)) continue;
      if (getUnfilledMissingFields(candidate).some((m) => m.required)) {
        return candidate;
      }
    }
    return null;
  };

  // Silky-smooth 600ms easeInOutCubic scroll to the Q&A wizard
  const scrollToWizardSection = (e) => {
    if (e?.currentTarget) {
      e.currentTarget.blur();
    }

    const el = wizardRef.current;
    if (!el) return;

    if (scrollAnimRef.current) {
      cancelAnimationFrame(scrollAnimRef.current);
      scrollAnimRef.current = null;
    }

    const scrollParent = getScrollParent(el);
    const elRect = el.getBoundingClientRect();

    let startY = 0;
    let targetY = 0;

    if (scrollParent) {
      const parentRect = scrollParent.getBoundingClientRect();
      startY = scrollParent.scrollTop;
      const desiredOffset = Math.max(
        28,
        (scrollParent.clientHeight - elRect.height) / 2
      );
      const rawTarget = startY + (elRect.top - parentRect.top) - desiredOffset;
      const maxScroll =
        scrollParent.scrollHeight - scrollParent.clientHeight;
      targetY = Math.max(0, Math.min(rawTarget, maxScroll));
    } else {
      const viewportHeight =
        window.innerHeight || document.documentElement.clientHeight;
      startY = window.scrollY || window.pageYOffset || 0;
      const desiredOffset = Math.max(84, (viewportHeight - elRect.height) / 2);
      const rawTarget = startY + elRect.top - desiredOffset;
      const maxScroll =
        document.documentElement.scrollHeight - viewportHeight;
      targetY = Math.max(0, Math.min(rawTarget, maxScroll));
    }

    const distance = targetY - startY;
    if (Math.abs(distance) < 4) {
      setIsAtOrBelowWizard(true);
      return;
    }

    const duration = 600;
    const startTime = performance.now();
    const easeInOutCubic = (t) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const animateStep = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = easeInOutCubic(progress);
      const currentY = startY + distance * eased;

      if (scrollParent) {
        scrollParent.scrollTop = currentY;
      } else {
        window.scrollTo(0, currentY);
      }

      if (progress < 1) {
        scrollAnimRef.current = requestAnimationFrame(animateStep);
      } else {
        scrollAnimRef.current = null;
        setIsAtOrBelowWizard(true);
      }
    };

    scrollAnimRef.current = requestAnimationFrame(animateStep);
  };

  // Smoothly scroll straight to the Q&A wizard when redirected from Validation Gate
  useEffect(() => {
    if (!pendingValidationScrollRef.current || loadingDiff || !activeListing) {
      return;
    }
    pendingValidationScrollRef.current = false;
    const timer = window.setTimeout(() => {
      scrollToWizardSection();
    }, 120);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingDiff, activeListing]);

  // Navigates back to Validation Gate focused directly on the repaired listing
  const returnToValidationGate = (listingObj = activeListing) => {
    const targetListingId = listingObj?.listingId || listingObj?._id;
    const targetProductId = listingObj?.productId;
    const params = new URLSearchParams();

    if (targetListingId) params.set("listingId", String(targetListingId));
    if (targetProductId) params.set("productId", String(targetProductId));
    params.set("revalidate", "1");

    const query = params.toString();
    navigate(query ? `/dashboard/validate?${query}` : "/dashboard/validate", {
      state: {
        focusListingId: targetListingId,
        focusProductId: targetProductId,
        autoRevalidate: true,
      },
    });
  };

  const handleSelectProduct = (productId) => {
    setSelectedProductId(productId);
    scrollToWizardSection();
  };

  const handleDraftChange = (field, value) => {
    setStepNotice(null);
    setQuestionDrafts((prev) => ({ ...prev, [field]: value }));
  };

  const buildSanitizedAnswers = () => {
    const answers = {};
    for (const [key, rawVal] of Object.entries(questionDrafts)) {
      if (key === "bullet_points") {
        const lines = String(rawVal || "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        if (lines.length > 0) {
          answers.bullet_points = lines;
        }
      } else if (String(rawVal || "").trim() !== "") {
        answers[key] = String(rawVal).trim();
      }
    }
    return answers;
  };

  const handleWizardPrimaryAction = async (e) => {
    if (e) e.preventDefault();
    if (!activeListing || !currentQuestion) return;

    if (
      currentQuestion.required &&
      !isCurrentQuestionAnswered(currentQuestion)
    ) {
      setStepNotice("Please enter or select an answer above to continue.");
      return;
    }

    // Step 1: Move smoothly to next question inside this product
    if (!isLastQuestionInProduct) {
      setStepNotice(null);
      setActiveQuestionIdx((prev) => prev + 1);
      return;
    }

    // Step 2: Final question for this product -> Save & show smooth in-screen popup
    const answers = buildSanitizedAnswers();
    if (Object.keys(answers).length === 0) {
      setStepNotice("Please provide at least one answer before saving.");
      return;
    }

    const completedSnapshot = {
      productId: activeListing.productId,
      listingId: activeListing.listingId || activeListing._id,
      title:
        activeListing.candidatePayload?.item_name ||
        activeListing.title ||
        activeListing.sku,
      sku: activeListing.sku,
      imageUrl: activeListing.imageUrl,
    };

    const nextPending = findNextIncompleteProduct(activeListing.productId);
    const nextPendingMissing = nextPending
      ? getUnfilledMissingFields(nextPending).filter((m) => m.required).length
      : 0;

    const targetId = activeListing.listingId || activeListing._id;
    await saveMerchantCompletion(targetId, answers);
    setRepairTarget(null);

    setCompletionPopup({
      completedProduct: completedSnapshot,
      returnToGate: cameFromValidation,
      nextProduct: nextPending
        ? {
            productId: nextPending.productId,
            title:
              nextPending.candidatePayload?.item_name ||
              nextPending.title ||
              nextPending.sku,
            sku: nextPending.sku,
            imageUrl: nextPending.imageUrl,
            questionCount: nextPendingMissing,
          }
        : null,
      remainingCount: Math.max(0, totalNeedsInput - 1),
    });
  };

  const handleProceedToNextProductFromPopup = () => {
    const nextId = completionPopup?.nextProduct?.productId;
    setCompletionPopup(null);
    if (nextId) {
      setSelectedProductId(nextId);
    }
  };

  const handleJumpToNextIncomplete = () => {
    const nextPending = findNextIncompleteProduct(activeListing?.productId);
    if (nextPending) {
      handleSelectProduct(nextPending.productId);
    }
  };

  const handleRunSandboxTest = async () => {
    setTesterError(null);
    setTesterResult(null);
    let parsed;
    try {
      parsed = JSON.parse(testerInput);
    } catch (e) {
      setTesterError(`Invalid JSON input: ${e.message}`);
      return;
    }

    setTestingNow(true);
    try {
      const res = await testSinglePayload(parsed);
      setTesterResult(res);
    } catch (err) {
      setTesterError(err.message || "Rule test failed.");
    } finally {
      setTestingNow(false);
    }
  };

  const isSavingThisListing =
    activeListing &&
    String(savingCompletionId) ===
      String(activeListing.listingId || activeListing._id);

  const nextIncompletePreview = activeListing
    ? findNextIncompleteProduct(activeListing.productId)
    : null;

  const isFloatingPillHidden =
    isAtOrBelowWizard || Boolean(completionPopup);

  // Preserve current listing focus if user clicks StepFooter "Continue to Validation Gate"
  const validationFooterTo = useMemo(() => {
    const targetListingId = activeListing?.listingId || activeListing?._id;
    const targetProductId = activeListing?.productId;
    if (!targetListingId && !targetProductId) return "/dashboard/validate";

    const params = new URLSearchParams();
    if (targetListingId) params.set("listingId", String(targetListingId));
    if (targetProductId) params.set("productId", String(targetProductId));
    if (cameFromValidation) params.set("revalidate", "1");
    return `/dashboard/validate?${params.toString()}`;
  }, [activeListing, cameFromValidation]);

  const targetTransformIds =
    activeListings.length > 0
      ? activeListings.map((l) => l.productId)
      : Array.isArray(mappedProductIds) && mappedProductIds.length > 0
      ? mappedProductIds
      : null;

  return (
    <AppShell
      title="Rule-Based Transformation"
      breadcrumb={["Pipeline", "Step 7", "Rule transformation"]}
    >
      <div className="rt-page">
        {/* Top Action & Ruleset Bar */}
        <div className="rt-top-bar">
          <div>
            <div className="rt-title-row">
              <p className="rt-eyebrow">
                Module 6 · Guided Seller Completion &amp; Rule Engine
              </p>
              <span className="rt-ruleset-pill">
                <Sliders size={12} />
                {runSummary.ruleSet?.name || "amazon-us-listing-rules"} · v
                {rulesets.selectedVersion}
              </span>
            </div>
            <p className="rt-sub">
              Answer a few quick questions one by one so Amazon accepts your
              Shopify catalog without listing errors.
            </p>
          </div>

          <div className="rt-top-actions">
            {cameFromValidation && (
              <button
                type="button"
                className="rt-btn-ghost"
                onClick={() => returnToValidationGate(activeListing)}
              >
                <ArrowLeft size={15} />
                <span>Back to Validation Gate</span>
              </button>
            )}

            <div className="rt-version-select">
              <label htmlFor="ruleset-version">Ruleset:</label>
              <select
                id="ruleset-version"
                value={rulesets.selectedVersion}
                disabled={loadingRulesets || runningTransform}
                onChange={(e) => setSelectedVersion(e.target.value)}
              >
                {rulesets.availableVersions.map((ver) => (
                  <option key={ver} value={ver}>
                    v{ver}
                    {ver === rulesets.activeVersion ? " (Active)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="rt-btn-ghost"
              onClick={() => setTesterOpen(true)}
            >
              <FlaskConical size={15} />
              <span>Test JSON Rules</span>
            </button>

            <button
              type="button"
              className="rt-btn-primary"
              onClick={() =>
                runWorkspaceTransformation(
                  targetTransformIds
                    ? { productIds: targetTransformIds }
                    : undefined
                )
              }
              disabled={runningTransform}
            >
              {runningTransform ? (
                <Loader2 size={15} className="rt-spin" />
              ) : (
                <Play size={15} />
              )}
              <span>
                {runningTransform
                  ? "Transforming..."
                  : "Run Rule Transformation"}
              </span>
            </button>
          </div>
        </div>

        {/* =================================================================
            ATTENTION-GRABBING LIVE MERCHANT GUIDE BANNER
           ================================================================= */}
        {activeListings.length > 0 && (
          <div
            className={`rt-guide-spotlight ${
              totalNeedsInput > 0 ? "is-action-needed" : "is-all-done"
            }`}
            role="region"
            aria-label="Merchant guidance"
          >
            <div className="rt-guide-left">
              <span className="rt-beacon-wrap" aria-hidden="true">
                <span className="rt-beacon-ring" />
                <span className="rt-beacon-core" />
              </span>

              <div className="rt-guide-copy">
                {totalNeedsInput > 0 ? (
                  <>
                    <strong>
                      Step-by-Step Seller Action Required ({totalNeedsInput}{" "}
                      {totalNeedsInput === 1 ? "product" : "products"} waiting)
                    </strong>
                    <span>
                      1. Select any product with a <b>question</b> badge below
                      &nbsp;→&nbsp; 2. Answer each question one by one
                      &nbsp;→&nbsp; 3. Get ready for the next product.
                    </span>
                  </>
                ) : (
                  <>
                    <strong>
                      All {activeListings.length} Products Ready for Validation Gate!
                    </strong>
                    <span>
                      Every required Amazon attribute has been answered and
                      formatted. You can review details below or continue to
                      Step 8.
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="rt-guide-right">
              <div className="rt-guide-progress">
                <span className="rt-guide-progress-label">
                  {completedProductsCount}/{activeListings.length} Ready
                </span>
                <div className="rt-guide-progress-bar">
                  <div
                    style={{
                      width: `${
                        activeListings.length > 0
                          ? Math.round(
                              (completedProductsCount / activeListings.length) *
                                100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Ruleset Registry Error */}
        {rulesetError && (
          <div className="rt-banner rt-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="rt-banner-text">
              Ruleset Registry Error: {rulesetError}
            </span>
            <button
              type="button"
              className="rt-btn-ghost"
              onClick={loadRuleSets}
            >
              <RotateCcw size={13} /> Retry
            </button>
          </div>
        )}

        {/* Success Feedback Banner */}
        {feedback && (
          <div className="rt-banner rt-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {/* Contextual Pipeline Error Banners */}
        {error && (
          <div className="rt-banner rt-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="rt-banner-text">{error}</span>

            {errorType === "missing_store" && (
              <button
                type="button"
                className="rt-btn-ghost"
                onClick={() => navigate("/dashboard/settings")}
              >
                <Store size={14} /> Connect Amazon Store
              </button>
            )}

            {errorType === "missing_products" && (
              <button
                type="button"
                className="rt-btn-ghost"
                onClick={() => navigate("/dashboard/import")}
              >
                <ShoppingBag size={14} /> Go to Shopify Import
              </button>
            )}

            {errorType !== "missing_store" &&
              errorType !== "missing_products" && (
                <button
                  type="button"
                  className="rt-btn-ghost"
                  onClick={() =>
                    runWorkspaceTransformation(
                      targetTransformIds
                        ? { productIds: targetTransformIds }
                        : undefined
                    )
                  }
                >
                  <RotateCcw size={13} /> Retry
                </button>
              )}
          </div>
        )}

        {/* 4-Card KPI Summary Strip */}
        <section className="rt-kpi-grid">
          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">CANDIDATE LISTINGS</span>
            <strong>{activeListings.length}</strong>
            <small>
              Persisted in <code>TRANSFORMED</code> state
            </small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">RULE CHANGES APPLIED</span>
            <strong className="txt-shopify">{totalChanges}</strong>
            <small>Title case, price &amp; enum normalizations</small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">AWAITING YOUR ANSWERS</span>
            <strong
              className={totalNeedsInput > 0 ? "txt-amazon" : "txt-shopify"}
            >
              {totalNeedsInput}
            </strong>
            <small>
              {totalNeedsInput > 0
                ? "Products needing quick merchant input"
                : "All required attributes answered"}
            </small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">RULE WARNINGS</span>
            <strong
              className={totalWarnings > 0 ? "txt-amazon" : "txt-shopify"}
            >
              {totalWarnings}
            </strong>
            <small>Unmatched enums or format notices</small>
          </div>
        </section>

        {/* =================================================================
            STACKED CONCENTRATED WORKSPACE:
            1. TOP: SELECT PRODUCT QUEUE (COMPACT, NO ROW EXPANSION)
            2. MIDDLE: ONE-BY-ONE GUIDED MERCHANT Q&A WIZARD
            3. BOTTOM: RULE DIFFS & PAYLOAD DETAILS
           ================================================================= */}
        <section className="rt-stacked-workspace">
          {/* BLOCK 1 (TOP): PRODUCT SELECTOR QUEUE */}
          <div className="rt-card rt-list-panel">
            <div className="rt-list-head">
              <div>
                <p className="rt-caps">1 · SELECT A PRODUCT TO SOLVE</p>
                <p className="rt-sub">
                  Click any product below to load its quick questions into the
                  focused workspace
                </p>
              </div>
              <span className="rt-count-tag">
                {filteredListings.length} items
              </span>
            </div>

            <div className="rt-filter-bar">
              <div className="rt-filter-pills">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`rt-filter-chip ${
                      filterTab === tab.id ? "is-active" : ""
                    }`}
                    onClick={() => setFilterTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="rt-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, title, or productType..."
                />
              </div>
            </div>

            {runningTransform && activeListings.length === 0 ? (
              <div className="rt-skel-stack">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={60} />
                ))}
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="rt-empty">
                <Layers size={22} />
                <p>
                  {activeListings.length === 0
                    ? 'No newly mapped candidate listings yet. Click "Run Rule Transformation" above.'
                    : "No listings match the selected filter."}
                </p>
              </div>
            ) : (
              <div className="rt-product-list">
                {filteredListings.map((item) => {
                  const isSelected =
                    String(item.productId) === String(selectedProductId);
                  const changeCount =
                    item.changesApplied ?? item.changes?.length ?? 0;
                  const itemForcedField =
                    repairTarget &&
                    String(repairTarget.productId) === String(item.productId)
                      ? repairTarget.field
                      : null;
                  const reqMissingCount = getUnfilledMissingFields(
                    item,
                    itemForcedField
                  ).filter((m) => m.required).length;
                  const displayTitle =
                    item.candidatePayload?.item_name || item.title || item.sku;

                  return (
                    <button
                      key={item.productId}
                      type="button"
                      className={`rt-product-row ${
                        isSelected ? "is-selected" : ""
                      } ${reqMissingCount > 0 ? "is-pending-row" : ""}`}
                      onClick={() => handleSelectProduct(item.productId)}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={displayTitle}
                          className="rt-thumb"
                        />
                      ) : (
                        <div className="rt-thumb-placeholder">
                          {(displayTitle[0] || "L").toUpperCase()}
                        </div>
                      )}

                      <div className="rt-product-meta">
                        <strong className="truncate">{displayTitle}</strong>
                        <small className="truncate">
                          {item.sku} · <code>{item.productType}</code>
                        </small>
                      </div>

                      <div className="rt-row-badges">
                        {isSelected && (
                          <span className="rt-active-chip">Active</span>
                        )}
                        {reqMissingCount > 0 ? (
                          <span className="rt-badge rt-badge--prompt">
                            <span className="rt-mini-dot" />
                            {reqMissingCount} question
                            {reqMissingCount === 1 ? "" : "s"}
                          </span>
                        ) : (
                          <span className="rt-badge rt-badge--transformed">
                            ✓ Complete
                          </span>
                        )}
                        {changeCount > 0 && (
                          <span className="rt-badge rt-badge--slate">
                            +{changeCount} rule
                            {changeCount === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* BLOCK 2 (MIDDLE): CONCENTRATED ONE-BY-ONE MERCHANT Q&A WIZARD */}
          <div ref={wizardRef} className="rt-card rt-wizard-shell">
            {loadingDiff ? (
              <div className="rt-skel-stack">
                {[0, 1, 2].map((i) => (
                  <Skeleton key={i} height={64} />
                ))}
              </div>
            ) : !activeListing ? (
              <div className="rt-empty">
                <MessageSquarePlus size={24} className="txt-shopify" />
                <p>
                  Select any product from the queue above to begin answering its
                  questions.
                </p>
              </div>
            ) : (
              <>
                {/* Selected Product Context Header */}
                <div className="rt-wizard-product-bar">
                  <div className="rt-wizard-product-info">
                    {activeListing.imageUrl ? (
                      <img
                        src={activeListing.imageUrl}
                        alt={
                          activeListing.candidatePayload?.item_name ||
                          activeListing.title
                        }
                        className="rt-wizard-thumb"
                      />
                    ) : (
                      <div className="rt-wizard-thumb-fallback">
                        {(
                          activeListing.candidatePayload?.item_name?.[0] ||
                          activeListing.title?.[0] ||
                          "P"
                        ).toUpperCase()}
                      </div>
                    )}

                    <div>
                      <span className="rt-caps">
                        2 · FOCUSED PRODUCT Q&amp;A WORKSPACE
                      </span>
                      <h3 className="rt-wizard-product-title">
                        {activeListing.candidatePayload?.item_name ||
                          activeListing.title ||
                          activeListing.sku}
                      </h3>
                      <div className="rt-wizard-meta-pills">
                        <span className="rt-sku-pill">
                          SKU: {activeListing.sku}
                        </span>
                        <span className="rt-type-tag">
                          {activeListing.productType}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="rt-btn-ghost"
                    disabled={runningTransform}
                    onClick={() =>
                      runWorkspaceTransformation({
                        productIds: [activeListing.productId],
                      })
                    }
                  >
                    <RefreshCw size={13} /> Re-transform Item
                  </button>
                </div>

                {/* ONE-QUESTION-AT-A-TIME INTERACTIVE WIZARD */}
                {wizardQuestions.length === 0 ? (
                  <div className="rt-product-solved-box">
                    <div className="rt-solved-left">
                      <div className="rt-solved-icon">
                        <CheckCircle2 size={22} />
                      </div>
                      <div>
                        <strong>
                          All Required Questions Solved for This Product!
                        </strong>
                        <p>
                          Every essential Amazon field is filled and formatted
                          via <code>ruleset_{rulesets.selectedVersion}.json</code>
                          .
                        </p>
                      </div>
                    </div>

                    <div className="rt-solved-actions">
                      {optionalQuestions.length > 0 && !includeOptional && (
                        <button
                          type="button"
                          className="rt-btn-ghost"
                          onClick={() => {
                            setIncludeOptional(true);
                            setActiveQuestionIdx(0);
                          }}
                        >
                          Answer {optionalQuestions.length} Optional Enhancement
                          {optionalQuestions.length === 1 ? "" : "s"}
                        </button>
                      )}

                      {cameFromValidation ? (
                        <button
                          type="button"
                          className="rt-btn-amazon-next"
                          onClick={() => returnToValidationGate(activeListing)}
                        >
                          <span>Back to Validation Gate</span>
                          <ArrowRight size={15} />
                        </button>
                      ) : (
                        nextIncompletePreview && (
                          <button
                            type="button"
                            className="rt-btn-amazon-next"
                            onClick={handleJumpToNextIncomplete}
                          >
                            <span>
                              Solve Next Product ({nextIncompletePreview.sku})
                            </span>
                            <ArrowRight size={15} />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                ) : (
                  <form
                    className="rt-single-q-card"
                    onSubmit={handleWizardPrimaryAction}
                  >
                    {/* Wizard Step Tracker Bar */}
                    <div className="rt-q-tracker-bar">
                      <div className="rt-q-step-counter">
                        <span className="rt-q-step-badge">
                          Question {safeQuestionIdx + 1} of{" "}
                          {wizardQuestions.length}
                        </span>
                        <span className="rt-q-step-hint">
                          {isLastQuestionInProduct
                            ? "Final question for this product"
                            : `${
                                wizardQuestions.length - safeQuestionIdx - 1
                              } remaining for this product`}
                        </span>
                      </div>

                      <div className="rt-q-step-dots" role="tablist">
                        {wizardQuestions.map((qItem, idx) => {
                          const answered = isCurrentQuestionAnswered(qItem);
                          const isCurrent = idx === safeQuestionIdx;
                          return (
                            <button
                              key={qItem.field}
                              type="button"
                              onClick={() => {
                                setStepNotice(null);
                                setActiveQuestionIdx(idx);
                              }}
                              className={`rt-q-dot-btn ${
                                isCurrent ? "is-current" : ""
                              } ${answered ? "is-answered" : ""}`}
                              title={qItem.question}
                            >
                              {answered && !isCurrent ? (
                                <Check size={11} />
                              ) : (
                                `Q${idx + 1}`
                              )}
                            </button>
                          );
                        })}

                        {optionalQuestions.length > 0 &&
                          requiredQuestions.length > 0 && (
                            <button
                              type="button"
                              className="rt-opt-chip-btn"
                              onClick={() =>
                                setIncludeOptional((prev) => !prev)
                              }
                            >
                              {includeOptional
                                ? "Hide optional"
                                : `+${optionalQuestions.length} optional`}
                            </button>
                          )}
                      </div>
                    </div>

                    {/* Active Single Question Focus Stage */}
                    {currentQuestion && (
                      <div
                        key={currentQuestion.field}
                        className="rt-q-focus-stage"
                      >
                        <div className="rt-q-prompt-head">
                          <span
                            className={`rt-req-pill ${
                              currentQuestion.required ? "is-req" : "is-opt"
                            }`}
                          >
                            {currentQuestion.required
                              ? "Required for Amazon"
                              : "Optional Enhancement"}
                          </span>
                          <code className="rt-field-chip">
                            {currentQuestion.field}
                          </code>
                        </div>

                        <label
                          htmlFor={`wizard-q-${currentQuestion.field}`}
                          className="rt-q-big-question"
                        >
                          {currentQuestion.question}
                        </label>

                        {currentQuestion.helper && (
                          <p className="rt-q-helper-text">
                            <HelpCircle size={14} />
                            <span>{currentQuestion.helper}</span>
                          </p>
                        )}

                        {currentQuestion.inputType === "bullets" ? (
                          <textarea
                            id={`wizard-q-${currentQuestion.field}`}
                            rows={3}
                            value={questionDrafts[currentQuestion.field] || ""}
                            onChange={(e) =>
                              handleDraftChange(
                                currentQuestion.field,
                                e.target.value
                              )
                            }
                            placeholder={currentQuestion.placeholder}
                          />
                        ) : (
                          <input
                            id={`wizard-q-${currentQuestion.field}`}
                            type="text"
                            value={questionDrafts[currentQuestion.field] || ""}
                            onChange={(e) =>
                              handleDraftChange(
                                currentQuestion.field,
                                e.target.value
                              )
                            }
                            placeholder={currentQuestion.placeholder}
                          />
                        )}

                        {Array.isArray(currentQuestion.quickOptions) &&
                          currentQuestion.quickOptions.length > 0 && (
                            <div className="rt-quick-chips">
                              <span>One-click suggestions:</span>
                              {currentQuestion.quickOptions.map((opt) => (
                                <button
                                  key={opt}
                                  type="button"
                                  className={`rt-quick-chip ${
                                    questionDrafts[currentQuestion.field] ===
                                    opt
                                      ? "is-chosen"
                                      : ""
                                  }`}
                                  onClick={() =>
                                    handleDraftChange(
                                      currentQuestion.field,
                                      opt
                                    )
                                  }
                                >
                                  {opt}
                                </button>
                              ))}
                            </div>
                          )}

                        {stepNotice && (
                          <div className="rt-inline-notice" role="alert">
                            <AlertTriangle size={14} />
                            <span>{stepNotice}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Wizard Navigation Footer */}
                    <div className="rt-q-wizard-footer">
                      <button
                        type="button"
                        className="rt-btn-ghost"
                        disabled={safeQuestionIdx === 0 || isSavingThisListing}
                        onClick={() => {
                          setStepNotice(null);
                          setActiveQuestionIdx((prev) => Math.max(0, prev - 1));
                        }}
                      >
                        <ArrowLeft size={14} />
                        <span>Previous Question</span>
                      </button>

                      <button
                        type="submit"
                        className={`rt-btn-wizard-next ${
                          isLastQuestionInProduct ? "is-final-save" : ""
                        }`}
                        disabled={isSavingThisListing}
                      >
                        {isSavingThisListing ? (
                          <>
                            <Loader2 size={15} className="rt-spin" />
                            <span>Saving &amp; Applying Rules...</span>
                          </>
                        ) : !isLastQuestionInProduct ? (
                          <>
                            <span>Next Question</span>
                            <ArrowRight size={15} />
                          </>
                        ) : (
                          <>
                            <Save size={15} />
                            <span>
                              {cameFromValidation
                                ? "Save & Return to Validation Gate"
                                : "Save & Complete Product"}
                            </span>
                          </>
                        )}
                      </button>
                    </div>
                  </form>
                )}
              </>
            )}
          </div>

          {/* BLOCK 3 (BOTTOM): AUTOMATED RULE DIFFS & NORMALIZED PAYLOAD */}
          {activeListing && !loadingDiff && (
            <div className="rt-card rt-audit-panel">
              <div className="rt-audit-head">
                <div>
                  <span className="rt-caps">
                    3 · AUTOMATED RULE ENGINE AUDIT &amp; PAYLOAD
                  </span>
                  <p className="rt-sub">
                    Deterministic transformations applied automatically to{" "}
                    <strong>{activeListing.sku}</strong>
                  </p>
                </div>

                <button
                  type="button"
                  className="rt-toggle-json"
                  onClick={() => setShowRawJson((v) => !v)}
                >
                  <Code2 size={13} />
                  <span>{showRawJson ? "Structured View" : "Raw JSON"}</span>
                </button>
              </div>

              {/* Applied Rule Transformations (Before -> After) */}
              <div className="rt-section">
                <div className="rt-section-head">
                  <span className="rt-caps">
                    APPLIED RULE TRANSFORMATIONS ({diffChanges.length})
                  </span>
                </div>

                {diffChanges.length === 0 ? (
                  <div className="rt-neutral-note">
                    All populated fields already matched{" "}
                    <code>ruleset_{rulesets.selectedVersion}.json</code>{" "}
                    formatting rules — 0 mutations needed.
                  </div>
                ) : (
                  <div className="rt-diff-list">
                    {diffChanges.map((ch, idx) => (
                      <div
                        key={`${ch.field}-${idx}`}
                        className="rt-diff-card"
                      >
                        <div className="rt-diff-top">
                          <code className="rt-field-name">{ch.field}</code>
                          <span className="rt-rule-tag">{ch.rule_name}</span>
                        </div>

                        <div className="rt-diff-compare">
                          <div className="rt-val-box rt-val-box--before">
                            <small>BEFORE (INPUT)</small>
                            <span>
                              {formatDisplayValue(ch.original_value)}
                            </span>
                          </div>

                          <ArrowRight size={15} className="rt-diff-arrow" />

                          <div className="rt-val-box rt-val-box--after">
                            <small>AFTER (TRANSFORMED)</small>
                            <span>{formatDisplayValue(ch.new_value)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Rule Engine Warnings */}
              {diffWarnings.length > 0 && (
                <div className="rt-warnings-box">
                  <div className="rt-warnings-title">
                    <AlertTriangle size={15} />
                    <strong>
                      Rule Engine Warnings ({diffWarnings.length})
                    </strong>
                  </div>
                  <ul>
                    {diffWarnings.map((w, i) => (
                      <li key={`${w.field}-${i}`}>
                        <code>{w.field}</code> ({w.rule_name}): {w.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Normalized candidatePayload */}
              <div className="rt-section">
                <div className="rt-section-head">
                  <span className="rt-caps">
                    NORMALIZED CANDIDATE PAYLOAD (FOR VALIDATION GATE)
                  </span>
                </div>

                {showRawJson ? (
                  <pre className="rt-json-pre">
                    {JSON.stringify(candidatePayload, null, 2)}
                  </pre>
                ) : (
                  <div className="rt-payload-grid">
                    <div>
                      <small>item_name</small>
                      <strong>{candidatePayload.item_name || "—"}</strong>
                    </div>
                    <div>
                      <small>brand</small>
                      <strong>{candidatePayload.brand || "— (Empty)"}</strong>
                    </div>
                    <div>
                      <small>standard_price / currency</small>
                      <strong>
                        {candidatePayload.standard_price ?? 0}{" "}
                        {candidatePayload.currency || "USD"}
                      </strong>
                    </div>
                    <div>
                      <small>quantity</small>
                      <strong>{candidatePayload.quantity ?? 0}</strong>
                    </div>
                    <div>
                      <small>external_product_id (Barcode)</small>
                      <strong>
                        {candidatePayload.external_product_id || "— (Empty)"}
                      </strong>
                    </div>
                    <div>
                      <small>country_of_origin</small>
                      <strong>
                        {candidatePayload.country_of_origin || "— (Empty)"}
                      </strong>
                    </div>
                    <div>
                      <small>color / size</small>
                      <strong>
                        {candidatePayload.color || "—"}
                        {candidatePayload.size
                          ? ` · Size ${candidatePayload.size}`
                          : ""}
                      </strong>
                    </div>
                    <div>
                      <small>bullet_points</small>
                      <strong>
                        {Array.isArray(candidatePayload.bullet_points)
                          ? `${candidatePayload.bullet_points.length} bullet(s)`
                          : "0"}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>

        <StepFooter
          to={validationFooterTo}
          label="Continue to Validation Gate"
          stepIndex={7}
          back={{ to: "/dashboard/mapping", label: "Back to AI Mapping" }}
        />

        {/* =================================================================
            CENTERED TOP-FOCUS THUMB PILL
            - Glides smoothly down to questions on click
            - Smoothly fades/slides out at questions and re-appears on scroll up
            - Permanently disappears when totalRemainingQuestions reaches 0
           ================================================================= */}
        {activeListings.length > 0 && totalRemainingQuestions > 0 && (
          <button
            type="button"
            className={`rt-floating-thumb ${
              isFloatingPillHidden ? "is-hidden" : ""
            }`}
            tabIndex={isFloatingPillHidden ? -1 : 0}
            aria-hidden={isFloatingPillHidden}
            onClick={scrollToWizardSection}
            aria-label="Scroll down to product questions"
          >
            <span className="rt-floating-thumb-icon" aria-hidden="true">
              👇
            </span>
            <div className="rt-floating-thumb-text">
              <strong>
                {totalRemainingQuestions} Question
                {totalRemainingQuestions === 1 ? "" : "s"} Below
              </strong>
              <span>Click to jump down</span>
            </div>
            <ArrowDown size={15} className="rt-bounce-arrow" />
          </button>
        )}

        {/* =================================================================
            SMOOTH IN-SCREEN POPUP: "PRODUCT SAVED · READY FOR NEXT / RETURN TO GATE"
           ================================================================= */}
        {completionPopup && (
          <div
            className="rt-ready-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rt-ready-title"
          >
            <div className="rt-ready-modal">
              <div className="rt-ready-modal-top">
                <div className="rt-ready-check-ring">
                  <CheckCircle2 size={28} />
                </div>
                <span className="rt-ready-pill">SAVED &amp; RULE-FORMATTED</span>
                <h3 id="rt-ready-title">Product Questions Completed!</h3>
                <p>
                  All answers have been validated against Amazon rules and
                  stored cleanly.
                </p>
              </div>

              <div className="rt-ready-body">
                <div className="rt-ready-done-card">
                  {completionPopup.completedProduct.imageUrl ? (
                    <img
                      src={completionPopup.completedProduct.imageUrl}
                      alt={completionPopup.completedProduct.title}
                      className="rt-ready-thumb"
                    />
                  ) : (
                    <div className="rt-ready-thumb-fallback">
                      {(
                        completionPopup.completedProduct.title?.[0] || "P"
                      ).toUpperCase()}
                    </div>
                  )}

                  <div className="rt-ready-done-meta">
                    <strong className="truncate">
                      {completionPopup.completedProduct.title}
                    </strong>
                    <small>{completionPopup.completedProduct.sku}</small>
                  </div>

                  <span className="rt-badge rt-badge--transformed">
                    ✓ Ready
                  </span>
                </div>

                {completionPopup.returnToGate ? (
                  <div className="rt-ready-all-done">
                    <p>
                      This product is updated and ready to be re-checked on the{" "}
                      <strong>Validation Gate</strong>.
                    </p>
                    <div className="rt-ready-actions">
                      {completionPopup.nextProduct ? (
                        <button
                          type="button"
                          className="rt-btn-ghost"
                          onClick={handleProceedToNextProductFromPopup}
                        >
                          Solve Next Product ({completionPopup.nextProduct.sku})
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="rt-btn-ghost"
                          onClick={() => setCompletionPopup(null)}
                        >
                          Stay Here
                        </button>
                      )}

                      <button
                        type="button"
                        className="rt-btn-ready-finish"
                        autoFocus
                        onClick={() => {
                          const target = completionPopup.completedProduct;
                          setCompletionPopup(null);
                          returnToValidationGate(target);
                        }}
                      >
                        <span>Back to Validation Gate</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                ) : completionPopup.nextProduct ? (
                  <div className="rt-ready-next-box">
                    <div className="rt-ready-next-head">
                      <span className="rt-caps">UP NEXT IN YOUR QUEUE</span>
                      <span className="rt-ready-remaining">
                        {completionPopup.remainingCount}{" "}
                        {completionPopup.remainingCount === 1
                          ? "product"
                          : "products"}{" "}
                        left
                      </span>
                    </div>

                    <div className="rt-ready-next-product">
                      <div>
                        <strong>{completionPopup.nextProduct.title}</strong>
                        <small>
                          SKU: {completionPopup.nextProduct.sku} ·{" "}
                          {completionPopup.nextProduct.questionCount} quick
                          question
                          {completionPopup.nextProduct.questionCount === 1
                            ? ""
                            : "s"}
                        </small>
                      </div>
                    </div>

                    <div className="rt-ready-actions">
                      <button
                        type="button"
                        className="rt-btn-ghost"
                        onClick={() => setCompletionPopup(null)}
                      >
                        Stay on Current
                      </button>

                      <button
                        type="button"
                        className="rt-btn-ready-next"
                        autoFocus
                        onClick={handleProceedToNextProductFromPopup}
                      >
                        <span>Ready for Next Product</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="rt-ready-all-done">
                    <p>
                      Every product in your catalog has been answered and
                      formatted for Amazon!
                    </p>
                    <div className="rt-ready-actions">
                      <button
                        type="button"
                        className="rt-btn-ghost"
                        onClick={() => setCompletionPopup(null)}
                      >
                        Review Catalog
                      </button>
                      <button
                        type="button"
                        className="rt-btn-ready-finish"
                        autoFocus
                        onClick={() => {
                          setCompletionPopup(null);
                          returnToValidationGate(
                            completionPopup.completedProduct
                          );
                        }}
                      >
                        <span>Continue to Validation Gate</span>
                        <ArrowRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Standalone Live Rule Tester Modal */}
        {testerOpen && (
          <div
            className="rt-modal-backdrop"
            onClick={() => setTesterOpen(false)}
          >
            <div className="rt-modal" onClick={(e) => e.stopPropagation()}>
              <div className="rt-modal-head">
                <div>
                  <strong>
                    Live Rule Engine Sandbox (v{rulesets.selectedVersion})
                  </strong>
                  <p className="rt-sub">
                    Test any raw candidate JSON directly against{" "}
                    <code>POST /api/v1/rule-transform/transform</code>.
                  </p>
                </div>
                <button
                  type="button"
                  className="rt-icon-close"
                  onClick={() => setTesterOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="rt-modal-body">
                <div className="rt-modal-col">
                  <label className="rt-caps">INPUT MAPPING JSON</label>
                  <textarea
                    rows={14}
                    value={testerInput}
                    onChange={(e) => setTesterInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="rt-btn-primary"
                    onClick={handleRunSandboxTest}
                    disabled={testingNow}
                  >
                    {testingNow ? (
                      <Loader2 size={14} className="rt-spin" />
                    ) : (
                      <Play size={14} />
                    )}
                    <span>Run Transform Preview</span>
                  </button>
                </div>

                <div className="rt-modal-col">
                  <label className="rt-caps">
                    ENGINE OUTPUT (DATA, CHANGES &amp; WARNINGS)
                  </label>
                  {testerError ? (
                    <div className="rt-banner rt-banner--error">
                      <AlertTriangle size={15} />
                      <span>{testerError}</span>
                    </div>
                  ) : testerResult ? (
                    <pre className="rt-json-pre rt-json-pre--tall">
                      {JSON.stringify(testerResult, null, 2)}
                    </pre>
                  ) : (
                    <div className="rt-empty">
                      <p>Click "Run Transform Preview" to inspect output.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}