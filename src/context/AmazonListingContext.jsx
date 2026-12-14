import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAuth } from "./AuthContext.jsx";
import { useWorkspace } from "./WorkspaceContext.jsx";
import {
  getListingSubmissionHistoryApi,
  getWorkspaceListingsOverviewApi,
  pollListingStatusApi,
  reopenListingForCorrectionApi,
  submitApprovedListingApi,
} from "../api/amazonListingService.js";

const AmazonListingContext = createContext(null);

// Constants for empty status counts and initial state
export function AmazonListingProvider({ children }) {
  const auth = useAuth();
  const token = auth?.accessToken || auth?.token || null;

  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [metrics, setMetrics] = useState({
    readyToSubmit: 0,
    inProgress: 0,
    listed: 0,
    actionRequired: 0,
  });
  const [listings, setListings] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [selectedListingId, setSelectedListingId] = useState(null);
  const selectedIdRef = useRef(null);

  const [historyData, setHistoryData] = useState(null);

  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submittingId, setSubmittingId] = useState(null);
  const [pollingId, setPollingId] = useState(null);
  const [reopeningId, setReopeningId] = useState(null);
  const [batchSubmitting, setBatchSubmitting] = useState(false);

  // Floating Popup Toasts Queue
  const [popups, setPopups] = useState([]);

  const dismissPopup = useCallback((id) => {
    setPopups((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const pushPopup = useCallback(
    ({ type = "info", title, message, details = null, duration = 6000 }) => {
      const id = `pop_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setPopups((prev) => [
        { id, type, title, message, details, createdAt: Date.now() },
        ...prev.slice(0, 3), // Keep max 4 visible popups
      ]);
      if (duration > 0) {
        setTimeout(() => {
          dismissPopup(id);
        }, duration);
      }
      return id;
    },
    [dismissPopup]
  );

  useEffect(() => {
    selectedIdRef.current = selectedListingId;
  }, [selectedListingId]);

  useEffect(() => {
    setListings([]);
    setSelectedListingId(null);
    selectedIdRef.current = null;
    setHistoryData(null);
    setPopups([]);
  }, [workspaceId]);

  // 1. Load Workspace Overview & Metrics
  const loadOverview = useCallback(
    async ({ status = statusFilter, silent = false } = {}) => {
      if (!workspaceId) return [];
      if (!silent) setLoadingOverview(true);
      try {
        const res = await getWorkspaceListingsOverviewApi(
          { workspaceId, status },
          token
        );
        const list = res.listings || [];
        setMetrics(
          res.metrics || {
            readyToSubmit: 0,
            inProgress: 0,
            listed: 0,
            actionRequired: 0,
          }
        );
        setListings(list);

        if (list.length > 0) {
          const currentId = selectedIdRef.current;
          const exists = list.some(
            (item) => String(item._id) === String(currentId)
          );
          if (!exists) {
            selectedIdRef.current = list[0]._id;
            setSelectedListingId(list[0]._id);
          }
        } else {
          selectedIdRef.current = null;
          setSelectedListingId(null);
          setHistoryData(null);
        }
        return list;
      } catch (err) {
        pushPopup({
          type: "error",
          title: "Publishing Queue Load Failed",
          message: err.message || "Unable to fetch Amazon listing queue.",
          details: err.status ? `HTTP ${err.status}` : null,
        });
        return [];
      } finally {
        setLoadingOverview(false);
      }
    },
    [workspaceId, token, statusFilter, pushPopup]
  );

  // 2. Load Submission & Status History (FR-LIST-007)
  const loadHistory = useCallback(
    async (listingId) => {
      if (!listingId) {
        setHistoryData(null);
        return null;
      }
      setLoadingHistory(true);
      try {
        const res = await getListingSubmissionHistoryApi(
          { listingId, workspaceId },
          token
        );
        setHistoryData(res);
        return res;
      } catch (err) {
        pushPopup({
          type: "error",
          title: "History Unavailable",
          message: err.message || "Could not load submission audit history.",
        });
        return null;
      } finally {
        setLoadingHistory(false);
      }
    },
    [workspaceId, token, pushPopup]
  );

  useEffect(() => {
    if (selectedListingId) {
      loadHistory(selectedListingId);
    }
  }, [selectedListingId, loadHistory]);

  // 3. Submit Approved Listing to SP-API (FR-LIST-001..004, FR-LIST-006)
  const submitListing = useCallback(
    async (listingId) => {
      if (!listingId) return null;
      setSubmittingId(listingId);
      try {
        const res = await submitApprovedListingApi(
          { listingId, workspaceId },
          token
        );
        await loadOverview({ status: statusFilter, silent: true });
        await loadHistory(listingId);

        if (res.idempotentReplay) {
          pushPopup({
            type: "warning",
            title: "Duplicate Submission Blocked",
            message: res.message,
            details: `Idempotency Key: ${res.job?.idempotencyKey || "Active"}`,
          });
        } else {
          pushPopup({
            type: "info",
            title: "Submitted to Amazon SP-API",
            message: res.message,
            details: `Submission ID: ${res.job?.spApiSubmissionId}`,
          });
        }
        return res;
      } catch (err) {
        pushPopup({
          type: "error",
          title: "Amazon Submission Rejected",
          message:
            err.message ||
            "Listing could not be submitted to Amazon SP-API.",
          details: err.data?.currentStatus
            ? `Current Status: ${err.data.currentStatus}`
            : null,
          duration: 8000,
        });
        return null;
      } finally {
        setSubmittingId(null);
      }
    },
    [workspaceId, token, loadOverview, loadHistory, statusFilter, pushPopup]
  );

  // 4. Poll Amazon Processing Status (SUBMITTED -> PROCESSING -> LISTED / ACTION_REQUIRED)
  const pollStatus = useCallback(
    async (listingId) => {
      if (!listingId) return null;
      setPollingId(listingId);
      try {
        const res = await pollListingStatusApi(
          { listingId, workspaceId },
          token
        );
        await loadOverview({ status: statusFilter, silent: true });
        await loadHistory(listingId);

        const finalStatus = res.listing?.status;
        if (finalStatus === "LISTED") {
          pushPopup({
            type: "success",
            title: "Listing Live on Amazon (LISTED)",
            message: res.message,
            details: `SKU: ${res.listing?.sku}`,
          });
        } else if (finalStatus === "ACTION_REQUIRED") {
          const firstIssue = res.job?.amazonIssues?.[0];
          pushPopup({
            type: "error",
            title: "Amazon Action Required",
            message: res.message,
            details: firstIssue
              ? `[Code ${firstIssue.code}] ${firstIssue.message}`
              : null,
            duration: 9000,
          });
        } else {
          pushPopup({
            type: "info",
            title: "Status Checked",
            message: res.message,
          });
        }
        return res;
      } catch (err) {
        pushPopup({
          type: "error",
          title: "Status Polling Exception",
          message:
            err.message || "Failed to fetch processing status from Amazon.",
          duration: 8000,
        });
        return null;
      } finally {
        setPollingId(null);
      }
    },
    [workspaceId, token, loadOverview, loadHistory, statusFilter, pushPopup]
  );

  // 5. Submit & Poll All Approved Listings in Queue
  const submitAllApproved = useCallback(async () => {
    const approvedItems = listings.filter((l) => l.status === "APPROVED");
    if (approvedItems.length === 0) {
      pushPopup({
        type: "warning",
        title: "No Approved Listings",
        message:
          "Approve at least one validated listing in Step 9 before submitting.",
      });
      return;
    }

    setBatchSubmitting(true);
    let submittedCount = 0;
    let failedCount = 0;

    for (const item of approvedItems) {
      try {
        await submitApprovedListingApi(
          { listingId: item._id, workspaceId },
          token
        );
        submittedCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    await loadOverview({ status: statusFilter, silent: true });
    if (selectedIdRef.current) {
      await loadHistory(selectedIdRef.current);
    }
    setBatchSubmitting(false);

    if (failedCount > 0) {
      pushPopup({
        type: "warning",
        title: "Batch Submission Completed with Exceptions",
        message: `${submittedCount} submitted to SP-API, ${failedCount} blocked due to gate rules.`,
        duration: 8000,
      });
    } else {
      pushPopup({
        type: "success",
        title: "All Approved Listings Submitted",
        message: `${submittedCount} listing(s) sent to Amazon SP-API and now PROCESSING.`,
      });
    }
  }, [
    listings,
    workspaceId,
    token,
    loadOverview,
    loadHistory,
    statusFilter,
    pushPopup,
  ]);

  // 6. Reopen ACTION_REQUIRED Listing for Controlled Correction (FR-LIST-005)
  const reopenForCorrection = useCallback(
    async (listingId) => {
      if (!listingId) return null;
      setReopeningId(listingId);
      try {
        const res = await reopenListingForCorrectionApi(
          { listingId, workspaceId },
          token
        );
        await loadOverview({ status: statusFilter, silent: true });
        await loadHistory(listingId);

        pushPopup({
          type: "warning",
          title: "Listing Reopened for Correction",
          message: res.message,
          details: "Redirecting or open Step 8/9 to fix & re-approve.",
          duration: 8000,
        });
        return res;
      } catch (err) {
        pushPopup({
          type: "error",
          title: "Reopen Failed",
          message: err.message || "Could not reopen listing for correction.",
        });
        return null;
      } finally {
        setReopeningId(null);
      }
    },
    [workspaceId, token, loadOverview, loadHistory, statusFilter, pushPopup]
  );

  return (
    <AmazonListingContext.Provider
      value={{
        metrics,
        listings,
        statusFilter,
        setStatusFilter,
        selectedListingId,
        setSelectedListingId,
        historyData,
        loadingOverview,
        loadingHistory,
        submittingId,
        pollingId,
        reopeningId,
        batchSubmitting,
        popups,
        pushPopup,
        dismissPopup,
        loadOverview,
        loadHistory,
        submitListing,
        pollStatus,
        submitAllApproved,
        reopenForCorrection,
      }}
    >
      {children}
    </AmazonListingContext.Provider>
  );
}

export function useAmazonListing() {
  const ctx = useContext(AmazonListingContext);
  if (!ctx) {
    throw new Error(
      "useAmazonListing must be used inside AmazonListingProvider"
    );
  }
  return ctx;
}