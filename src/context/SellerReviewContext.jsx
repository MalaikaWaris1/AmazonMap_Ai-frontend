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
  getListingReviewDetailsApi,
  getPreApprovalSummaryApi,
  getReviewQueueApi,
  saveSellerFieldEditApi,
  submitSellerDecisionApi,
} from "../api/sellerReviewService.js";

const SellerReviewContext = createContext(null);

// SellerReviewProvider component that manages seller review state and provides context to child components
export function SellerReviewProvider({ children }) {
  const auth = useAuth();
  const token = auth?.accessToken || auth?.token || null;

  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [queue, setQueue] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const statusFilterRef = useRef("");

  const [selectedListingId, setSelectedListingId] = useState(null);
  const selectedIdRef = useRef(null);

  const [reviewDetails, setReviewDetails] = useState(null);
  const [approvalSummary, setApprovalSummary] = useState(null);

  const [loadingQueue, setLoadingQueue] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [savingField, setSavingField] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    selectedIdRef.current = selectedListingId;
  }, [selectedListingId]);

  useEffect(() => {
    statusFilterRef.current = statusFilter;
  }, [statusFilter]);

  useEffect(() => {
    setQueue([]);
    setSelectedListingId(null);
    selectedIdRef.current = null;
    setReviewDetails(null);
    setApprovalSummary(null);
    setError(null);
    setActionError(null);
    setFeedback(null);
  }, [workspaceId]);

  // 1. Load Review Queue
  const loadQueue = useCallback(
    async ({ status, silent = false } = {}) => {
      if (!workspaceId) return [];
      const activeStatus =
        status !== undefined ? status : statusFilterRef.current;

      if (!silent) setLoadingQueue(true);
      try {
        const res = await getReviewQueueApi(
          { workspaceId, status: activeStatus },
          token
        );
        const list = res.queue || [];
        setError(null);
        setQueue(list);

        if (list.length > 0) {
          const currentId = selectedIdRef.current;
          const stillExists = list.some(
            (item) => String(item._id) === String(currentId)
          );
          if (!stillExists) {
            const firstReady =
              list.find((item) => item.status === "READY_FOR_REVIEW") ||
              list[0];
            selectedIdRef.current = firstReady._id;
            setSelectedListingId(firstReady._id);
          }
        } else {
          selectedIdRef.current = null;
          setSelectedListingId(null);
          setReviewDetails(null);
        }
        return list;
      } catch (err) {
        setError(err.message || "Failed to load seller review queue.");
        return [];
      } finally {
        setLoadingQueue(false);
      }
    },
    [workspaceId, token]
  );

  // 2. Load Single Listing Review Screen Data
  const loadListingDetails = useCallback(
    async (listingId) => {
      if (!listingId) {
        setReviewDetails(null);
        return null;
      }
      setLoadingDetails(true);
      setActionError(null);
      try {
        const data = await getListingReviewDetailsApi(
          { listingId, workspaceId },
          token
        );
        setReviewDetails(data);
        return data;
      } catch (err) {
        setActionError(
          err.message || "Failed to load listing review details."
        );
        return null;
      } finally {
        setLoadingDetails(false);
      }
    },
    [workspaceId, token]
  );

  useEffect(() => {
    if (selectedListingId) {
      loadListingDetails(selectedListingId);
    }
  }, [selectedListingId, loadListingDetails]);

  // 3. Save Individual Seller Edit & Auto Re-Validate
  const saveFieldEdit = useCallback(
    async ({ listingId, field, newValue, label }) => {
      if (!listingId || !field) return null;
      setSavingField(field);
      setActionError(null);
      setFeedback(null);
      try {
        const res = await saveSellerFieldEditApi(
          { listingId, workspaceId, field, newValue, label },
          token
        );
        if (res.review) {
          setReviewDetails(res.review);
        } else {
          await loadListingDetails(listingId);
        }
        await loadQueue({ status: statusFilterRef.current, silent: true });

        if (res.review?.canApprove) {
          setFeedback(res.message);
        } else {
          setActionError(res.message);
        }
        return res;
      } catch (err) {
        setActionError(err.message || "Could not save your field change.");
        return null;
      } finally {
        setSavingField(null);
      }
    },
    [workspaceId, token, loadListingDetails, loadQueue]
  );

  // 4. Fetch Pre-Approval Final Summary
  const fetchApprovalSummary = useCallback(
    async (listingId) => {
      if (!listingId) return null;
      setLoadingSummary(true);
      setActionError(null);
      try {
        const summary = await getPreApprovalSummaryApi(
          { listingId, workspaceId },
          token
        );
        setApprovalSummary(summary);
        return summary;
      } catch (err) {
        setActionError(err.message || "Failed to load approval summary.");
        return null;
      } finally {
        setLoadingSummary(false);
      }
    },
    [workspaceId, token]
  );

  // 5. Submit Explicit Seller Decision
  const submitDecision = useCallback(
    async ({ listingId, decision, rejectionReason }) => {
      if (!listingId || !decision) return null;
      setSubmittingDecision(true);
      setActionError(null);
      setFeedback(null);
      try {
        const res = await submitSellerDecisionApi(
          { listingId, workspaceId, decision, rejectionReason },
          token
        );
        setApprovalSummary(null);
        await loadListingDetails(listingId);
        await loadQueue({ status: statusFilterRef.current, silent: true });
        setFeedback(
          `${res.message} (Version ${res.reviewAudit?.productVersion})`
        );
        return res;
      } catch (err) {
        setActionError(err.message || "Failed to record seller decision.");
        return null;
      } finally {
        setSubmittingDecision(false);
      }
    },
    [workspaceId, token, loadListingDetails, loadQueue]
  );

  return (
    <SellerReviewContext.Provider
      value={{
        queue,
        statusFilter,
        setStatusFilter,
        selectedListingId,
        setSelectedListingId,
        reviewDetails,
        approvalSummary,
        setApprovalSummary,
        loadingQueue,
        loadingDetails,
        savingField,
        loadingSummary,
        submittingDecision,
        error,
        actionError,
        feedback,
        loadQueue,
        loadListingDetails,
        saveFieldEdit,
        fetchApprovalSummary,
        submitDecision,
      }}
    >
      {children}
    </SellerReviewContext.Provider>
  );
}

export function useSellerReview() {
  const ctx = useContext(SellerReviewContext);
  if (!ctx) {
    throw new Error("useSellerReview must be used inside SellerReviewProvider");
  }
  return ctx;
}