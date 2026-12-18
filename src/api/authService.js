// ==========================================
// AUTHENTICATION API SERVICE (Live Backend)
// ==========================================
// VITE_API_URL is the shared API root; authRouter is mounted at /api/v1/auth.
const API_ROOT = (import.meta.env.VITE_API_URL || "http://localhost:5000/api/v1").replace(
    /\/+$/,
    ""
);
const API_BASE_URL = /\/auth$/i.test(API_ROOT) ? API_ROOT : `${API_ROOT}/auth`;

// Shared JSON request helper with readable network and server error handling
const requestAuthApi = async (endpoint, options = {}, fallbackError = "Request failed") => {
    let res;
    try {
        res = await fetch(`${API_BASE_URL}${endpoint}`, options);
    } catch {
        throw new Error("Unable to reach the server. Please make sure the backend is running.");
    }

    let data = {};
    try {
        data = await res.json();
    } catch {
        data = {};
    }

    if (!res.ok) {
        throw new Error(data.error || data.message || fallbackError);
    }
    return data;
};

// 1. Register user (POST /register)
export const registerUserApi = async ({ fullName, email, password, confirmPassword }) => {
    return requestAuthApi(
        "/register",
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ fullName, email, password, confirmPassword }),
        },
        "Registration failed"
    );
};

// 2. Login user (POST /login)
export const loginUserApi = async ({ email, password }) => {
    return requestAuthApi(
        "/login",
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ email, password }),
        },
        "Login failed"
    );
};

// 3. Continue with Google (POST /google)
export const googleLoginApi = async (googleToken) => {
    if (!googleToken) {
        throw new Error("Google sign-in token is missing. Please configure Google OAuth.");
    }
    return requestAuthApi(
        "/google",
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ token: googleToken }),
        },
        "Google login failed"
    );
};

// 4. Forgot password (POST /forgot-password)
export const forgotPasswordApi = async ({ email }) => {
    return requestAuthApi(
        "/forgot-password",
        {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email }),
        },
        "Could not send reset link"
    );
};

// 5. Reset password (PUT /reset-password/:token)
export const resetPasswordApi = async ({ token, newPassword }) => {
    const cleanToken = String(token || "").trim();
    if (!cleanToken) {
        throw new Error("Reset token is required");
    }
    return requestAuthApi(
        `/reset-password/${encodeURIComponent(cleanToken)}`,
        {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ newPassword }),
        },
        "Password reset failed"
    );
};

// 6. Logout user (POST /logout)
export const logoutUserApi = async (accessToken) => {
    const headers = { "Content-Type": "application/json" };
    if (accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    }

    return requestAuthApi(
        "/logout",
        {
            method: "POST",
            headers,
            credentials: "include",
        },
        "Logout failed"
    );
};