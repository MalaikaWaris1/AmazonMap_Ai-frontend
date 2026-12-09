import React, { memo } from "react";
import { motion, useReducedMotion } from "framer-motion";
import "./StepCardAnimator.css";

const ACCENT_LABELS = {
  shopify: "Shopify Sync Pipeline",
  amazon: "Amazon SP-API Engine",
  hybrid: "AmazonMap AI Workspace",
};

/**
 * Motion-docs style scroll-triggered reveal:
 * card rises from below with a bouncy spring and settles with a slight tilt.
 * @param {"shopify" | "amazon" | "hybrid"} accent
 * @param {number} tilt  final rotation in degrees (0 = perfectly straight, -10 = like Motion docs)
 */
const StepCardAnimator = ({
  children,
  accent = "hybrid",
  tilt = -3,
  className = "",
}) => {
  const reduceMotion = useReducedMotion();

  const cardVariants = {
    offscreen: reduceMotion ? { y: 0, rotate: 0 } : { y: 260, rotate: 8 },
    onscreen: {
      y: 0,
      rotate: reduceMotion ? 0 : tilt,
      transition: reduceMotion
        ? { duration: 0 }
        : { type: "spring", bounce: 0.4, duration: 0.9 },
    },
  };

  return (
    <motion.div
      className={`step-anim-stage ${className}`}
      initial="offscreen"
      whileInView="onscreen"
      viewport={{ once: false, amount: 0.3 }}
    >
      <div className={`step-anim-backdrop is-${accent}`} aria-hidden="true">
        <div className="step-anim-grid-pattern" />
        <div className={`step-anim-splash is-${accent}`} />
      </div>

      <motion.div
        className="step-anim-card"
        variants={cardVariants}
        whileHover={
          reduceMotion
            ? undefined
            : {
                y: -8,
                rotate: 0,
                scale: 1.01,
                transition: { type: "spring", stiffness: 300, damping: 22 },
              }
        }
      >
        <div className="step-anim-chrome" aria-hidden="true">
          <div className="step-anim-dots">
            <span />
            <span />
            <span />
          </div>
          <span className="step-anim-pill">
            {ACCENT_LABELS[accent] || ACCENT_LABELS.hybrid}
          </span>
        </div>

        <div className="step-anim-media">{children}</div>
      </motion.div>
    </motion.div>
  );
};

export default memo(StepCardAnimator);