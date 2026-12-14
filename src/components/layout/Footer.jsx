import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import './Footer.css';
import myGraphic from '../../assets/img6.jpg'; 

// Popup content for About, Privacy, Terms, Confidentiality, and Security sections
const POPUP_CONTENT = {
  about: {
    eyebrow: 'OUR MISSION & STORY',
    titleMain: 'About',
    titleAccent: 'AmazonMapAi',
    subtitle: 'Bridging Shopify agility with Amazon marketplace precision through explainable AI.',
    sections: [
      {
        heading: '1. Who We Are',
        body: 'AmazonMapAi is an AI-native catalog orchestration platform built for modern e-commerce brands scaling from Shopify to Amazon without manual spreadsheet bottlenecks.',
      },
      {
        heading: '2. Explainable Qwen-QLora Intelligence',
        body: 'Unlike black-box automation tools, our fine-tuned Qwen-QLora engine maps attributes, enriches product titles, and displays clear confidence scores with full seller sign-off.',
      },
      {
        heading: '3. Built for Zero-Error Scale',
        body: 'From real-time inventory synchronization to pre-submission Amazon SP-API schema validation, every workflow is engineered to protect your seller account health.',
      },
    ],
  },
  privacy: {
    eyebrow: 'TRANSPARENCY & CONTROL',
    titleMain: 'Privacy',
    titleAccent: 'Policy',
    subtitle: 'Effective Date: December 2026 • How AmazonMapAi collects, protects, and respects your data.',
    sections: [
      {
        heading: '1. Information We Collect',
        body: 'We collect only the account credentials, store identifiers, and product catalog metadata strictly required to synchronize, validate, and publish your Shopify and Amazon listings.',
      },
      {
        heading: '2. How We Use Your Data',
        body: 'Your catalog data is processed solely to perform schema mapping, rule-based transformations, compliance checks, and live inventory synchronization on your behalf.',
      },
      {
        heading: '3. Your Ownership & Control',
        body: 'You retain 100% ownership of your product feeds, pricing rules, and store records, and may export or permanently delete your workspace data at any time.',
      },
    ],
  },
  terms: {
    eyebrow: 'PLATFORM AGREEMENT',
    titleMain: 'Terms of',
    titleAccent: 'Service',
    subtitle: 'Effective Date: December 2026 • Clear guidelines for operating on AmazonMapAi.',
    sections: [
      {
        heading: '1. Authorized Store Connections',
        body: 'By connecting a Shopify store or Amazon Seller Central account, you confirm that you hold administrative authority to manage listings, pricing, and inventory for those accounts.',
      },
      {
        heading: '2. Human-in-the-Loop Sign-Off',
        body: 'While our AI automates attribute mapping and schema validation, sellers remain responsible for final review and approval before pushing listings live to Amazon.',
      },
      {
        heading: '3. Fair Use & Platform Reliability',
        body: 'AmazonMapAi maintains high-availability sync pipelines and reserves the right to rate-limit abusive automated requests to ensure consistent speed for all merchants.',
      },
    ],
  },
  confidentiality: {
    eyebrow: 'ZERO-LEAKAGE GUARANTEE',
    titleMain: 'Data',
    titleAccent: 'Confidentiality',
    subtitle: 'Your proprietary pricing, supplier SKUs, and catalog strategies stay strictly yours.',
    sections: [
      {
        heading: '1. Strict Tenant Isolation',
        body: 'Every merchant workspace operates inside an isolated data boundary so your product margins, inventory buffers, and custom transformation rules are never accessible to other users.',
      },
      {
        heading: '2. No Cross-Merchant AI Training',
        body: 'Your private catalog records, sales velocity, and proprietary descriptions are never shared, sold, or used to train public third-party AI models.',
      },
      {
        heading: '3. Complete Audit Accountability',
        body: 'Every catalog edit, AI mapping suggestion, and seller sign-off action is logged in an immutable audit trail visible exclusively to authorized members of your team.',
      },
    ],
  },
  security: {
    eyebrow: 'SAFE & RELIABLE',
    titleMain: 'Security',
    titleAccent: 'Compliance',
    subtitle: 'Simple, built-in safeguards to keep your workspace and listings protected.',
    sections: [
      {
        heading: '1. Protected Account Access',
        body: 'All dashboard modules and catalog tools are protected behind user authentication, ensuring only signed-in users can access their workspace.',
      },
      {
        heading: '2. Seller Approval Before Publishing',
        body: 'Your system keeps you in full control—no listing goes live without your final review and sign-off.',
      },
      {
        heading: '3. Safe & Validated Listings',
        body: 'Built-in schema checks verify your product details beforehand so your Amazon seller account stays safe from common listing errors.',
      },
    ],
  },
};

const Footer = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [activeModalKey, setActiveModalKey] = useState(null);

  const activeModal = activeModalKey ? POPUP_CONTENT[activeModalKey] : null;

  // Lock background scroll & support Escape key when popup is open
  useEffect(() => {
    if (!activeModalKey) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setActiveModalKey(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeModalKey]);

  // Authentication must before opening any module
  const handleProtectedModule = (targetPath) => {
    if (isAuthenticated) {
      navigate(targetPath);
    } else {
      navigate('/auth', { state: { from: targetPath } });
    }
  };

  // Smooth scroll to homepage sections (e.g. #services, #workflow)
  const handleSectionNavigate = (sectionId) => {
    const targetEl = document.getElementById(sectionId);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'smooth' });
    } else {
      navigate(`/#${sectionId}`);
    }
  };

  // Navigate to separate page (e.g. /how-it-works)
  const handlePageNavigate = (routePath) => {
    navigate(routePath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <>
      <footer className="footer-section">
        {/* Floating Call-to-Action Card */}
        <div className="footer-card-wrapper">
          <div className="footer-cta-card">
            
            {/* Left Side: Text and Button (Aligned vertically) */}
            <div className="footer-cta-content">
              <h2>Transform Shopify to Amazon with AI</h2>
              <p>Automate mapping, schema validation, and live syncing with 99.9% accuracy.</p>
              <button
                type="button"
                className="footer-cta-btn"
                onClick={() => handleProtectedModule('/dashboard/import')}
              >
                Start free  <span className="arrow">→</span>
              </button>
            </div>

            {/* Right Side: Circular Curved Image */}
            <div className="footer-cta-graphic">
              <img src={myGraphic} alt="AI Mapping Graphic" className="cta-circular-img" />
            </div>

          </div>
        </div>

        {/* Main Footer Content */}
        <div className="footer-main">
          <div className="footer-container">
            
            {/* Column 1: Brand Info */}
            <div className="footer-col brand-col">
              <div className="footer-logo">
                <span className="logo-icon">A</span>
                <h3>AmazonMap<span className="logo-highlight">Ai</span></h3>
              </div>
              <p className="footer-desc">
                The ultimate explainable AI pipeline to turn your Shopify product catalogs into fully optimized Amazon listings.
              </p>
              <div className="system-status">
                <span className="status-dot"></span> All Systems Operational
              </div>
            </div>

            {/* Column 2: Navigation Links */}
            <div className="footer-col">
              <h4>Navigation</h4>
              <ul>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleSectionNavigate('services')}
                  >
                    Services
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => setActiveModalKey('about')}
                  >
                    About Us
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handlePageNavigate('/how-it-works')}
                  >
                    How it works
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleSectionNavigate('workflow')}
                  >
                    Workflow
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 3: Features (Authentication Required Before Modules) */}
            <div className="footer-col">
              <h4>Features</h4>
              <ul>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleProtectedModule('/dashboard/mapping')}
                  >
                    AI Data Mapping
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleProtectedModule('/dashboard/transform')}
                  >
                    Rule Transformation
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleProtectedModule('/dashboard/validate')}
                  >
                    Amazon Schema Validation
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => handleProtectedModule('/dashboard/review')}
                  >
                    Live Sync Status
                  </button>
                </li>
              </ul>
            </div>

            {/* Column 4: Legal & Trust (Professional Popup Modals) */}
            <div className="footer-col">
              <h4>Legal & Trust</h4>
              <ul>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => setActiveModalKey('privacy')}
                  >
                    Privacy Policy
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => setActiveModalKey('terms')}
                  >
                    Terms of Service
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => setActiveModalKey('confidentiality')}
                  >
                    Data Confidentiality
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="footer-link-btn"
                    onClick={() => setActiveModalKey('security')}
                  >
                    Security Compliance
                  </button>
                </li>
              </ul>
            </div>

          </div>

          {/* Subfooter (Bottom Line) */}
          <div className="subfooter">
            <div className="footer-container subfooter-flex">
              <p>© 2026 AmazonMap_Ai. All rights reserved.</p>
              <div className="subfooter-links">
                <p>AI-powered Amazon listing.</p>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* Full-Screen Split Modal Popup (Blocks Background Visibility) */}
      {activeModal && (
        <div
          className="legal-modal-backdrop"
          onClick={() => setActiveModalKey(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="legal-modal-heading"
        >
          <div
            className="legal-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="legal-modal-close"
              onClick={() => setActiveModalKey(null)}
              aria-label="Close popup"
            >
              <X size={20} strokeWidth={2} />
            </button>

            {/* Left Curved Split Panel (Services Dancing Script Heading Style) */}
            <div className="legal-modal-left">
              <span className="legal-modal-eyebrow">{activeModal.eyebrow}</span>
              <h2 id="legal-modal-heading" className="legal-modal-title">
                {activeModal.titleMain}{' '}
                <span>{activeModal.titleAccent}</span>
              </h2>
              <p className="legal-modal-left-desc">{activeModal.subtitle}</p>
              <div className="legal-modal-seal">
                <ShieldCheck size={16} strokeWidth={2.2} />
                <span>AmazonMapAi Verified</span>
              </div>
            </div>

            {/* Right Scrollable Policy / Info Panel */}
            <div className="legal-modal-right">
              {activeModal.sections.map((sec, idx) => (
                <div key={idx} className="legal-modal-block">
                  <h3>{sec.heading}</h3>
                  <p>{sec.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default Footer;