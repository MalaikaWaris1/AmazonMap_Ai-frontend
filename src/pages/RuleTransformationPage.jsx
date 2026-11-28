import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  FlaskConical,
  HelpCircle,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShoppingBag,
  Sliders,
  Sparkles,
  Store,
  X,
} from "lucide-react";
import {
  AppShell,
  Skeleton,
  StepFooter,
} from "../components/layout/DashboardLayout.jsx";
import { detectMissingFields } from "../api/ruleTransformService.js";
import { useRuleTransform } from "../context/RuleTransformContext.jsx";
import "./RuleTransformationPage.css";

const FILTER_TABS = [
  { id: "all", label: "All" },
  { id: "needs_input", label: "Needs Input" },
  { id: "changed", label: "With Changes" },
  { id: "warnings", label: "With Warnings" },
  { id: "clean", label: "No Changes" },
];

const SAMPLE_TEST_PAYLOAD = JSON.stringify(
  {
    item_name: "<b>wireless led</b> running shoes for men - size xl",
    brand: "strideform sports",
    product_description: "<p>Breathable mesh upper with cushioned sole.</p>",
    bullet_point: ["<li>Lightweight <b>EVA</b> midsole</li>"],
    standard_price: { value: "96.5", currency: "usd" },
    department: "men",
    condition_type: "brand new",
    country_of_origin: "Pakistan",
  },
  null,
  2
);

function formatDisplayValue(val) {
  if (val === undefined) return "undefined";
  if (val === null) return "null";
  if (val === "") return '"" (empty)';
  if (typeof val === "object") return JSON.stringify(val);
  return String(val);
}

export default function RuleTransformationPage() {
  const navigate = useNavigate();
  const {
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
  } = useRuleTransform();

  const [filterTab, setFilterTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [showRawJson, setShowRawJson] = useState(false);

  // Merchant Guided Completion Form State
  const [questionDrafts, setQuestionDrafts] = useState({});
  const [showOptionalQuestions, setShowOptionalQuestions] = useState(false);

  // Live Rule Tester Modal State
  const [testerOpen, setTesterOpen] = useState(false);
  const [testerInput, setTesterInput] = useState(SAMPLE_TEST_PAYLOAD);
  const [testerResult, setTesterResult] = useState(null);
  const [testerError, setTesterError] = useState(null);
  const [testingNow, setTestingNow] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      await loadRuleSets();
      if (!active) return;
      if (listings.length === 0) {
        await runWorkspaceTransformation();
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeListing = useMemo(() => {
    return (
      listings.find(
        (l) => String(l.productId) === String(selectedProductId)
      ) || null
    );
  }, [listings, selectedProductId]);

  // Reset question draft inputs whenever merchant selects a different product
  useEffect(() => {
    if (!activeListing) {
      setQuestionDrafts({});
      setShowOptionalQuestions(false);
      return;
    }
    const payload = activeListing.candidatePayload || {};
    const initial = {};
    const missing =
      activeListing.missingFields || detectMissingFields(payload);

    for (const meta of missing) {
      const existingVal = payload[meta.field];
      if (meta.inputType === "bullets") {
        initial[meta.field] = Array.isArray(existingVal)
          ? existingVal.join("\n")
          : "";
      } else {
        initial[meta.field] = existingVal ?? "";
      }
    }
    setQuestionDrafts(initial);
    setShowOptionalQuestions(false);
  }, [activeListing]);

  const filteredListings = useMemo(() => {
    return listings.filter((item) => {
      const changeCount = item.changesApplied ?? item.changes?.length ?? 0;
      const warnCount = item.warnings?.length ?? 0;
      const missingList =
        item.missingFields || detectMissingFields(item.candidatePayload || {});
      const requiredMissingCount = missingList.filter((m) => m.required).length;

      if (filterTab === "needs_input" && requiredMissingCount === 0) {
        return false;
      }
      if (filterTab === "changed" && changeCount === 0) return false;
      if (filterTab === "warnings" && warnCount === 0) return false;
      if (filterTab === "clean" && changeCount > 0) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const title = (
          item.candidatePayload?.item_name ||
          item.title ||
          ""
        ).toLowerCase();
        const sku = (item.sku || "").toLowerCase();
        const pt = (item.productType || "").toLowerCase();
        if (!title.includes(q) && !sku.includes(q) && !pt.includes(q)) {
          return false;
        }
      }
      return true;
    });
  }, [listings, filterTab, searchQuery]);

  const totalChanges = useMemo(
    () =>
      listings.reduce(
        (sum, item) =>
          sum + (item.changesApplied ?? item.changes?.length ?? 0),
        0
      ),
    [listings]
  );

  const totalNeedsInput = useMemo(
    () =>
      listings.filter((item) => {
        const missingList =
          item.missingFields ||
          detectMissingFields(item.candidatePayload || {});
        return missingList.some((m) => m.required);
      }).length,
    [listings]
  );

  const totalWarnings = useMemo(
    () =>
      listings.reduce((sum, item) => sum + (item.warnings?.length ?? 0), 0),
    [listings]
  );

  const handleDraftChange = (field, value) => {
    setQuestionDrafts((prev) => ({ ...prev, [field]: value }));
  };

  const handleSaveMerchantAnswers = async (e) => {
    e.preventDefault();
    if (!activeListing) return;

    const answers = {};
    for (const [key, rawVal] of Object.entries(questionDrafts)) {
      if (key === "bullet_points") {
        const lines = String(rawVal || "")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        if (lines.length > 0) {
          answers.bullet_points = lines;
        }
      } else if (String(rawVal || "").trim() !== "") {
        answers[key] = String(rawVal).trim();
      }
    }

    if (Object.keys(answers).length === 0) return;

    const targetId = activeListing.listingId || activeListing._id;
    await saveMerchantCompletion(targetId, answers);
  };

  const handleRunSandboxTest = async () => {
    setTesterError(null);
    setTesterResult(null);
    let parsed;
    try {
      parsed = JSON.parse(testerInput);
    } catch (e) {
      setTesterError(`Invalid JSON input: ${e.message}`);
      return;
    }

    setTestingNow(true);
    try {
      const res = await testSinglePayload(parsed);
      setTesterResult(res);
    } catch (err) {
      setTesterError(err.message || "Rule test failed.");
    } finally {
      setTestingNow(false);
    }
  };

  const diffChanges = selectedDiff?.changes || [];
  const diffWarnings = selectedDiff?.warnings || activeListing?.warnings || [];
  const candidatePayload =
    activeListing?.candidatePayload || selectedDiff?.data || {};

  const activeMissingFields = useMemo(() => {
    if (!activeListing) return [];
    return (
      activeListing.missingFields || detectMissingFields(candidatePayload)
    );
  }, [activeListing, candidatePayload]);

  const requiredQuestions = activeMissingFields.filter((m) => m.required);
  const optionalQuestions = activeMissingFields.filter((m) => !m.required);
  const visibleQuestions = showOptionalQuestions
    ? [...requiredQuestions, ...optionalQuestions]
    : requiredQuestions.length > 0
    ? requiredQuestions
    : optionalQuestions;

  const hasAnyDraftInput = Object.values(questionDrafts).some(
    (v) => String(v || "").trim() !== ""
  );
  const isSavingThisListing =
    activeListing &&
    String(savingCompletionId) ===
      String(activeListing.listingId || activeListing._id);

  return (
    <AppShell
      title="Rule-Based Transformation"
      breadcrumb={["Pipeline", "Step 7", "Rule transformation"]}
    >
      <div className="rt-page">
        {/* Top Action & Ruleset Bar */}
        <div className="rt-top-bar">
          <div>
            <div className="rt-title-row">
              <p className="rt-eyebrow">
                Module 6 · Deterministic Rule Engine &amp; Attribute Completion
              </p>
              <span className="rt-ruleset-pill">
                <Sliders size={12} />
                {runSummary.ruleSet?.name || "amazon-us-listing-rules"} · v
                {rulesets.selectedVersion}
              </span>
            </div>
            <p className="rt-sub">
              Normalizes AI-mapped attributes to Amazon standards and lets you
              quickly fill in any details AI could not extract from Shopify.
            </p>
          </div>

          <div className="rt-top-actions">
            <div className="rt-version-select">
              <label htmlFor="ruleset-version">Ruleset:</label>
              <select
                id="ruleset-version"
                value={rulesets.selectedVersion}
                disabled={loadingRulesets || runningTransform}
                onChange={(e) => setSelectedVersion(e.target.value)}
              >
                {rulesets.availableVersions.map((ver) => (
                  <option key={ver} value={ver}>
                    v{ver}
                    {ver === rulesets.activeVersion ? " (Active)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              className="rt-btn-ghost"
              onClick={() => setTesterOpen(true)}
            >
              <FlaskConical size={15} />
              <span>Test JSON Rules</span>
            </button>

            <button
              type="button"
              className="rt-btn-primary"
              onClick={() => runWorkspaceTransformation()}
              disabled={runningTransform}
            >
              {runningTransform ? (
                <Loader2 size={15} className="rt-spin" />
              ) : (
                <Play size={15} />
              )}
              <span>
                {runningTransform
                  ? "Transforming..."
                  : "Run Rule Transformation"}
              </span>
            </button>
          </div>
        </div>

        {/* Ruleset Registry Error */}
        {rulesetError && (
          <div className="rt-banner rt-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="rt-banner-text">
              Ruleset Registry Error: {rulesetError}
            </span>
            <button
              type="button"
              className="rt-btn-ghost"
              onClick={loadRuleSets}
            >
              <RotateCcw size={13} /> Retry
            </button>
          </div>
        )}

        {/* Success Feedback Banner */}
        {feedback && (
          <div className="rt-banner rt-banner--success" role="status">
            <CheckCircle2 size={16} />
            <span>{feedback}</span>
          </div>
        )}

        {/* Contextual Pipeline Error Banners */}
        {error && (
          <div className="rt-banner rt-banner--error" role="alert">
            <AlertTriangle size={16} />
            <span className="rt-banner-text">{error}</span>

            {errorType === "missing_store" && (
              <button
                type="button"
                className="rt-btn-ghost"
                onClick={() => navigate("/dashboard/settings")}
              >
                <Store size={14} /> Connect Amazon Store
              </button>
            )}

            {errorType === "missing_products" && (
              <button
                type="button"
                className="rt-btn-ghost"
                onClick={() => navigate("/dashboard/import")}
              >
                <ShoppingBag size={14} /> Go to Shopify Import
              </button>
            )}

            {errorType !== "missing_store" &&
              errorType !== "missing_products" && (
                <button
                  type="button"
                  className="rt-btn-ghost"
                  onClick={() => runWorkspaceTransformation()}
                >
                  <RotateCcw size={13} /> Retry
                </button>
              )}
          </div>
        )}

        {/* 4-Card KPI Summary Strip */}
        <section className="rt-kpi-grid">
          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">CANDIDATE LISTINGS</span>
            <strong>{listings.length}</strong>
            <small>
              Persisted in <code>TRANSFORMED</code> state
            </small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">RULE CHANGES APPLIED</span>
            <strong className="txt-blue">{totalChanges}</strong>
            <small>Title case, price &amp; enum normalizations</small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">AWAITING YOUR INPUT</span>
            <strong className={totalNeedsInput > 0 ? "txt-amber" : "txt-green"}>
              {totalNeedsInput}
            </strong>
            <small>
              {totalNeedsInput > 0
                ? "Products missing required Amazon fields"
                : "All essential fields populated"}
            </small>
          </div>

          <div className="rt-card rt-kpi-card">
            <span className="rt-caps">RULE WARNINGS</span>
            <strong className={totalWarnings > 0 ? "txt-amber" : "txt-green"}>
              {totalWarnings}
            </strong>
            <small>Unmatched enums or format notices</small>
          </div>
        </section>

        {/* Main 2-Column Workspace */}
        <section className="rt-workspace">
          {/* LEFT PANEL: TRANSFORMED CANDIDATE LISTINGS */}
          <div className="rt-card rt-list-panel">
            <div className="rt-list-head">
              <div>
                <p className="rt-caps">TRANSFORMED LISTINGS QUEUE</p>
                <p className="rt-sub">
                  Select a listing to complete missing fields or inspect diffs
                </p>
              </div>
              <span className="rt-count-tag">
                {filteredListings.length} items
              </span>
            </div>

            <div className="rt-filter-bar">
              <div className="rt-filter-pills">
                {FILTER_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`rt-filter-chip ${
                      filterTab === tab.id ? "is-active" : ""
                    }`}
                    onClick={() => setFilterTab(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="rt-search">
                <Search size={14} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search SKU, title, or productType..."
                />
              </div>
            </div>

            {runningTransform && listings.length === 0 ? (
              <div className="rt-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={66} />
                ))}
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="rt-empty">
                <Layers size={22} />
                <p>
                  {listings.length === 0
                    ? 'No transformed candidate listings yet. Click "Run Rule Transformation" above.'
                    : "No listings match the selected filter."}
                </p>
              </div>
            ) : (
              <div className="rt-product-list">
                {filteredListings.map((item) => {
                  const isSelected =
                    String(item.productId) === String(selectedProductId);
                  const changeCount =
                    item.changesApplied ?? item.changes?.length ?? 0;
                  const missingList =
                    item.missingFields ||
                    detectMissingFields(item.candidatePayload || {});
                  const reqMissingCount = missingList.filter(
                    (m) => m.required
                  ).length;
                  const displayTitle =
                    item.candidatePayload?.item_name || item.title || item.sku;

                  return (
                    <button
                      key={item.productId}
                      type="button"
                      className={`rt-product-row ${
                        isSelected ? "is-selected" : ""
                      }`}
                      onClick={() => setSelectedProductId(item.productId)}
                    >
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={displayTitle}
                          className="rt-thumb"
                        />
                      ) : (
                        <div className="rt-thumb-placeholder">
                          {(displayTitle[0] || "L").toUpperCase()}
                        </div>
                      )}

                      <div className="rt-product-meta">
                        <strong className="truncate">{displayTitle}</strong>
                        <small>
                          {item.sku} · <code>{item.productType}</code>
                        </small>
                      </div>

                      <div className="rt-row-badges">
                        {reqMissingCount > 0 ? (
                          <span className="rt-badge rt-badge--prompt">
                            {reqMissingCount} question
                            {reqMissingCount === 1 ? "" : "s"}
                          </span>
                        ) : (
                          <span className="rt-badge rt-badge--transformed">
                            Complete
                          </span>
                        )}
                        {changeCount > 0 && (
                          <span className="rt-badge rt-badge--blue">
                            +{changeCount} rule
                            {changeCount === 1 ? "" : "s"}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: MERCHANT COMPLETION + RULE DIFFS + PAYLOAD */}
          <div className="rt-card rt-inspector-panel">
            {loadingDiff ? (
              <div className="rt-skel-stack">
                {[0, 1, 2, 3].map((i) => (
                  <Skeleton key={i} height={60} />
                ))}
              </div>
            ) : !activeListing ? (
              <div className="rt-empty">
                <p>
                  Select a transformed listing on the left to complete any
                  missing details and inspect applied rule changes.
                </p>
              </div>
            ) : (
              <>
                {/* Listing Record Metadata Header */}
                <div className="rt-inspector-head">
                  <div>
                    <div className="rt-inspector-title-row">
                      <strong>{activeListing.sku}</strong>
                      <span className="rt-type-tag">
                        {activeListing.productType}
                      </span>
                      <span className="rt-badge rt-badge--transformed">
                        {activeListing.status}
                      </span>
                    </div>
                    <small className="rt-sub">
                      AmazonListing ID: <code>{activeListing.listingId}</code> ·{" "}
                      <code>canApprove: false</code> (unlocked after Step 8
                      Validation)
                    </small>
                  </div>

                  <button
                    type="button"
                    className="rt-btn-ghost"
                    disabled={runningTransform}
                    onClick={() =>
                      runWorkspaceTransformation({
                        productIds: [activeListing.productId],
                      })
                    }
                  >
                    <RefreshCw size={13} /> Re-transform Item
                  </button>
                </div>

                {/* =========================================================
                    GUIDED MERCHANT ATTRIBUTE COMPLETION (Polite & Focused)
                   ========================================================= */}
                {activeMissingFields.length === 0 ? (
                  <div className="rt-complete-strip">
                    <CheckCircle2 size={16} />
                    <span>
                      All recommended Amazon attributes are populated and rule-formatted.
                    </span>
                  </div>
                ) : (
                  <form
                    className="rt-assist-card"
                    onSubmit={handleSaveMerchantAnswers}
                  >
                    <div className="rt-assist-head">
                      <div className="rt-assist-title">
                        <span className="rt-assist-icon">
                          <Sparkles size={15} />
                        </span>
                        <div>
                          <strong>
                            {requiredQuestions.length > 0
                              ? `A Few Quick Details Needed (${requiredQuestions.length} required)`
                              : `Optional Enhancements Available (${optionalQuestions.length})`}
                          </strong>
                          <p>
                            AI mapped your Shopify fields automatically. Please
                            confirm the remaining details below so Amazon
                            accepts this listing smoothly.
                          </p>
                        </div>
                      </div>

                      {optionalQuestions.length > 0 &&
                        requiredQuestions.length > 0 && (
                          <button
                            type="button"
                            className="rt-optional-toggle"
                            onClick={() =>
                              setShowOptionalQuestions((prev) => !prev)
                            }
                          >
                            <span>
                              {showOptionalQuestions
                                ? "Hide optional"
                                : `+${optionalQuestions.length} optional`}
                            </span>
                            {showOptionalQuestions ? (
                              <ChevronUp size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                          </button>
                        )}
                    </div>

                    <div className="rt-question-list">
                      {visibleQuestions.map((q) => (
                        <div key={q.field} className="rt-question-item">
                          <div className="rt-question-label-row">
                            <label htmlFor={`q-${q.field}`}>
                              {q.question}
                            </label>
                            <span
                              className={`rt-req-pill ${
                                q.required ? "is-req" : "is-opt"
                              }`}
                            >
                              {q.required ? "Required" : "Optional"}
                            </span>
                          </div>

                          {q.helper && (
                            <p className="rt-question-helper">
                              <HelpCircle size={12} />
                              <span>{q.helper}</span>
                            </p>
                          )}

                          {q.inputType === "bullets" ? (
                            <textarea
                              id={`q-${q.field}`}
                              rows={3}
                              value={questionDrafts[q.field] || ""}
                              onChange={(e) =>
                                handleDraftChange(q.field, e.target.value)
                              }
                              placeholder={q.placeholder}
                            />
                          ) : (
                            <input
                              id={`q-${q.field}`}
                              type="text"
                              value={questionDrafts[q.field] || ""}
                              onChange={(e) =>
                                handleDraftChange(q.field, e.target.value)
                              }
                              placeholder={q.placeholder}
                            />
                          )}

                          {Array.isArray(q.quickOptions) &&
                            q.quickOptions.length > 0 && (
                              <div className="rt-quick-chips">
                                <span>Quick select:</span>
                                {q.quickOptions.map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    className={`rt-quick-chip ${
                                      questionDrafts[q.field] === opt
                                        ? "is-chosen"
                                        : ""
                                    }`}
                                    onClick={() =>
                                      handleDraftChange(q.field, opt)
                                    }
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>
                      ))}
                    </div>

                    <div className="rt-assist-footer">
                      <span className="rt-assist-note">
                        Your entries will automatically run through{" "}
                        <code>ruleset_{rulesets.selectedVersion}.json</code>{" "}
                        formatting rules.
                      </span>

                      <button
                        type="submit"
                        className="rt-btn-save-answers"
                        disabled={!hasAnyDraftInput || isSavingThisListing}
                      >
                        {isSavingThisListing ? (
                          <Loader2 size={14} className="rt-spin" />
                        ) : (
                          <Save size={14} />
                        )}
                        <span>
                          {isSavingThisListing
                            ? "Saving & Formatting..."
                            : "Save & Apply Rules"}
                        </span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Section 1: Applied Rule Transformations (Before -> After) */}
                <div className="rt-section">
                  <div className="rt-section-head">
                    <span className="rt-caps">
                      APPLIED RULE TRANSFORMATIONS ({diffChanges.length})
                    </span>
                  </div>

                  {diffChanges.length === 0 ? (
                    <div className="rt-neutral-note">
                      All populated fields already matched{" "}
                      <code>ruleset_{rulesets.selectedVersion}.json</code>{" "}
                      formatting rules — 0 mutations needed.
                    </div>
                  ) : (
                    <div className="rt-diff-list">
                      {diffChanges.map((ch, idx) => (
                        <div
                          key={`${ch.field}-${idx}`}
                          className="rt-diff-card"
                        >
                          <div className="rt-diff-top">
                            <code className="rt-field-name">{ch.field}</code>
                            <span className="rt-rule-tag">{ch.rule_name}</span>
                          </div>

                          <div className="rt-diff-compare">
                            <div className="rt-val-box rt-val-box--before">
                              <small>BEFORE (INPUT)</small>
                              <span>
                                {formatDisplayValue(ch.original_value)}
                              </span>
                            </div>

                            <ArrowRight size={15} className="rt-diff-arrow" />

                            <div className="rt-val-box rt-val-box--after">
                              <small>AFTER (TRANSFORMED)</small>
                              <span>{formatDisplayValue(ch.new_value)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Section 2: Rule Engine Warnings */}
                {diffWarnings.length > 0 && (
                  <div className="rt-warnings-box">
                    <div className="rt-warnings-title">
                      <AlertTriangle size={15} />
                      <strong>
                        Rule Engine Warnings ({diffWarnings.length})
                      </strong>
                    </div>
                    <ul>
                      {diffWarnings.map((w, i) => (
                        <li key={`${w.field}-${i}`}>
                          <code>{w.field}</code> ({w.rule_name}): {w.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Section 3: Normalized candidatePayload (Saved for Validation Gate) */}
                <div className="rt-section">
                  <div className="rt-section-head">
                    <span className="rt-caps">
                      NORMALIZED CANDIDATE PAYLOAD (FOR VALIDATION GATE)
                    </span>
                    <button
                      type="button"
                      className="rt-toggle-json"
                      onClick={() => setShowRawJson((v) => !v)}
                    >
                      <Code2 size={13} />
                      <span>{showRawJson ? "Structured View" : "Raw JSON"}</span>
                    </button>
                  </div>

                  {showRawJson ? (
                    <pre className="rt-json-pre">
                      {JSON.stringify(candidatePayload, null, 2)}
                    </pre>
                  ) : (
                    <div className="rt-payload-grid">
                      <div>
                        <small>item_name</small>
                        <strong>{candidatePayload.item_name || "—"}</strong>
                      </div>
                      <div>
                        <small>brand</small>
                        <strong>{candidatePayload.brand || "— (Empty)"}</strong>
                      </div>
                      <div>
                        <small>standard_price / currency</small>
                        <strong>
                          {candidatePayload.standard_price ?? 0}{" "}
                          {candidatePayload.currency || "USD"}
                        </strong>
                      </div>
                      <div>
                        <small>quantity</small>
                        <strong>{candidatePayload.quantity ?? 0}</strong>
                      </div>
                      <div>
                        <small>external_product_id (Barcode)</small>
                        <strong>
                          {candidatePayload.external_product_id || "— (Empty)"}
                        </strong>
                      </div>
                      <div>
                        <small>country_of_origin</small>
                        <strong>
                          {candidatePayload.country_of_origin || "— (Empty)"}
                        </strong>
                      </div>
                      <div>
                        <small>color / size</small>
                        <strong>
                          {candidatePayload.color || "—"}
                          {candidatePayload.size
                            ? ` · Size ${candidatePayload.size}`
                            : ""}
                        </strong>
                      </div>
                      <div>
                        <small>bullet_points</small>
                        <strong>
                          {Array.isArray(candidatePayload.bullet_points)
                            ? `${candidatePayload.bullet_points.length} bullet(s)`
                            : "0"}
                        </strong>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </section>

        <StepFooter
          to="/dashboard/validate"
          label="Continue to Validation Gate"
          stepIndex={7}
          back={{ to: "/dashboard/mapping", label: "Back to AI Mapping" }}
        />

        {/* Standalone Live Rule Tester Modal */}
        {testerOpen && (
          <div
            className="rt-modal-backdrop"
            onClick={() => setTesterOpen(false)}
          >
            <div className="rt-modal" onClick={(e) => e.stopPropagation()}>
              <div className="rt-modal-head">
                <div>
                  <strong>
                    Live Rule Engine Sandbox (v{rulesets.selectedVersion})
                  </strong>
                  <p className="rt-sub">
                    Test any raw candidate JSON directly against{" "}
                    <code>POST /api/v1/rule-transform/transform</code>.
                  </p>
                </div>
                <button
                  type="button"
                  className="rt-icon-close"
                  onClick={() => setTesterOpen(false)}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="rt-modal-body">
                <div className="rt-modal-col">
                  <label className="rt-caps">INPUT MAPPING JSON</label>
                  <textarea
                    rows={14}
                    value={testerInput}
                    onChange={(e) => setTesterInput(e.target.value)}
                  />
                  <button
                    type="button"
                    className="rt-btn-primary"
                    onClick={handleRunSandboxTest}
                    disabled={testingNow}
                  >
                    {testingNow ? (
                      <Loader2 size={14} className="rt-spin" />
                    ) : (
                      <Play size={14} />
                    )}
                    <span>Run Transform Preview</span>
                  </button>
                </div>

                <div className="rt-modal-col">
                  <label className="rt-caps">
                    ENGINE OUTPUT (DATA, CHANGES &amp; WARNINGS)
                  </label>
                  {testerError ? (
                    <div className="rt-banner rt-banner--error">
                      <AlertTriangle size={15} />
                      <span>{testerError}</span>
                    </div>
                  ) : testerResult ? (
                    <pre className="rt-json-pre rt-json-pre--tall">
                      {JSON.stringify(testerResult, null, 2)}
                    </pre>
                  ) : (
                    <div className="rt-empty">
                      <p>Click "Run Transform Preview" to inspect output.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}