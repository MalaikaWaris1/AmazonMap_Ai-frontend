import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import {
  CheckCircle2,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import brandLogo from '../../assets/logo.png';
import './Header.css';

// List of dashboard features with their paths
const DASHBOARD_FEATURES = [
  { label: 'Shopify Catalog Import', path: '/dashboard/import' },
  { label: 'Data Cleaning & Audit', path: '/dashboard/clean' },
  { label: 'AI-Based SP-API Mapping', path: '/dashboard/mapping' },
  { label: 'Rule-Based Transformation', path: '/dashboard/transform' },
  { label: 'Schema & Compliance Gate', path: '/dashboard/validate' },
  { label: 'Seller Review & Sign-Off', path: '/dashboard/review' },
  { label: 'Amazon Direct Publishing', path: '/dashboard/publish' },
];
// Utility function to derive user initials from available user data
function getUserInitials(user) {
  const raw =
    user?.fullName ||
    user?.name ||
    user?.username ||
    user?.email ||
    'U';
  const cleaned = String(raw).trim();
  if (!cleaned) return 'U';
  if (cleaned.includes('@')) {
    return cleaned[0].toUpperCase();
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return parts[0].slice(0, 2).toUpperCase();
}

// Automatically strips white background pixels and returns a true transparent PNG data URL
function createTransparentLogo(src, callback) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);

    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    const total = w * h;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isNearWhite = (idx) => {
      const p = idx * 4;
      return data[p] > 215 && data[p + 1] > 215 && data[p + 2] > 215;
    };

    const pushPixel = (x, y) => {
      if (x < 0 || x >= w || y < 0 || y >= h) return;
      const idx = y * w + x;
      if (!visited[idx] && isNearWhite(idx)) {
        visited[idx] = 1;
        queue[tail++] = idx;
      }
    };

    // Flood-fill outer background from all 4 edges (preserves white 'A' inside orange icon)
    for (let x = 0; x < w; x++) {
      pushPixel(x, 0);
      pushPixel(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      pushPixel(0, y);
      pushPixel(w - 1, y);
    }

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % w;
      const y = (idx - x) / w;
      pushPixel(x + 1, y);
      pushPixel(x - 1, y);
      pushPixel(x, y + 1);
      pushPixel(x, y - 1);
    }

    // Also clear inner letter loops (A, a, o, p) on the text side (x > 22% width)
    const textStartX = Math.floor(w * 0.22);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = y * w + x;
        if (visited[idx] || (x >= textStartX && isNearWhite(idx))) {
          const p = idx * 4;
          const minChannel = Math.min(data[p], data[p + 1], data[p + 2]);
          if (minChannel >= 242) {
            data[p + 3] = 0;
          } else {
            data[p + 3] = Math.round(((242 - minChannel) / 27) * 255);
          }
        }
      }
    }

    ctx.putImageData(imageData, 0, 0);
    callback(canvas.toDataURL('image/png'));
  };
  img.src = src;
}

// Header Component
const Header = () => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [isFeaturesOpen, setIsFeaturesOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [transparentLogoSrc, setTransparentLogoSrc] = useState(brandLogo);

  const profileMenuRef = useRef(null);
  const { isAuthenticated, user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    createTransparentLogo(brandLogo, (cleanPngUrl) => {
      setTransparentLogoSrc(cleanPngUrl);
    });
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      if (window.scrollY > 50) {
        setIsScrolled(true);
      } else {
        setIsScrolled(false);
      }
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Scroll to #services when navigating from another route
  useEffect(() => {
    if (location.hash === '#services') {
      const timer = setTimeout(() => {
        const el = document.getElementById('services');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth' });
        }
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [location]);

  // Close profile dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (
        profileMenuRef.current &&
        !profileMenuRef.current.contains(e.target)
      ) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    setIsProfileMenuOpen(false);
    if (logout) {
      await logout();
    }
    navigate('/auth');
  };

  const handleServicesClick = (e) => {
    e.preventDefault();
    setIsMobileMenuOpen(false);
    setIsFeaturesOpen(false);

    const servicesSection = document.getElementById('services');
    if (servicesSection) {
      servicesSection.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate('/#services');
    }
  };

  const initials = getUserInitials(user);
  const displayName = user?.fullName || user?.name || 'Workspace User';
  const displayEmail = user?.email || '';

  return (
    <>
      {/* Top Announcement Banner */}
      <div className="top-announcement-banner">
        <div className="banner-content">
          <p>
            <span className="banner-item">
              <CheckCircle2 size={14} strokeWidth={2.2} />
              <span>99.9% Mapping Accuracy</span>
            </span>
            <span className="banner-sep">|</span>
            <span className="banner-item">
              <ShieldCheck size={14} strokeWidth={2.2} />
              <span>Enterprise-grade Data Confidentiality</span>
            </span>
            <span className="banner-sep">|</span>
            <span className="banner-item">
              <RefreshCw size={14} strokeWidth={2.2} />
              <span>Seamless Shopify to Amazon Sync</span>
            </span>
          </p>
        </div>
      </div>

      <header className={`custom-header ${isScrolled ? 'scrolled' : ''}`}>
        <div className="header-container">
          
          {/* LEFT: Hamburger Menu + Transparent Image Logo */}
          <div className="header-left">
            <button 
              className="mobile-toggle" 
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
            >
              {isMobileMenuOpen ? (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18"></line>
                  <line x1="6" y1="6" x2="18" y2="18"></line>
                </svg>
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="3" y1="12" x2="21" y2="12"></line>
                  <line x1="3" y1="6" x2="21" y2="6"></line>
                  <line x1="3" y1="18" x2="16" y2="18"></line>
                </svg>
              )}
            </button>

            <Link to="/" className="logo">
              <img
                src={transparentLogoSrc}
                alt="AmazonMap AI"
                className="logo-img"
              />
            </Link>
          </div>

          {/* MIDDLE: Desktop Nav Links */}
          <nav className={`nav-links ${isMobileMenuOpen ? 'mobile-active' : ''}`}>
            <ul>
              <li>
                <Link to="/" onClick={() => setIsMobileMenuOpen(false)}>
                  Home
                </Link>
              </li>
              
              <li>
                <Link to="/how-it-works" onClick={() => setIsMobileMenuOpen(false)}>
                  How it works
                </Link>
              </li>

              <li className={`dropdown ${isFeaturesOpen ? 'mobile-open' : ''}`}>
                <span 
                  className="dropbtn" 
                  onClick={() => setIsFeaturesOpen(!isFeaturesOpen)}
                >
                  Features 
                  {isFeaturesOpen ? (
                    <ChevronUp size={15} strokeWidth={2.3} />
                  ) : (
                    <ChevronDown size={15} strokeWidth={2.3} />
                  )}
                </span>

                <div className="dropdown-content">
                  {DASHBOARD_FEATURES.map((item) => (
                    <Link
                      key={item.path}
                      to={isAuthenticated ? item.path : '/auth'}
                      state={{ from: item.path }}
                      onClick={() => {
                        setIsFeaturesOpen(false);
                        setIsMobileMenuOpen(false);
                      }}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </li>

              <li>
                <a href="/#services" onClick={handleServicesClick}>
                  Services
                </a>
              </li>
            </ul>
          </nav>

          {/* RIGHT: Auth-Aware Action Area */}
          <div className="auth-buttons">
            {isAuthenticated ? (
              <div className="user-menu-wrapper" ref={profileMenuRef}>
                <button
                  type="button"
                  className="user-avatar-btn"
                  aria-label="Account menu"
                  aria-expanded={isProfileMenuOpen}
                  onClick={() => setIsProfileMenuOpen((prev) => !prev)}
                >
                  {initials}
                </button>

                {isProfileMenuOpen && (
                  <div className="user-dropdown-menu" role="menu">
                    <div className="user-dropdown-info">
                      <strong>{displayName}</strong>
                      {displayEmail && <span>{displayEmail}</span>}
                    </div>
                    <div className="user-dropdown-divider" />
                    <button
                      type="button"
                      className="user-dropdown-logout"
                      role="menuitem"
                      onClick={handleLogout}
                    >
                      <LogOut size={15} strokeWidth={2.2} />
                      <span>Logout</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link to="/auth" className="btn-login">
                  Log in
                </Link>
                <Link to="/auth" className="btn-signin">
                  Get Started
                </Link>
              </>
            )}
          </div>

        </div>
      </header>
    </>
  );
};

export default Header;