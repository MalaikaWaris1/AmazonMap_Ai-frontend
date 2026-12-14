import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Store,
  Sparkles,
  Cpu,
  SlidersHorizontal,
  ShieldCheck,
  CloudUpload,
  ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import './Services.css';

// List of services with their details
const SERVICES_LIST = [
  {
    step: '01',
    title: 'Shopify Catalog Ingestion',
    description:
      'Pull products, variants, SKUs, and media directly from your Shopify store with zero manual CSV exports.',
    path: '/dashboard/import',
    tag: 'Shopify Source',
    accent: 'shopify',
    Icon: Store,
  },
  {
    step: '02',
    title: 'Catalog Hygiene & Audit',
    description:
      'Strip broken HTML tags, normalize units, and detect missing barcodes or incomplete attributes automatically.',
    path: '/dashboard/clean',
    tag: 'Data Quality',
    accent: 'shopify',
    Icon: Sparkles,
  },
  {
    step: '03',
    title: 'Qwen-QLora AI Mapping',
    description:
      'Map Shopify product structures to exact Amazon SP-API categories and attributes with explainable confidence scores.',
    path: '/dashboard/mapping',
    tag: 'AI Engine',
    accent: 'amazon',
    Icon: Cpu,
  },
  {
    step: '04',
    title: 'Rule-Based Transformation',
    description:
      'Apply automated currency conversion, title formatting, and inventory buffer rules tailored to Amazon standards.',
    path: '/dashboard/transform',
    tag: 'Smart Rules',
    accent: 'shopify',
    Icon: SlidersHorizontal,
  },
  {
    step: '05',
    title: 'Schema & Compliance Gate',
    description:
      'Validate every listing against strict Amazon marketplace schemas before submission to prevent rejection errors.',
    path: '/dashboard/validate',
    tag: 'Zero Errors',
    accent: 'amazon',
    Icon: ShieldCheck,
  },
  {
    step: '06',
    title: 'Seller Sign-Off & Publishing',
    description:
      'Compare Shopify originals against AI edits side-by-side, approve with audit trails, and publish live to Amazon.',
    path: '/dashboard/review',
    tag: 'Amazon Live',
    accent: 'amazon',
    Icon: CloudUpload,
  },
];

const SLOW_SILKY_EASE = [0.16, 1, 0.3, 1];

const gpuLayerStyle = {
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
      ease: SLOW_SILKY_EASE,
    },
  },
};

const gridContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.15,
      delayChildren: 0.15,
    },
  },
};

const cardItemVariants = {
  hidden: { opacity: 0, y: 28, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: {
      duration: 0.85,
      ease: SLOW_SILKY_EASE,
    },
  },
};
// Services Component
const Services = () => {
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const handleServiceClick = (targetPath) => {
    if (isAuthenticated) {
      navigate(targetPath);
    } else {
      navigate('/auth', { state: { from: targetPath } });
    }
  };

  // Render the Services section with header, 6-card grid, and interactive navigation
  return (
    <section id="services" className="services-section">
      <div className="services-glow services-glow--green" aria-hidden="true"></div>
      <div className="services-glow services-glow--orange" aria-hidden="true"></div>

      <div className="services-container">
        {/* Compact Section Header with Smooth Slow Reveal */}
        <motion.div
          className="services-header"
          variants={headerContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.3 }}
        >
          <motion.span
            className="services-eyebrow"
            style={gpuLayerStyle}
            variants={headerItemVariants}
          >
            END-TO-END CATALOG SERVICES
          </motion.span>
          <motion.h2
            className="services-script-title"
            style={gpuLayerStyle}
            variants={headerItemVariants}
          >
            Our <span>Services</span>
          </motion.h2>
          <motion.p
            className="services-subtitle"
            style={gpuLayerStyle}
            variants={headerItemVariants}
          >
            Everything required to clean, map, validate, and publish your Shopify inventory onto Amazon with complete transparency.
          </motion.p>
        </motion.div>

        {/* 6-Card Premium Grid with Slow Staggered Glide */}
        <motion.div
          className="services-grid"
          variants={gridContainerVariants}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
        >
          {SERVICES_LIST.map((service) => {
            const IconComponent = service.Icon;
            return (
              <motion.article
                key={service.step}
                className={`service-card is-${service.accent}`}
                style={gpuLayerStyle}
                variants={cardItemVariants}
                whileHover={{ y: -5 }}
                whileTap={{ scale: 0.99 }}
                transition={{ type: 'spring', stiffness: 260, damping: 24 }}
                onClick={() => handleServiceClick(service.path)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleServiceClick(service.path);
                  }
                }}
              >
                <div className="service-card-top">
                  <div className={`service-icon-box is-${service.accent}`}>
                    <IconComponent size={22} strokeWidth={2.2} />
                  </div>
                  <div className="service-meta-right">
                    <span className={`service-tag is-${service.accent}`}>
                      {service.tag}
                    </span>
                    <span className="service-step">{service.step}</span>
                  </div>
                </div>

                <div className="service-card-body">
                  <h3>{service.title}</h3>
                  <p>{service.description}</p>
                </div>

                <div className="service-card-footer">
                  <span className="service-cta">
                    Open Module <ArrowUpRight size={15} strokeWidth={2.3} />
                  </span>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      </div>
    </section>
  );
};

export default Services;