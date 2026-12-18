import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useAuth } from "./AuthContext.jsx";
import {
    getMyWorkspacesApi,
    createWorkspaceApi,
    inviteMemberApi,
    joinWorkspaceApi,
} from "../api/workspaceService.js";

const WorkspaceContext = createContext(null);

const ACTIVE_WORKSPACE_KEY = "amazonmap_active_workspace";
const INVITE_LINK_KEY = "amazonmap_invite_link";

// Read last-selected workspace ID from localStorage strictly as a UI preference hint
const readSavedActiveWorkspaceId = () => {
    try {
        const raw = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
        if (!raw) return "";
        const parsed = JSON.parse(raw);
        return String(parsed?._id || "");
    } catch {
        localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
        return "";
    }
};

export const WorkspaceProvider = ({ children }) => {
    const { user, accessToken, isAuthenticated } = useAuth();
    const currentUserId = String(user?._id || user?.id || "").trim();

    const [workspaces, setWorkspaces] = useState([]);
    const [activeWorkspace, setActiveWorkspaceState] = useState(null);
    const [inviteLink, setInviteLink] = useState("");
    const [wsLoading, setWsLoading] = useState(false);
    const [wsError, setWsError] = useState("");
    const [loadedForUserId, setLoadedForUserId] = useState("");

    const persistActiveSelection = useCallback((workspace) => {
        if (workspace?._id) {
            const link = workspace.inviteLink || "";
            setActiveWorkspaceState(workspace);
            setInviteLink(link);
            localStorage.setItem(ACTIVE_WORKSPACE_KEY, JSON.stringify(workspace));
            if (link) {
                localStorage.setItem(INVITE_LINK_KEY, link);
            } else {
                localStorage.removeItem(INVITE_LINK_KEY);
            }
        } else {
            setActiveWorkspaceState(null);
            setInviteLink("");
            localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
            localStorage.removeItem(INVITE_LINK_KEY);
        }
    }, []);

    // Fetch all workspaces belonging to the current user from MongoDB
    const refreshWorkspaces = useCallback(async () => {
        if (!isAuthenticated || !accessToken || !currentUserId) {
            setWorkspaces([]);
            persistActiveSelection(null);
            setWsError("");
            setLoadedForUserId("");
            return [];
        }

        setWsLoading(true);
        setWsError("");
        try {
            const response = await getMyWorkspacesApi(accessToken);
            const list = Array.isArray(response?.workspaces) ? response.workspaces : [];
            setWorkspaces(list);

            // Restore previously selected workspace only if it still exists for this user
            const savedId = readSavedActiveWorkspaceId();
            const matched = list.find((ws) => String(ws._id) === savedId);
            persistActiveSelection(matched || list[0] || null);

            return list;
        } catch (err) {
            // Keep saved localStorage preference intact on temporary network/server errors
            setWorkspaces([]);
            setActiveWorkspaceState(null);
            setInviteLink("");
            setWsError(err.message || "Failed to load workspaces.");
            return [];
        } finally {
            setLoadedForUserId(currentUserId);
            setWsLoading(false);
        }
    }, [accessToken, currentUserId, isAuthenticated, persistActiveSelection]);

    // Sync workspace state automatically on login, account switch, refresh, and logout
    useEffect(() => {
        if (!isAuthenticated || !accessToken || !currentUserId) {
            setWorkspaces([]);
            persistActiveSelection(null);
            setWsError("");
            setLoadedForUserId("");
            setWsLoading(false);
            return;
        }

        let cancelled = false;
        setWsLoading(true);
        setWsError("");

        getMyWorkspacesApi(accessToken)
            .then((response) => {
                if (cancelled) return;
                const list = Array.isArray(response?.workspaces) ? response.workspaces : [];
                setWorkspaces(list);

                const savedId = readSavedActiveWorkspaceId();
                const matched = list.find((ws) => String(ws._id) === savedId);
                persistActiveSelection(matched || list[0] || null);
            })
            .catch((err) => {
                if (cancelled) return;
                // Keep saved localStorage preference intact on temporary network/server errors
                setWorkspaces([]);
                setActiveWorkspaceState(null);
                setInviteLink("");
                setWsError(err.message || "Failed to load workspaces.");
            })
            .finally(() => {
                if (cancelled) return;
                setLoadedForUserId(currentUserId);
                setWsLoading(false);
            });

        return () => {
            cancelled = true;
        };
    }, [accessToken, currentUserId, isAuthenticated, persistActiveSelection]);

    const createWorkspace = async ({ name }) => {
        setWsLoading(true);
        setWsError("");
        try {
            const response = await createWorkspaceApi({ name }, accessToken);
            const created = {
                ...response.workspace,
                inviteLink: response.inviteLink || response.workspace?.inviteLink || "",
            };

            setWorkspaces((prev) => [
                created,
                ...prev.filter((ws) => String(ws._id) !== String(created._id)),
            ]);
            persistActiveSelection(created);
            return response;
        } finally {
            setWsLoading(false);
        }
    };

    const inviteMember = async ({ workspaceId, email }) => {
        setWsLoading(true);
        try {
            return await inviteMemberApi(
                { workspaceId: workspaceId || activeWorkspace?._id, email },
                accessToken
            );
        } finally {
            setWsLoading(false);
        }
    };

    const joinWorkspace = async ({ slug, token }) => {
        setWsLoading(true);
        setWsError("");
        try {
            const response = await joinWorkspaceApi({ slug, token }, accessToken);
            const joined = response.workspace;
            setWorkspaces((prev) => {
                const exists = prev.some((ws) => String(ws._id) === String(joined._id));
                return exists
                    ? prev.map((ws) => (String(ws._id) === String(joined._id) ? joined : ws))
                    : [joined, ...prev];
            });
            persistActiveSelection(joined);
            return response;
        } finally {
            setWsLoading(false);
        }
    };

    // Prevent onboarding/dashboard from reading stale state while switching accounts
    const isSyncingUser =
        isAuthenticated && Boolean(currentUserId) && loadedForUserId !== currentUserId;

    return (
        <WorkspaceContext.Provider
            value={{
                workspaces,
                activeWorkspace,
                setActiveWorkspace: persistActiveSelection,
                inviteLink,
                wsLoading: wsLoading || isSyncingUser,
                wsError,
                refreshWorkspaces,
                createWorkspace,
                inviteMember,
                joinWorkspace,
            }}
        >
            {children}
        </WorkspaceContext.Provider>
    );
};

export const useWorkspace = () => {
    const context = useContext(WorkspaceContext);
    if (!context) {
        throw new Error("useWorkspace must be used inside a WorkspaceProvider");
    }
    return context;
};