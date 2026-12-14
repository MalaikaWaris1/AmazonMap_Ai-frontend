import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAuth } from "../../context/AuthContext.jsx";
import "./Hero.css";

// assets for background images
import bg1 from "../../assets/img6.jpg";
import bg2 from "../../assets/img1.jpg";
import bg3 from "../../assets/img3.jpg";
import bg4 from "../../assets/img4.jpg";
import bg5 from "../../assets/img5.jpg";

// Custom easing function for smooth animations
const SILKY_EASE = [0.22, 1, 0.36, 1];

const gpuLayerStyle = {
  willChange: "transform, opacity",
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
};

const Hero = () => {
  const [currentSlide, setCurrentSlide] = useState(0);
  const slides = [bg1, bg2, bg3, bg4, bg5];

  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  // Automatically cycle through slides every 4 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev === slides.length - 1 ? 0 : prev + 1));
    }, 4000);
    return () => clearInterval(timer);
  }, [slides.length]);

  const handleStartDemo = () => {
    const section = document.getElementById("demo-workflow");
    if (section) {
      section.scrollIntoView({ behavior: "smooth" });
    } else {
      navigate("/#demo-workflow");
    }
  };

  const handleExploreDashboard = () => {
    if (isAuthenticated) {
      navigate("/dashboard");
    } else {
      navigate("/auth", { state: { from: "/dashboard" } });
    }
  };

  // Render the Hero section with background slider, overlay, content, and wave divider

  return (
    <section className="hero-section">
      {/* Background Slider */}
      {slides.map((slide, index) => (
        <div
          key={index}
          className={`hero-slide ${index === currentSlide ? "active" : ""}`}
          style={{ backgroundImage: `url(${slide})` }}
        ></div>
      ))}

      {/* Gradient Overlay left side text readability ke liye */}
      <div className="hero-overlay"></div>

      {/* Left Aligned Content — Strict Top-to-Bottom Silky Sequence */}
      <div className="hero-content">
        {/* 1. Badge */}
        <motion.div
          className="badge"
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.05, ease: SILKY_EASE }}
        >
          <motion.span
            className="badge-icon"
            animate={{ rotate: [0, 14, -10, 0] }}
            transition={{
              duration: 3.5,
              repeat: Infinity,
              repeatDelay: 2.5,
              ease: "easeInOut",
            }}
          >
          </motion.span>{" "}
          AI-powered catalog operations
        </motion.div>

        {/* 2. Main Heading (Leads immediately after badge) */}
        <motion.h1
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.16, ease: SILKY_EASE }}
        >
          Turn Shopify Products <br />
          into Amazon Listings <br />
          with AI
        </motion.h1>

        {/* 3. Paragraph (Follows smoothly after heading) */}
        <motion.p
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, delay: 0.34, ease: SILKY_EASE }}
        >
          Understand, map, transform, validate, review and publish your catalog
          through one explainable workflow.
        </motion.p>

        {/* 4. Buttons (Settle in last) */}
        <motion.div
          className="hero-buttons"
          style={gpuLayerStyle}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.48, ease: SILKY_EASE }}
        >
          <motion.button
            type="button"
            className="btn-primary1"
            onClick={handleStartDemo}
            whileHover={{ y: -2 }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", stiffness: 350, damping: 24 }}
          >
            Start demo workflow <span className="arrow">→</span>
          </motion.button>
          <button
            type="button"
            className="btn-secondary"
            onClick={handleExploreDashboard}
          >
            Explore dashboard
          </button>
        </motion.div>
      </div>

      {/* Slide Indicators (...) */}
      <div className="slide-indicators">
        {slides.map((_, index) => (
          <span
            key={index}
            className={`dot ${index === currentSlide ? "active" : ""}`}
            onClick={() => setCurrentSlide(index)}
          ></span>
        ))}
      </div>

      {/* Animated Shape Divider (Wave) bilkul bottom par */}
      <div className="hero-wave">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 1440 320"
          preserveAspectRatio="none"
        >
          <path
            fill="#FF9900"
            fillOpacity="1"
            d="M0,128L48,138.7C96,149,192,171,288,165.3C384,160,480,128,576,128C672,128,768,160,864,170.7C960,181,1056,171,1152,149.3C1248,128,1344,96,1392,80L1440,64L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z"
          ></path>
        </svg>
      </div>
    </section>
  );
};

export default Hero;