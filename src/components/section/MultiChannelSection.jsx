import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Cpu } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import shopifyLogo from '../../assets/shopify-logo.png';
import amazonLogo from '../../assets/amazon-logo.png';
import './MultiChannelSection.css';

const SILKY_EASE = [0.16, 1, 0.3, 1];

const gpuLayerStyle = {
  willChange: 'transform, opacity',
  backfaceVisibility: 'hidden',
  WebkitBackfaceVisibility: 'hidden',
};

const contentContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.18,
      delayChildren: 0.1,
    },
  },
};

const contentItemVariants = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.85,
      ease: SILKY_EASE,
    },
  },
};

// MultiChannelSection Component
const MultiChannelSection = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const handleExploreEngine = () => {
    const targetPath = '/dashboard/mapping';
    if (isAuthenticated) {
      navigate(targetPath);
    } else {
      navigate('/auth', { state: { from: targetPath } });
    }
  };

// Render the MultiChannelSection with floating cards and staggered text animation
  return (
    <section className="multichannel-section">
      <div className="multichannel-container">
        
        {/* Left Side: Floating Cards Visual (Untouched) */}
        <div className="multichannel-visual">
          <div className="floating-card card-1">
            <div className="card-top-icon">
              <img src={shopifyLogo} alt="Shopify" className="mc-brand-logo" />
            </div>
            <div className="bar short"></div>
            <div className="bar medium"></div>
            <div className="bar long"></div>
          </div>

          <div className="floating-card card-2 main-card">
            <div className="card-top-icon ai-icon">
              <div className="mc-ai-badge">
                <Cpu size={24} strokeWidth={2.2} />
              </div>
            </div>
            <div className="bar medium"></div>
            <div className="bar long"></div>
          </div>

          <div className="floating-card card-3">
            <div className="card-top-icon">
              <img src={amazonLogo} alt="Amazon" className="mc-brand-logo" />
            </div>
            <div className="bar short"></div>
            <div className="bar long"></div>
          </div>
        </div>

        {/* Right Side: Smooth Staggered Text Animation */}
        <motion.div
          className="multichannel-content"
          variants={contentContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.3 }}
        >
          <motion.h2 style={gpuLayerStyle} variants={contentItemVariants}>
            Seamlessly Sync Shopify Inventory to Amazon Using Qwen-QLora AI
          </motion.h2>

          <motion.p style={gpuLayerStyle} variants={contentItemVariants}>
            Scale your e-commerce business effortlessly. Our advanced <strong>Qwen-QLora AI model</strong> automatically optimizes your product descriptions, maps categories, and eliminates schema errors, allowing you to list products in bulk from Shopify straight to Amazon in seconds.
          </motion.p>

          <motion.div style={gpuLayerStyle} variants={contentItemVariants}>
            <motion.button
              type="button"
              className="mc-action-btn"
              onClick={handleExploreEngine}
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
            >
              Explore AI Listing Engine
            </motion.button>
          </motion.div>
        </motion.div>

      </div>
    </section>
  );
};

export default MultiChannelSection;