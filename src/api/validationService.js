import { USE_MOCK_BACKEND } from "./shopifyImportService.js";
import { AMAZON_LISTINGS_KEY } from "./ruleTransformService.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

const VALIDATION_HISTORY_KEY = "amazonmap_validation_history";
export const VALIDATION_SCHEMA_VERSION = "2020-09-01-v1.0";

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

// Helper function to classify API error types based on HTTP status codes and message content
export function classifyValidationApiError(status, message = "") {
  const lower = String(message).toLowerCase();
  if (
    status === 404 &&
    (lower.includes("transformed") || lower.includes("no candidate listings"))
  ) {
    return "no_candidates";
  }
  if (status === 404) {
    return "not_found";
  }
  if (status === 401 || status === 403) {
    return "unauthorized";
  }
  if (status === 400) {
    return "bad_request";
  }
  return "server_error";
}
// Helper function to handle API responses, throwing an error for non-OK responses and returning parsed JSON data for OK responses
async function handleApiResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data.error || data.message || `Validation request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    err.errorType = classifyValidationApiError(response.status, message);
    throw err;
  }
  return data;
}

// =========================================================================
// Exact JS Mirror of Backend validationService.js (for USE_MOCK_BACKEND = true)
// =========================================================================
const MARKETPLACE_CONFIG = {
  ATVPDKIKX0DER: { name: "Amazon US", currency: "USD", minPrice: 0.01 },
  A1F83G8C2ARO7P: { name: "Amazon UK", currency: "GBP", minPrice: 0.01 },
  A1PA6795UKMFR9: { name: "Amazon DE", currency: "EUR", minPrice: 0.01 },
  A21TJRUUN4KGV: { name: "Amazon IN", currency: "INR", minPrice: 1.0 },
};

const PRODUCT_TYPE_SCHEMAS = {
  DEFAULT: {
    requiredFields: [
      "item_name",
      "brand",
      "product_description",
      "standard_price",
      "quantity",
      "main_image_url",
    ],
    fieldRules: {
      item_name: {
        type: "string",
        minLength: 5,
        maxLength: 200,
        disallowPlaceholders: ["untitled", "n/a", "unknown"],
      },
      brand: {
        type: "string",
        minLength: 2,
        maxLength: 50,
        disallowPlaceholders: [
          "standard vendor/generic",
          "n/a",
          "unknown",
          "null",
        ],
      },
      product_description: {
        type: "string",
        minLength: 20,
        maxLength: 2000,
      },
      standard_price: {
        type: "number",
        min: 0.01,
      },
      quantity: {
        type: "number",
        min: 0,
      },
      main_image_url: {
        type: "string",
        pattern: /^https?:\/\/.+\.(jpg|jpeg|png|webp)(\?.*)?$/i,
        patternHint:
          "Must be a valid HTTPS image URL ending in .jpg, .jpeg, .png, or .webp",
      },
      condition_type: {
        type: "string",
        allowedValues: [
          "new_new",
          "used_like_new",
          "used_very_good",
          "used_good",
          "refurbished",
        ],
      },
      bullet_points: {
        type: "array",
        maxItems: 5,
        recommendedMinItems: 3,
      },
      external_product_id: {
        type: "string",
        pattern: /^(\d{8}|\d{12}|\d{13}|\d{14})$/,
        patternHint:
          "Must be a valid 8, 12 (UPC), 13 (EAN), or 14 (GTIN) digit numeric barcode",
      },
    },
    conditionalRules: [
      {
        id: "COND_BATTERY_DETAILS",
        triggerField: "is_batteries_required",
        condition: (val) => val === true || val === "true",
        requiredFields: ["battery_type", "number_of_batteries"],
        reason:
          "Because 'is_batteries_required' is set to true, Amazon requires battery specifications.",
        suggestedFix:
          "Provide valid 'battery_type' (e.g., lithium_ion) and 'number_of_batteries'.",
      },
      {
        id: "COND_USED_CONDITION_NOTE",
        triggerField: "condition_type",
        condition: (val) => val && val !== "new_new",
        requiredFields: ["condition_note"],
        reason:
          "Items not in 'new_new' condition must include a condition description.",
        suggestedFix:
          "Add a clear 'condition_note' describing the item's physical state.",
      },
      {
        id: "COND_BRANDED_GTIN",
        triggerField: "brand",
        condition: (val) =>
          typeof val === "string" &&
          val.trim() !== "" &&
          val.toLowerCase() !== "generic",
        requiredFields: ["external_product_id"],
        reason:
          "Branded products (non-Generic) require a valid UPC/EAN/GTIN barcode.",
        suggestedFix:
          "Enter a valid 12-digit UPC or 13-digit EAN in 'external_product_id', or set brand to 'Generic' if GTIN-exempt.",
      },
    ],
  },
  SHIRT: {
    extends: "DEFAULT",
    requiredFields: ["size", "color", "material_type", "department_name"],
    fieldRules: {
      department_name: {
        type: "string",
        allowedValues: ["mens", "womens", "boys", "girls", "unisex-adult"],
      },
    },
    conditionalRules: [],
  },
  SHOES: {
    extends: "DEFAULT",
    requiredFields: ["size", "color", "material_type", "outer_material_type"],
    fieldRules: {},
    conditionalRules: [],
  },
  ELECTRONICS: {
    extends: "DEFAULT",
    requiredFields: ["model_number", "manufacturer"],
    fieldRules: {},
    conditionalRules: [
      {
        id: "COND_ELEC_VOLTAGE",
        triggerField: "power_source_type",
        condition: (val) => val === "corded_electric",
        requiredFields: ["voltage"],
        reason:
          "Corded electronic devices require voltage rating for safety compliance.",
        suggestedFix: "Specify 'voltage' (e.g., 110V or 220V).",
      },
    ],
  },
};

// Resolves the schema for a given product type by merging base and specific rules
function getResolvedSchema(productType) {
  const base = PRODUCT_TYPE_SCHEMAS.DEFAULT;
  const specific = PRODUCT_TYPE_SCHEMAS[productType?.toUpperCase()] || {};
  return {
    requiredFields: Array.from(
      new Set([...base.requiredFields, ...(specific.requiredFields || [])])
    ),
    fieldRules: { ...base.fieldRules, ...(specific.fieldRules || {}) },
    conditionalRules: [
      ...base.conditionalRules,
      ...(specific.conditionalRules || []),
    ],
  };
}

// Utility function to check if a value is considered empty (undefined, null, empty string, or empty array)
function isEmptyValue(val) {
  if (val === undefined || val === null) return true;
  if (typeof val === "string" && val.trim() === "") return true;
  if (Array.isArray(val) && val.length === 0) return true;
  return false;
}

export function runLocalValidationEngine({
  candidatePayload = {},
  productType = "DEFAULT",
  marketplaceId = "ATVPDKIKX0DER",
  checkAmazonApi = false,
}) {
  const localIssues = [];
  const schema = getResolvedSchema(productType);
  const marketConfig =
    MARKETPLACE_CONFIG[marketplaceId] || MARKETPLACE_CONFIG.ATVPDKIKX0DER;

  // 1. Marketplace Currency Alignment
  if (
    candidatePayload.currency &&
    candidatePayload.currency !== marketConfig.currency
  ) {
    localIssues.push({
      field: "currency",
      severity: "error",
      ruleCode: "MARKETPLACE_CURRENCY_MISMATCH",
      reason: `${marketConfig.name} (${marketplaceId}) requires currency '${marketConfig.currency}', but '${candidatePayload.currency}' was provided.`,
      suggestedFix: `Convert price to ${marketConfig.currency} and set currency to '${marketConfig.currency}'.`,
      dependentFields: ["standard_price"],
    });
  }

  // 2. Required Fields
  for (const reqField of schema.requiredFields) {
    const val = candidatePayload[reqField];
    if (isEmptyValue(val)) {
      localIssues.push({
        field: reqField,
        severity: "error",
        ruleCode: "REQUIRED_FIELD_MISSING",
        reason: `Required attribute '${reqField}' is missing or empty for product type '${productType}'.`,
        suggestedFix: `Provide a valid value for '${reqField}' before approving this listing.`,
        dependentFields: [],
      });
    }
  }

  // 3. Field Types, Formats, Lengths & Allowed Values
  for (const [field, rules] of Object.entries(schema.fieldRules)) {
    const val = candidatePayload[field];

    if (
      field === "bullet_points" &&
      Array.isArray(val) &&
      val.length > 0 &&
      val.length < rules.recommendedMinItems
    ) {
      localIssues.push({
        field,
        severity: "warning",
        ruleCode: "SUBOPTIMAL_BULLET_POINTS",
        reason: `Only ${val.length} bullet point(s) provided. Amazon listings perform best with at least ${rules.recommendedMinItems} bullet points.`,
        suggestedFix: "Add at least 3 descriptive feature bullet points.",
        dependentFields: [],
      });
    }

    if (isEmptyValue(val)) continue;

    if (rules.type === "number" && (typeof val !== "number" || Number.isNaN(val))) {
      localIssues.push({
        field,
        severity: "error",
        ruleCode: "INVALID_DATA_TYPE",
        reason: `Attribute '${field}' must be a valid number, received '${typeof val}'.`,
        suggestedFix: `Enter a numeric value for '${field}' without currency symbols or text.`,
        dependentFields: [],
      });
      continue;
    }

    if (rules.type === "string" && typeof val !== "string") {
      localIssues.push({
        field,
        severity: "error",
        ruleCode: "INVALID_DATA_TYPE",
        reason: `Attribute '${field}' must be text (string).`,
        suggestedFix: `Convert '${field}' into plain text.`,
        dependentFields: [],
      });
      continue;
    }

    if (rules.type === "array" && !Array.isArray(val)) {
      localIssues.push({
        field,
        severity: "error",
        ruleCode: "INVALID_DATA_TYPE",
        reason: `Attribute '${field}' must be a list/array of items.`,
        suggestedFix: `Format '${field}' as a list of entries.`,
        dependentFields: [],
      });
      continue;
    }

    if (rules.type === "number" && rules.min !== undefined && val < rules.min) {
      localIssues.push({
        field,
        severity: "error",
        ruleCode: "VALUE_BELOW_MINIMUM",
        reason: `Attribute '${field}' value (${val}) must be at least ${rules.min}.`,
        suggestedFix: `Update '${field}' to a value greater than or equal to ${rules.min}.`,
        dependentFields: [],
      });
    }

    if (rules.type === "string") {
      const trimmed = val.trim();

      if (rules.minLength && trimmed.length < rules.minLength) {
        localIssues.push({
          field,
          severity: "error",
          ruleCode: "STRING_TOO_SHORT",
          reason: `Attribute '${field}' is too short (${trimmed.length} chars). Minimum required is ${rules.minLength} characters.`,
          suggestedFix: `Expand '${field}' to at least ${rules.minLength} meaningful characters.`,
          dependentFields: [],
        });
      }

      if (rules.maxLength && trimmed.length > rules.maxLength) {
        localIssues.push({
          field,
          severity: "error",
          ruleCode: "STRING_EXCEEDS_MAX_LENGTH",
          reason: `Attribute '${field}' exceeds Amazon's limit of ${rules.maxLength} characters (current: ${trimmed.length}).`,
          suggestedFix: `Shorten '${field}' to ${rules.maxLength} characters or fewer.`,
          dependentFields: [],
        });
      }

      if (
        rules.disallowPlaceholders &&
        rules.disallowPlaceholders.includes(trimmed.toLowerCase())
      ) {
        localIssues.push({
          field,
          severity: "error",
          ruleCode: "PLACEHOLDER_VALUE_NOT_ALLOWED",
          reason: `Attribute '${field}' contains a generic placeholder ('${val}') which Amazon rejects.`,
          suggestedFix: `Replace '${val}' with the actual ${field.replace(
            "_",
            " "
          )} of the product.`,
          dependentFields: [],
        });
      }

      if (rules.pattern && !rules.pattern.test(trimmed)) {
        localIssues.push({
          field,
          severity: "error",
          ruleCode: "INVALID_FORMAT",
          reason: `Attribute '${field}' format is invalid. ${
            rules.patternHint || ""
          }`,
          suggestedFix:
            rules.patternHint || `Correct the format of '${field}'.`,
          dependentFields: [],
        });
      }

      if (rules.allowedValues && !rules.allowedValues.includes(trimmed)) {
        localIssues.push({
          field,
          severity: "error",
          ruleCode: "INVALID_ALLOWED_VALUE",
          reason: `Value '${val}' is not allowed for '${field}'. Allowed values: ${rules.allowedValues.join(
            ", "
          )}.`,
          suggestedFix: `Select one of the valid options: ${rules.allowedValues.join(
            ", "
          )}.`,
          dependentFields: [],
        });
      }
    }

    if (rules.type === "array" && rules.maxItems && val.length > rules.maxItems) {
      localIssues.push({
        field,
        severity: "error",
        ruleCode: "ARRAY_EXCEEDS_MAX_ITEMS",
        reason: `Attribute '${field}' has ${val.length} items, exceeding Amazon's maximum of ${rules.maxItems}.`,
        suggestedFix: `Trim '${field}' down to ${rules.maxItems} items.`,
        dependentFields: [],
      });
    }
  }

  // 4. Conditional Rules (FR-VAL-003)
  for (const condRule of schema.conditionalRules) {
    const triggerVal = candidatePayload[condRule.triggerField];
    if (condRule.condition(triggerVal)) {
      for (const depField of condRule.requiredFields) {
        if (isEmptyValue(candidatePayload[depField])) {
          localIssues.push({
            field: depField,
            severity: "error",
            ruleCode: condRule.id,
            reason: condRule.reason,
            suggestedFix: condRule.suggestedFix,
            dependentFields: [
              condRule.triggerField,
              ...condRule.requiredFields,
            ],
          });
        }
      }
    }
  }

  // 5. Optional Amazon SP-API Sandbox Check (FR-VAL-008)
  const amazonIssues = [];
  if (checkAmazonApi) {
    const knownSandboxTypes = new Set([
      "DEFAULT",
      "SHIRT",
      "SHOES",
      "ELECTRONICS",
      "HEADPHONES",
      "BACKPACK",
      "LAMP",
      "WATCH_BAND",
      "WEARABLE_COMPUTER",
    ]);
    if (!knownSandboxTypes.has(String(productType).toUpperCase())) {
      amazonIssues.push({
        field: "productType",
        severity: "warning",
        ruleCode: "AMAZON_PTD_NOT_FOUND",
        reason: `Amazon SP-API did not recognize product type '${productType}' for marketplace ${marketplaceId}.`,
        suggestedFix:
          "Verify the Amazon Product Type category or map to a supported Amazon category (e.g., SHIRT, SHOES, ELECTRONICS).",
        dependentFields: [],
      });
    }
  }

  const allIssues = [...localIssues, ...amazonIssues];
  const blockingErrorCount = allIssues.filter(
    (i) => i.severity === "error"
  ).length;
  const warningCount = allIssues.filter(
    (i) => i.severity === "warning"
  ).length;
  const isValid = blockingErrorCount === 0;
  const statusOutcome = isValid ? "READY_FOR_REVIEW" : "VALIDATION_FAILED";

  return {
    isValid,
    statusOutcome,
    schemaVersion: VALIDATION_SCHEMA_VERSION,
    marketplaceId,
    productType,
    localIssues,
    amazonIssues,
    blockingErrorCount,
    warningCount,
    validatedAt: new Date().toISOString(),
  };
}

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
    // Ignore storage errors
  }
}

function readHistory(workspaceId) {
  try {
    const all = JSON.parse(
      localStorage.getItem(VALIDATION_HISTORY_KEY) || "{}"
    );
    return all[workspaceId] || {};
  } catch {
    return {};
  }
}

function appendHistory(workspaceId, listingId, record) {
  try {
    const all = JSON.parse(
      localStorage.getItem(VALIDATION_HISTORY_KEY) || "{}"
    );
    if (!all[workspaceId]) all[workspaceId] = {};
    const prev = all[workspaceId][listingId] || [];
    all[workspaceId][listingId] = [record, ...prev].slice(0, 10);
    localStorage.setItem(VALIDATION_HISTORY_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

// =========================================================================
// 1. POST /api/v1/validation/run
// =========================================================================
export async function runWorkspaceValidationApi(
  { workspaceId, checkAmazonApi = false },
  token
) {
  if (!workspaceId) {
    const err = new Error("Workspace ID is required.");
    err.status = 400;
    err.errorType = "bad_request";
    throw err;
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(`${API_BASE_URL}/validation/run`, {
      method: "POST",
      headers: buildHeaders(token, true),
      credentials: "include",
      body: JSON.stringify({ workspaceId, checkAmazonApi }),
    });
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 380));
  const listings = readListings(workspaceId);
  const targets = listings.filter((l) =>
    ["TRANSFORMED", "VALIDATION_FAILED"].includes(l.status)
  );

  if (targets.length === 0) {
    const err = new Error(
      "No candidate listings found in TRANSFORMED or VALIDATION_FAILED state."
    );
    err.status = 404;
    err.errorType = "no_candidates";
    throw err;
  }

  let readyForReview = 0;
  let validationFailed = 0;
  const results = [];

  const updated = listings.map((listing) => {
    if (!["TRANSFORMED", "VALIDATION_FAILED"].includes(listing.status)) {
      return listing;
    }

    const report = runLocalValidationEngine({
      candidatePayload: listing.candidatePayload,
      productType: listing.productType,
      marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
      checkAmazonApi,
    });

    const savedReport = {
      _id: `val_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      listingId: listing._id || listing.listingId,
      workspaceId,
      ...report,
      triggeredBy: "INITIAL_PIPELINE",
    };

    appendHistory(
      workspaceId,
      String(listing._id || listing.listingId),
      savedReport
    );

    if (report.isValid) readyForReview++;
    else validationFailed++;

    const nextListing = {
      ...listing,
      status: report.statusOutcome,
      canApprove: report.isValid,
      latestValidationId: savedReport,
      updatedAt: new Date().toISOString(),
    };

    results.push({
      listingId: nextListing._id || nextListing.listingId,
      sku: nextListing.sku,
      status: nextListing.status,
      canApprove: nextListing.canApprove,
      blockingErrorCount: report.blockingErrorCount,
      warningCount: report.warningCount,
    });

    return nextListing;
  });

  writeListings(workspaceId, updated);

  return {
    message: "Workspace validation complete.",
    summary: {
      totalValidated: targets.length,
      readyForReview,
      validationFailed,
    },
    results,
  };
}

// =========================================================================
// 2. GET /api/v1/validation/overview
// =========================================================================
export async function getWorkspaceValidationOverviewApi(
  { workspaceId, status = "" },
  token
) {
  if (!workspaceId) {
    const err = new Error("Workspace ID is required.");
    err.status = 400;
    err.errorType = "bad_request";
    throw err;
  }

  if (!USE_MOCK_BACKEND) {
    const params = new URLSearchParams({ workspaceId });
    if (status) params.set("status", status);
    const response = await fetch(
      `${API_BASE_URL}/validation/overview?${params.toString()}`,
      {
        method: "GET",
        headers: buildHeaders(token),
        credentials: "include",
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 180));
  const all = readListings(workspaceId);
  const metrics = {
    pendingValidation: all.filter((l) => l.status === "TRANSFORMED").length,
    validationFailed: all.filter((l) => l.status === "VALIDATION_FAILED")
      .length,
    readyForReview: all.filter((l) => l.status === "READY_FOR_REVIEW").length,
  };
  const listings = status ? all.filter((l) => l.status === status) : all;

  return { metrics, listings };
}

// =========================================================================
// 3. POST /api/v1/validation/listings/:listingId/validate
// =========================================================================
export async function validateSingleListingApi(
  { listingId, workspaceId, checkAmazonApi = false },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/validation/listings/${listingId}/validate`,
      {
        method: "POST",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ checkAmazonApi }),
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 240));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) {
    const err = new Error("Amazon candidate listing not found.");
    err.status = 404;
    err.errorType = "not_found";
    throw err;
  }

  const listing = all[idx];
  const report = runLocalValidationEngine({
    candidatePayload: listing.candidatePayload,
    productType: listing.productType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    checkAmazonApi,
  });

  const savedReport = {
    _id: `val_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    listingId: listing._id || listing.listingId,
    workspaceId,
    ...report,
    triggeredBy: "MANUAL_RECHECK",
  };

  appendHistory(workspaceId, String(listingId), savedReport);

  const nextListing = {
    ...listing,
    status: report.statusOutcome,
    canApprove: report.isValid,
    latestValidationId: savedReport,
    updatedAt: new Date().toISOString(),
  };

  all[idx] = nextListing;
  writeListings(workspaceId, all);

  return {
    message: `Validation complete: ${nextListing.status}`,
    listing: nextListing,
    validationResult: savedReport,
  };
}

// =========================================================================
// 4. PATCH /api/v1/validation/listings/:listingId/edit (FR-VAL-006)
// =========================================================================
export async function updateFieldAndRevalidateApi(
  {
    listingId,
    workspaceId,
    updatedFields,
    productType,
    checkAmazonApi = false,
  },
  token
) {
  if (!updatedFields || typeof updatedFields !== "object") {
    const err = new Error("updatedFields object is required.");
    err.status = 400;
    err.errorType = "bad_request";
    throw err;
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/validation/listings/${listingId}/edit`,
      {
        method: "PATCH",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ updatedFields, productType, checkAmazonApi }),
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 260));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) {
    const err = new Error("Amazon candidate listing not found.");
    err.status = 404;
    err.errorType = "not_found";
    throw err;
  }

  const listing = all[idx];
  const mergedPayload = {
    ...listing.candidatePayload,
    ...updatedFields,
  };
  const nextProductType = productType
    ? productType.toUpperCase()
    : listing.productType;

  const report = runLocalValidationEngine({
    candidatePayload: mergedPayload,
    productType: nextProductType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    checkAmazonApi,
  });

  const savedReport = {
    _id: `val_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    listingId: listing._id || listing.listingId,
    workspaceId,
    ...report,
    triggeredBy: "SELLER_EDIT",
  };

  appendHistory(workspaceId, String(listingId), savedReport);

  const nextListing = {
    ...listing,
    productType: nextProductType,
    candidatePayload: mergedPayload,
    title: mergedPayload.item_name || listing.title,
    status: report.statusOutcome,
    canApprove: report.isValid,
    latestValidationId: savedReport,
    updatedAt: new Date().toISOString(),
  };

  all[idx] = nextListing;
  writeListings(workspaceId, all);

  return {
    message: report.isValid
      ? "All blocking errors resolved. Listing is now READY_FOR_REVIEW."
      : `Re-validated after edit. ${report.blockingErrorCount} blocking error(s) remaining.`,
    listing: nextListing,
    validationResult: savedReport,
  };
}

// =========================================================================
// 5. GET /api/v1/validation/listings/:listingId/report (FR-VAL-008)
// =========================================================================
export async function getListingValidationReportApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/validation/listings/${listingId}/report`,
      {
        method: "GET",
        headers: buildHeaders(token),
        credentials: "include",
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 150));
  const all = readListings(workspaceId);
  const listing = all.find(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (!listing) {
    const err = new Error("Amazon candidate listing not found.");
    err.status = 404;
    err.errorType = "not_found";
    throw err;
  }

  const historyMap = readHistory(workspaceId);
  const history = historyMap[String(listingId)] || [];

  return {
    listingId: listing._id || listing.listingId,
    sku: listing.sku,
    status: listing.status,
    canApprove: listing.canApprove,
    latestReport: listing.latestValidationId || history[0] || null,
    validationHistory: history,
  };
}