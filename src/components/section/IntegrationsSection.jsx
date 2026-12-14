import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, Cpu } from 'lucide-react';
import './IntegrationSection.css';

// Card preview images
import shopifyImg from '../../assets/shopify-card-img.jpg';
import aiImg from '../../assets/ai-card-img.jpg';
import amazonImg from '../../assets/amazon-card-img.jpg';

// Real platform icons from assets
import shopifyLogo from '../../assets/shopify-logo.png';
import amazonLogo from '../../assets/amazon-logo.png';

const SILKY_EASE = [0.16, 1, 0.3, 1];

const gpuStyle = {
  willChange: 'transform, opacity',
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
};

const headerContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.16,
      delayChildren: 0.08,
    },
  },
};

const headerItemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.85,
      ease: SILKY_EASE,
    },
  },
};

const tabContentVariants = {
  enter: (direction) => ({
    opacity: 0,
    x: direction >= 0 ? 24 : -24,
  }),
  center: {
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.55,
      ease: SILKY_EASE,
      staggerChildren: 0.08,
      delayChildren: 0.06,
    },
  },
  exit: (direction) => ({
    opacity: 0,
    x: direction >= 0 ? -24 : 24,
    transition: {
      duration: 0.35,
      ease: SILKY_EASE,
    },
  }),
};

const checkItemVariants = {
  enter: { opacity: 0, x: 12 },
  center: {
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.45,
      ease: SILKY_EASE,
    },
  },
};

const visualVariants = {
  enter: (direction) => ({
    opacity: 0,
    scale: 0.96,
    x: direction >= 0 ? 20 : -20,
  }),
  center: {
    opacity: 1,
    scale: 1,
    x: 0,
    transition: {
      duration: 0.6,
      ease: SILKY_EASE,
    },
  },
  exit: (direction) => ({
    opacity: 0,
    scale: 0.97,
    x: direction >= 0 ? -20 : 20,
    transition: {
      duration: 0.35,
      ease: SILKY_EASE,
    },
  }),
};
// Main IntegrationsSection Component
const IntegrationsSection = () => {
  const [[activeTab, direction], setTabState] = useState([0, 0]);

  const handleTabSelect = (nextIndex) => {
    if (nextIndex === activeTab) return;
    const nextDirection = nextIndex > activeTab ? 1 : -1;
    setTabState([nextIndex, nextDirection]);
  };

  const integrationData = [
    {
      id: 0,
      title: 'Shopify Store Integration',
      tag: 'Source Platform',
      textTagClass: 'shopify-text',
      description:
        'Instant product import, variant syncing, and automated order fulfillment tracking directly from your Shopify backend with zero manual data entry.',
      checks: [
        'Real-time inventory mapping',
        'Bulk product import in seconds',
        'Multi-location stock tracking',
      ],
      imageSrc: shopifyImg,
    },
    {
      id: 1,
      title: 'Qwen-QLora AI Core Engine',
      tag: 'Core Intelligence',
      textTagClass: 'ai-text',
      description:
        'Our fine-tuned LLM pipeline handles deep data mapping, custom rule transformations, and strict schema validation to optimize your listings automatically.',
      checks: [
        'Zero-error schema structuring',
        'Intelligent category matching',
        'Automated SEO title optimization',
      ],
      imageSrc: aiImg,
    },
    {
      id: 2,
      title: 'Amazon Seller Central',
      tag: 'Destination Marketplace',
      textTagClass: 'amazon-text',
      description:
        'Publish perfectly formatted listings straight to Amazon. Manage buy-box tracking, pricing multipliers, and FBA/FBM inventory matching seamlessly.',
      checks: [
        'Automated compliance checks',
        'Instant live sync across channels',
        'Buy-box tracking & alerts',
      ],
      imageSrc: amazonImg,
    },
  ];

  const currentItem = integrationData[activeTab];
  
// Render the IntegrationsSection with header, pill navigation, and dynamic content card
  return (
    <section className="integrations-section">
      <div className="integrations-container">
        {/* Header */}
        <motion.div
          className="integrations-header"
          variants={headerContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.3 }}
        >
          <motion.span
            className="integrations-badge"
            style={gpuStyle}
            variants={headerItemVariants}
          >
            POWERFUL ECOSYSTEM
          </motion.span>
          <motion.h2 style={gpuStyle} variants={headerItemVariants}>
            Connected with Your Favorite <span>Platforms</span>
          </motion.h2>
          <motion.p style={gpuStyle} variants={headerItemVariants}>
            Seamlessly bridge your Shopify store and Amazon marketplace through
            our advanced Qwen-QLora AI automation pipeline.
          </motion.p>
        </motion.div>

        {/* Pill Navigation Bar */}
        <motion.div
          className="pill-tabs-wrapper"
          style={gpuStyle}
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{ duration: 0.8, delay: 0.15, ease: SILKY_EASE }}
        >
          <div className="pill-tabs-container">
            <button
              type="button"
              className={`pill-btn ${activeTab === 0 ? 'active' : ''}`}
              onClick={() => handleTabSelect(0)}
            >
              <img
                src={shopifyLogo}
                alt=""
                aria-hidden="true"
                className="pill-brand-icon"
              />
              <span>Shopify Store</span>
            </button>
            <button
              type="button"
              className={`pill-btn ${activeTab === 1 ? 'active' : ''}`}
              onClick={() => handleTabSelect(1)}
            >
              <Cpu size={16} strokeWidth={2.3} className="pill-ai-icon" />
              <span>Qwen-QLora AI</span>
            </button>
            <button
              type="button"
              className={`pill-btn ${activeTab === 2 ? 'active' : ''}`}
              onClick={() => handleTabSelect(2)}
            >
              <img
                src={amazonLogo}
                alt=""
                aria-hidden="true"
                className="pill-brand-icon"
              />
              <span>Amazon Central</span>
            </button>

            <motion.div
              className="active-pill-indicator"
              style={gpuStyle}
              animate={{ x: `${activeTab * 100}%` }}
              transition={{
                type: 'spring',
                stiffness: 240,
                damping: 26,
                mass: 0.9,
              }}
            />
          </div>
        </motion.div>

        {/* Dynamic Content Card */}
        <motion.div
          className="integration-display-card"
          style={gpuStyle}
          initial={{ opacity: 0, y: 28 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.85, delay: 0.2, ease: SILKY_EASE }}
        >
          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={`content-${activeTab}`}
              className="display-content"
              style={gpuStyle}
              custom={direction}
              variants={tabContentVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <span className={`flow-tag ${currentItem.textTagClass}`}>
                {currentItem.tag}
              </span>
              <h3>{currentItem.title}</h3>
              <p>{currentItem.description}</p>

              <ul className="flow-checks">
                {currentItem.checks.map((check, index) => (
                  <motion.li key={index} variants={checkItemVariants}>
                    <CheckCircle2
                      size={16}
                      strokeWidth={2.4}
                      className="check-icon-svg"
                    />
                    <span>{check}</span>
                  </motion.li>
                ))}
              </ul>
            </motion.div>
          </AnimatePresence>

          <AnimatePresence mode="wait" custom={direction}>
            <motion.div
              key={`visual-${activeTab}`}
              className="display-visual"
              style={gpuStyle}
              custom={direction}
              variants={visualVariants}
              initial="enter"
              animate="center"
              exit="exit"
            >
              <img
                src={currentItem.imageSrc}
                alt="Platform Preview"
                className="visual-preview-img"
                draggable="false"
              />

              <div className="live-status-badge">
                <span className="pulsing-dot"></span> Active Pipeline
              </div>
            </motion.div>
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
};

export default IntegrationsSection;