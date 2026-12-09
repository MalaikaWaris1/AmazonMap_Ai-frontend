import React, { useState } from 'react';
import { Headphones } from 'lucide-react';
import shopifyLogo from '../../assets/shopify-logo.png';
import amazonLogo from '../../assets/amazon-logo.png';
import './FAQSection.css';

const FAQSection = () => {
  const [activeIndex, setActiveIndex] = useState(null);
  // View More / View Less toggle state
  const [showAll, setShowAll] = useState(false);

  // Full FAQ list (Pehle 4 default dikhenge, baqi "View More" par)
  const faqs = [
    {
      question: "How does Qwen-QLora AI map Shopify products to Amazon categories?",
      answer: "Our explainable Qwen-QLora AI engine analyzes your Shopify product titles, descriptions, and attributes in seconds, matching them to exact Amazon SP-API category nodes with clear confidence scores."
    },
    {
      question: "Will this prevent Amazon schema and upload errors?",
      answer: "Yes! Our built-in Schema & Compliance Gate validates all your listings against Amazon's strict attribute and formatting requirements before publishing, eliminating upload rejections."
    },
    {
      question: "Can I review and approve AI edits before listings go live on Amazon?",
      answer: "Absolutely. Our Seller Review & Sign-Off module lets you compare your original Shopify listing side-by-side with AI-optimized fields so nothing is published without your final approval."
    },
    {
      question: "Can I set custom pricing, title, and inventory rules for Amazon?",
      answer: "Yes. Our Rule-Based Transformation engine lets you apply custom logic to automatically adjust pricing multipliers, optimize product titles, and configure inventory buffers."
    },
    {
      question: "How does catalog cleaning handle messy Shopify HTML or missing attributes?",
      answer: "Before mapping begins, our Data Cleaning & Audit step strips broken HTML tags, normalizes measurement units, and flags missing barcodes or incomplete fields automatically."
    },
    {
      question: "How long does it take to process a large Shopify catalog?",
      answer: "What traditionally takes weeks of manual spreadsheet mapping is completed in minutes. You can import, clean, transform, and validate entire Shopify catalogs in a single guided pipeline."
    },
    {
      question: "Is my workspace and catalog data protected behind authentication?",
      answer: "Yes. All pipeline modules—from Shopify import to Amazon publishing—are protected behind user authentication so only signed-in workspace users can access or modify your catalog."
    },
    {
      question: "Do I need technical or coding knowledge to use AmazonMapAi?",
      answer: "Not at all. The pipeline is built to be simple and transparent—connect your catalog, review the AI suggestions, and publish directly without writing any code."
    }
  ];

  const toggleAccordion = (index) => {
    setActiveIndex(activeIndex === index ? null : index);
  };

  // Agar showAll false hai toh sirf pehle 4 FAQs dikhayega
  const displayedFaqs = showAll ? faqs : faqs.slice(0, 4);

  return (
    <section className="faq-section">
      <div className="faq-container">
        
        {/* Left Column: Alag Background Color wala box */}
        <div className="faq-left-card">
          <div className="faq-tag">SUPPORT & HELP</div>
          <h2 className="faq-title">
            Frequently Asked Question <span>Answers.</span>
          </h2>
          <p className="faq-description">
            Get clear answers about our AI-powered Shopify to Amazon pipeline, from catalog cleaning and mapping to schema validation.
          </p>
        </div>

        {/* Right Column: Accordion Questions */}
        <div className="faq-right">
          <div className="faq-list">
            {displayedFaqs.map((faq, index) => (
              <div 
                key={index} 
                className={`faq-item ${activeIndex === index ? 'active' : ''}`}
                onClick={() => toggleAccordion(index)}
              >
                <div className="faq-question">
                  <span>{faq.question}</span>
                  <span className="faq-icon">{activeIndex === index ? '−' : '+'}</span>
                </div>
                <div className="faq-answer">
                  <p>{faq.answer}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Functional View More / View Less Button */}
          <button 
            type="button"
            className="faq-view-more-btn"
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? 'View Less' : 'View More'}
          </button>

          {/* Bottom Support Card with Original Logos */}
          <div className="faq-support-bar">
            <div className="support-left">
              <div className="support-icon">
                <Headphones size={20} strokeWidth={2.2} />
              </div>
              <div className="support-text">
                <span className="support-label">Email Support</span>
                <span className="support-email">support@amazonmapai.com</span>
              </div>
            </div>
            <div className="support-badges">
              <span className="badge-pill shopify-badge">
                <img src={shopifyLogo} alt="Shopify" className="badge-brand-logo" />
                Shopify Ready
              </span>
              <span className="badge-pill amazon-badge">
                <img src={amazonLogo} alt="Amazon" className="badge-brand-logo" />
                Amazon SP-API
              </span>
            </div>
          </div>

        </div>

      </div>
    </section>
  );
};

export default FAQSection;