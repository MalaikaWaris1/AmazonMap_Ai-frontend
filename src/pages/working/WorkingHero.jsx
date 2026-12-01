import React, { useState, useRef, useEffect } from 'react';
import { X, Maximize2 } from 'lucide-react';
// Yahan apni background image ka correct path dein
import bgImage from '../../assets/img3.jpg'; 
// Placeholder — replace with your own 3D render or dashboard capture.
import heroVisual from '../../assets/img2.jpg';
// Yahan apni assets folder se walkthrough video ka sahi path dein (e.g. walkthrough.mp4)
import walkthroughVideo from '../../assets/my uni project.mp4';
import './WorkingHero.css';

export default function WorkingHero() {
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

  const handleCloseVideo = () => {
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setIsFloatingMini(false);
  };

  // Jab video play ho rahi ho aur user page scroll kare, toh video chalti rahe (floating mini-player)
  useEffect(() => {
    if (!isPlaying) {
      setIsFloatingMini(false);
      return;
    }

    const handleScroll = () => {
      if (!heroSectionRef.current) return;
      const rect = heroSectionRef.current.getBoundingClientRect();
      // Jab hero section screen se upar nikal jaye (ya bohot kam nazar aaye)
      if (rect.bottom < 160) {
        setIsFloatingMini(true);
      } else {
        setIsFloatingMini(false);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener('scroll', handleScroll);
  }, [isPlaying]);

  return (
    <section 
      ref={heroSectionRef}
      className={`wk-section wk-hero ${isPlaying && !isFloatingMini ? 'is-video-expanded' : ''}`}
      style={{
        /* Left side par 95% white cover hai, center mein 75%, right par 0% */
        backgroundImage: `linear-gradient(to right, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.75) 45%, rgba(255, 255, 255, 0) 100%), url(${bgImage})`
      }}
    >
      <div className="wk-container wk-hero-content">
        
        <div className={`wk-hero__grid ${isPlaying && !isFloatingMini ? 'is-theater-mode' : ''}`}>
          {/* Text column hides smoothly when video expands in hero */}
          {(!isPlaying || isFloatingMini) && (
            <div className="wk-hero__copy">
              <h1 className="wk-hero__headline">
                How does <span>AmazonMapAi</span> work?
              </h1>
              <p className="wk-body wk-hero__sub">
                AmazonMapAi seamlessly syncs your Shopify catalog to Amazon using an explainable Qwen-QLora AI and rule-based engine, guiding every product through six auditable stages for accurate mapping, schema validation, and publishing.
              </p>
              <div className="wk-hero__cta-row">
                <a href="#step-1" className="wk-hero__cta">See the pipeline</a>
                <span className="wk-hero__cta-note">6 stages · fully auditable</span>
              </div>
            </div>
          )}

          {/* Media / Video Wrapper */}
          <div className={`wk-hero__media ${isPlaying && !isFloatingMini ? 'is-expanded' : ''}`}>
            <div
              className={`wk-hero__video ${isPlaying ? 'is-playing' : ''} ${
                isFloatingMini ? 'is-floating-mini' : ''
              }`}
            >
              {!isPlaying ? (
                <>
                  <img
                    src={heroVisual}
                    alt="How It Works video preview"
                    className="wk-hero__video-poster"
                  />
                  <div className="wk-hero__video-glass">
                    <button
                      type="button"
                      className="wk-hero__play"
                      onClick={handlePlayVideo}
                      aria-label="Play walkthrough video"
                    >
                      <span className="wk-hero__play-triangle" />
                    </button>
                    <span className="wk-hero__video-label">Watch the 3-minute walkthrough</span>
                  </div>
                </>
              ) : (
                <div className="wk-video-player-shell">
                  {isFloatingMini && (
                    <button
                      type="button"
                      className="wk-video-back-top"
                      onClick={() =>
                        heroSectionRef.current?.scrollIntoView({ behavior: 'smooth' })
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
                    <X size={18} strokeWidth={2.3} />
                  </button>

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
            </div>
          </div>
        </div>
      </div>
      
      {/* Animated Shape Divider (Wave) bilkul bottom par */}
      <div className="hero-wave">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 320" preserveAspectRatio="none">
          <path 
            fill="#FF9900" /* Amazon Orange */
            fillOpacity="1" 
            d="M0,128L48,138.7C96,149,192,171,288,165.3C384,160,480,128,576,128C672,128,768,160,864,170.7C960,181,1056,171,1152,149.3C1248,128,1344,96,1392,80L1440,64L1440,320L1392,320C1344,320,1248,320,1152,320C1056,320,960,320,864,320C768,320,672,320,576,320C480,320,384,320,288,320C192,320,96,320,48,320L0,320Z">
          </path>
        </svg>
      </div>
    </section>
  );
}