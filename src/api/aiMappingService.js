import {
  getSavedImportedProducts,
  USE_MOCK_BACKEND,
} from "./shopifyImportService.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

const AI_MAPPINGS_KEY = "amazonmap_ai_mappings";
const CLEANED_CATALOG_KEY = "amazonmap_cleaned_products";

const PLACEHOLDER_BRAND = "Standard Vendor/Generic";
export const MARKETPLACE_ID = "ATVPDKIKX0DER";
export const VALID_REQUIREMENTS = [
  "LISTING",
  "LISTING_PRODUCT_ONLY",
  "LISTING_OFFER_ONLY",
];

function buildHeaders(token, includeJson = false) {
  const headers = {};
  if (includeJson) headers["Content-Type"] = "application/json";
  const authToken =
    token ||
    localStorage.getItem("accessToken") ||
    localStorage.getItem("token");
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  return headers;
}

async function handleApiResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(
      data.error || data.message || `Request failed (${response.status})`
    );
    err.status = response.status;
    throw err;
  }
  return data;
}

// =========================================================================
// Exact mirror of backend validateListing() (aiMappingService.js / postprocess.py)
// =========================================================================
export function validateAmazonListing(listing, needsSize = false) {
  if (!listing || typeof listing !== "object" || Array.isArray(listing)) {
    return ["listing_not_object"];
  }

  const issues = [];
  if (typeof listing.productType !== "string" || !listing.productType.trim()) {
    issues.push("missing_productType");
  }
  if (!VALID_REQUIREMENTS.includes(listing.requirements)) {
    issues.push("bad_requirements");
  }

  const attributes = listing.attributes;
  if (!attributes || typeof attributes !== "object" || Array.isArray(attributes)) {
    return [...issues, "missing_attributes"];
  }

  const required = [
    "item_name",
    "brand",
    "color",
    "recommended_browse_nodes",
    "standard_price",
  ];
  if (needsSize) required.push("size");

  for (const name of required) {
    const entry = Array.isArray(attributes[name]) ? attributes[name][0] : null;
    if (
      !entry ||
      typeof entry !== "object" ||
      entry.value === undefined ||
      entry.value === null ||
      String(entry.value).trim() === ""
    ) {
      issues.push(`missing_${name}`);
      continue;
    }
    if (entry.marketplace_id !== MARKETPLACE_ID) {
      issues.push(`bad_marketplace_${name}`);
    }
    if (name === "standard_price") {
      if (Number.isNaN(parseFloat(entry.value)) || parseFloat(entry.value) <= 0) {
        issues.push("price_not_numeric");
      }
      if (entry.currency !== "USD") {
        issues.push("bad_currency");
      }
    }
  }
  return issues;
}

// =========================================================================
// Mock Helpers (Reads cleaned products from Step 5 / Shopify Import)
// =========================================================================
function getWorkspaceSourceProducts(workspaceId) {
  try {
    const cleanedAll = JSON.parse(
      localStorage.getItem(CLEANED_CATALOG_KEY) || "{}"
    );
    if (
      Array.isArray(cleanedAll[workspaceId]) &&
      cleanedAll[workspaceId].length > 0
    ) {
      return cleanedAll[workspaceId];
    }
  } catch {
    // Ignore
  }
  return getSavedImportedProducts(workspaceId);
}

function getStoredAiMappings(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(AI_MAPPINGS_KEY) || "{}");
    return all[workspaceId] || {};
  } catch {
    return {};
  }
}

function saveStoredAiMappings(workspaceId, mapObj) {
  try {
    const all = JSON.parse(localStorage.getItem(AI_MAPPINGS_KEY) || "{}");
    all[workspaceId] = mapObj;
    localStorage.setItem(AI_MAPPINGS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

// Mirrors backend buildShopifyPayload(product)
function buildLocalShopifyPayload(product) {
  const raw = product.rawShopifyData || {};
  const cleaned = product.cleanedData || {};
  const orig = product.originalData || {};
  const hasRaw = Boolean(raw.title || orig.title);

  const title = cleaned.title || orig.title || raw.title || product.title || "";
  const sku = cleaned.sku || orig.sku || product.sku || "";
  const price = cleaned.price ?? orig.price ?? product.price ?? 0;
  const brandCandidate = cleaned.brand || orig.brand || raw.vendor || "";
  const vendor = brandCandidate === PLACEHOLDER_BRAND ? "" : brandCandidate;
  const category =
    cleaned.category || orig.category || raw.product_type || product.category || "";
  const tags = cleaned.tags || orig.tags || raw.tags || "";

  return {
    payload: {
      id: product.shopifyProductId || product._id,
      title,
      vendor,
      product_type: category,
      tags,
      options: Array.isArray(raw.options) ? raw.options : [],
      variants: [
        {
          sku,
          price: String(price),
        },
      ],
    },
    sourceQuality: hasRaw ? "full" : "limited",
  };
}

// Simulates Qwen2.5-7B SP-API output + postprocess.py fill_missing()
function generateMockQwenMapping(product) {
  const { payload, sourceQuality } = buildLocalShopifyPayload(product);
  const titleLower = payload.title.toLowerCase();
  const catLower = payload.product_type.toLowerCase();

  let productType = "CONSUMER_ELECTRONICS";
  let browseNode = 172282;
  let inferredColor = "Black";
  let inferredSize = "";

  if (titleLower.includes("headphone") || catLower.includes("audio")) {
    productType = "HEADPHONES";
    browseNode = 172541;
    inferredColor = "Matte Black";
  } else if (titleLower.includes("speaker")) {
    productType = "SPEAKERS";
    browseNode = 3236451011;
    inferredColor = "Cobalt Blue";
  } else if (titleLower.includes("strap") || titleLower.includes("band")) {
    productType = "WATCH_BAND";
    browseNode = 11591904011;
    inferredColor = ""; // Left blank to demonstrate needs_review workflow
  } else if (
    titleLower.includes("watch") ||
    titleLower.includes("tracker") ||
    catLower.includes("wearable")
  ) {
    productType = "WEARABLE_COMPUTER";
    browseNode = 7939901011;
    inferredColor = "Obsidian Black";
  } else if (
    titleLower.includes("sneaker") ||
    titleLower.includes("shoe") ||
    catLower.includes("footwear")
  ) {
    productType = "SHOES";
    browseNode = 679255011;
    inferredColor = "Charcoal Grey";
    inferredSize = "10";
  } else if (titleLower.includes("backpack") || catLower.includes("bag")) {
    productType = "BACKPACK";
    browseNode = 360832011;
    inferredColor = "Olive Canvas";
  } else if (titleLower.includes("lamp") || catLower.includes("home")) {
    productType = "LAMP";
    browseNode = 1063292;
    inferredColor = "Brushed Silver";
  }

  const variant = payload.variants[0] || {};
  const numericPrice = parseFloat(variant.price) || 0;
  const filledFields = [];

  if (payload.vendor) filledFields.push("brand");
  if (numericPrice > 0) filledFields.push("standard_price");

  const attributes = {
    item_name: [
      {
        value: payload.title,
        marketplace_id: MARKETPLACE_ID,
      },
    ],
    brand: [
      {
        value: payload.vendor || "",
        marketplace_id: MARKETPLACE_ID,
      },
    ],
    color: [
      {
        value: inferredColor,
        marketplace_id: MARKETPLACE_ID,
      },
    ],
    recommended_browse_nodes: [
      {
        value: browseNode,
        marketplace_id: MARKETPLACE_ID,
      },
    ],
    standard_price: [
      {
        value: numericPrice > 0 ? Number(numericPrice.toFixed(2)) : "",
        currency: "USD",
        marketplace_id: MARKETPLACE_ID,
      },
    ],
  };

  if (inferredSize) {
    attributes.size = [
      {
        value: inferredSize,
        marketplace_id: MARKETPLACE_ID,
      },
    ];
  }

  const amazonListing = {
    productType,
    requirements: "LISTING",
    attributes,
  };

  const issues = validateAmazonListing(amazonListing, Boolean(inferredSize));
  const status = issues.length === 0 ? "mapped" : "needs_review";

  return {
    status,
    amazonListing,
    issues,
    filledFields,
    repairedJson: false,
    sourceQuality,
    model: "qwen2.5-7b-instruct-qlora",
    error: null,
    durationMs: 1150 + Math.floor(Math.random() * 620),
    generatedAt: new Date().toISOString(),
  };
}

// =========================================================================
// 1. GET /api/v1/ai-mapping/health
// =========================================================================
export async function getAiServiceHealthApi(token) {
  if (!USE_MOCK_BACKEND) {
    const response = await fetch(`${API_BASE_URL}/ai-mapping/health`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 250));
  return {
    connected: true,
    status: "ok",
    model: "qwen2.5-7b-instruct-qlora",
    checkpoint: "checkpoint-150",
  };
}

// =========================================================================
// 2. POST /api/v1/ai-mapping/run
// =========================================================================
export async function runAiMappingApi(
  { workspaceId, productIds, force = false },
  token
) {
  if (!workspaceId) {
    throw new Error("A valid workspaceId is required.");
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(`${API_BASE_URL}/ai-mapping/run`, {
      method: "POST",
      headers: buildHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({ workspaceId, productIds, force }),
    });
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 400));
  const products = getWorkspaceSourceProducts(workspaceId);
  if (products.length === 0) {
    const err = new Error(
      "No products need AI mapping. Import products first, or use force to redo."
    );
    err.status = 404;
    throw err;
  }

  const stored = getStoredAiMappings(workspaceId);
  const targetList = products.filter((p) => {
    const id = String(p._id || p.shopifyProductId);
    if (productIds && productIds.length > 0 && !productIds.includes(id)) {
      return false;
    }
    const existingStatus = stored[id]?.status;
    if (!force && (existingStatus === "mapped" || existingStatus === "approved")) {
      return false;
    }
    return true;
  });

  if (targetList.length === 0) {
    const err = new Error(
      "No products need AI mapping. All items are already mapped/approved — use 'Re-map All (Force)' to redo."
    );
    err.status = 404;
    throw err;
  }

  const nextStored = { ...stored };
  for (const product of targetList) {
    const id = String(product._id || product.shopifyProductId);
    nextStored[id] = generateMockQwenMapping(product);
  }
  saveStoredAiMappings(workspaceId, nextStored);

  return {
    message: "AI mapping started.",
    queued: targetList.length,
    statusUrl: `/api/v1/ai-mapping/status?workspaceId=${workspaceId}`,
  };
}

// =========================================================================
// 3. GET /api/v1/ai-mapping/status?workspaceId=...
// =========================================================================
export async function getAiMappingStatusApi({ workspaceId }, token) {
  if (!workspaceId) throw new Error("A valid workspaceId is required.");

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/ai-mapping/status?workspaceId=${encodeURIComponent(
        workspaceId
      )}`,
      {
        method: "GET",
        headers: buildHeaders(token),
        credentials: "include",
      }
    );
    return await handleApiResponse(response);
  }

  const products = getWorkspaceSourceProducts(workspaceId);
  const stored = getStoredAiMappings(workspaceId);

  const counts = {
    not_mapped: 0,
    queued: 0,
    processing: 0,
    mapped: 0,
    needs_review: 0,
    approved: 0,
    failed: 0,
  };

  for (const p of products) {
    const id = String(p._id || p.shopifyProductId);
    const st = stored[id]?.status || "not_mapped";
    counts[st] = (counts[st] || 0) + 1;
  }

  return {
    total: products.length,
    running: false,
    ...counts,
  };
}

// =========================================================================
// 4. GET /api/v1/ai-mapping/list?workspaceId=...
// =========================================================================
export async function listAiMappingsApi(
  { workspaceId, status = "", search = "", page = 1, limit = 10 },
  token
) {
  if (!workspaceId) throw new Error("A valid workspaceId is required.");

  if (!USE_MOCK_BACKEND) {
    const params = new URLSearchParams({
      workspaceId,
      page: String(page),
      limit: String(limit),
    });
    if (status) params.set("status", status);
    if (search.trim()) params.set("search", search.trim());

    const response = await fetch(
      `${API_BASE_URL}/ai-mapping/list?${params.toString()}`,
      {
        method: "GET",
        headers: buildHeaders(token),
        credentials: "include",
      }
    );
    return await handleApiResponse(response);
  }

  const sourceProducts = getWorkspaceSourceProducts(workspaceId);
  const stored = getStoredAiMappings(workspaceId);

  let merged = sourceProducts.map((p) => {
    const id = String(p._id || p.shopifyProductId);
    const mapping = stored[id] || { status: "not_mapped", issues: [] };
    return {
      _id: id,
      title: p.cleanedData?.title || p.title,
      sku: p.cleanedData?.sku || p.sku,
      category: p.cleanedData?.category || p.category,
      price: p.cleanedData?.price ?? p.price,
      imageUrl: p.cleanedData?.imageUrl || p.imageUrl,
      aiMapping: {
        status: mapping.status,
        issues: mapping.issues || [],
        generatedAt: mapping.generatedAt || null,
        error: mapping.error || null,
      },
    };
  });

  if (status) {
    merged = merged.filter((item) => item.aiMapping.status === status);
  }
  if (search.trim()) {
    const q = search.trim().toLowerCase();
    merged = merged.filter(
      (item) =>
        (item.title || "").toLowerCase().includes(q) ||
        (item.sku || "").toLowerCase().includes(q)
    );
  }

  const total = merged.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * limit;

  return {
    total,
    page: safePage,
    totalPages,
    products: merged.slice(start, start + limit),
  };
}

// =========================================================================
// 5. GET /api/v1/ai-mapping/:productId
// =========================================================================
export async function getAiMappingDetailApi({ productId, workspaceId }, token) {
  if (!productId) throw new Error("Invalid product id.");

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/ai-mapping/${encodeURIComponent(productId)}`,
      {
        method: "GET",
        headers: buildHeaders(token),
        credentials: "include",
      }
    );
    return await handleApiResponse(response);
  }

  const products = getWorkspaceSourceProducts(workspaceId);
  const product = products.find(
    (p) => String(p._id || p.shopifyProductId) === String(productId)
  );
  if (!product) {
    throw new Error("Product not found.");
  }

  const stored = getStoredAiMappings(workspaceId);
  const { payload } = buildLocalShopifyPayload(product);

  return {
    id: String(product._id || product.shopifyProductId),
    shopifyView: payload,
    aiMapping: stored[String(productId)] || { status: "not_mapped" },
  };
}

// =========================================================================
// 6. PUT /api/v1/ai-mapping/:productId
// =========================================================================
export async function saveAiMappingApi(
  { productId, workspaceId, amazonListing },
  token
) {
  if (!productId) throw new Error("Invalid product id.");
  if (!amazonListing || typeof amazonListing !== "object") {
    throw new Error("amazonListing object is required.");
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/ai-mapping/${encodeURIComponent(productId)}`,
      {
        method: "PUT",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ amazonListing }),
      }
    );
    return await handleApiResponse(response);
  }

  const needsSize = Boolean(amazonListing.attributes?.size?.[0]?.value);
  const issues = validateAmazonListing(amazonListing, needsSize);
  const status = issues.length === 0 ? "approved" : "needs_review";

  const stored = getStoredAiMappings(workspaceId);
  const existing = stored[String(productId)] || {};

  stored[String(productId)] = {
    ...existing,
    amazonListing,
    issues,
    status,
    error: null,
    generatedAt: existing.generatedAt || new Date().toISOString(),
  };
  saveStoredAiMappings(workspaceId, stored);

  return {
    message:
      status === "approved"
        ? "Listing approved."
        : "Listing saved, but it still has issues.",
    status,
    issues,
  };
}