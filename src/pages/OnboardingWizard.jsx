import React, { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { useWorkspace } from "../context/WorkspaceContext.jsx";
import {
    connectShopifyStoreApi,
    getShopifyStatusApi,
} from "../api/shopifyService.js";
import {
    AMAZON_MARKETPLACES,
    connectAmazonSandboxApi,
    getAmazonStatusApi,
} from "../api/amazonService.js";
import "./OnboardingWizard.css";

const WIZARD_STEPS = ["Workspace", "Shopify", "Amazon", "Complete"];
const MAX_WORKSPACE_NAME_LENGTH = 60;

const collapseSpaces = (value = "") => String(value).replace(/\s+/g, " ").trim();
const normalizeWorkspaceName = (value = "") => collapseSpaces(value).toLowerCase();

// Keep stem + suffix within the backend's 60-character limit
const formatCandidateName = (stem, suffix) => {
    const allowedLength = Math.max(1, MAX_WORKSPACE_NAME_LENGTH - suffix.length);
    return `${stem.slice(0, allowedLength).trim()}${suffix}`;
};

// Build up to 3 dynamic suggestions unique to this user (zero hardcoded names)
const buildUniqueNameSuggestions = (rawName, existingNamesSet) => {
    const clean = collapseSpaces(rawName);
    if (!clean) return [];

    const trailingNumberMatch = clean.match(/^(.*?)\s+(\d+)$/);
    const stem = trailingNumberMatch?.[1]?.trim() || clean;
    const parsedNum = trailingNumberMatch ? Number(trailingNumberMatch[2]) : NaN;
    const startNumber =
        Number.isSafeInteger(parsedNum) && parsedNum > 0 && parsedNum < 10000
            ? parsedNum + 1
            : 2;

    const now = new Date();
    const currentYear = String(now.getFullYear());
    const currentMonth = new Intl.DateTimeFormat("en-US", { month: "short" }).format(now);

    const candidates = [];
    const seen = new Set([normalizeWorkspaceName(clean)]);

    const pushIfUnique = (candidate) => {
        const normalized = normalizeWorkspaceName(candidate);
        if (!candidate || seen.has(normalized) || existingNamesSet.has(normalized)) return;
        seen.add(normalized);
        candidates.push(candidate);
    };

    for (let num = Math.max(2, startNumber); num < startNumber + 25; num += 1) {
        const candidate = formatCandidateName(stem, ` ${num}`);
        if (!existingNamesSet.has(normalizeWorkspaceName(candidate))) {
            pushIfUnique(candidate);
            break;
        }
    }

    pushIfUnique(formatCandidateName(stem, ` ${currentYear}`));
    pushIfUnique(formatCandidateName(stem, ` ${currentMonth} ${currentYear}`));

    for (
        let num = Math.max(2, startNumber);
        candidates.length < 3 && num < startNumber + 30;
        num += 1
    ) {
        pushIfUnique(formatCandidateName(stem, ` ${num}`));
    }

    return candidates.slice(0, 3);
};

// Verify ownership or membership against the real MongoDB workspace schema
const isWorkspaceOwnedByUser = (workspace, currentUser) => {
    if (!workspace?._id || !currentUser) return false;

    const currentUserId = String(currentUser._id || currentUser.id || "").trim();
    if (!currentUserId) return false;

    const ownerId = String(workspace.owner?._id || workspace.owner || "").trim();
    if (ownerId && ownerId === currentUserId) return true;

    const members = Array.isArray(workspace.members) ? workspace.members : [];
    return members.some((m) => {
        const memberId = String(m?.user?._id || m?.user || "").trim();
        return memberId && memberId === currentUserId;
    });
};

// Shared skeleton canvas used behind every onboarding step
const OnboardingBackdrop = () => (
    <div className="onb-bg-layer" aria-hidden="true">
        <div className="onb-bg-skeleton">
            <div className="skel-col">
                <div className="skel-head"></div>
                <div className="skel-card"></div>
                <div className="skel-card"></div>
            </div>
            <div className="skel-col">
                <div className="skel-head"></div>
                <div className="skel-card"></div>
                <div className="skel-card"></div>
            </div>
            <div className="skel-col">
                <div className="skel-head"></div>
                <div className="skel-card"></div>
            </div>
        </div>
    </div>
);

export default function OnboardingWizard() {
    const navigate = useNavigate();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user, accessToken } = useAuth();
    const { workspaces, activeWorkspace, createWorkspace, wsLoading } = useWorkspace();

    // Onboarding Phases: "workspace" | "shopify" | "amazon" | "complete"
    const [phase, setPhase] = useState("workspace");
    const [checkingSetup, setCheckingSetup] = useState(true);
    const initialCheckDone = useRef(false);
    const pendingShopifyStatusRef = useRef("");
    const pendingNewModeRef = useRef(false);

    // Workspace Form State (single Name field — slug is auto-generated securely on backend)
    const [name, setName] = useState("");
    const [isCreatingNewMode, setIsCreatingNewMode] = useState(false);

    // Shopify Store States
    const [shopInput, setShopInput] = useState("");
    const [shopifyStore, setShopifyStore] = useState(null);
    const [isShopifyConnecting, setIsShopifyConnecting] = useState(false);

    // Amazon Store States (marketplaceId kept in state for backend API requests only)
    const [marketplaceId, setMarketplaceId] = useState("ATVPDKIKX0DER");
    const [nickname, setNickname] = useState("");
    const [amazonStatus, setAmazonStatus] = useState({ connected: false });
    const [isAmazonConnecting, setIsAmazonConnecting] = useState(false);

    // Floating Popup Notification
    const [alertPopup, setAlertPopup] = useState(null);

    const showPopup = (type, title, message) => {
        setAlertPopup({ type, title, message });
    };

    useEffect(() => {
        if (!alertPopup) return;
        const timer = setTimeout(() => setAlertPopup(null), 4500);
        return () => clearTimeout(timer);
    }, [alertPopup]);

    // Track only the logged-in user's own workspace names for private duplicate hints
    const existingNamesSet = useMemo(() => {
        const set = new Set();
        (workspaces || []).forEach((ws) => {
            if (ws?.name) set.add(normalizeWorkspaceName(ws.name));
        });
        return set;
    }, [workspaces]);

    const cleanName = collapseSpaces(name);
    const isNameValid = cleanName.length >= 2 && cleanName.length <= MAX_WORKSPACE_NAME_LENGTH;
    const hasDuplicateName = isNameValid && existingNamesSet.has(normalizeWorkspaceName(cleanName));

    const nameSuggestions = useMemo(
        () => (hasDuplicateName ? buildUniqueNameSuggestions(cleanName, existingNamesSet) : []),
        [hasDuplicateName, cleanName, existingNamesSet]
    );

    // Capture query params first, wait for WorkspaceContext to sync, then load real DB store statuses
    useEffect(() => {
        const shopifyStatus = searchParams.get("shopify_status");
        const isNewParam = searchParams.get("new") === "true";

        if (shopifyStatus && !pendingShopifyStatusRef.current) {
            pendingShopifyStatusRef.current = shopifyStatus;
        }
        if (isNewParam) {
            pendingNewModeRef.current = true;
        }
        if (shopifyStatus || isNewParam) {
            setSearchParams({}, { replace: true });
        }

        if (wsLoading || initialCheckDone.current) return;
        initialCheckDone.current = true;

        const callbackStatus = pendingShopifyStatusRef.current;
        const openNewMode = pendingNewModeRef.current;
        pendingShopifyStatusRef.current = "";
        pendingNewModeRef.current = false;

        const checkExistingProgress = async () => {
            if (openNewMode) {
                setIsCreatingNewMode(true);
                setPhase("workspace");
                setCheckingSetup(false);
                return;
            }

            const belongsToUser = isWorkspaceOwnedByUser(activeWorkspace, user);
            if (!activeWorkspace?._id || !belongsToUser) {
                setPhase("workspace");
                setCheckingSetup(false);
                return;
            }

            const workspaceId = activeWorkspace._id;
            setName(activeWorkspace.name || "");

            // Load real Shopify and Amazon statuses from MongoDB concurrently
            const [shopifyRes, amazonRes] = await Promise.allSettled([
                getShopifyStatusApi({ workspaceId }, accessToken),
                getAmazonStatusApi({ workspaceId }, accessToken),
            ]);

            let hasShopify = false;
            if (shopifyRes.status === "fulfilled" && shopifyRes.value?.connected) {
                const connectedShop = shopifyRes.value.store;
                if (connectedShop?.isActive) {
                    hasShopify = true;
                    setShopifyStore(connectedShop);
                    setShopInput(connectedShop.shopDomain.replace(".myshopify.com", ""));
                }
            }

            let hasAmazon = false;
            if (amazonRes.status === "fulfilled" && amazonRes.value?.connected) {
                hasAmazon = true;
                setAmazonStatus(amazonRes.value);
                if (amazonRes.value.marketplaceId) setMarketplaceId(amazonRes.value.marketplaceId);
                if (amazonRes.value.nickname) setNickname(amazonRes.value.nickname);
            }

            // Handle Shopify OAuth redirect result
            if (callbackStatus === "success") {
                if (hasShopify) {
                    showPopup(
                        "success",
                        "Shopify Authorized",
                        "Your Shopify store is now connected."
                    );
                    setPhase(hasAmazon ? "complete" : "amazon");
                } else {
                    showPopup(
                        "error",
                        "Verification Pending",
                        "Shopify connection could not be confirmed yet. Please try again."
                    );
                    setPhase("shopify");
                }
                setCheckingSetup(false);
                return;
            }

            if (callbackStatus === "failed") {
                showPopup(
                    "error",
                    "Shopify Authorization Failed",
                    "Shopify connection could not be completed. Please try again."
                );
                setPhase("shopify");
                setCheckingSetup(false);
                return;
            }

            // Resume where the user left off, or go straight to Dashboard
            if (hasShopify && hasAmazon) {
                navigate("/dashboard", { replace: true });
                return;
            }
            setPhase(hasShopify ? "amazon" : "shopify");
            setCheckingSetup(false);
        };

        checkExistingProgress();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [wsLoading, searchParams, setSearchParams]);

    const handleNameChange = (e) => {
        setName(e.target.value);
        if (alertPopup) setAlertPopup(null);
    };

    const handleSelectSuggestion = (suggestedName) => {
        setName(suggestedName);
        if (alertPopup) setAlertPopup(null);
    };

    // Create workspace in MongoDB and move straight to Shopify connection
    const handleCreateWorkspaceSubmit = async (e) => {
        e.preventDefault();
        if (!isNameValid) {
            showPopup(
                "error",
                "Invalid Workspace Name",
                `Enter a name between 2 and ${MAX_WORKSPACE_NAME_LENGTH} characters.`
            );
            return;
        }

        try {
            const response = await createWorkspace({ name: cleanName });
            setName(response?.workspace?.name || cleanName);
            setIsCreatingNewMode(false);
            setShopifyStore(null);
            setShopInput("");
            setAmazonStatus({ connected: false });
            setNickname("");
            setPhase("shopify");
        } catch (err) {
            showPopup("error", "Workspace Creation Failed", err.message);
        }
    };

    // Initiate real Shopify OAuth redirect
    const handleConnectShopify = async (e) => {
        e.preventDefault();
        if (!activeWorkspace?._id) {
            showPopup("error", "Workspace Missing", "Please create a workspace first.");
            setPhase("workspace");
            return;
        }
        if (!shopInput.trim()) {
            showPopup("error", "Store Domain Required", "Enter your Shopify store name.");
            return;
        }

        setIsShopifyConnecting(true);
        try {
            await connectShopifyStoreApi(
                { shop: shopInput, workspaceId: activeWorkspace._id },
                accessToken
            );
            // Browser navigates to Shopify OAuth; keep loading state active during redirect
        } catch (err) {
            setIsShopifyConnecting(false);
            showPopup("error", "Shopify Connection Error", err.message);
        }
    };

    // Connect Amazon SP-API (Sandbox / Production via backend env)
    const handleConnectAmazon = async (e) => {
        e.preventDefault();
        if (!activeWorkspace?._id) {
            showPopup("error", "Workspace Missing", "Please create a workspace first.");
            setPhase("workspace");
            return;
        }
        if (!marketplaceId) {
            showPopup("error", "Marketplace Required", "Please select a marketplace region.");
            return;
        }

        setIsAmazonConnecting(true);
        try {
            const response = await connectAmazonSandboxApi(
                { workspaceId: activeWorkspace._id, marketplaceId, nickname },
                accessToken
            );

            setAmazonStatus({
                connected: true,
                marketplaceId: response.store.marketplaceId,
                nickname: response.store.nickname,
                environment: response.store.environment || "sandbox",
            });

            showPopup(
                "success",
                "Amazon SP-API Connected",
                response.message || "Amazon store connected successfully."
            );
            setPhase("complete");
        } catch (err) {
            showPopup("error", "Amazon Connection Failed", err.message);
        } finally {
            setIsAmazonConnecting(false);
        }
    };

    const getSelectedMarketplaceLabel = (mpId) => {
        const found = AMAZON_MARKETPLACES.find((m) => m.id === mpId);
        return found ? found.label : "Amazon Marketplace";
    };

    const getWizardStepNumber = () => {
        if (phase === "shopify") return 2;
        if (phase === "amazon") return 3;
        if (phase === "complete") return 4;
        return 1;
    };

    const showCancelAction = isCreatingNewMode && workspaces.length > 0;

    return (
        <div className="onb-viewport">
            <OnboardingBackdrop />

            {/* Floating Notification Popup */}
            {alertPopup && (
                <div className={`onb-popup onb-popup--${alertPopup.type}`} role="alert">
                    <div className="onb-popup-badge">
                        {alertPopup.type === "error" ? "!" : "✓"}
                    </div>
                    <div className="onb-popup-body">
                        <strong>{alertPopup.title}</strong>
                        <p>{alertPopup.message}</p>
                    </div>
                    <button
                        type="button"
                        className="onb-popup-close"
                        onClick={() => setAlertPopup(null)}
                        aria-label="Close notification"
                    >
                        ×
                    </button>
                </div>
            )}

            <main className="onb-stage-area">
                {/* =========================================================
                    LOADER STATE
                   ========================================================= */}
                {checkingSetup && (
                    <div className="jira-modal jira-modal--loader">
                        <div className="loader-brand-badge">
                            <span>A</span>
                        </div>
                        <h2>Loading workspace...</h2>
                        <div className="jira-progress-track">
                            <div className="jira-progress-fill" style={{ width: "65%" }}></div>
                        </div>
                    </div>
                )}

                {/* =========================================================
                    STEP 1: CREATE WORKSPACE (Single Clean Name Input)
                   ========================================================= */}
                {!checkingSetup && phase === "workspace" && (
                    <div className="jira-modal jira-modal--compact">
                        <div className="jira-spark-title">
                            <h2>Create your workspace</h2>
                            <span className="jira-sparks" aria-hidden="true">
                                <i></i>
                                <i></i>
                                <i></i>
                            </span>
                        </div>
                        <p className="jira-subtitle">
                            Give your store hub a name to organize your catalog and Amazon
                            listings. You can invite teammates and update settings anytime later.
                        </p>

                        <form onSubmit={handleCreateWorkspaceSubmit} className="jira-form">
                            <label className="jira-label" htmlFor="ws-name">
                                Workspace name
                            </label>
                            <input
                                id="ws-name"
                                className={`jira-input ${
                                    hasDuplicateName ? "jira-input--warn" : ""
                                }`}
                                type="text"
                                value={name}
                                onChange={handleNameChange}
                                placeholder="Enter your workspace name"
                                maxLength={MAX_WORKSPACE_NAME_LENGTH}
                                disabled={wsLoading}
                                aria-invalid={name.length > 0 && !isNameValid}
                                aria-describedby="ws-name-helper"
                                autoFocus
                            />

                            {/* Contextual Helper / Soft Duplicate Suggestions */}
                            <div id="ws-name-helper">
                                {name.length > 0 && !isNameValid && (
                                    <p className="jira-hint">
                                        Use 2–{MAX_WORKSPACE_NAME_LENGTH} characters.
                                    </p>
                                )}

                                {hasDuplicateName && (
                                    <div className="onb-dup-hint" role="status" aria-live="polite">
                                        <p className="onb-dup-text">
                                            You already have a workspace with this name. Choose a
                                            suggestion below to keep them easy to tell apart:
                                        </p>
                                        {nameSuggestions.length > 0 && (
                                            <div className="onb-suggest-row">
                                                {nameSuggestions.map((suggestion) => (
                                                    <button
                                                        key={suggestion}
                                                        type="button"
                                                        className="onb-suggest-chip"
                                                        onClick={() =>
                                                            handleSelectSuggestion(suggestion)
                                                        }
                                                        disabled={wsLoading}
                                                    >
                                                        {suggestion}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            <div className="jira-actions-row">
                                {showCancelAction && (
                                    <button
                                        type="button"
                                        className="jira-btn-ghost"
                                        onClick={() => navigate("/dashboard")}
                                        disabled={wsLoading}
                                    >
                                        Cancel
                                    </button>
                                )}
                                <button
                                    type="submit"
                                    className={`jira-btn-primary ${
                                        showCancelAction ? "" : "jira-btn-full"
                                    }`}
                                    disabled={!isNameValid || wsLoading}
                                >
                                    {wsLoading ? "Creating workspace..." : "Continue"}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* =========================================================
                    STEP 2+: UNIFIED WIZARD MODAL (Shopify -> Amazon -> Complete)
                   ========================================================= */}
                {!checkingSetup && phase !== "workspace" && (
                    <div className="jira-modal wizard-card">
                        <div className="wizard-stepper">
                            {WIZARD_STEPS.map((label, idx) => {
                                const stepNum = idx + 1;
                                const activeNum = getWizardStepNumber();
                                const isDone = stepNum < activeNum;
                                const isCurrent = stepNum === activeNum;
                                const isAmazonCurrent = stepNum === 3 && isCurrent;

                                return (
                                    <React.Fragment key={label}>
                                        <div className="w-step-node">
                                            <div
                                                className={`w-step-circle ${
                                                    isDone
                                                        ? "is-done"
                                                        : isAmazonCurrent
                                                        ? "is-current-amazon"
                                                        : isCurrent
                                                        ? "is-current"
                                                        : ""
                                                }`}
                                            >
                                                {isDone ? "✓" : stepNum}
                                            </div>
                                            <span
                                                className={`w-step-label ${
                                                    isCurrent
                                                        ? "is-current-text"
                                                        : isDone
                                                        ? "is-done-text"
                                                        : ""
                                                }`}
                                            >
                                                {label}
                                            </span>
                                        </div>
                                        {stepNum < WIZARD_STEPS.length && (
                                            <div
                                                className={`w-step-connector ${
                                                    isDone ? "is-done" : ""
                                                }`}
                                            />
                                        )}
                                    </React.Fragment>
                                );
                            })}
                        </div>

                        {/* STEP 2: SHOPIFY STORE CONNECTION */}
                        {phase === "shopify" && (
                            <>
                                <h2 className="wizard-card-title">Connect your Shopify Store</h2>
                                <p className="wizard-card-sub">
                                    Authorize access to your Shopify catalog via Admin GraphQL API.
                                </p>

                                <div className="wizard-inner-box">
                                    {!shopifyStore?.isActive ? (
                                        <form
                                            onSubmit={handleConnectShopify}
                                            className="wizard-inner-form"
                                        >
                                            <div className="wizard-field">
                                                <label htmlFor="shopDomain">
                                                    Shopify Store Domain
                                                </label>
                                                <div className="shopify-domain-input">
                                                    <input
                                                        id="shopDomain"
                                                        type="text"
                                                        placeholder="your-store-name"
                                                        value={shopInput}
                                                        onChange={(e) =>
                                                            setShopInput(
                                                                e.target.value
                                                                    .toLowerCase()
                                                                    .replace(/\s+/g, "-")
                                                            )
                                                        }
                                                        disabled={isShopifyConnecting}
                                                        autoFocus
                                                    />
                                                    <span className="shopify-domain-suffix">
                                                        .myshopify.com
                                                    </span>
                                                </div>
                                            </div>

                                            <div className="wizard-field">
                                                <label>Target Workspace</label>
                                                <input
                                                    type="text"
                                                    className="wizard-readonly-input"
                                                    readOnly
                                                    value={activeWorkspace?.name || cleanName}
                                                />
                                            </div>

                                            <button
                                                type="submit"
                                                className="btn-shopify-connect"
                                                disabled={!shopInput.trim() || isShopifyConnecting}
                                            >
                                                <svg
                                                    width="19"
                                                    height="19"
                                                    viewBox="0 0 24 24"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="2.2"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                >
                                                    <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                                                    <line x1="3" y1="6" x2="21" y2="6" />
                                                    <path d="M16 10a4 4 0 0 1-8 0" />
                                                </svg>
                                                <span>
                                                    {isShopifyConnecting
                                                        ? "Redirecting to Shopify..."
                                                        : "Connect Shopify Store"}
                                                </span>
                                            </button>
                                        </form>
                                    ) : (
                                        <>
                                            <div className="store-connected-panel">
                                                <div className="store-connected-left">
                                                    <div className="store-connected-icon">
                                                        <svg
                                                            width="22"
                                                            height="22"
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="2.2"
                                                        >
                                                            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                                                            <line x1="3" y1="6" x2="21" y2="6" />
                                                            <path d="M16 10a4 4 0 0 1-8 0" />
                                                        </svg>
                                                    </div>
                                                    <div>
                                                        <h4>{shopifyStore.shopDomain}</h4>
                                                        <span className="store-connected-meta">
                                                            ● Connected via Admin OAuth · Active
                                                        </span>
                                                    </div>
                                                </div>
                                                <span className="store-status-pill">Connected</span>
                                            </div>
                                            <p className="wizard-manage-note">
                                                You can manage or switch this store anytime in
                                                Settings.
                                            </p>
                                        </>
                                    )}
                                </div>
                            </>
                        )}

                        {/* STEP 3: AMAZON SELLER CENTRAL */}
                        {phase === "amazon" && (
                            <>
                                <h2 className="wizard-card-title">
                                    Connect Amazon Seller Central
                                </h2>
                                <p className="wizard-card-sub">
                                    Link your Amazon SP-API to allow automated publishing.
                                </p>

                                <div className="wizard-inner-box">
                                    {!amazonStatus.connected ? (
                                        <form
                                            onSubmit={handleConnectAmazon}
                                            className="wizard-inner-form"
                                        >
                                            <div className="wizard-field">
                                                <label htmlFor="marketplaceId">
                                                    Select Region / Marketplace
                                                </label>
                                                <div className="wizard-select-wrap">
                                                    <select
                                                        id="marketplaceId"
                                                        className="wizard-select"
                                                        value={marketplaceId}
                                                        onChange={(e) =>
                                                            setMarketplaceId(e.target.value)
                                                        }
                                                        disabled={isAmazonConnecting}
                                                    >
                                                        {AMAZON_MARKETPLACES.map((mp) => (
                                                            <option key={mp.id} value={mp.id}>
                                                                {mp.label}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                            </div>

                                            <div className="wizard-field">
                                                <label htmlFor="nickname">
                                                    Store Connection Nickname (Optional)
                                                </label>
                                                <input
                                                    id="nickname"
                                                    type="text"
                                                    className="wizard-std-input"
                                                    placeholder="e.g., My US Store"
                                                    maxLength={60}
                                                    value={nickname}
                                                    onChange={(e) => setNickname(e.target.value)}
                                                    disabled={isAmazonConnecting}
                                                />
                                            </div>

                                            <button
                                                type="submit"
                                                className="btn-amazon-connect"
                                                disabled={!marketplaceId || isAmazonConnecting}
                                            >
                                                <svg
                                                    width="19"
                                                    height="19"
                                                    viewBox="0 0 24 24"
                                                    fill="none"
                                                    stroke="currentColor"
                                                    strokeWidth="2.2"
                                                    strokeLinecap="round"
                                                    strokeLinejoin="round"
                                                >
                                                    <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                                    <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                                    <line x1="12" y1="22.08" x2="12" y2="12" />
                                                </svg>
                                                <span>
                                                    {isAmazonConnecting
                                                        ? "Connecting Amazon SP-API..."
                                                        : "Connect Amazon SP-API"}
                                                </span>
                                            </button>
                                        </form>
                                    ) : (
                                        <>
                                            <div className="store-connected-panel">
                                                <div className="store-connected-left">
                                                    <div className="store-connected-icon store-connected-icon--amazon">
                                                        <svg
                                                            width="22"
                                                            height="22"
                                                            viewBox="0 0 24 24"
                                                            fill="none"
                                                            stroke="currentColor"
                                                            strokeWidth="2.2"
                                                            strokeLinecap="round"
                                                            strokeLinejoin="round"
                                                        >
                                                            <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                                                            <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                                                            <line x1="12" y1="22.08" x2="12" y2="12" />
                                                        </svg>
                                                    </div>
                                                    <div>
                                                        <h4>
                                                            {amazonStatus.nickname ||
                                                                "Sandbox Store"}
                                                        </h4>
                                                        <span className="store-connected-meta store-connected-meta--amazon">
                                                            ●{" "}
                                                            {getSelectedMarketplaceLabel(
                                                                amazonStatus.marketplaceId
                                                            )}
                                                        </span>
                                                    </div>
                                                </div>
                                                <span className="store-status-pill store-status-pill--amazon">
                                                    {amazonStatus.environment === "production"
                                                        ? "Live"
                                                        : "Sandbox"}
                                                </span>
                                            </div>
                                            <p className="wizard-manage-note">
                                                You can manage or switch this marketplace anytime in
                                                Settings.
                                            </p>
                                        </>
                                    )}
                                </div>
                            </>
                        )}

                        {/* STEP 4: COMPLETE */}
                        {phase === "complete" && (
                            <>
                                <div className="complete-check-circle">✓</div>
                                <h2 className="wizard-card-title">Workspace Ready!</h2>
                                <p className="wizard-card-sub">
                                    <strong>{activeWorkspace?.name || cleanName}</strong> is linked
                                    with{" "}
                                    <strong>
                                        {shopifyStore?.shopDomain || "your Shopify store"}
                                    </strong>{" "}
                                    and{" "}
                                    <strong>{amazonStatus.nickname || "Sandbox Store"}</strong>.
                                </p>
                            </>
                        )}

                        {/* Bottom Navigation Inside Card */}
                        <div className="wizard-bottom-bar">
                            {phase === "shopify" && (
                                <>
                                    <button
                                        type="button"
                                        className="w-nav-btn w-nav-btn--back"
                                        onClick={() => navigate("/dashboard")}
                                    >
                                        Skip for now
                                    </button>
                                    <button
                                        type="button"
                                        className="w-nav-btn w-nav-btn--shopify"
                                        disabled={!shopifyStore?.isActive}
                                        onClick={() => setPhase("amazon")}
                                    >
                                        Continue
                                    </button>
                                </>
                            )}

                            {phase === "amazon" && (
                                <>
                                    <button
                                        type="button"
                                        className="w-nav-btn w-nav-btn--back"
                                        onClick={() => setPhase("shopify")}
                                    >
                                        Back
                                    </button>
                                    <button
                                        type="button"
                                        className="w-nav-btn w-nav-btn--amazon"
                                        disabled={!amazonStatus.connected}
                                        onClick={() => setPhase("complete")}
                                    >
                                        Continue
                                    </button>
                                </>
                            )}

                            {phase === "complete" && (
                                <button
                                    type="button"
                                    className="w-nav-btn w-nav-btn--shopify w-nav-btn--full-center"
                                    onClick={() => navigate("/dashboard")}
                                >
                                    Go to Dashboard →
                                </button>
                            )}
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
}