// Resolve /api/v1/workspaces cleanly from frontend environment variables
const RAW_API_ROOT = (
    import.meta.env.VITE_WORKSPACE_API_URL ||
    import.meta.env.VITE_API_URL ||
    "http://localhost:5000/api/v1"
)
    .trim()
    .replace(/\/+$/, "");

const API_BASE_URL = /\/workspaces$/i.test(RAW_API_ROOT)
    ? RAW_API_ROOT
    : `${RAW_API_ROOT}/workspaces`;

// Shared request helper with safe JSON parsing and readable server/network errors
const requestWorkspaceApi = async (
    endpoint,
    options = {},
    accessToken = "",
    fallbackError = "Workspace request failed."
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

// 1. FETCH ALL WORKSPACES FOR LOGGED-IN USER (GET /)
export const getMyWorkspacesApi = async (accessToken) =>
    requestWorkspaceApi(
        "/",
        { method: "GET" },
        accessToken,
        "Failed to load workspaces."
    );

// 2. CREATE WORKSPACE (POST /create — backend auto-generates unique slug)
export const createWorkspaceApi = async ({ name }, accessToken) =>
    requestWorkspaceApi(
        "/create",
        {
            method: "POST",
            body: JSON.stringify({ name }),
        },
        accessToken,
        "Failed to create workspace."
    );

// 3. INVITE MEMBER BY EMAIL (POST /invite)
export const inviteMemberApi = async ({ workspaceId, email }, accessToken) =>
    requestWorkspaceApi(
        "/invite",
        {
            method: "POST",
            body: JSON.stringify({ workspaceId, email }),
        },
        accessToken,
        "Email couldn't be sent. Please try again."
    );

// 4. JOIN WORKSPACE (GET /join/:slug?token=...)
export const joinWorkspaceApi = async ({ slug, token }, accessToken) =>
    requestWorkspaceApi(
        `/join/${encodeURIComponent(slug)}?token=${encodeURIComponent(token)}`,
        { method: "GET" },
        accessToken,
        "Unable to join workspace."
    );