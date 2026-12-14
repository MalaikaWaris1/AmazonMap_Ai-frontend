import React from 'react';
import StepCardAnimator from './StepCardAnimator';
import step6Image from '../../assets/i6.png';
import './Step6AmazonPublish.css';

// Step6AmazonPublish component that describes the Amazon publish process and error repair loop
export default function Step6AmazonPublish() {
  return (
    <section className="wk-section wk-step wk-step--amazon wk-step--reverse" id="step-6">
      <div className="wk-abstract-blob"></div>
      <div className="wk-abstract-blob-2"></div>

      <div className="wk-container wk-step__grid wk-mobile-split">
        {/* Text Section */}
        <div className="wk-step__copy">
          <p className="wk-eyebrow-num">06 — Amazon</p>
          <h2 className="wk-heading wk-step__title">Publish &amp; the error repair loop</h2>
          <p className="wk-body">
            Valid products are submitted through the Amazon SP-API, with
            all internal metadata stripped out before submission.
          </p>
          <p className="wk-body">
            Listings Amazon rejects don't dead-end — they enter an Error
            Repair Loop for correction, re-derivation from the original
            Shopify data, or a targeted question back to the seller, then
            re-enter the pipeline for resubmission.
          </p>
        </div>

        {/* Image Section */}
        <div className="wk-step__media">
          <StepCardAnimator accent="amazon">
            <img
              src={step6Image}
              alt="Amazon publish queue with the error repair loop"
              draggable="false"
            />
          </StepCardAnimator>
        </div>
      </div>
    </section>
  );
}