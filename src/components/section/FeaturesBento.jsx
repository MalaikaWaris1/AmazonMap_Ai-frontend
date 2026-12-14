import React, { memo, useEffect, useState } from "react";
import {
  motion,
  useMotionTemplate,
  useMotionValue,
} from "framer-motion";
import { CheckCircle2, SlidersHorizontal, Sparkles } from "lucide-react";
import "./FeaturesBento.css";

import img1 from "../../assets/img1.jpg";
import img2 from "../../assets/img2.jpg";
import img3 from "../../assets/img3.jpg";
import img4 from "../../assets/img4.jpg";
import shopifyLogo from "../../assets/shopify-logo.png";
import amazonLogo from "../../assets/amazon-logo.png";

// Validation checks for the Amazon Schema Validation card
const VALIDATION_CHECKS = [
  "SKU Format Validated",
  "Title Length Optimized",
  "Required Attributes Mapped",
  "Category Restrictions Checked",
  "Image Specifications Met",
];

const gridVariants = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.11,
    },
  },
};

const cardVariants = {
  hidden: { opacity: 0, y: 24 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      type: "spring",
      stiffness: 260,
      damping: 24,
    },
  },
};

// Reusable zero-rerender cursor spotlight card (no React state on mousemove = zero flicker)
function BentoSpotlightCard({
  className = "",
  glowColor = "rgba(150, 191, 72, 0.13)",
  children,
}) {
  const mouseX = useMotionValue(-300);
  const mouseY = useMotionValue(-300);

  const handleMouseMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    mouseX.set(e.clientX - rect.left);
    mouseY.set(e.clientY - rect.top);
  };

  const handleMouseLeave = () => {
    mouseX.set(-300);
    mouseY.set(-300);
  };

  const spotlightBg = useMotionTemplate`radial-gradient(320px circle at ${mouseX}px ${mouseY}px, ${glowColor}, transparent 75%)`;

// Render the card with a spotlight effect that follows the cursor
  return (
    <motion.div
      variants={cardVariants}
      whileHover={{ y: -5 }}
      transition={{ type: "spring", stiffness: 320, damping: 26 }}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`bento-card ${className}`}
    >
      <motion.div
        className="bento-cursor-spotlight"
        style={{ background: spotlightBg }}
        aria-hidden="true"
      />
      {children}
    </motion.div>
  );
}

const FeaturesBento = () => {
  const validationImages = [img1, img2, img3, img4];
  const [currentImg, setCurrentImg] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentImg((prev) => (prev + 1) % validationImages.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [validationImages.length]);
  
// Render the FeaturesBento section with animated cards and spotlight effects
  return (
    <section className="bento-section">
      <div className="bento-bg-glow shopify-glow" aria-hidden="true" />
      <div className="bento-bg-glow amazon-glow" aria-hidden="true" />

      <div className="bento-container">
        <motion.div
          className="bento-header"
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        >
          <h2>
            Everything you need to <span>Scale</span>
          </h2>
          <p>
            Powerful features packed in a beautifully simple, explainable AI
            pipeline.
          </p>
        </motion.div>

        <motion.div
          className="bento-grid"
          variants={gridVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.12 }}
        >
          {/* Card 1: AI Data Mapping */}
          <BentoSpotlightCard
            className="bento-wide card-mapping"
            glowColor="rgba(150, 191, 72, 0.14)"
          >
            <div className="card-content">
              <h3>AI Data Mapping</h3>
              <p>
                Intelligently map thousands of Shopify products to precise
                Amazon categories in seconds, not weeks.
              </p>
            </div>
            <div className="card-3d-visual">
              <div className="mapping-nodes float-layer-1">
                <motion.div
                  className="node shopify-node"
                  whileHover={{ scale: 1.07 }}
                  transition={{ type: "spring", stiffness: 350, damping: 20 }}
                >
                  <img
                    src={shopifyLogo}
                    alt="Shopify"
                    className="node-brand-img"
                    draggable="false"
                  />
                </motion.div>
                <div className="line" />
                <motion.div
                  className="node ai-node"
                  whileHover={{ scale: 1.09, rotate: 6 }}
                  transition={{ type: "spring", stiffness: 350, damping: 20 }}
                >
                  <Sparkles size={15} strokeWidth={2.3} />
                  <span>AI</span>
                </motion.div>
                <div className="line" />
                <motion.div
                  className="node amazon-node"
                  whileHover={{ scale: 1.07 }}
                  transition={{ type: "spring", stiffness: 350, damping: 20 }}
                >
                  <img
                    src={amazonLogo}
                    alt="Amazon"
                    className="node-brand-img"
                    draggable="false"
                  />
                </motion.div>
              </div>
            </div>
          </BentoSpotlightCard>

          {/* Card 2: Amazon Schema Validation */}
          <BentoSpotlightCard
            className="bento-tall card-validation"
            glowColor="rgba(255, 153, 0, 0.13)"
          >
            <div className="card-content">
              <h3>Amazon Schema Validation</h3>
              <p>
                Pre-validate your listings against Amazon&apos;s strict
                requirements to guarantee zero upload errors.
              </p>
            </div>

            <div className="card-3d-visual validation-visual">
              {/* Flicker-free smooth slideshow */}
              <div className="validation-slideshow float-layer-1">
                {validationImages.map((img, index) => (
                  <img
                    key={index}
                    src={img}
                    alt={`Validation Mockup ${index + 1}`}
                    draggable="false"
                    className={`validation-img ${
                      index === currentImg ? "active" : ""
                    }`}
                  />
                ))}
              </div>

              {/* Glassmorphic SKU Validation Stack with 5 fields */}
              <div className="validation-stack float-layer-2">
                {VALIDATION_CHECKS.map((label, idx) => (
                  <motion.div
                    key={label}
                    className="validate-box glass-effect"
                    initial={{ opacity: 0, x: -12 }}
                    whileInView={{ opacity: 1, x: 0 }}
                    viewport={{ once: true }}
                    transition={{
                      delay: 0.15 + idx * 0.06,
                      duration: 0.35,
                      ease: "easeOut",
                    }}
                  >
                    <CheckCircle2 size={14} className="check-icon" />
                    <span className="val-text">{label}</span>
                  </motion.div>
                ))}
              </div>
            </div>
          </BentoSpotlightCard>

          {/* Card 3: Rule Transformation */}
          <BentoSpotlightCard
            className="card-rules"
            glowColor="rgba(255, 153, 0, 0.14)"
          >
            <div className="card-content">
              <h3>Rule Transformation</h3>
              <p>
                Apply custom logic to adjust pricing, titles, and inventory
                buffers automatically.
              </p>
            </div>
            <div className="card-3d-visual">
              <motion.div
                className="rule-flow-pill float-layer-2"
                whileHover={{ scale: 1.04 }}
                transition={{ type: "spring", stiffness: 320, damping: 22 }}
              >
                <img
                  src={shopifyLogo}
                  alt="Shopify"
                  className="rule-mini-logo"
                  draggable="false"
                />
                <span className="rule-arrow">→</span>
                <div className="rule-engine-chip">
                  <SlidersHorizontal size={16} strokeWidth={2.3} />
                  <span>Rules</span>
                </div>
                <span className="rule-arrow">→</span>
                <img
                  src={amazonLogo}
                  alt="Amazon"
                  className="rule-mini-logo"
                  draggable="false"
                />
              </motion.div>
            </div>
          </BentoSpotlightCard>

          {/* Card 4: Live Sync Status */}
          <BentoSpotlightCard
            className="card-sync"
            glowColor="rgba(150, 191, 72, 0.15)"
          >
            <div className="card-content">
              <h3>Live Sync Status</h3>
              <p>
                Real-time updates keep your Shopify and Amazon inventory
                perfectly in sync.
              </p>
            </div>
            <div className="card-3d-visual">
              <motion.div
                className="sync-badge float-layer-2"
                whileHover={{ scale: 1.05 }}
                transition={{ type: "spring", stiffness: 320, damping: 22 }}
              >
                <span className="live-dot" /> LIVE
              </motion.div>
            </div>
          </BentoSpotlightCard>
        </motion.div>
      </div>
    </section>
  );
};

export default memo(FeaturesBento);