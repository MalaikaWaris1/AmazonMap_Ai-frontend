import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Check,
  ChevronRight,
  ChevronsUpDown,
  Lock,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import DashboardHeader from "./DashboardHeader.jsx";
import { STEPS, usePipeline } from "../../context/PipelineContext.jsx";
import { useWorkspace } from "../../context/WorkspaceContext.jsx";
import "./DashboardLayout.css";

const WORKSPACE_LIST_KEY = "amazonmap_workspaces_list";

const ROUTE_BY_KEYWORD = [
  { keys: ["command", "overview", "dashboard"], path: "/dashboard" },
  { keys: ["import", "shopify", "fetch"], path: "/dashboard/import" },
  { keys: ["clean", "audit", "html", "normalize"], path: "/dashboard/clean" },
  { keys: ["map", "ai", "qwen", "sp-api"], path: "/dashboard/mapping" },
  { keys: ["transform", "rule", "ruleset", "unit"], path: "/dashboard/transform" },
  { keys: ["validat", "schema", "compliance"], path: "/dashboard/validate" },
  { keys: ["review", "sign", "seller"], path: "/dashboard/review" },
  { keys: ["publish", "amazon", "listing", "sync"], path: "/dashboard/publish" },
];

function resolveStepPath(step, index) {
  if (step?.path && step.path.startsWith("/dashboard")) {
    return step.path;
  }
  const combined = `${step?.label || ""} ${step?.short || ""}`.toLowerCase();
  const matched = ROUTE_BY_KEYWORD.find((entry) =>
    entry.keys.some((k) => combined.includes(k))
  );
  if (matched) return matched.path;

  const orderedDashboardRoutes = [
    "/dashboard",
    "/dashboard/import",
    "/dashboard/clean",
    "/dashboard/mapping",
    "/dashboard/transform",
    "/dashboard/validate",
    "/dashboard/review",
    "/dashboard/publish",
  ];
  return orderedDashboardRoutes[index - 2] || "/dashboard";
}

function isCompletedSetupStep(step, index) {
  const label = String(step?.label || "").toLowerCase();
  const short = String(step?.short || "").toLowerCase();
  return (
    index < 2 ||
    label.includes("auth") ||
    label.includes("workspace") ||
    short.includes("jwt") ||
    short.includes("linked")
  );
}

function Curtain() {
  const { pathname } = useLocation();
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (pathname !== "/dashboard") {
      setPlaying(false);
      return;
    }

    setPlaying(true);
    const t = setTimeout(() => setPlaying(false), 920);
    return () => clearTimeout(t);
  }, [pathname]);

  if (!playing) return null;
  return (
    <div key={pathname} className="curtain curtain--brand" aria-hidden="true">
      <div className="curtain-panel curtain-left" />
      <div className="curtain-panel curtain-right" />
    </div>
  );
}

function Sidebar({ mobileOpen, onClose, collapsed, onToggleCollapse }) {
  const { unlocked, completed } = usePipeline();
  const { activeWorkspace, setActiveWorkspace } = useWorkspace();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();

  const [wsMenuOpen, setWsMenuOpen] = useState(false);
  const [workspaces, setWorkspaces] = useState([]);
  const switcherRef = useRef(null);

  // Mobile slide-over drawer mein icon-only compact mode off rakhein
  const isCompact = collapsed && !mobileOpen;

  // Sync created workspaces list for quick switching
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(WORKSPACE_LIST_KEY) || "[]");
      let list = Array.isArray(saved) ? saved : [];

      if (activeWorkspace?._id) {
        const exists = list.some((w) => w._id === activeWorkspace._id);
        if (!exists) {
          list = [activeWorkspace, ...list];
          localStorage.setItem(WORKSPACE_LIST_KEY, JSON.stringify(list));
        }
      }
      setWorkspaces(list);
    } catch {
      setWorkspaces(activeWorkspace ? [activeWorkspace] : []);
    }
  }, [activeWorkspace]);

  // Close workspace dropdown on outside click
  useEffect(() => {
    const handleOutside = (e) => {
      if (switcherRef.current && !switcherRef.current.contains(e.target)) {
        setWsMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const handleSwitchWorkspace = (ws) => {
    setActiveWorkspace(ws);
    localStorage.setItem("amazonmap_active_workspace", JSON.stringify(ws));
    setWsMenuOpen(false);
    onClose?.();
  };

  const handleNavigate = (path) => {
    navigate(path);
    onClose?.();
  };

  const currentTab = new URLSearchParams(search).get("tab") || "workspace";
  const isSettingsPath = pathname === "/dashboard/settings";

  const isWorkspaceActive = isSettingsPath && currentTab === "workspace";
  const isSecurityActive = isSettingsPath && currentTab === "security";

  return (
    <aside
      id="dashboard-sidebar"
      className={`sidebar ${mobileOpen ? "is-open" : ""} ${
        isCompact ? "is-collapsed" : ""
      }`}
      aria-label="Pipeline navigation"
    >
      {/* SaaS Workspace Switcher + Desktop > Expand Toggle + Mobile Close */}
      <div className="ws-switcher-wrap" ref={switcherRef}>
        <div className="sidebar-top-row">
          <button
            type="button"
            className={`brand ws-switcher-btn ${wsMenuOpen ? "is-open" : ""}`}
            onClick={() => setWsMenuOpen((prev) => !prev)}
            aria-expanded={wsMenuOpen}
            title={activeWorkspace?.name || "AmazonMapAI"}
          >
            <div className="brand-icon">
              <ShieldCheck size={18} />
            </div>
            <div className="ws-switcher-meta">
              <p className="brand-name truncate">
                {activeWorkspace?.name || "AmazonMapAI"}
              </p>
              <p className="text-muted text-xs truncate">
                {activeWorkspace?.slug
                  ? `${activeWorkspace.slug}.amazonmap.ai`
                  : "Shopify → Amazon sync"}
              </p>
            </div>
            <ChevronsUpDown size={15} className="ws-switcher-chevron" />
          </button>

          {/* Desktop Expand/Collapse > Button */}
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!isCompact}
            title={isCompact ? "Expand sidebar" : "Collapse sidebar"}
          >
            <ChevronRight size={15} className="sidebar-collapse-icon" />
          </button>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={17} />
          </button>
        </div>

        {wsMenuOpen && (
          <div className="ws-popover" role="menu">
            <div className="ws-popover-head">Workspaces</div>

            <div className="ws-popover-list">
              {workspaces.length > 0 ? (
                workspaces.map((ws) => {
                  const isCurrent = ws._id === activeWorkspace?._id;
                  return (
                    <button
                      key={ws._id}
                      type="button"
                      role="menuitem"
                      className={`ws-popover-item ${isCurrent ? "is-selected" : ""}`}
                      onClick={() => handleSwitchWorkspace(ws)}
                    >
                      <span className="ws-item-badge">
                        {(ws.name?.[0] || "W").toUpperCase()}
                      </span>
                      <span className="ws-item-info">
                        <strong className="truncate">{ws.name}</strong>
                        <small className="truncate">{ws.slug}.amazonmap.ai</small>
                      </span>
                      {isCurrent && <Check size={14} className="ws-item-check" />}
                    </button>
                  );
                })
              ) : (
                <div className="ws-popover-empty">Default workspace</div>
              )}
            </div>

            <div className="ws-popover-footer">
              <button
                type="button"
                className="ws-popover-action"
                onClick={() => {
                  setWsMenuOpen(false);
                  handleNavigate("/onboarding?new=true");
                }}
              >
                <Plus size={14} />
                <span>Create new workspace</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pipeline Progress */}
      <div className="sidebar-progress">
        <div className="row-between sidebar-progress-meta">
          <span className="label-caps">Pipeline</span>
          <span className="text-xs text-muted">
            {completed.length}/{STEPS.length}
          </span>
        </div>
        <div className="progress">
          <div
            className="progress-bar"
            style={{ width: `${(completed.length / STEPS.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Pipeline Steps */}
      <nav className="sidebar-nav">
        {STEPS.map((step, i) => {
          const targetPath = resolveStepPath(step, i);
          const isSetupDoneStep = isCompletedSetupStep(step, i);
          const isLocked = isSetupDoneStep || i > unlocked;
          const isClickable = !isLocked && Boolean(targetPath);
          const isActive = isClickable && pathname === targetPath;
          const isDone = isSetupDoneStep || completed.includes(i);
          const Icon = step.icon;

          return (
            <button
              key={step.label || targetPath || i}
              type="button"
              disabled={!isClickable}
              aria-disabled={!isClickable}
              title={step.label}
              onClick={() => {
                if (isClickable) handleNavigate(targetPath);
              }}
              className={`nav-item ${isActive ? "active" : ""} ${
                isSetupDoneStep ? "completed-locked" : isLocked ? "locked" : ""
              }`}
            >
              <span
                className={`step-num ${isDone ? "done" : ""} ${
                  isActive && !isDone ? "current" : ""
                }`}
              >
                {isDone ? <Check size={14} /> : isLocked ? <Lock size={12} /> : i + 1}
              </span>
              <span className="nav-text">
                <span className="truncate nav-label">{step.label}</span>
                <span className="truncate text-xs text-muted">{step.short}</span>
              </span>
              <Icon size={15} className="nav-icon" />
            </button>
          );
        })}

        <div className="nav-section">
          <span className="label-caps">Settings &amp; Security</span>
        </div>

        <button
          type="button"
          title="Workspace & connections"
          aria-label="Workspace & connections"
          onClick={() => handleNavigate("/dashboard/settings?tab=workspace")}
          style={
            isCompact
              ? { justifyContent: "center", paddingInline: 0 }
              : undefined
          }
          className={`nav-item simple ${isWorkspaceActive ? "active" : ""}`}
        >
          {isCompact ? (
            <span className={`step-num ${isWorkspaceActive ? "current" : ""}`}>
              <Store size={15} />
            </span>
          ) : (
            <>
              <Store size={15} style={{ flexShrink: 0 }} />
              <span>Workspace &amp; connections</span>
            </>
          )}
        </button>

        <button
          type="button"
          title="Account & security"
          aria-label="Account & security"
          onClick={() => handleNavigate("/dashboard/settings?tab=security")}
          style={
            isCompact
              ? { justifyContent: "center", paddingInline: 0 }
              : undefined
          }
          className={`nav-item simple ${isSecurityActive ? "active" : ""}`}
        >
          {isCompact ? (
            <span className={`step-num ${isSecurityActive ? "current" : ""}`}>
              <Settings size={15} />
            </span>
          ) : (
            <>
              <Settings size={15} style={{ flexShrink: 0 }} />
              <span>Account &amp; security</span>
            </>
          )}
        </button>
      </nav>
    </aside>
  );
}

export function AppShell({ title, breadcrumb, children }) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { pathname, search } = useLocation();

  // Close mobile drawer automatically on route/query change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname, search]);

  // Close drawer on Escape key or when expanding back to desktop
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    const handleResize = () => {
      if (window.innerWidth > 1024) setMobileMenuOpen(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", handleResize);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", handleResize);
    };
  }, []);

  return (
    <div className="shell">
      <Curtain />

      {/* Mobile & Tablet Frosted Backdrop */}
      <div
        className={`sidebar-backdrop ${mobileMenuOpen ? "is-open" : ""}`}
        onClick={() => setMobileMenuOpen(false)}
        aria-hidden="true"
      />

      <Sidebar
        mobileOpen={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <div className="shell-main">
        {/* Mobile & Tablet Topbar Menu Trigger */}
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Open pipeline menu"
          aria-controls="dashboard-sidebar"
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(true)}
        >
          <Menu size={18} />
        </button>

        <DashboardHeader
          title={title}
          breadcrumb={breadcrumb}
          onMenuClick={() => setMobileMenuOpen(true)}
        />

        <main className="content">
          <div className="content-inner">{children}</div>
        </main>
      </div>
    </div>
  );
}

export function StepFooter({ to, label, stepIndex, back }) {
  const { unlock } = usePipeline();
  const navigate = useNavigate();
  return (
    <div className="step-footer">
      {back ? (
        <button
          type="button"
          className="btn btn-outline"
          onClick={() => navigate(back.to)}
        >
          {back.label}
        </button>
      ) : (
        <span className="step-footer-spacer" />
      )}
      <button
        type="button"
        className="btn btn-primary btn-lg"
        onClick={() => {
          unlock(stepIndex);
          navigate(to);
        }}
      >
        {label}
        <ChevronRight size={16} />
      </button>
    </div>
  );
}

export function Skeleton({ height = 40, style }) {
  return <div className="skeleton" style={{ height, ...style }} />;
}