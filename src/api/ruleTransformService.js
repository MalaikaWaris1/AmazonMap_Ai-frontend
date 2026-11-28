import {
  getSavedImportedProducts,
  USE_MOCK_BACKEND,
} from "./shopifyImportService.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

const CLEANED_CATALOG_KEY = "amazonmap_cleaned_products";
const AI_MAPPINGS_KEY = "amazonmap_ai_mappings";
const RULE_TRANSFORM_STATE_KEY = "amazonmap_rule_transforms";
export const AMAZON_LISTINGS_KEY = "amazonmap_amazon_listings";

const PLACEHOLDER_BRAND = "Standard Vendor/Generic";

// Professional, merchant-friendly attribute prompts (mirrors backend controller)
export const MERCHANT_COMPLETABLE_FIELDS = [
  {
    field: "brand",
    label: "Brand Name",
    question: "What is the official brand name shown on this product?",
    helper: "Enter the registered brand name, or type Generic if unbranded.",
    placeholder: "e.g., Sony, Nike, Generic",
    inputType: "text",
    required: true,
    quickOptions: ["Generic"],
  },
  {
    field: "external_product_id",
    label: "Product Barcode (UPC / EAN / GTIN)",
    question: "Do you have a 12-digit UPC or 13-digit EAN barcode for this item?",
    helper: "Required by Amazon for most categories unless you have GTIN exemption.",
    placeholder: "e.g., 012345678905",
    inputType: "text",
    required: true,
    quickOptions: ["EXEMPT"],
  },
  {
    field: "country_of_origin",
    label: "Country of Origin",
    question: "Where was this product manufactured or assembled?",
    helper: "We will automatically convert the country name to Amazon's ISO code.",
    placeholder: "e.g., United States, China, Pakistan",
    inputType: "text",
    required: true,
    quickOptions: ["United States", "China", "Pakistan", "United Kingdom", "India"],
  },
  {
    field: "bullet_points",
    label: "Key Product Highlights (Bullet Points)",
    question: "What are the top features or benefits shoppers should see first?",
    helper: "Add 1 to 5 short highlights (one per line). We'll format them to Amazon's limit.",
    placeholder:
      "Lightweight ergonomic design for all-day comfort\nDurable water-resistant finish\nIncludes 1-year manufacturer warranty",
    inputType: "bullets",
    required: true,
  },
  {
    field: "color",
    label: "Primary Color",
    question: "What is the main color of this item?",
    helper: "Helps shoppers filter search results on Amazon.",
    placeholder: "e.g., Matte Black, Navy Blue",
    inputType: "text",
    required: false,
  },
  {
    field: "size",
    label: "Size or Capacity",
    question: "What size, dimensions, or capacity does this variant have?",
    helper: "Leave blank if size does not apply to this product.",
    placeholder: "e.g., Large, 500ml, One Size",
    inputType: "text",
    required: false,
    quickOptions: ["One Size", "Small", "Medium", "Large"],
  },
  {
    field: "material_type",
    label: "Primary Material",
    question: "What material is this product primarily made from?",
    helper: "e.g., 100% Cotton, Stainless Steel, ABS Plastic, Genuine Leather.",
    placeholder: "e.g., Stainless Steel, Cotton",
    inputType: "text",
    required: false,
  },
  {
    field: "department_name",
    label: "Target Department / Audience",
    question: "Who is this product primarily designed for?",
    helper: "Normalized automatically to Amazon's allowed department values.",
    placeholder: "e.g., Unisex Adult, Men, Women",
    inputType: "text",
    required: false,
    quickOptions: ["Unisex Adult", "Men", "Women", "Boys", "Girls"],
  },
];

export function detectMissingFields(candidatePayload = {}) {
  return MERCHANT_COMPLETABLE_FIELDS.filter((meta) => {
    const val = candidatePayload[meta.field];
    if (Array.isArray(val)) return val.length === 0;
    if (typeof val === "number") return Number.isNaN(val) || val <= 0;
    return !val || String(val).trim() === "";
  });
}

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
    const message =
      data.error || data.message || `Request failed (${response.status})`;
    const err = new Error(message);
    err.status = response.status;
    err.errorType = classifyTransformError(response.status, message);
    throw err;
  }
  return data;
}

export function classifyTransformError(status, message = "") {
  const lower = String(message).toLowerCase();
  if (status === 404 && lower.includes("amazon sandbox store")) {
    return "missing_store";
  }
  if (status === 404 && lower.includes("no products")) {
    return "missing_products";
  }
  if (
    lower.includes("ruleset") ||
    lower.includes("manifest.json") ||
    lower.includes("rule '")
  ) {
    return "ruleset_error";
  }
  return "general";
}

// =========================================================================
// Exact JS Mirror of Backend RuleEngine (engine.js + handlers.js + ruleset_1.0.0.json)
// =========================================================================
const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "but",
  "by",
  "for",
  "in",
  "nor",
  "of",
  "on",
  "or",
  "the",
  "to",
]);
const EDGE_PUNCT = ".,;:!?()[]{}\"'";

function stripHtml(s) {
  let out = String(s).replace(
    /<\/?(?:br|p|li|ul|ol|div|h[1-6])\b[^>]*>/gi,
    " "
  );
  out = out.replace(/<\/?[A-Za-z][^>]*>/g, "");
  return out
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, "\u00a0");
}

function titlePart(part, force, preserve) {
  const first = part.search(/[A-Za-z]/);
  if (first < 0) return part;
  const escapedPunct = EDGE_PUNCT.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const core = part.replace(
    new RegExp(`^[${escapedPunct}]+|[${escapedPunct}]+$`, "g"),
    ""
  );
  if (preserve[core.toLowerCase()]) {
    return part.replace(core, preserve[core.toLowerCase()]);
  }
  if (/\d/.test(part)) return part;
  const letters = part.match(/[A-Za-z]/g) || [];
  if (
    letters
      .slice(1)
      .some((c) => c === c.toUpperCase() && c !== c.toLowerCase()) &&
    !letters.every((c) => c === c.toUpperCase())
  ) {
    return part;
  }
  const lower = part.toLowerCase();
  if (!force && SMALL_WORDS.has(core.toLowerCase())) return lower;
  return (
    lower.slice(0, first) +
    lower[first].toUpperCase() +
    lower.slice(first + 1)
  );
}

function applyTitleCase(text, preserveWords = []) {
  const preserve = Object.fromEntries(
    preserveWords.map((w) => [w.toLowerCase(), w])
  );
  return text
    .split(" ")
    .map((word, pos) =>
      word
        .split("-")
        .map((part, i) => titlePart(part, pos === 0 && i === 0, preserve))
        .join("-")
    )
    .join(" ");
}

function applyMaxLength(text, length) {
  if (text.length <= length) return text;
  let cut = text.slice(0, length);
  if (text[length] !== " " && cut.includes(" ")) {
    cut = cut.slice(0, cut.lastIndexOf(" "));
  }
  return cut.replace(/[ ,;:\-/]+$/, "");
}

function matchKey(s) {
  return String(s)
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");
}

const DEPARTMENT_LOOKUP = {
  mens: "mens",
  men: "mens",
  man: "mens",
  male: "mens",
  gents: "mens",
  "men's": "mens",
  womens: "womens",
  women: "womens",
  woman: "womens",
  female: "womens",
  ladies: "womens",
  "women's": "womens",
  boys: "boys",
  boy: "boys",
  "kids boys": "boys",
  girls: "girls",
  girl: "girls",
  "kids girls": "girls",
  "baby boys": "baby-boys",
  "baby girls": "baby-girls",
  unisex: "unisex",
  "unisex adult": "unisex",
  all: "unisex",
  everyone: "unisex",
};

const CONDITION_LOOKUP = {
  "new new": "new_new",
  new: "new_new",
  "brand new": "new_new",
  "new with tags": "new_new",
  "new open box": "new_open_box",
  "open box": "new_open_box",
  "refurbished refurbished": "refurbished_refurbished",
  refurbished: "refurbished_refurbished",
  renewed: "refurbished_refurbished",
  "used like new": "used_like_new",
  "like new": "used_like_new",
  "used very good": "used_very_good",
  "very good": "used_very_good",
  "used good": "used_good",
  good: "used_good",
  "used acceptable": "used_acceptable",
  acceptable: "used_acceptable",
  fair: "used_acceptable",
};

const COUNTRY_LOOKUP = {
  pk: "PK",
  pakistan: "PK",
  cn: "CN",
  china: "CN",
  prc: "CN",
  "people's republic of china": "CN",
  us: "US",
  usa: "US",
  "u.s.a.": "US",
  "united states": "US",
  "united states of america": "US",
  gb: "GB",
  uk: "GB",
  "u.k.": "GB",
  "united kingdom": "GB",
  "great britain": "GB",
  england: "GB",
  in: "IN",
  india: "IN",
  ae: "AE",
  uae: "AE",
  "united arab emirates": "AE",
  tr: "TR",
  turkey: "TR",
  turkiye: "TR",
  bd: "BD",
  bangladesh: "BD",
  vn: "VN",
  vietnam: "VN",
  "viet nam": "VN",
  de: "DE",
  germany: "DE",
};

const ALLOWED_CURRENCIES = new Set([
  "USD",
  "GBP",
  "EUR",
  "AED",
  "PKR",
  "INR",
  "CAD",
  "AUD",
]);

export function runLocalRuleEngine(mapping, version = "1.0.0") {
  const data = JSON.parse(JSON.stringify(mapping || {}));
  const changes = [];
  const warnings = [];

  const recordChange = (field, ruleName, originalValue, newValue) => {
    if (JSON.stringify(originalValue) !== JSON.stringify(newValue)) {
      changes.push({
        field,
        rule_name: ruleName,
        original_value: originalValue,
        new_value: newValue,
      });
    }
  };

  // 1. item_name_format
  if (typeof data.item_name === "string" && data.item_name.trim() !== "") {
    const orig = data.item_name;
    let next = stripHtml(orig).replace(/\s+/g, " ").trim();
    next = applyTitleCase(next, [
      "USB",
      "LED",
      "HDMI",
      "HD",
      "TV",
      "XL",
      "XXL",
      "BPA",
    ]);
    next = applyMaxLength(next, 200);
    data.item_name = next;
    recordChange("item_name", "item_name_format", orig, next);
  }

  // 2. brand_format
  if (typeof data.brand === "string" && data.brand.trim() !== "") {
    const orig = data.brand;
    const next = applyTitleCase(orig.replace(/\s+/g, " ").trim(), []);
    data.brand = next;
    recordChange("brand", "brand_format", orig, next);
  }

  // 3. description_format
  if (
    typeof data.product_description === "string" &&
    data.product_description.trim() !== ""
  ) {
    const orig = data.product_description;
    const next = applyMaxLength(
      stripHtml(orig).replace(/\s+/g, " ").trim(),
      2000
    );
    data.product_description = next;
    recordChange("product_description", "description_format", orig, next);
  }

  // 4. bullet_point_format
  if (Array.isArray(data.bullet_point)) {
    data.bullet_point = data.bullet_point.map((bp, idx) => {
      if (typeof bp !== "string") return bp;
      const next = applyMaxLength(
        stripHtml(bp).replace(/\s+/g, " ").trim(),
        500
      );
      recordChange(`bullet_point[${idx}]`, "bullet_point_format", bp, next);
      return next;
    });
  }

  // 5. price_format
  if (data.standard_price != null) {
    const orig = JSON.parse(JSON.stringify(data.standard_price));
    const structured = typeof orig === "object" && !Array.isArray(orig);
    const rawVal = structured ? orig.value : orig;
    let currency =
      structured && orig.currency
        ? String(orig.currency).trim().toUpperCase()
        : "USD";
    if (currency === "RS") currency = "PKR";

    const num = parseFloat(String(rawVal).replace(/[^0-9.-]/g, ""));
    if (Number.isNaN(num) || num < 0) {
      warnings.push({
        field: "standard_price",
        rule_name: "price_format",
        message: `cannot read a valid price from '${rawVal}'`,
      });
    } else {
      const quantized = Number(num.toFixed(2));
      if (!ALLOWED_CURRENCIES.has(currency)) {
        warnings.push({
          field: "standard_price",
          rule_name: "price_format",
          message: `currency ${currency} is not in the allowed list`,
        });
      }
      const next = structured
        ? { ...orig, value: quantized, currency }
        : { value: quantized, currency };
      data.standard_price = next;
      recordChange("standard_price", "price_format", orig, next);
    }
  }

  // 6. department_allowed_values
  if (data.department != null && String(data.department).trim() !== "") {
    const orig = data.department;
    const key = matchKey(orig);
    if (Object.prototype.hasOwnProperty.call(DEPARTMENT_LOOKUP, key)) {
      data.department = DEPARTMENT_LOOKUP[key];
      recordChange(
        "department",
        "department_allowed_values",
        orig,
        data.department
      );
    } else {
      warnings.push({
        field: "department",
        rule_name: "department_allowed_values",
        message: `${JSON.stringify(orig)} is not an allowed value`,
      });
    }
  }

  // 7. condition_type_allowed_values
  if (
    data.condition_type != null &&
    String(data.condition_type).trim() !== ""
  ) {
    const orig = data.condition_type;
    const key = matchKey(orig);
    if (Object.prototype.hasOwnProperty.call(CONDITION_LOOKUP, key)) {
      data.condition_type = CONDITION_LOOKUP[key];
      recordChange(
        "condition_type",
        "condition_type_allowed_values",
        orig,
        data.condition_type
      );
    } else {
      warnings.push({
        field: "condition_type",
        rule_name: "condition_type_allowed_values",
        message: `${JSON.stringify(orig)} is not an allowed value`,
      });
    }
  }

  // 8. country_of_origin_codes
  if (
    data.country_of_origin != null &&
    String(data.country_of_origin).trim() !== ""
  ) {
    const orig = data.country_of_origin;
    const key = matchKey(orig);
    if (Object.prototype.hasOwnProperty.call(COUNTRY_LOOKUP, key)) {
      data.country_of_origin = COUNTRY_LOOKUP[key];
      recordChange(
        "country_of_origin",
        "country_of_origin_codes",
        orig,
        data.country_of_origin
      );
    } else {
      warnings.push({
        field: "country_of_origin",
        rule_name: "country_of_origin_codes",
        message: `${JSON.stringify(orig)} is not an allowed value`,
      });
    }
  }

  return {
    data,
    rule_set: { name: "amazon-us-listing-rules", version },
    changes,
    warnings,
  };
}

function normalizeToCandidatePayload(transformedData) {
  const priceObj =
    typeof transformedData.standard_price === "object" &&
    transformedData.standard_price !== null
      ? transformedData.standard_price
      : { value: Number(transformedData.standard_price || 0), currency: "USD" };

  const candidatePayload = {
    ...transformedData,
    standard_price: priceObj.value,
    currency: priceObj.currency || "USD",
    bullet_points: Array.isArray(transformedData.bullet_point)
      ? transformedData.bullet_point
      : Array.isArray(transformedData.bullet_points)
      ? transformedData.bullet_points
      : [],
    department_name:
      transformedData.department || transformedData.department_name || "",
  };
  delete candidatePayload.bullet_point;
  return candidatePayload;
}

function buildLocalFlatCandidate(product, aiMapping) {
  const aiListing = aiMapping?.amazonListing || {};
  const attrs = aiListing.attributes || {};
  const cleaned = product.cleanedData || {};
  const original = product.originalData || {};

  const readAttr = (key) => {
    if (Array.isArray(attrs[key]) && attrs[key][0]?.value !== undefined) {
      return attrs[key][0].value;
    }
    if (attrs[key] !== undefined && !Array.isArray(attrs[key])) {
      return attrs[key];
    }
    return undefined;
  };

  const rawPrice =
    readAttr("standard_price") ?? cleaned.price ?? product.price ?? 0;

  return {
    item_name: readAttr("item_name") || cleaned.title || product.title || "",
    brand:
      readAttr("brand") ||
      (cleaned.brand && cleaned.brand !== PLACEHOLDER_BRAND
        ? cleaned.brand
        : "") ||
      "",
    product_description:
      readAttr("product_description") ||
      cleaned.description ||
      original.description ||
      "",
    bullet_point: Array.isArray(attrs.bullet_point)
      ? attrs.bullet_point
          .map((b) => (typeof b === "object" ? b.value : b))
          .filter(Boolean)
      : [],
    standard_price: {
      value: rawPrice,
      currency: attrs.standard_price?.[0]?.currency || "USD",
    },
    quantity: cleaned.inventoryCount ?? product.inventory ?? 0,
    main_image_url: cleaned.imageUrl || product.imageUrl || "",
    condition_type: readAttr("condition_type") || "new_new",
    department: readAttr("department") || readAttr("department_name") || "",
    color: readAttr("color") || "",
    size: readAttr("size") || "",
    material_type: readAttr("material") || readAttr("material_type") || "",
    external_product_id:
      readAttr("externally_assigned_product_identifier") ||
      readAttr("external_product_id") ||
      "",
    country_of_origin: readAttr("country_of_origin") || "",
  };
}

function getWorkspaceProducts(workspaceId) {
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

function getWorkspaceAiMappings(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(AI_MAPPINGS_KEY) || "{}");
    return all[workspaceId] || {};
  } catch {
    return {};
  }
}

export function getSavedRuleTransformState(workspaceId) {
  try {
    const all = JSON.parse(
      localStorage.getItem(RULE_TRANSFORM_STATE_KEY) || "{}"
    );
    return all[workspaceId] || null;
  } catch {
    return null;
  }
}

function saveRuleTransformState(workspaceId, state) {
  try {
    const all = JSON.parse(
      localStorage.getItem(RULE_TRANSFORM_STATE_KEY) || "{}"
    );
    all[workspaceId] = state;
    localStorage.setItem(RULE_TRANSFORM_STATE_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

export function getSavedAmazonListings(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}");
    return all[workspaceId] || [];
  } catch {
    return [];
  }
}

export function saveAmazonListings(workspaceId, listings) {
  try {
    const all = JSON.parse(localStorage.getItem(AMAZON_LISTINGS_KEY) || "{}");
    all[workspaceId] = listings;
    localStorage.setItem(AMAZON_LISTINGS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

// =========================================================================
// 1. GET /api/v1/rule-transform/rulesets
// =========================================================================
export async function getRuleSetsApi(token) {
  if (!USE_MOCK_BACKEND) {
    const response = await fetch(`${API_BASE_URL}/rule-transform/rulesets`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 200));
  return {
    active_version: "1.0.0",
    available_versions: ["1.0.0"],
  };
}

// =========================================================================
// 2. POST /api/v1/rule-transform/transform
// =========================================================================
export async function transformSinglePayloadApi(
  { mapping, ruleSetVersion = null },
  token
) {
  if (!mapping || typeof mapping !== "object") {
    throw new Error("Request body must contain a mapping object.");
  }

  if (!USE_MOCK_BACKEND) {
    const query = ruleSetVersion
      ? `?version=${encodeURIComponent(ruleSetVersion)}`
      : "";
    const response = await fetch(
      `${API_BASE_URL}/rule-transform/transform${query}`,
      {
        method: "POST",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ mapping, rule_set_version: ruleSetVersion }),
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 180));
  return runLocalRuleEngine(mapping, ruleSetVersion || "1.0.0");
}

// =========================================================================
// 3. POST /api/v1/rule-transform/transform/batch
// =========================================================================
export async function transformBatchPayloadsApi(
  { mappings, ruleSetVersion = null },
  token
) {
  if (!Array.isArray(mappings)) {
    throw new Error("Request body must contain 'mappings' as an array.");
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/rule-transform/transform/batch`,
      {
        method: "POST",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({
          mappings,
          rule_set_version: ruleSetVersion,
        }),
      }
    );
    return await handleApiResponse(response);
  }

  const version = ruleSetVersion || "1.0.0";
  const results = mappings.map((m) => runLocalRuleEngine(m, version));
  return {
    results,
    summary: {
      products: results.length,
      changes: results.reduce((n, r) => n + r.changes.length, 0),
      warnings: results.reduce((n, r) => n + r.warnings.length, 0),
      rule_set: { name: "amazon-us-listing-rules", version },
    },
  };
}

// =========================================================================
// 4. POST /api/v1/rule-transform/run-workspace
// =========================================================================
export async function runWorkspaceRuleTransformationApi(
  { workspaceId, productIds, ruleSetVersion = null },
  token
) {
  if (!workspaceId) {
    const err = new Error("Workspace ID is required.");
    err.status = 400;
    err.errorType = "general";
    throw err;
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/rule-transform/run-workspace`,
      {
        method: "POST",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ workspaceId, productIds, ruleSetVersion }),
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 380));
  const products = getWorkspaceProducts(workspaceId);
  if (products.length === 0) {
    const err = new Error("No products found in workspace to transform.");
    err.status = 404;
    err.errorType = "missing_products";
    throw err;
  }

  const aiMap = getWorkspaceAiMappings(workspaceId);
  const existingListings = getSavedAmazonListings(workspaceId);
  const existingMap = new Map(
    existingListings.map((item) => [String(item.productId), item])
  );

  const targetProducts =
    Array.isArray(productIds) && productIds.length > 0
      ? products.filter((p) =>
          productIds.includes(String(p._id || p.shopifyProductId))
        )
      : products;

  const version = ruleSetVersion || "1.0.0";
  const summaries = [];

  for (const product of targetProducts) {
    const pid = String(product._id || product.shopifyProductId);
    const aiEntry = aiMap[pid] || {};
    const prevRecord = existingMap.get(pid);

    // Preserve any attributes the merchant already filled earlier if re-running
    const baseCandidate = buildLocalFlatCandidate(product, aiEntry);
    if (prevRecord?.merchantAnswers) {
      Object.assign(baseCandidate, prevRecord.merchantAnswers);
      if (Array.isArray(prevRecord.merchantAnswers.bullet_points)) {
        baseCandidate.bullet_point = prevRecord.merchantAnswers.bullet_points;
      }
    }

    const ruleResult = runLocalRuleEngine(baseCandidate, version);
    const candidatePayload = normalizeToCandidatePayload(ruleResult.data);
    const missingFields = detectMissingFields(candidatePayload);

    const productType = (
      aiEntry.amazonListing?.productType ||
      product.cleanedData?.category ||
      product.category ||
      "DEFAULT"
    ).toUpperCase();

    const sku =
      product.cleanedData?.sku ||
      product.sku ||
      `SKU-${pid.slice(-6).toUpperCase()}`;

    const listingId =
      prevRecord?.listingId ||
      `lst_${pid.replace(/[^a-zA-Z0-9]/g, "").slice(-10)}`;

    const record = {
      listingId,
      _id: listingId,
      workspaceId,
      productId: pid,
      marketplaceId: "ATVPDKIKX0DER",
      sku,
      productType,
      title: candidatePayload.item_name || product.title,
      imageUrl: candidatePayload.main_image_url || product.imageUrl || "",
      rawCandidate: baseCandidate,
      candidatePayload,
      missingFields,
      merchantAnswers: prevRecord?.merchantAnswers || {},
      status: "TRANSFORMED",
      canApprove: false,
      changesApplied: ruleResult.changes.length,
      changes: ruleResult.changes,
      warnings: ruleResult.warnings,
      updatedAt: new Date().toISOString(),
    };

    existingMap.set(pid, record);
    summaries.push({
      listingId: record.listingId,
      productId: pid,
      sku: record.sku,
      productType: record.productType,
      status: record.status,
      candidatePayload: record.candidatePayload,
      missingFields: record.missingFields,
      changesApplied: record.changesApplied,
      changes: record.changes,
      warnings: record.warnings,
    });
  }

  const allListings = Array.from(existingMap.values());
  saveAmazonListings(workspaceId, allListings);

  const responsePayload = {
    message:
      "Rule-based transformation complete. Review any missing details before validation.",
    ruleSet: { name: "amazon-us-listing-rules", version },
    totalProcessed: summaries.length,
    listings: summaries,
  };

  saveRuleTransformState(workspaceId, {
    ...responsePayload,
    lastRunAt: new Date().toISOString(),
  });

  return responsePayload;
}

// =========================================================================
// 5. PATCH /api/v1/rule-transform/listings/:listingId/complete
//    Merchant fills unresolved fields -> re-runs deterministic rules
// =========================================================================
export async function completeUnresolvedFieldsApi(
  { listingId, workspaceId, answers = {}, ruleSetVersion = null },
  token
) {
  if (!listingId) {
    throw new Error("Listing ID is required.");
  }

  if (!USE_MOCK_BACKEND) {
    const response = await fetch(
      `${API_BASE_URL}/rule-transform/listings/${listingId}/complete`,
      {
        method: "PATCH",
        headers: buildHeaders(token, true),
        credentials: "include",
        body: JSON.stringify({ answers, ruleSetVersion }),
      }
    );
    return await handleApiResponse(response);
  }

  await new Promise((r) => setTimeout(r, 240));
  const listings = getSavedAmazonListings(workspaceId);
  const idx = listings.findIndex(
    (l) => String(l.listingId || l._id) === String(listingId)
  );
  if (idx === -1) {
    throw new Error("Transformed Amazon listing not found.");
  }

  const target = listings[idx];
  const existing = target.candidatePayload || {};
  const version = ruleSetVersion || "1.0.0";

  const mergedRaw = {
    ...existing,
    ...answers,
    standard_price: {
      value: answers.standard_price ?? existing.standard_price ?? 0,
      currency: answers.currency || existing.currency || "USD",
    },
    bullet_point: Array.isArray(answers.bullet_points)
      ? answers.bullet_points.map((b) => String(b).trim()).filter(Boolean)
      : existing.bullet_points || [],
    department:
      answers.department_name ??
      answers.department ??
      existing.department_name ??
      "",
  };

  const ruleResult = runLocalRuleEngine(mergedRaw, version);
  const updatedCandidatePayload = normalizeToCandidatePayload(ruleResult.data);
  const remainingMissing = detectMissingFields(updatedCandidatePayload);

  const updatedRecord = {
    ...target,
    title: updatedCandidatePayload.item_name || target.title,
    candidatePayload: updatedCandidatePayload,
    missingFields: remainingMissing,
    merchantAnswers: {
      ...(target.merchantAnswers || {}),
      ...answers,
    },
    status: "TRANSFORMED",
    canApprove: false,
    changesApplied: ruleResult.changes.length,
    changes: ruleResult.changes,
    warnings: ruleResult.warnings,
    updatedAt: new Date().toISOString(),
  };

  listings[idx] = updatedRecord;
  saveAmazonListings(workspaceId, listings);

  return {
    message: "Your details were saved and formatted using Amazon listing rules.",
    listingId: updatedRecord.listingId,
    sku: updatedRecord.sku,
    status: updatedRecord.status,
    candidatePayload: updatedRecord.candidatePayload,
    missingFields: remainingMissing,
    changesApplied: updatedRecord.changesApplied,
    changes: updatedRecord.changes,
    warnings: updatedRecord.warnings,
  };
}