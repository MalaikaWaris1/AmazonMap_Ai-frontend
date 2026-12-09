import React, { memo } from "react";
import Hero from "../components/section/Hero";
import Footer from "../components/layout/Footer";
import TrustedLogos from "../components/section/TrustedLogos";
import Workflow from "../components/section/Workflow";
import FeaturesBento from "../components/section/FeaturesBento";
import Benefits from "../components/section/Benefits";
import FAQSection from "../components/section/FAQSection";
import MultiChannelSection from "../components/section/MultiChannelSection";
import IntegrationsSection from "../components/section/IntegrationsSection";
import Services from "../components/section/Services";
import "./Home.css";

// Memoize all sections so mouse/cursor movement never triggers child re-renders
const MemoHero = memo(Hero);
const MemoTrustedLogos = memo(TrustedLogos);
const MemoWorkflow = memo(Workflow);
const MemoFeaturesBento = memo(FeaturesBento);
const MemoServices = memo(Services);
const MemoBenefits = memo(Benefits);
const MemoMultiChannelSection = memo(MultiChannelSection);
const MemoIntegrationsSection = memo(IntegrationsSection);
const MemoFAQSection = memo(FAQSection);

const Home = () => {
  return (
    <div className="home-page">
      <MemoHero />
      <MemoTrustedLogos />
      <MemoWorkflow />
      <MemoFeaturesBento />
      <MemoServices />
      <MemoBenefits />
      <MemoMultiChannelSection />
      <MemoIntegrationsSection />
      <MemoFAQSection />
    </div>
  );
};

export default memo(Home);