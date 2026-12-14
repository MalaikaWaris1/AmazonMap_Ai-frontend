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
  getListingValidationReportApi,
  getWorkspaceValidationOverviewApi,
  runWorkspaceValidationApi,
  updateFieldAndRevalidateApi,
  validateSingleListingApi,
} from "../api/validationService.js";

const ValidationContext = createContext(null);

const EMPTY_METRICS = {
  pendingValidation: 0,
  validationFailed: 0,
  readyForReview: 0,
};

export function ValidationProvider({ children }) {
  const auth = useAuth();
  const token = auth?.accessToken || auth?.token || null;

  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [metrics, setMetrics] = useState(EMPTY_METRICS);
  const [listings, setListings] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [checkAmazonApi, setCheckAmazonApi] = useState(false);

  const [selectedListingId, setSelectedListingId] = useState(null);
  const selectedIdRef = useRef(null);

  const [reportHistory, setReportHistory] = useState([]);
  const [loadingReport, setLoadingReport] = useState(false);

  const [loadingOverview, setLoadingOverview] = useState(false);
  const [runningBatch, setRunningBatch] = useState(false);
  const [revalidatingSingle, setRevalidatingSingle] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const [error, setError] = useState(null);
  const [errorType, setErrorType] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [feedback, setFeedback] = useState(null);
// Sync selected listing ID with ref for consistent access in callbacks
  useEffect(() => {
    selectedIdRef.current = selectedListingId;
  }, [selectedListingId]);

  useEffect(() => {
    setMetrics(EMPTY_METRICS);
    setListings([]);
    setSelectedListingId(null);
    selectedIdRef.current = null;
    setReportHistory([]);
    setError(null);
    setErrorType(null);
    setActionError(null);
    setFeedback(null);
  }, [workspaceId]);

  // 1. GET /api/v1/validation/overview
  const loadOverview = useCallback(
    async ({ status = statusFilter } = {}) => {
      if (!workspaceId) return { metrics: EMPTY_METRICS, listings: [] };
      setLoadingOverview(true);
      setError(null);
      setErrorType(null);
      try {
        const res = await getWorkspaceValidationOverviewApi(
          { workspaceId, status },
          token
        );
        const list = res.listings || [];
        setMetrics(res.metrics || EMPTY_METRICS);
        setListings(list);

        if (list.length > 0) {
          const currentId = selectedIdRef.current;
          const stillPresent = list.some(
            (l) => String(l._id || l.listingId) === String(currentId)
          );
          if (!stillPresent) {
            const firstFailed =
              list.find((l) => l.status === "VALIDATION_FAILED") || list[0];
            const nextId = firstFailed._id || firstFailed.listingId;
            selectedIdRef.current = nextId;
            setSelectedListingId(nextId);
          }
        } else {
          selectedIdRef.current = null;
          setSelectedListingId(null);
          setReportHistory([]);
        }
        return res;
      } catch (err) {
        setError(err.message || "Failed to load validation overview.");
        setErrorType(err.errorType || "server_error");
        return { metrics: EMPTY_METRICS, listings: [] };
      } finally {
        setLoadingOverview(false);
      }
    },
    [workspaceId, token, statusFilter]
  );

  // 2. GET /api/v1/validation/listings/:listingId/report
  const loadListingReport = useCallback(
    async (listingId) => {
      if (!listingId) {
        setReportHistory([]);
        return null;
      }
      setLoadingReport(true);
      setActionError(null);
      try {
        const res = await getListingValidationReportApi(
          { listingId, workspaceId },
          token
        );
        setReportHistory(res.validationHistory || []);
        return res;
      } catch (err) {
        setActionError(err.message || "Failed to load validation audit history.");
        setReportHistory([]);
        return null;
      } finally {
        setLoadingReport(false);
      }
    },
    [workspaceId, token]
  );

  useEffect(() => {
    if (selectedListingId) {
      loadListingReport(selectedListingId);
    }
  }, [selectedListingId, loadListingReport]);

  // 3. POST /api/v1/validation/run
  const triggerWorkspaceValidation = useCallback(async () => {
    setRunningBatch(true);
    setError(null);
    setErrorType(null);
    setActionError(null);
    setFeedback(null);
    try {
      const res = await runWorkspaceValidationApi(
        { workspaceId, checkAmazonApi },
        token
      );
      await loadOverview({ status: statusFilter });

      const activeId = selectedIdRef.current;
      if (activeId) {
        await loadListingReport(activeId);
      }

      setFeedback(
        `${res.message} (${res.summary.readyForReview} ready for review, ${res.summary.validationFailed} failed)`
      );
      return res;
    } catch (err) {
      setError(err.message || "Workspace validation failed.");
      setErrorType(err.errorType || "server_error");
      return null;
    } finally {
      setRunningBatch(false);
    }
  }, [
    workspaceId,
    checkAmazonApi,
    token,
    loadOverview,
    statusFilter,
    loadListingReport,
  ]);

  // 4. POST /api/v1/validation/listings/:listingId/validate
  const revalidateSingle = useCallback(
    async (listingId) => {
      if (!listingId) return null;
      setRevalidatingSingle(true);
      setActionError(null);
      setFeedback(null);
      try {
        const res = await validateSingleListingApi(
          { listingId, workspaceId, checkAmazonApi },
          token
        );
        await loadOverview({ status: statusFilter });
        await loadListingReport(listingId);
        setFeedback(res.message);
        return res;
      } catch (err) {
        setActionError(err.message || "Single listing validation failed.");
        return null;
      } finally {
        setRevalidatingSingle(false);
      }
    },
    [
      workspaceId,
      checkAmazonApi,
      token,
      loadOverview,
      statusFilter,
      loadListingReport,
    ]
  );

  // 5. PATCH /api/v1/validation/listings/:listingId/edit (FR-VAL-006)
  const editFieldAndRevalidate = useCallback(
    async ({ listingId, updatedFields, productType }) => {
      if (!listingId) return null;
      setSavingEdit(true);
      setActionError(null);
      setFeedback(null);
      try {
        const res = await updateFieldAndRevalidateApi(
          {
            listingId,
            workspaceId,
            updatedFields,
            productType,
            checkAmazonApi,
          },
          token
        );

        await loadOverview({ status: statusFilter });
        await loadListingReport(listingId);

        if (res.validationResult?.isValid) {
          setFeedback(res.message);
        } else {
          setActionError(res.message);
        }
        return res;
      } catch (err) {
        setActionError(
          err.message || "Could not save field edits and re-validate."
        );
        return null;
      } finally {
        setSavingEdit(false);
      }
    },
    [
      workspaceId,
      checkAmazonApi,
      token,
      loadOverview,
      statusFilter,
      loadListingReport,
    ]
  );

  return (
    <ValidationContext.Provider
      value={{
        metrics,
        listings,
        statusFilter,
        setStatusFilter,
        checkAmazonApi,
        setCheckAmazonApi,
        selectedListingId,
        setSelectedListingId,
        reportHistory,
        loadingReport,
        loadingOverview,
        runningBatch,
        revalidatingSingle,
        savingEdit,
        error,
        errorType,
        actionError,
        feedback,
        loadOverview,
        loadListingReport,
        triggerWorkspaceValidation,
        revalidateSingle,
        editFieldAndRevalidate,
      }}
    >
      {children}
    </ValidationContext.Provider>
  );
}

// Custom hook to access the ValidationContext
export function useValidation() {
  const ctx = useContext(ValidationContext);
  if (!ctx) {
    throw new Error("useValidation must be used inside ValidationProvider");
  }
  return ctx;
}