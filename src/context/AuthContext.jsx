import { createContext, useContext, useState } from "react";
import {
    registerUserApi,
    loginUserApi,
    googleLoginApi,
    forgotPasswordApi,
    resetPasswordApi,
    logoutUserApi,
} from "../api/authService";

const AuthContext = createContext(null);

const WORKSPACE_STORAGE_KEYS = [
    "amazonmap_active_workspace",
    "amazonmap_invite_link",
    "amazonmap_shopify_store",
    "amazonmap_amazon_store",
];

// Clear cached workspace and store connections so a new account never inherits stale data
const clearWorkspaceCache = () => {
    WORKSPACE_STORAGE_KEYS.forEach((key) => localStorage.removeItem(key));
};

// Safely parse saved user JSON from localStorage
const readStoredUser = () => {
    try {
        const savedUser = localStorage.getItem("amazonmap_user");
        return savedUser ? JSON.parse(savedUser) : null;
    } catch {
        localStorage.removeItem("amazonmap_user");
        return null;
    }
};

// AuthProvider manages authentication state and API actions across the seller app
export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(readStoredUser);
    const [accessToken, setAccessToken] = useState(
        () => localStorage.getItem("amazonmap_accessToken") || null
    );
    const [loading, setLoading] = useState(false);
    const [statusBanner, setStatusBanner] = useState(null); // { type: "success" | "error", text: string }

    const saveSession = (userData, token) => {
        const previousUserId = String(user?._id || user?.id || "").trim();
        const nextUserId = String(userData?._id || userData?.id || "").trim();

        // Reset cached workspace/store data when logging in fresh or switching accounts
        if (!previousUserId || !nextUserId || previousUserId !== nextUserId) {
            clearWorkspaceCache();
        }

        setUser(userData);
        setAccessToken(token);
        localStorage.setItem("amazonmap_user", JSON.stringify(userData));
        localStorage.setItem("amazonmap_accessToken", token);
    };

    const register = async ({ fullName, email, password, confirmPassword }) => {
        setLoading(true);
        setStatusBanner(null);
        try {
            const response = await registerUserApi({
                fullName,
                email,
                password,
                confirmPassword,
            });
            setStatusBanner({
                type: "success",
                text: response.message || "Account created successfully! Please log in.",
            });
            return response;
        } finally {
            setLoading(false);
        }
    };

    const login = async ({ email, password }) => {
        setLoading(true);
        setStatusBanner(null);
        try {
            const response = await loginUserApi({ email, password });
            if (!response?.user || !response?.accessToken) {
                throw new Error("Invalid server response during login.");
            }
            saveSession(response.user, response.accessToken);
            return response;
        } finally {
            setLoading(false);
        }
    };

    const loginWithGoogle = async (googleToken) => {
        setLoading(true);
        setStatusBanner(null);
        try {
            const response = await googleLoginApi(googleToken);
            if (!response?.user || !response?.accessToken) {
                throw new Error("Invalid server response during Google login.");
            }
            saveSession(response.user, response.accessToken);
            return response;
        } finally {
            setLoading(false);
        }
    };

    const forgotPassword = async ({ email }) => {
        setLoading(true);
        setStatusBanner(null);
        try {
            const response = await forgotPasswordApi({ email });
            setStatusBanner({
                type: "success",
                text: response.message || "Password reset link sent to your email.",
            });
            return response;
        } finally {
            setLoading(false);
        }
    };

    const resetPassword = async ({ token, newPassword }) => {
        setLoading(true);
        setStatusBanner(null);
        try {
            const response = await resetPasswordApi({ token, newPassword });
            setStatusBanner({
                type: "success",
                text: response.message || "Password reset successfully. You can now log in.",
            });
            return response;
        } finally {
            setLoading(false);
        }
    };

    const logout = async () => {
        setLoading(true);
        try {
            await logoutUserApi(accessToken);
        } catch {
            // Clear local session even if the server request fails
        } finally {
            setUser(null);
            setAccessToken(null);
            localStorage.removeItem("amazonmap_user");
            localStorage.removeItem("amazonmap_accessToken");
            clearWorkspaceCache();
            setStatusBanner({
                type: "success",
                text: "You have successfully logged out.",
            });
            setLoading(false);
        }
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                accessToken,
                isAuthenticated: Boolean(user && accessToken),
                loading,
                statusBanner,
                setStatusBanner,
                register,
                login,
                loginWithGoogle,
                forgotPassword,
                resetPassword,
                logout,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error("useAuth must be used inside an AuthProvider");
    }
    return context;
};