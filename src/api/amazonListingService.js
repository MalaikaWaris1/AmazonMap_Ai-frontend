import { USE_MOCK_BACKEND } from "./shopifyImportService.js";
import { AMAZON_LISTINGS_KEY } from "./ruleTransformService.js";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000/api/v1";

// Match your app.js mount path ("/listings" or "/amazon-listings")
const LISTING_BASE = `${API_BASE_URL}/listings`;
const SUBMISSION_JOBS_KEY = "amazonmap_submission_jobs";
const STATUS_HISTORY_KEY = "amazonmap_listing_status_history";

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

// =========================================================================
// Local Storage Helpers (used only when USE_MOCK_BACKEND === true)
// =========================================================================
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

function readJobs(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(SUBMISSION_JOBS_KEY) || "{}");
    return Array.isArray(all[workspaceId]) ? all[workspaceId] : [];
  } catch {
    return [];
  }
}

function writeJobs(workspaceId, jobs) {
  try {
    const all = JSON.parse(localStorage.getItem(SUBMISSION_JOBS_KEY) || "{}");
    all[workspaceId] = jobs;
    localStorage.setItem(SUBMISSION_JOBS_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

function readHistory(workspaceId) {
  try {
    const all = JSON.parse(localStorage.getItem(STATUS_HISTORY_KEY) || "{}");
    return Array.isArray(all[workspaceId]) ? all[workspaceId] : [];
  } catch {
    return [];
  }
}

function appendHistory(workspaceId, entry) {
  try {
    const all = JSON.parse(localStorage.getItem(STATUS_HISTORY_KEY) || "{}");
    const list = Array.isArray(all[workspaceId]) ? all[workspaceId] : [];
    list.unshift({
      _id: `hist_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      changedAt: new Date().toISOString(),
      changedBy: { fullName: "Current Seller" },
      ...entry,
    });
    all[workspaceId] = list;
    localStorage.setItem(STATUS_HISTORY_KEY, JSON.stringify(all));
  } catch {
    // Ignore
  }
}

function buildMockSpApiPayload({ approvedPayload, productType, marketplaceId }) {
  const languageTag = marketplaceId === "A1F83G8C2ARO7P" ? "en_GB" : "en_US";
  const currency =
    marketplaceId === "A1F83G8C2ARO7P"
      ? "GBP"
      : marketplaceId === "A1PA6795UKMFR9"
      ? "EUR"
      : "USD";

  return {
    productType: String(productType || "").toUpperCase(),
    requirements: "LISTING",
    attributes: {
      item_name: [
        {
          value: approvedPayload.item_name,
          language_tag: languageTag,
          marketplace_id: marketplaceId,
        },
      ],
      brand: [
        {
          value: approvedPayload.brand,
          language_tag: languageTag,
          marketplace_id: marketplaceId,
        },
      ],
      condition_type: [
        {
          value: approvedPayload.condition_type || "new_new",
          marketplace_id: marketplaceId,
        },
      ],
      purchasable_offer: [
        {
          currency: approvedPayload.currency || currency,
          our_price: [
            {
              schedule: [
                { value_with_tax: Number(approvedPayload.standard_price || 0) },
              ],
            },
          ],
          marketplace_id: marketplaceId,
        },
      ],
      fulfillment_availability: [
        {
          fulfillment_channel_code: "DEFAULT",
          quantity: Number(approvedPayload.quantity ?? 0),
          marketplace_id: marketplaceId,
        },
      ],
      main_product_image_locator: [
        {
          media_location: approvedPayload.main_image_url,
          marketplace_id: marketplaceId,
        },
      ],
    },
  };
}

// =========================================================================
// 1. GET /api/v1/listings/overview
// =========================================================================
export async function getWorkspaceListingsOverviewApi(
  { workspaceId, status = "" },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const params = new URLSearchParams({ workspaceId });
    if (status) params.set("status", status);
    const res = await fetch(`${LISTING_BASE}/overview?${params.toString()}`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 150));
  const trackedStatuses = [
    "APPROVED",
    "SUBMITTED",
    "PROCESSING",
    "LISTED",
    "ACTION_REQUIRED",
  ];
  const all = readListings(workspaceId);
  const jobs = readJobs(workspaceId);

  const metrics = {
    readyToSubmit: all.filter((l) => l.status === "APPROVED").length,
    inProgress: all.filter((l) =>
      ["SUBMITTED", "PROCESSING"].includes(l.status)
    ).length,
    listed: all.filter((l) => l.status === "LISTED").length,
    actionRequired: all.filter((l) => l.status === "ACTION_REQUIRED").length,
  };

  const filtered = all
    .filter((l) =>
      status && trackedStatuses.includes(status)
        ? l.status === status
        : trackedStatuses.includes(l.status)
    )
    .map((l) => {
      const id = l._id || l.listingId;
      const latestJob =
        jobs.find((j) => String(j._id) === String(l.latestSubmissionJobId)) ||
        jobs.find((j) => String(j.listingId) === String(id)) ||
        null;
      return {
        ...l,
        _id: id,
        latestSubmissionJobId: latestJob,
      };
    });

  return { metrics, listings: filtered };
}

// =========================================================================
// 2. POST /api/v1/listings/submit/:listingId (FR-LIST-001..004, FR-LIST-006)
// =========================================================================
export async function submitApprovedListingApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${LISTING_BASE}/submit/${listingId}`, {
      method: "POST",
      headers: buildHeaders(token, true),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 250));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) throw new Error("Amazon listing not found.");

  const listing = all[idx];
  if (listing.status !== "APPROVED" || !listing.canApprove) {
    throw new Error(
      "Submission blocked: Listing must pass validation with zero blocking errors and have explicit seller approval."
    );
  }

  const jobs = readJobs(workspaceId);
  const version = listing.productVersion || "v1.0";
  const idempotencyKey = `${listingId}_${version}_${listing.updatedAt || "approved"}`;

  const existingJob = jobs.find((j) => j.idempotencyKey === idempotencyKey);
  if (existingJob) {
    return {
      message:
        "Duplicate submission prevented via idempotency key. Returning existing submission job.",
      idempotentReplay: true,
      job: existingJob,
      listing,
    };
  }

  const prevCount = jobs.filter(
    (j) => String(j.listingId) === String(listingId)
  ).length;
  const attemptNumber = prevCount + 1;
  const spApiSubmissionId = `AMZ-SBX-${Math.random()
    .toString(36)
    .substring(2, 10)
    .toUpperCase()}`;
  const spApiPayload = buildMockSpApiPayload({
    approvedPayload: listing.candidatePayload || {},
    productType: listing.productType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
  });

  const job = {
    _id: `job_${Date.now()}`,
    workspaceId,
    listingId,
    idempotencyKey,
    attemptNumber,
    productVersion: version,
    sku: listing.sku,
    productType: listing.productType,
    marketplaceId: listing.marketplaceId || "ATVPDKIKX0DER",
    spApiSubmissionId,
    jobStatus: "PROCESSING",
    submittedPayload: spApiPayload,
    responseMessage:
      "Accepted by Amazon SP-API Sandbox. Awaiting catalog processing.",
    amazonIssues: [],
    submittedAt: new Date().toISOString(),
  };

  jobs.unshift(job);
  writeJobs(workspaceId, jobs);

  appendHistory(workspaceId, {
    listingId,
    jobId: job._id,
    attemptNumber,
    oldStatus: "APPROVED",
    newStatus: "SUBMITTED",
    issues: [],
    note: `Attempt #${attemptNumber} submitted to Amazon SP-API (ID: ${spApiSubmissionId}).`,
  });

  appendHistory(workspaceId, {
    listingId,
    jobId: job._id,
    attemptNumber,
    oldStatus: "SUBMITTED",
    newStatus: "PROCESSING",
    issues: [],
    note: "Amazon SP-API accepted payload; awaiting catalog processing result.",
  });

  const updatedListing = {
    ...listing,
    status: "PROCESSING",
    latestSubmissionJobId: job,
    amazonIssues: [],
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updatedListing;
  writeListings(workspaceId, all);

  return {
    message: "Listing submitted to Amazon SP-API and is currently PROCESSING.",
    job,
    listing: updatedListing,
  };
}

// =========================================================================
// 3. GET /api/v1/listings/status/:listingId (FR-LIST-004 & FR-LIST-005)
// =========================================================================
export async function pollListingStatusApi({ listingId, workspaceId }, token) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${LISTING_BASE}/status/${listingId}`, {
      method: "GET",
      headers: buildHeaders(token),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 250));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) throw new Error("Amazon listing not found.");

  const listing = all[idx];
  const jobs = readJobs(workspaceId);
  const jobIdx = jobs.findIndex(
    (j) => String(j.listingId) === String(listingId)
  );
  if (jobIdx === -1) {
    throw new Error("No submission job found for this listing.");
  }

  const job = jobs[jobIdx];
  if (["LISTED", "ACTION_REQUIRED"].includes(job.jobStatus)) {
    return {
      message: `Listing status is ${listing.status}.`,
      listing,
      job,
    };
  }

  // Mirror backend deterministic Amazon catalog rules
  const detectedIssues = [];
  if (String(job.sku || "").toUpperCase().startsWith("ERR-")) {
    detectedIssues.push({
      code: "8541",
      attributeName: "sku",
      severity: "ERROR",
      message: `Amazon Catalog Conflict (Error 8541): SKU '${job.sku}' conflicts with an existing ASIN in marketplace ${job.marketplaceId}.`,
      suggestedFix:
        "Update SKU or product identifiers, re-validate, and approve again.",
    });
  }
  const itemName = listing.candidatePayload?.item_name || "";
  if (/replica|counterfeit|fake/i.test(itemName)) {
    detectedIssues.push({
      code: "90202",
      attributeName: "item_name",
      severity: "ERROR",
      message:
        "Amazon Policy Restriction (Error 90202): Product title contains restricted terms not permitted on Amazon.",
      suggestedFix:
        "Remove restricted keywords from Product Title, re-validate, and re-approve.",
    });
  }

  const finalStatus = detectedIssues.length > 0 ? "ACTION_REQUIRED" : "LISTED";
  const responseMessage =
    finalStatus === "LISTED"
      ? "Amazon catalog processing succeeded. Listing is now active (LISTED)."
      : `Amazon processing completed with ${detectedIssues.length} issue(s). Action required.`;

  const updatedJob = {
    ...job,
    jobStatus: finalStatus,
    responseMessage,
    amazonIssues: detectedIssues,
    completedAt: new Date().toISOString(),
  };
  jobs[jobIdx] = updatedJob;
  writeJobs(workspaceId, jobs);

  const updatedListing = {
    ...listing,
    status: finalStatus,
    amazonIssues: detectedIssues,
    canApprove: finalStatus === "ACTION_REQUIRED" ? false : listing.canApprove,
    latestSubmissionJobId: updatedJob,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updatedListing;
  writeListings(workspaceId, all);

  appendHistory(workspaceId, {
    listingId,
    jobId: updatedJob._id,
    attemptNumber: updatedJob.attemptNumber,
    oldStatus: "PROCESSING",
    newStatus: finalStatus,
    issues: detectedIssues,
    note: responseMessage,
  });

  return {
    message:
      finalStatus === "LISTED"
        ? "Success! Amazon confirmed the listing is now LISTED."
        : "Amazon reported issues. Status set to ACTION_REQUIRED.",
    listing: updatedListing,
    job: updatedJob,
  };
}

// =========================================================================
// 4. POST /api/v1/listings/reopen/:listingId (FR-LIST-005)
// =========================================================================
export async function reopenListingForCorrectionApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${LISTING_BASE}/reopen/${listingId}`, {
      method: "POST",
      headers: buildHeaders(token, true),
      credentials: "include",
    });
    return parseJsonResponse(res);
  }

  await new Promise((r) => setTimeout(r, 180));
  const all = readListings(workspaceId);
  const idx = all.findIndex(
    (l) => String(l._id || l.listingId) === String(listingId)
  );
  if (idx === -1) throw new Error("Amazon listing not found.");

  const listing = all[idx];
  if (listing.status !== "ACTION_REQUIRED") {
    throw new Error(
      "Only listings in 'ACTION_REQUIRED' status can be reopened for correction."
    );
  }

  const updatedListing = {
    ...listing,
    status: "VALIDATION_FAILED",
    canApprove: false,
    updatedAt: new Date().toISOString(),
  };
  all[idx] = updatedListing;
  writeListings(workspaceId, all);

  appendHistory(workspaceId, {
    listingId,
    attemptNumber: listing.latestSubmissionJobId?.attemptNumber || 1,
    oldStatus: "ACTION_REQUIRED",
    newStatus: "VALIDATION_FAILED",
    issues: listing.amazonIssues || [],
    note: "Reopened by seller to resolve Amazon issues. Requires re-validation and explicit re-approval before resubmission.",
  });

  return {
    message:
      "Listing reopened for correction. Edit the flagged fields, re-validate, and approve again before resubmitting.",
    listing: updatedListing,
  };
}

// =========================================================================
// 5. GET /api/v1/listings/history/:listingId (FR-LIST-007)
// =========================================================================
export async function getListingSubmissionHistoryApi(
  { listingId, workspaceId },
  token
) {
  if (!USE_MOCK_BACKEND) {
    const res = await fetch(`${LISTING_BASE}/history/${listingId}`, {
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

  const attempts = readJobs(workspaceId).filter(
    (j) => String(j.listingId) === String(listingId)
  );
  const statusHistory = readHistory(workspaceId).filter(
    (h) => String(h.listingId) === String(listingId)
  );

  return {
    listingId,
    sku: listing.sku,
    currentStatus: listing.status,
    totalAttempts: attempts.length,
    attempts,
    statusHistory,
  };
}