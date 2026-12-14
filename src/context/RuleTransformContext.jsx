import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { useAuth } from "./AuthContext.jsx";
import { useWorkspace } from "./WorkspaceContext.jsx";
import {
  completeUnresolvedFieldsApi,
  detectMissingFields,
  getRuleSetsApi,
  getSavedAmazonListings,
  getSavedRuleTransformState,
  runWorkspaceRuleTransformationApi,
  saveAmazonListings,
  transformSinglePayloadApi,
} from "../api/ruleTransformService.js";

const RuleTransformContext = createContext(null);

// RuleTransformProvider component that manages rule transformation state and provides context to child components
export function RuleTransformProvider({ children }) {
  const auth = useAuth();
  const token = auth?.accessToken || auth?.token || null;

  const { activeWorkspace } = useWorkspace();
  const workspaceId = activeWorkspace?._id || "ws_demo_active";

  const [rulesets, setRulesets] = useState({
    activeVersion: "1.0.0",
    availableVersions: ["1.0.0"],
    selectedVersion: "1.0.0",
  });
  const [rulesetError, setRulesetError] = useState(null);
  const [loadingRulesets, setLoadingRulesets] = useState(false);

  const [listings, setListings] = useState([]);
  const [runSummary, setRunSummary] = useState({
    ruleSet: { name: "amazon-us-listing-rules", version: "1.0.0" },
    totalProcessed: 0,
    lastRunAt: null,
  });

  const [selectedProductId, setSelectedProductId] = useState(null);
  const [selectedDiff, setSelectedDiff] = useState(null);
  const [loadingDiff, setLoadingDiff] = useState(false);

  const [runningTransform, setRunningTransform] = useState(false);
  const [savingCompletionId, setSavingCompletionId] = useState(null);
  const [error, setError] = useState(null);
  const [errorType, setErrorType] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Hydrate saved state when workspace changes
  useEffect(() => {
    setError(null);
    setErrorType(null);
    setFeedback(null);
    setSelectedDiff(null);

    const savedListings = getSavedAmazonListings(workspaceId).map((item) => ({
      ...item,
      missingFields:
        item.missingFields || detectMissingFields(item.candidatePayload || {}),
    }));
    const savedState = getSavedRuleTransformState(workspaceId);

    setListings(savedListings);
    if (savedState) {
      setRunSummary({
        ruleSet: savedState.ruleSet || {
          name: "amazon-us-listing-rules",
          version: "1.0.0",
        },
        totalProcessed: savedListings.length || savedState.totalProcessed || 0,
        lastRunAt: savedState.lastRunAt || null,
      });
    } else {
      setRunSummary({
        ruleSet: { name: "amazon-us-listing-rules", version: "1.0.0" },
        totalProcessed: 0,
        lastRunAt: null,
      });
    }

    if (savedListings.length > 0) {
      setSelectedProductId(savedListings[0].productId);
    } else {
      setSelectedProductId(null);
    }
  }, [workspaceId]);

  // 1. GET /api/v1/rule-transform/rulesets
  const loadRuleSets = useCallback(async () => {
    setLoadingRulesets(true);
    setRulesetError(null);
    try {
      const res = await getRuleSetsApi(token);
      const active = res.active_version || "1.0.0";
      const versions =
        Array.isArray(res.available_versions) && res.available_versions.length
          ? res.available_versions
          : [active];

      setRulesets((prev) => ({
        activeVersion: active,
        availableVersions: versions,
        selectedVersion: versions.includes(prev.selectedVersion)
          ? prev.selectedVersion
          : active,
      }));
      return res;
    } catch (err) {
      setRulesetError(err.message || "Failed to load ruleset registry.");
      return null;
    } finally {
      setLoadingRulesets(false);
    }
  }, [token]);

  const setSelectedVersion = useCallback((version) => {
    setRulesets((prev) => ({ ...prev, selectedVersion: version }));
  }, []);

  // 2. POST /api/v1/rule-transform/run-workspace
  const runWorkspaceTransformation = useCallback(
    async ({ productIds } = {}) => {
      setRunningTransform(true);
      setError(null);
      setErrorType(null);
      setFeedback(null);

      try {
        const res = await runWorkspaceRuleTransformationApi(
          {
            workspaceId,
            productIds,
            ruleSetVersion: rulesets.selectedVersion,
          },
          token
        );

        const storedList = getSavedAmazonListings(workspaceId);
        let mergedListings = [];

        if (Array.isArray(res.listings) && res.listings.length > 0) {
          const storedByPid = new Map(
            storedList.map((s) => [String(s.productId), s])
          );
          mergedListings = res.listings.map((item) => {
            const existing = storedByPid.get(String(item.productId)) || {};
            const payload =
              item.candidatePayload || existing.candidatePayload || {};
            return {
              ...existing,
              ...item,
              _id: item.listingId || existing._id,
              title: payload.item_name || existing.title || item.sku,
              imageUrl: payload.main_image_url || existing.imageUrl || "",
              candidatePayload: payload,
              missingFields:
                item.missingFields || detectMissingFields(payload),
              changes: item.changes || existing.changes || [],
              warnings: item.warnings || existing.warnings || [],
            };
          });
          saveAmazonListings(workspaceId, mergedListings);
        } else {
          mergedListings = storedList;
        }

        setListings(mergedListings);
        setRunSummary({
          ruleSet: res.ruleSet || {
            name: "amazon-us-listing-rules",
            version: rulesets.selectedVersion,
          },
          totalProcessed: res.totalProcessed ?? mergedListings.length,
          lastRunAt: new Date().toISOString(),
        });

        if (mergedListings.length > 0) {
          const stillExists = mergedListings.some(
            (l) => String(l.productId) === String(selectedProductId)
          );
          if (!stillExists) {
            setSelectedProductId(mergedListings[0].productId);
          }
        }

        setFeedback(res.message);
        return res;
      } catch (err) {
        setError(err.message || "Rule-based transformation failed.");
        setErrorType(err.errorType || "general");
        return null;
      } finally {
        setRunningTransform(false);
      }
    },
    [workspaceId, rulesets.selectedVersion, token, selectedProductId]
  );

  // 3. Save Merchant Answers & Re-Normalize via Rule Engine
  const saveMerchantCompletion = useCallback(
    async (listingId, answers) => {
      if (!listingId) return null;
      setSavingCompletionId(listingId);
      setError(null);
      setFeedback(null);

      try {
        const res = await completeUnresolvedFieldsApi(
          {
            listingId,
            workspaceId,
            answers,
            ruleSetVersion: rulesets.selectedVersion,
          },
          token
        );

        setListings((prev) => {
          const next = prev.map((item) => {
            if (String(item.listingId || item._id) !== String(listingId)) {
              return item;
            }
            const payload = res.candidatePayload || item.candidatePayload;
            return {
              ...item,
              title: payload?.item_name || item.title,
              status: res.status || "TRANSFORMED",
              candidatePayload: payload,
              missingFields:
                res.missingFields || detectMissingFields(payload || {}),
              changesApplied: res.changesApplied ?? item.changesApplied,
              changes: res.changes || item.changes || [],
              warnings: res.warnings || item.warnings || [],
              updatedAt: new Date().toISOString(),
            };
          });
          saveAmazonListings(workspaceId, next);
          return next;
        });

        setSelectedDiff({
          data: res.candidatePayload || {},
          changes: res.changes || [],
          warnings: res.warnings || [],
        });

        setFeedback(
          res.message ||
            "Your details have been saved and formatted with Amazon rules."
        );
        return res;
      } catch (err) {
        setError(err.message || "Could not save your product details.");
        return null;
      } finally {
        setSavingCompletionId(null);
      }
    },
    [workspaceId, rulesets.selectedVersion, token]
  );

  // Sync detailed diff whenever selectedProductId changes
  useEffect(() => {
    if (!selectedProductId || listings.length === 0) {
      setSelectedDiff(null);
      return;
    }

    const activeItem = listings.find(
      (l) => String(l.productId) === String(selectedProductId)
    );
    if (!activeItem) {
      setSelectedDiff(null);
      return;
    }

    if (Array.isArray(activeItem.changes)) {
      setSelectedDiff({
        data: activeItem.candidatePayload,
        changes: activeItem.changes,
        warnings: activeItem.warnings || [],
      });
      return;
    }

    let cancelled = false;
    (async () => {
      setLoadingDiff(true);
      try {
        const res = await transformSinglePayloadApi(
          {
            mapping:
              activeItem.rawCandidate || activeItem.candidatePayload || {},
            ruleSetVersion: rulesets.selectedVersion,
          },
          token
        );
        if (!cancelled) {
          setSelectedDiff(res);
        }
      } catch {
        if (!cancelled) {
          setSelectedDiff({
            data: activeItem.candidatePayload || {},
            changes: [],
            warnings: activeItem.warnings || [],
          });
        }
      } finally {
        if (!cancelled) setLoadingDiff(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedProductId, listings, rulesets.selectedVersion, token]);

  // 4. Standalone Live Rule Tester
  const testSinglePayload = useCallback(
    async (rawJsonObject) => {
      return await transformSinglePayloadApi(
        {
          mapping: rawJsonObject,
          ruleSetVersion: rulesets.selectedVersion,
        },
        token
      );
    },
    [rulesets.selectedVersion, token]
  );

  return (
    <RuleTransformContext.Provider
      value={{
        rulesets,
        rulesetError,
        loadingRulesets,
        listings,
        runSummary,
        selectedProductId,
        setSelectedProductId,
        selectedDiff,
        loadingDiff,
        runningTransform,
        savingCompletionId,
        error,
        errorType,
        feedback,
        loadRuleSets,
        setSelectedVersion,
        runWorkspaceTransformation,
        saveMerchantCompletion,
        testSinglePayload,
      }}
    >
      {children}
    </RuleTransformContext.Provider>
  );
}

export function useRuleTransform() {
  const ctx = useContext(RuleTransformContext);
  if (!ctx) {
    throw new Error(
      "useRuleTransform must be used inside RuleTransformProvider"
    );
  }
  return ctx;
}