import React, { memo, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Maximize2, X } from "lucide-react";
import bgImage from "../../assets/img3.jpg";
import heroVisual from "../../assets/img2.jpg";
// import walkthroughVideo from "../../assets/my uni project.mp4";
import "./WorkingHero.css";

// Left Side Text Container — slow, unhurried staggered entrance
const leftCopyContainerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.22,
      delayChildren: 0.15,
    },
  },
};

const leftCopyItemVariants = {
  hidden: { opacity: 0, x: -36 },
  visible: {
    opacity: 1,
    x: 0,
    transition: {
      duration: 0.95,
      ease: [0.16, 1, 0.3, 1],
    },
  },
};

// Right Side Video Container — smooth, graceful glide from right
const rightMediaVariants = {
  hidden: { opacity: 0, x: 40, scale: 0.98 },
  visible: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: {
      duration: 1.05,
      delay: 0.28,
      ease: [0.16, 1, 0.3, 1],
    },
  },
};

// WorkingHero component that displays the hero section with a video walkthrough and floating mini video on scroll
function WorkingHero() {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isFloatingMini, setIsFloatingMini] = useState(false);

  const heroSectionRef = useRef(null);
  const videoRef = useRef(null);

  const handlePlayVideo = () => {
    setIsPlaying(true);
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.play().catch(() => {});
      }
    }, 60);
  };

  const handleCloseVideo = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setIsFloatingMini(false);
  };

  // Keep video playing in floating picture-in-picture when scrolling down
  useEffect(() => {
    if (!isPlaying) {
      setIsFloatingMini(false);
      return;
    }

    const handleScroll = () => {
      if (!heroSectionRef.current) return;
      const rect = heroSectionRef.current.getBoundingClientRect();
      if (rect.bottom < 160) {
        setIsFloatingMini(true);
      } else {
        setIsFloatingMini(false);
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, [isPlaying]);

  return (
    <section
      ref={heroSectionRef}
      className={`wk-section wk-hero ${
        isPlaying && !isFloatingMini ? "is-video-expanded" : ""
      }`}
      style={{
        backgroundImage: `linear-gradient(to right, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.75) 45%, rgba(255, 255, 255, 0) 100%), url(${bgImage})`,
      }}
    >
      <div className="wk-container wk-hero-content">
        <div
          className={`wk-hero__grid ${
            isPlaying && !isFloatingMini ? "is-theater-mode" : ""
          }`}
        >
          {/* Left Copy Column — Glides in slowly from Left */}
          {(!isPlaying || isFloatingMini) && (
            <motion.div
              className="wk-hero__copy"
              variants={leftCopyContainerVariants}
              initial="hidden"
              animate="visible"
            >
              <motion.h1
                className="wk-hero__headline"
                variants={leftCopyItemVariants}
              >
                How does <span>AmazonMapAi</span> work?
              </motion.h1>

              <motion.p
                className="wk-body wk-hero__sub"
                variants={leftCopyItemVariants}
              >
                AmazonMapAi seamlessly syncs your Shopify catalog to Amazon
                using an explainable Qwen-QLora AI and rule-based engine,
                guiding every product through six auditable stages for accurate
                mapping, schema validation, and publishing.
              </motion.p>

              <motion.div
                className="wk-hero__cta-row"
                variants={leftCopyItemVariants}
              >
                <motion.a
                  href="#step-1"
                  className="wk-hero__cta"
                  whileHover={{ y: -2, scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  transition={{ type: "spring", stiffness: 300, damping: 24 }}
                >
                  See the pipeline
                </motion.a>
                <span className="wk-hero__cta-note">
                  6 stages · fully auditable
                </span>
              </motion.div>
            </motion.div>
          )}

          {/* Right Media / Video Wrapper — Glides in slowly from Right */}
          <motion.div
            className={`wk-hero__media ${
              isPlaying && !isFloatingMini ? "is-expanded" : ""
            }`}
            variants={rightMediaVariants}
            initial="hidden"
            animate="visible"
          >
            <motion.div
              className={`wk-hero__video ${isPlaying ? "is-playing" : ""} ${
                isFloatingMini ? "is-floating-mini" : ""
              }`}
              animate={!isPlaying ? { y: [0, -8, 0] } : { y: 0 }}
              transition={
                !isPlaying
                  ? {
                      duration: 6,
                      repeat: Infinity,
                      ease: "easeInOut",
                    }
                  : { duration: 0.3 }
              }
            >
              {!isPlaying ? (
                <>
                  <img
                    src={heroVisual}
                    alt="How It Works video preview"
                    className="wk-hero__video-poster"
                    draggable="false"
                  />
                  <div className="wk-hero__video-glass">
                    <motion.button
                      type="button"
                      className="wk-hero__play"
                      onClick={handlePlayVideo}
                      aria-label="Play walkthrough video"
                      whileHover={{ scale: 1.08 }}
                      whileTap={{ scale: 0.95 }}
                      transition={{
                        type: "spring",
                        stiffness: 300,
                        damping: 22,
                      }}
                    >
                      <span className="wk-hero__play-triangle" />
                    </motion.button>
                    <span className="wk-hero__video-label">
                      Watch the 3-minute walkthrough
                    </span>
                  </div>
                </>
              ) : (
                <div className="wk-video-player-shell">
                  <div className="wk-video-controls-overlay">
                    {isFloatingMini && (
                      <button
                        type="button"
                        className="wk-video-back-top"
                        onClick={() =>
                          heroSectionRef.current?.scrollIntoView({
                            behavior: "smooth",
                          })
                        }
                        title="Expand back to top"
                        aria-label="Expand back to top"
                      >
                        <Maximize2 size={15} strokeWidth={2.2} />
                      </button>
                    )}

                    <button
                      type="button"
                      className="wk-video-close-btn"
                      onClick={handleCloseVideo}
                      title="Close video"
                      aria-label="Close video"
                    >
                      <X size={18} strokeWidth={2.4} />
                    </button>
                  </div>

                  <video
                    ref={videoRef}
                    src={walkthroughVideo}
                    poster={heroVisual}
                    controls
                    autoPlay
                    playsInline
                    className="wk-hero__video-element"
                  />
                </div>
              )}
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* Bottom Wave Divider */}
      <div className="hero-wave" aria-hidden="true">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
        >
          <path
            fill="#FF9900"
            fillOpacity="1"
            d="M0,128L48,138.7C96,149,192,171,288,165.3C384,160,480,128,576,128C672,128,768,160,864,170.7C960,181,1056,171,1152,149.3C1248,128,1344,96,1392,80L1440,64L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
          />
        </svg>
      </div>
    </section>
  );
}

export default memo(WorkingHero);