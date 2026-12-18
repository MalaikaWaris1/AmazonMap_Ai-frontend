// Resolve /api/v1/shopify cleanly from frontend environment variables
const RAW_API_ROOT = (
    import.meta.env.VITE_SHOPIFY_API_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5000/api/v1"
)
    .trim()
    .replace(/\/+$/, "");

const API_BASE_URL = /\/shopify$/i.test(RAW_API_ROOT)
    ? RAW_API_ROOT
    : `${RAW_API_ROOT}/shopify`;

const requestShopifyApi = async (
    endpoint,
    options = {},
    accessToken = "",
    fallbackError = "Shopify request failed."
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

export const formatShopDomain = (rawShop = "") => {
    const cleaned = String(rawShop)
        .toLowerCase()
        .trim()
        .replace(/^https?:\/\//, "")
        .replace(/\/.*$/, "");

    if (!cleaned) return "";
    return cleaned.includes(".myshopify.com") ? cleaned : `${cleaned}.myshopify.com`;
};

// 1. REQUEST SIGNED OAUTH URL AND REDIRECT (POST /auth-url)
export const connectShopifyStoreApi = async ({ shop, workspaceId }, accessToken) => {
    if (!workspaceId) {
        throw new Error("Workspace ID is required. Please create a workspace first.");
    }

    const shopDomain = formatShopDomain(shop);
    const slugPart = shopDomain.replace(".myshopify.com", "");

    if (!slugPart || !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slugPart)) {
        throw new Error("Please enter a valid Shopify store domain (e.g. nova-apparel).");
    }

    const data = await requestShopifyApi(
        "/auth-url",
        {
            method: "POST",
            body: JSON.stringify({ shop: shopDomain, workspaceId }),
        },
        accessToken,
        "Unable to initiate Shopify authorization."
    );

    if (!data?.installUrl) {
        throw new Error("Shopify authorization URL could not be generated.");
    }

    window.location.href = data.installUrl;
    return { mode: "redirect", installUrl: data.installUrl };
};

// 2. GET ACTIVE SHOPIFY STORE STATUS FROM MONGODB (GET /status)
export const getShopifyStatusApi = async ({ workspaceId }, accessToken) => {
    if (!workspaceId) {
        throw new Error("Workspace ID is required.");
    }

    return requestShopifyApi(
        `/status?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "GET" },
        accessToken,
        "Unable to verify Shopify connection status."
    );
};

// 3. DISCONNECT SHOPIFY STORE (DELETE /disconnect) — Ready for Settings page
export const disconnectShopifyStoreApi = async ({ workspaceId }, accessToken) => {
    if (!workspaceId) {
        throw new Error("Workspace ID is required.");
    }

    return requestShopifyApi(
        `/disconnect?workspaceId=${encodeURIComponent(workspaceId)}`,
        { method: "DELETE" },
        accessToken,
        "Failed to disconnect Shopify store."
    );
};