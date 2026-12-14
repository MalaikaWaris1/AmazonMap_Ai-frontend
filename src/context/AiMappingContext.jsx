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
  getAiMappingDetailApi,
  getAiMappingStatusApi,
  getAiServiceHealthApi,
  listAiMappingsApi,
  runAiMappingApi,
  saveAiMappingApi,
} from "../api/aiMappingService.js";

const AiMappingContext = createContext(null);

const EMPTY_STATUS = {
  total: 0,
  running: false,
  not_mapped: 0,
  queued: 0,
  processing: 0,
  mapped: 0,
  needs_review: 0,
  approved: 0,
  failed: 0,
};

// AiMappingProvider component that manages AI mapping state and provides context to child components
export function AiMappingProvider({ children }) {
  const auth = useAuth();
  const token = auth?.accessToken || auth?.token || null;

  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [serviceHealth, setServiceHealth] = useState({
    checking: true,
    connected: false,
    model: "",
    error: null,
  });

  const [statusCounts, setStatusCounts] = useState(EMPTY_STATUS);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState({
    total: 0,
    page: 1,
    totalPages: 1,
  });

  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedProductId, setSelectedProductId] = useState(null);
  const [detail, setDetail] = useState(null);

  const [startingJob, setStartingJob] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [savingListing, setSavingListing] = useState(false);

  const [error, setError] = useState(null);
  const [detailError, setDetailError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const pollTimerRef = useRef(null);

  useEffect(() => {
    setStatusCounts(EMPTY_STATUS);
    setProducts([]);
    setSelectedProductId(null);
    setDetail(null);
    setError(null);
    setDetailError(null);
    setFeedback(null);
  }, [workspaceId]);

  const checkHealth = useCallback(async () => {
    setServiceHealth((prev) => ({ ...prev, checking: true }));
    try {
      const res = await getAiServiceHealthApi(token);
      setServiceHealth({
        checking: false,
        connected: Boolean(res.connected),
        model: res.model || "qwen2.5-7b-instruct-qlora",
        checkpoint: res.checkpoint || "",
        error: null,
      });
      return res;
    } catch (err) {
      setServiceHealth({
        checking: false,
        connected: false,
        model: "",
        error: err.message || "Colab AI service unreachable",
      });
      return null;
    }
  }, [token]);

  const loadStatus = useCallback(async () => {
    if (!workspaceId) return EMPTY_STATUS;
    try {
      const res = await getAiMappingStatusApi({ workspaceId }, token);
      setStatusCounts(res);
      return res;
    } catch (err) {
      setError(err.message || "Failed to fetch AI mapping progress.");
      return EMPTY_STATUS;
    }
  }, [workspaceId, token]);

  const loadDetail = useCallback(
    async (productId) => {
      if (!productId) {
        setDetail(null);
        return null;
      }
      setSelectedProductId(productId);
      setLoadingDetail(true);
      setDetailError(null);
      try {
        const res = await getAiMappingDetailApi(
          { productId, workspaceId },
          token
        );
        setDetail(res);
        return res;
      } catch (err) {
        setDetailError(err.message || "Failed to load product mapping detail.");
        setDetail(null);
        return null;
      } finally {
        setLoadingDetail(false);
      }
    },
    [workspaceId, token]
  );

  const loadProducts = useCallback(
    async ({ status = statusFilter, search = searchQuery, page = 1 } = {}) => {
      if (!workspaceId)
        return { products: [], total: 0, page: 1, totalPages: 1 };
      setLoadingList(true);
      setError(null);
      try {
        const res = await listAiMappingsApi(
          { workspaceId, status, search, page, limit: 10 },
          token
        );
        setProducts(res.products || []);
        setPagination({
          total: res.total || 0,
          page: res.page || 1,
          totalPages: res.totalPages || 1,
        });

        if (res.products && res.products.length > 0) {
          const stillExists = res.products.some(
            (p) => String(p._id) === String(selectedProductId)
          );
          if (!stillExists) {
            const preferred =
              res.products.find(
                (p) =>
                  p.aiMapping?.status === "needs_review" ||
                  p.aiMapping?.status === "failed"
              ) || res.products[0];
            await loadDetail(preferred._id);
          }
        } else {
          setSelectedProductId(null);
          setDetail(null);
        }
        return res;
      } catch (err) {
        setError(err.message || "Failed to load AI mapping list.");
        return { products: [], total: 0, page: 1, totalPages: 1 };
      } finally {
        setLoadingList(false);
      }
    },
    [
      workspaceId,
      token,
      statusFilter,
      searchQuery,
      selectedProductId,
      loadDetail,
    ]
  );

  // Poll /status while backend GPU queue is active (running: true)
  useEffect(() => {
    if (!statusCounts.running) {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      return;
    }

    pollTimerRef.current = setInterval(async () => {
      const latest = await loadStatus();
      await loadProducts({
        status: statusFilter,
        search: searchQuery,
        page: pagination.page,
      });
      if (!latest.running) {
        clearInterval(pollTimerRef.current);
        if (selectedProductId) await loadDetail(selectedProductId);
        setFeedback("AI mapping batch completed.");
      }
    }, 2500);

    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    };
  }, [
    statusCounts.running,
    loadStatus,
    loadProducts,
    statusFilter,
    searchQuery,
    pagination.page,
    selectedProductId,
    loadDetail,
  ]);

  // POST /api/v1/ai-mapping/run
  const triggerAiMapping = useCallback(
    async ({ productIds, force = false } = {}) => {
      setStartingJob(true);
      setError(null);
      setFeedback(null);
      try {
        const res = await runAiMappingApi(
          { workspaceId, productIds, force },
          token
        );
        const latestStatus = await loadStatus();
        await loadProducts({
          status: statusFilter,
          search: searchQuery,
          page: pagination.page,
        });
        if (selectedProductId) {
          await loadDetail(selectedProductId);
        }
        setFeedback(
          latestStatus.running
            ? `AI mapping started (${res.queued} queued on GPU)...`
            : `AI mapping completed for ${res.queued} product(s).`
        );
        return true;
      } catch (err) {
        if (err.status === 409) {
          await loadStatus();
        }
        setError(err.message || "AI mapping could not start.");
        return false;
      } finally {
        setStartingJob(false);
      }
    },
    [
      workspaceId,
      token,
      loadStatus,
      loadProducts,
      statusFilter,
      searchQuery,
      pagination.page,
      selectedProductId,
      loadDetail,
    ]
  );

  // PUT /api/v1/ai-mapping/:productId
  const saveAndApproveMapping = useCallback(
    async (productId, amazonListing) => {
      setSavingListing(true);
      setDetailError(null);
      setFeedback(null);
      try {
        const res = await saveAiMappingApi(
          { productId, workspaceId, amazonListing },
          token
        );

        setProducts((prev) =>
          prev.map((item) =>
            String(item._id) === String(productId)
              ? {
                  ...item,
                  aiMapping: {
                    ...item.aiMapping,
                    status: res.status,
                    issues: res.issues || [],
                    error: null,
                  },
                }
              : item
          )
        );

        setDetail((prev) =>
          prev
            ? {
                ...prev,
                aiMapping: {
                  ...prev.aiMapping,
                  amazonListing,
                  status: res.status,
                  issues: res.issues || [],
                  error: null,
                },
              }
            : null
        );

        await loadStatus();
        setFeedback(res.message);
        return res;
      } catch (err) {
        setDetailError(err.message || "Failed to save Amazon listing.");
        return null;
      } finally {
        setSavingListing(false);
      }
    },
    [workspaceId, token, loadStatus]
  );

  return (
    <AiMappingContext.Provider
      value={{
        serviceHealth,
        statusCounts,
        products,
        pagination,
        statusFilter,
        setStatusFilter,
        searchQuery,
        setSearchQuery,
        selectedProductId,
        detail,
        startingJob,
        loadingList,
        loadingDetail,
        savingListing,
        error,
        detailError,
        feedback,
        checkHealth,
        loadStatus,
        loadProducts,
        loadDetail,
        triggerAiMapping,
        saveAndApproveMapping,
      }}
    >
      {children}
    </AiMappingContext.Provider>
  );
}

export function useAiMapping() {
  const ctx = useContext(AiMappingContext);
  if (!ctx) {
    throw new Error("useAiMapping must be used inside AiMappingProvider");
  }
  return ctx;
}