import React from 'react';
import StepCardAnimator from './StepCardAnimator';
import step2Image from '../../assets/i1.png';
// import blobTexture from '../../assets/blob-texture.png';
import './Step2Shopify.css';

// Step2Shopify component that describes the Shopify connection and data cleaning process
export default function Step2Shopify() {
  return (
    <section className="wk-section wk-step wk-step--shopify wk-step--reverse" id="step-2">
      {/* <img src={blobTexture} alt="" className="wk-texture-blob" aria-hidden="true" /> */}
      <div className="wk-abstract-blob"></div>
      <div className="wk-abstract-blob-2"></div>

      <div className="wk-container wk-step__grid wk-mobile-split">
        {/* TEXT SECTION */}
        <div className="wk-step__copy">
          <p className="wk-eyebrow-num">02 — Shopify</p>
          <h2 className="wk-heading wk-step__title">Connection &amp; data cleaning</h2>
          <p className="wk-body">
            Products are pulled through the Shopify Admin GraphQL API
            (<code>GET /admin/api/{'{api_version}'}/products.json</code>) and
            passed through a cleaning stage built on Cheerio, Lodash and
            Pydantic before anything touches the mapping layer.
          </p>
          <ul className="wk-step__bullets">
            <li>Remove whitespace and normalize formatting</li>
            <li>Standardize units of measurement</li>
            <li>Detect missing values</li>
            <li>Find duplicates and reconcile SKUs</li>
            <li>Preserve original source values for traceability</li>
          </ul>
          <p className="wk-step__flow-text">
            Results surface in a Data-Health Dashboard so sellers can see
            exactly what was changed and why.
          </p>
        </div>

        {/* IMAGE SECTION */}
        <div className="wk-step__media">
          <StepCardAnimator accent="shopify">
            <img
              src={step2Image}
              alt="Data-Health Dashboard showing cleaned Shopify product data"
              draggable="false"
            />
          </StepCardAnimator>
        </div>
      </div>
    </section>
  );
}