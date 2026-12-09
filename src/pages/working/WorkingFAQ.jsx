import React, { memo } from "react";
import { motion } from "framer-motion";
import "./WorkingFAQ.css";

const FAQ_ITEMS = [
  {
    question: "How is my Shopify and Amazon data secured?",
    answer:
      "Shopify and Amazon credentials are stored per seller account and never shared across sellers. Every sync, mapping and submission is tied to your account's session history, so you can trace exactly what happened and when.",
  },
  {
    question: "How fast is the sync between Shopify and Amazon?",
    answer:
      "Cleaning, mapping and rule transformation run in seconds per product. Overall speed depends on validation — listings that need a seller answer move as fast as you respond to the chatbot.",
  },
  {
    question: "What happens when Amazon rejects a listing?",
    answer:
      "Rejected listings enter the Error Repair Loop. The system attempts correction or re-derives the field from the original Shopify data; if it can\u2019t resolve it alone, it asks you a direct question before resubmitting.",
  },
  {
    question: "How accurate is the AI mapping?",
    answer:
      "Qwen with QLoRA is scoped to semantic understanding only — matching meaning between Shopify and Amazon fields. It never freely writes the final JSON; the deterministic Rule Engine builds the actual structure, which keeps output consistent and checkable.",
  },
];

const leftColVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.24,
      delayChildren: 0.12,
    },
  },
};

const rightColVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.24,
      delayChildren: 0.24,
    },
  },
};

const leftItemVariants = {
  hidden: { opacity: 0, x: -26, y: 12 },
  visible: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: {
      duration: 0.8,
      ease: [0.16, 1, 0.3, 1],
    },
  },
};

const rightItemVariants = {
  hidden: { opacity: 0, x: 26, y: 12 },
  visible: {
    opacity: 1,
    x: 0,
    y: 0,
    transition: {
      duration: 0.8,
      ease: [0.16, 1, 0.3, 1],
    },
  },
};

const lineVariants = {
  hidden: { scaleY: 0, opacity: 0 },
  visible: {
    scaleY: 1,
    opacity: 1,
    transition: {
      duration: 0.95,
      ease: [0.16, 1, 0.3, 1],
    },
  },
};

const dotVariants = {
  hidden: { scale: 0, opacity: 0 },
  visible: {
    scale: 1,
    opacity: 1,
    transition: {
      type: "spring",
      stiffness: 260,
      damping: 20,
    },
  },
};

function WorkingFAQ() {
  const leftColumnItems = FAQ_ITEMS.filter((_, idx) => idx % 2 === 0);
  const rightColumnItems = FAQ_ITEMS.filter((_, idx) => idx % 2 === 1);

  return (
    <section className="wk-section wk-faq">
      <div className="wk-container">
        <motion.h2
          className="wk-faq__heading"
          initial={{ opacity: 0, y: 22 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
        >
          Still not sure? Read some frequently asked questions.
        </motion.h2>

        <div className="wk-faq__grid-wrapper">
          <div className="wk-faq__grid">
            {/* Left Column: Animated line + staggered items */}
            <motion.div
              className="wk-faq__col"
              variants={leftColVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
            >
              <motion.div
                className="wk-faq__col-line"
                variants={lineVariants}
                style={{ originY: 0 }}
                aria-hidden="true"
              />
              {leftColumnItems.map((item, index) => (
                <motion.div
                  className="wk-faq__item"
                  key={`left-${index}`}
                  variants={leftItemVariants}
                >
                  <motion.div
                    className="wk-faq__indicator"
                    variants={dotVariants}
                    aria-hidden="true"
                  />
                  <div className="wk-faq__content">
                    <p className="wk-faq__question">{item.question}</p>
                    <p className="wk-faq__answer">{item.answer}</p>
                  </div>
                </motion.div>
              ))}
            </motion.div>

            {/* Right Column: Animated line + staggered items */}
            <motion.div
              className="wk-faq__col"
              variants={rightColVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, amount: 0.2 }}
            >
              <motion.div
                className="wk-faq__col-line"
                variants={lineVariants}
                style={{ originY: 0 }}
                aria-hidden="true"
              />
              {rightColumnItems.map((item, index) => (
                <motion.div
                  className="wk-faq__item"
                  key={`right-${index}`}
                  variants={rightItemVariants}
                >
                  <motion.div
                    className="wk-faq__indicator"
                    variants={dotVariants}
                    aria-hidden="true"
                  />
                  <div className="wk-faq__content">
                    <p className="wk-faq__question">{item.question}</p>
                    <p className="wk-faq__answer">{item.answer}</p>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default memo(WorkingFAQ);