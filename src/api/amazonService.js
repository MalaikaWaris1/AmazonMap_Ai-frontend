// Resolve /api/v1/amazon cleanly from frontend environment variables
const RAW_API_ROOT = (
    import.meta.env.VITE_AMAZON_API_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5000/api/v1"
)
    .trim()
    .replace(/\/+$/, "");

const API_BASE_URL = /\/amazon$/i.test(RAW_API_ROOT)
    ? RAW_API_ROOT
    : `${RAW_API_ROOT}/amazon`;

// Official Amazon Marketplace IDs matching backend amazon.controller.js
export const AMAZON_MARKETPLACES = [
    {
        id: "ATVPDKIKX0DER",
        label: "North America (US, CA, MX)",
        regionCode: "US",
        currency: "USD",
    },
    {
        id: "A2EUQ1WTGCTBG2",
        label: "Canada (Amazon.ca)",
        regionCode: "CA",
        currency: "CAD",
    },
    {
        id: "A1F83G8C2ARO7P",
        label: "United Kingdom (Amazon.co.uk)",
        regionCode: "UK",
        currency: "GBP",
    },
    {
        id: "A1PA6795UKMFR9",
        label: "Europe — Germany (Amazon.de)",
        regionCode: "DE",
        currency: "EUR",
    },
    {
        id: "A2VIGQ35RCS4UG",
        label: "Middle East — UAE (Amazon.ae)",
        regionCode: "AE",
        currency: "AED",
    },
    {
        id: "A21TJRUUN4KGV",
        label: "India (Amazon.in)",
        regionCode: "IN",
        currency: "INR",
    },
];

const requestAmazonApi = async (
    endpoint,
    options = {},
    accessToken = "",
    fallbackError = "Amazon request failed."
) => {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers["Content-Type"]) {
        headers["Content-Type"] = "application/json";
    }
    if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    }

    let res;
    try {
        res = await fetch(`${API_BASE_URL}${endpoint}`, {
            ...options,
            headers,
            credentials: "include",
        });
    } catch {
        throw new Error(
            "Unable to reach the server. Please make sure the backend is running."
        );
    }

    let data = {};
    try {
        data = await res.json();
    } catch {
        data = {};
    }

    if (!res.ok) {
        const err = new Error(data.error || data.message || fallbackError);
        err.status = res.status;
        throw err;
    }

    return data;
};

// 1. CONNECT AMAZON STORE (POST /connect)
export const connectAmazonSandboxApi = async (
    { workspaceId, marketplaceId, nickname },
    accessToken
) => {
    if (!workspaceId || !marketplaceId) {
        throw new Error("Workspace ID and Marketplace ID are required.");
    }

    const validMarketplace = AMAZON_MARKETPLACES.some((m) => m.id === marketplaceId);
    if (!validMarketplace) {
        throw new Error("Please select a valid Amazon marketplace.");
    }

    const cleanNickname = String(nickname || "").replace(/\s+/g, " ").trim();
    if (cleanNickname.length > 60) {
        throw new Error("Store nickname must be 60 characters or fewer.");
    }

    return requestAmazonApi(
        "/connect",
        {
            method: "POST",
            body: JSON.stringify({
                workspaceId,
                marketplaceId,
                ...(cleanNickname ? { nickname: cleanNickname } : {}),
            }),
        },
        accessToken,
        "Amazon SP-API connection failed."
    );
};

// 2. GET AMAZON CONNECTION STATUS (GET /status?workspaceId=...)
export const getAmazonStatusApi = async ({ workspaceId }, accessToken) => {
    if (!workspaceId) {
        throw new Error("Workspace ID is required.");
    }

    return requestAmazonApi(
        `/status?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "GET" },
        accessToken,
        "Unable to verify Amazon connection status."
    );
};

// 3. DISCONNECT AMAZON STORE (DELETE /disconnect?workspaceId=...) — Ready for Settings page
export const disconnectAmazonStoreApi = async ({ workspaceId }, accessToken) => {
    if (!workspaceId) {
        throw new Error("Workspace ID is required.");
    }

    return requestAmazonApi(
        `/disconnect?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
        accessToken,
        "Failed to disconnect Amazon store."
    );
};