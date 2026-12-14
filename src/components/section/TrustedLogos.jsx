import React, { memo } from "react";
import shopifyIcon from "../../assets/shopify-logo.png";
import amazonIcon from "../../assets/amazon-logo.png";
import "./TrustedLogos.css";

const TOP_ROW_ITEMS = [
  { name: "Shopify Catalog Sync", icon: shopifyIcon, brand: "shopify" },
  { name: "Amazon SP-API Mapping", icon: amazonIcon, brand: "amazon" },
  { name: "Rule-Based Transformation", icon: shopifyIcon, brand: "shopify" },
  { name: "Amazon Schema Validation", icon: amazonIcon, brand: "amazon" },
  { name: "Seller Review & Sign-Off", icon: shopifyIcon, brand: "shopify" },
  { name: "Direct Amazon Publishing", icon: amazonIcon, brand: "amazon" },
];

const BOTTOM_ROW_ITEMS = [
  { name: "Amazon Seller Central", icon: amazonIcon, brand: "amazon" },
  { name: "Shopify Product Feeds", icon: shopifyIcon, brand: "shopify" },
  { name: "Automated Attribute Normalization", icon: amazonIcon, brand: "amazon" },
  { name: "Zero-Error Listing Compliance", icon: shopifyIcon, brand: "shopify" },
  { name: "Real-Time Import Products", icon: amazonIcon, brand: "amazon" },
  { name: "Explainable AI Catalog Engine", icon: shopifyIcon, brand: "shopify" },
];

// TrustedLogos Component
const TrustedLogos = () => {
  return (
    <section
      className="trusted-section"
      aria-label="Shopify and Amazon Workflow Highlights"
    >
      <div className="slider-wrapper">
        {/* Soft Left & Right Edge Fades */}
        <div className="fade-left" aria-hidden="true" />
        <div className="fade-right" aria-hidden="true" />

        {/* ROW 1: Primary Crisp Marquee (Scrolls Left) */}
        <div className="marquee-row marquee-row--primary">
          <div className="logos-track track-left">
            {[...TOP_ROW_ITEMS, ...TOP_ROW_ITEMS].map((item, index) => (
              <div
                key={`top-${index}`}
                className={`logo-item is-${item.brand}`}
              >
                <img
                  src={item.icon}
                  alt=""
                  aria-hidden="true"
                  className="brand-icon"
                  draggable="false"
                />
                <span className="logo-text">{item.name}</span>
                <span className="ticker-diamond" aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>

        {/* ROW 2: Subtle Secondary Marquee (Scrolls Right) */}
        <div className="marquee-row marquee-row--secondary">
          <div className="logos-track track-right">
            {[...BOTTOM_ROW_ITEMS, ...BOTTOM_ROW_ITEMS].map((item, index) => (
              <div
                key={`bot-${index}`}
                className={`logo-item is-${item.brand}`}
              >
                <img
                  src={item.icon}
                  alt=""
                  aria-hidden="true"
                  className="brand-icon brand-icon--muted"
                  draggable="false"
                />
                <span className="logo-text logo-text--muted">{item.name}</span>
                <span
                  className="ticker-diamond ticker-diamond--green"
                  aria-hidden="true"
                />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default memo(TrustedLogos);