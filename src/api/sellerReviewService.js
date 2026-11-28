import { USE_MOCK_BACKEND } from "./shopifyImportService.js";
import { AMAZON_LISTINGS_KEY } from "./ruleTransformService.js";
import { runLocalValidationEngine } from "./validationService.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

// Must match backend mount path in app.js ("/api/v1/review")
const REVIEW_BASE = `${API_BASE_URL}/review`;
const SELLER_REVIEWS_KEY = "amazonmap_seller_reviews";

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

async function parseJsonResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error || data.message || `Request failed (${res.status})`
    );
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

const FIELD_UI_METADATA = {
  item_name: {
    label: "Product Title",
    controlType: "text",
    shopifyKey: "title",
    aiReason:
      "Formatted from your Shopify title to meet Amazon's title structure and character limits.",
    isKeySummaryField: true,
  },
  brand: {
    label: "Brand Name",
    controlType: "text",
    shopifyKey: "brand",
    aiReason: "Extracted from your Shopify vendor field or merchant entry.",
    isKeySummaryField: true,
  },
  product_description: {
    label: "Product Description",
    controlType: "textarea",
    shopifyKey: "description",
    aiReason:
      "HTML tags were cleaned and text was structured for Amazon's listing page.",
    isKeySummaryField: false,
  },
  standard_price: {
    label: "Selling Price",
    controlType: "number",
    shopifyKey: "price",
    aiReason: "Synced from your Shopify variant price.",
    isKeySummaryField: true,
  },
  quantity: {
    label: "Available Stock Quantity",
    controlType: "number",
    shopifyKey: "inventoryCount",
    aiReason: "Synced from your Shopify inventory count.",
    isKeySummaryField: true,
  },
  main_image_url: {
    label: "Main Product Image URL",
    controlType: "text",
    shopifyKey: "imageUrl",
    aiReason: "Selected primary product image from Shopify.",
    isKeySummaryField: false,
  },
  condition_type: {
    label: "Item Condition",
    controlType: "dropdown",
    options: [
      { label: "New", value: "new_new" },
      { label: "Used - Like New", value: "used_like_new" },
      { label: "Used - Very Good", value: "used_very_good" },
      { label: "Used - Good", value: "used_good" },
      { label: "Refurbished", value: "refurbished" },
    ],
    aiReason: "Defaulted to 'New' based on standard retail catalog rules.",
    isKeySummaryField: true,
  },
  condition_note: {
    label: "Condition Note",
    controlType: "textarea",
    aiReason: "Required by Amazon whenever condition is not 'New'.",
    isKeySummaryField: false,
  },
  external_product_id: {
    label: "Product Barcode (UPC / EAN / GTIN)",
    controlType: "text",
    aiReason:
      "Required by Amazon unless GTIN exemption ('EXEMPT') is specified.",
    isKeySummaryField: true,
  },
  country_of_origin: {
    label: "Country of Origin",
    controlType: "text",
    aiReason: "Normalized to Amazon's 2-letter ISO country code.",
    isKeySummaryField: true,
  },
  bullet_points: {
    label: "Key Feature Bullet Points",
    controlType: "list_text",
    aiReason:
      "Structured highlights to improve Amazon listing clarity and search visibility.",
    isKeySummaryField: false,
  },
  is_batteries_required: {
    label: "Are Batteries Required?",
    controlType: "dropdown",
    options: [
      { label: "No", value: false },
      { label: "Yes", value: true },
    ],
    aiReason: "Detected from product category and description.",
    isKeySummaryField: false,
  },
  battery_type: {
    label: "Battery Type",
    controlType: "dropdown",
    options: [
      { label: "Lithium Ion", value: "lithium_ion" },
      { label: "Alkaline", value: "alkaline" },
      { label: "AA", value: "aa" },
      { label: "AAA", value: "aaa" },
    ],
    aiReason: "Required because batteries are marked as required.",
    isKeySummaryField: false,
  },
  number_of_batteries: {
    label: "Number of Batteries",
    controlType: "number",
    aiReason: "Required because batteries are marked as required.",
    isKeySummaryField: false,
  },
  size: {
    label: "Size",
    controlType: "text",
    aiReason: "Extracted from product title/variants.",
    isKeySummaryField: true,
  },
  color: {
    label: "Color",
    controlType: "text",
    aiReason: "Extracted from product attributes.",
    isKeySummaryField: true,
  },
  material_type: {
    label: "Material Type",
    controlType: "text",
    aiReason: "Inferred from product description.",
    isKeySummaryField: false,
  },
  outer_material_type: {
    label: "Outer Material Type",
    controlType: "text",
    aiReason: "Required for Shoes listings on Amazon.",
    isKeySummaryField: false,
  },
  department_name: {
    label: "Department",
    controlType: "dropdown",
    options: [
      { label: "Men's", value: "mens" },
      { label: "Women's", value: "womens" },
      { label: "Boys", value: "boys" },
      { label: "Girls", value: "girls" },
      { label: "Unisex", value: "unisex" },
      { label: "Unisex Adult", value: "unisex-adult" },
    ],
    aiReason: "Normalized to Amazon's allowed department values.",
    isKeySummaryField: false,
  },
  model_number: {
    label: "Model Number",
    controlType: "text",
    aiReason: "Required for Electronics listings on Amazon.",
    isKeySummaryField: false,
  },
  manufacturer: {
    label: "Manufacturer",
    controlType: "text",
    aiReason: "Mapped from brand/vendor information.",
    isKeySummaryField: false,
  },
};

function readListings(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}");
    return Array.isArray(all[workspaceId]) ? all[workspaceId] : [];
  } catch {
    return [];
  }
}

function writeListings(workspaceId, listings) {
  try {
    const all = JSON.parse(localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}");
    all[workspaceId] = listings;
    localStorage.setItem(AMAZON_LISTINGS_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota issues
  }
}

function readReviewDocs(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(SELLER_REVIEWS_KEY) || "{}");
    return all[workspaceId] || {};
  } catch {
    return {};
  }
}

function writeReviewDoc(workspaceId, listingId, doc) {
  try {
    const all = JSON.parse(localStorage.getItem(SELLER_REVIEWS_KEY) || "{}");
    if (!all[workspaceId]) all[workspaceId] = {};
    all[workspaceId][String(listingId)] = doc;
    localStorage.setItem(SELLER_REVIEWS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

function getOriginalShopifyValue(listing, fieldKey) {
  const meta = FIELD_UI_METADATA[fieldKey];
  const shopifyKey = meta?.shopifyKey || fieldKey;
  const source = listing.sourceProduct || listing.originalShopify || {};
  return source[shopifyKey] ?? source[fieldKey] ?? null;
}

function buildMockReviewPayload(listing, reviewDoc) {
  const payload = listing.candidatePayload || {};
  const validationReport =
    listing.latestValidationId ||
    runLocalValidationEngine({
      candidatePayload: payload,
      productType: listing.productType,
      marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    });

  const allIssues = [
    ...(validationReport.localIssues || []),
    ...(validationReport.amazonIssues || []),
  ];

  const correctionsMap = new Map();
  if (reviewDoc?.corrections) {
    for (const corr of reviewDoc.corrections) {
      correctionsMap.set(corr.field, corr);
    }
  }

  const fieldKeys = Array.from(
    new Set([
      ...Object.keys(payload),
      ...allIssues
        .map((i) => i.field)
        .filter((f) => f !== "system_amazon_api" && f !== "productType"),
    ])
  ).filter((key) => key !== "currency");

  const formFields = fieldKeys.map((fieldKey) => {
    const meta = FIELD_UI_METADATA[fieldKey] || {
      label: fieldKey
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase()),
      controlType: typeof payload[fieldKey] === "number" ? "number" : "text",
      aiReason: "Mapped from Shopify product data.",
      isKeySummaryField: false,
    };

    const currentValue = payload[fieldKey];
    const fieldIssues = allIssues.filter((i) => i.field === fieldKey);
    const hasBlockingError = fieldIssues.some((i) => i.severity === "error");
    const hasWarning = fieldIssues.some((i) => i.severity === "warning");
    const sellerCorrection = correctionsMap.get(fieldKey);

    let statusBadge = {
      code: "AUTO_MAPPED",
      text: "Auto-mapped",
      icon: "check-circle",
    };

    const isEmpty =
      currentValue === undefined ||
      currentValue === null ||
      (typeof currentValue === "string" && currentValue.trim() === "") ||
      (Array.isArray(currentValue) && currentValue.length === 0);

    if (isEmpty || hasBlockingError) {
      statusBadge = {
        code: "NEEDS_INPUT",
        text: "Needs input",
        icon: "edit-3",
      };
    } else if (hasWarning) {
      statusBadge = {
        code: "NEEDS_REVIEW",
        text: "Needs review",
        icon: "alert-triangle",
      };
    }

    const reasons = [];
    if (meta.aiReason) reasons.push(meta.aiReason);
    fieldIssues.forEach((issue) => reasons.push(issue.reason));

    return {
      field: fieldKey,
      label: meta.label,
      controlType: meta.controlType,
      options: meta.options || null,
      currentValue: currentValue ?? "",
      provenance: {
        shopifyValue: sellerCorrection
          ? sellerCorrection.shopifyValue
          : getOriginalShopifyValue(listing, fieldKey),
        aiSuggestedValue: sellerCorrection
          ? sellerCorrection.aiSuggestedValue
          : currentValue ?? null,
        sellerCorrectedValue: sellerCorrection
          ? sellerCorrection.sellerCorrectedValue
          : null,
        isEditedBySeller: Boolean(sellerCorrection),
      },
      statusBadge,
      reasons,
      issues: fieldIssues,
    };
  });

  return {
    listingId: listing._id || listing.listingId,
    sku: listing.sku,
    productType: listing.productType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    status: listing.status,
    canApprove:
      listing.canApprove === true && listing.status === "READY_FOR_REVIEW",
    productVersion: reviewDoc?.productVersion || "v1.0",
    header: {
      imageUrl: payload.main_image_url || listing.imageUrl || "",
      title: payload.item_name || listing.title || listing.sku,
    },
    fields: formFields,
    validationSummary: {
      isValid: validationReport.isValid,
      blockingErrorCount: validationReport.blockingErrorCount,
      warningCount: validationReport.warningCount,
      localIssues: validationReport.localIssues || [],
      amazonIssues: validationReport.amazonIssues || [],
    },
    reviewAudit: {
      decision: reviewDoc?.decision || "PENDING",
      reviewedBy: reviewDoc?.reviewedBy || null,
      reviewedAt: reviewDoc?.reviewedAt || null,
      totalSellerEdits: reviewDoc?.corrections?.length || 0,
    },
  };
}

function buildMockApprovalSummary(listing, reviewDoc) {
  const payload = listing.candidatePayload || {};
  const keyValues = [];

  for (const [fieldKey, meta] of Object.entries(FIELD_UI_METADATA)) {
    if (
      meta.isKeySummaryField &&
      payload[fieldKey] !== undefined &&
      payload[fieldKey] !== ""
    ) {
      keyValues.push({
        field: fieldKey,
        label: meta.label,
        value: payload[fieldKey],
      });
    }
  }

  return {
    listingId: listing._id || listing.listingId,
    sku: listing.sku,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    productType: listing.productType,
    productVersion: reviewDoc?.productVersion || "v1.0",
    imageUrl: payload.main_image_url || listing.imageUrl || "",
    keyValues,
    totalSellerEditsApplied: reviewDoc?.corrections?.length || 0,
    readyForApproval:
      listing.canApprove === true && listing.status === "READY_FOR_REVIEW",
  };
}

// =========================================================================
// 1. GET /api/v1/review/queue
// =========================================================================
export async function getReviewQueueApi({ workspaceId, status = "" }, token) {
  if (!USE_MOCK_BACKEND) {
    const params = new URLSearchParams({ workspaceId });
    if (status) params.set("status", status);
    const res = await fetch(`${REVIEW_BASE}/queue?${params.toString()}`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 140));
  const all = readListings(workspaceId);
  const allowedStatuses = [
    "READY_FOR_REVIEW",
    "VALIDATION_FAILED",
    "APPROVED",
    "REJECTED",
  ];
  const filtered = all.filter((item) =>
    status && allowedStatuses.includes(status)
      ? item.status === status
      : ["READY_FOR_REVIEW", "VALIDATION_FAILED"].includes(item.status)
  );

  return {
    total: filtered.length,
    approvedTotal: all.filter((item) => item.status === "APPROVED").length,
    queue: filtered.map((item) => ({
      ...item,
      _id: item._id || item.listingId,
    })),
  };
}

// =========================================================================
// 2. GET /api/v1/review/listings/:listingId
// =========================================================================
export async function getListingReviewDetailsApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${REVIEW_BASE}/listings/${listingId}`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 120));
  const all = readListings(workspaceId);
  const listing = all.find(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (!listing) {
    throw new Error("Amazon listing not found.");
  }

  const reviewDocs = readReviewDocs(workspaceId);
  const reviewDoc = reviewDocs[String(listingId)] || { productVersion: "v1.0" };
  return buildMockReviewPayload(listing, reviewDoc);
}

// =========================================================================
// 3. PATCH /api/v1/review/listings/:listingId/edit (FR-REV-005 & FR-REV-006)
// =========================================================================
export async function saveSellerFieldEditApi(
  { listingId, workspaceId, field, newValue, label },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${REVIEW_BASE}/listings/${listingId}/edit`, {
      method: "PATCH",
      headers: buildHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({ field, newValue, label }),
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 200));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) {
    throw new Error("Amazon listing not found.");
  }

  const sanitizedValue =
    typeof newValue === "string" ? newValue.trim() : newValue;

  const listing = all[idx];
  const reviewDocs = readReviewDocs(workspaceId);
  const existingDoc = reviewDocs[String(listingId)] || {
    workspaceId,
    listingId,
    corrections: [],
    decision: "PENDING",
    approvalStatus: "IN_REVIEW",
    productVersion: "v1.0",
  };

  const corrections = [...(existingDoc.corrections || [])];
  const corrIdx = corrections.findIndex((c) => c.field === field);
  const shopifyVal =
    corrIdx >= 0
      ? corrections[corrIdx].shopifyValue
      : getOriginalShopifyValue(listing, field);
  const aiVal =
    corrIdx >= 0
      ? corrections[corrIdx].aiSuggestedValue
      : listing.candidatePayload?.[field] ?? null;

  const record = {
    field,
    label: label || field.replace(/_/g, " "),
    shopifyValue: shopifyVal,
    aiSuggestedValue: aiVal,
    sellerCorrectedValue: sanitizedValue,
    editedAt: new Date().toISOString(),
  };

  if (corrIdx >= 0) corrections[corrIdx] = record;
  else corrections.push(record);

  const nextPayload = {
    ...listing.candidatePayload,
    [field]: sanitizedValue,
  };

  const evalReport = runLocalValidationEngine({
    candidatePayload: nextPayload,
    productType: listing.productType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    checkAmazonApi: false,
  });

  const nextMinor = corrections.length;
  const nextVersion = `v1.${nextMinor}`;

  const nextListing = {
    ...listing,
    candidatePayload: nextPayload,
    title: nextPayload.item_name || listing.title,
    status: evalReport.statusOutcome,
    canApprove: evalReport.isValid,
    latestValidationId: evalReport,
    updatedAt: new Date().toISOString(),
  };

  const nextDoc = {
    ...existingDoc,
    corrections,
    productVersion: nextVersion,
  };

  all[idx] = nextListing;
  writeListings(workspaceId, all);
  writeReviewDoc(workspaceId, listingId, nextDoc);

  const reviewScreen = buildMockReviewPayload(nextListing, nextDoc);

  return {
    message: evalReport.isValid
      ? "Edit saved and validated. Listing is ready for approval."
      : `Edit saved, but ${evalReport.blockingErrorCount} blocking error(s) still prevent approval.`,
    review: reviewScreen,
  };
}

// =========================================================================
// 4. GET /api/v1/review/listings/:listingId/summary (FR-REV-008)
// =========================================================================
export async function getPreApprovalSummaryApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${REVIEW_BASE}/listings/${listingId}/summary`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 120));
  const all = readListings(workspaceId);
  const listing = all.find(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (!listing) throw new Error("Amazon listing not found.");

  const reviewDocs = readReviewDocs(workspaceId);
  const reviewDoc = reviewDocs[String(listingId)] || { productVersion: "v1.0" };
  return buildMockApprovalSummary(listing, reviewDoc);
}

// =========================================================================
// 5. POST /api/v1/review/listings/:listingId/decision (FR-REV-007 & AMZ-REV-01)
// =========================================================================
export async function submitSellerDecisionApi(
  { listingId, workspaceId, decision, rejectionReason },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${REVIEW_BASE}/listings/${listingId}/decision`, {
      method: "POST",
      headers: buildHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({ decision, rejectionReason }),
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 200));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) throw new Error("Amazon listing not found.");

  const listing = all[idx];
  if (
    decision === "APPROVED" &&
    (!listing.canApprove || listing.status !== "READY_FOR_REVIEW")
  ) {
    throw new Error(
      "Approval is blocked because this listing still has unresolved validation errors."
    );
  }

  const reviewDocs = readReviewDocs(workspaceId);
  const existingDoc = reviewDocs[String(listingId)] || {
    workspaceId,
    listingId,
    corrections: [],
    productVersion: "v1.0",
  };

  const reviewedAt = new Date().toISOString();
  const nextDoc = {
    ...existingDoc,
    decision,
    approvalStatus: decision,
    reviewedBy: "seller_current_user",
    reviewedAt,
    rejectionReason:
      decision === "REJECTED"
        ? rejectionReason || "Rejected by seller during review."
        : undefined,
  };

  const nextListing = {
    ...listing,
    status: decision === "APPROVED" ? "APPROVED" : "REJECTED",
    updatedAt: reviewedAt,
  };

  all[idx] = nextListing;
  writeListings(workspaceId, all);
  writeReviewDoc(workspaceId, listingId, nextDoc);

  return {
    message:
      decision === "APPROVED"
        ? "Listing explicitly approved and released for Amazon submission."
        : "Listing rejected and held from submission.",
    reviewAudit: {
      listingId,
      decision,
      approvedBy: "seller_current_user",
      reviewedAt,
      productVersion: nextDoc.productVersion,
    },
    listing: nextListing,
  };
}