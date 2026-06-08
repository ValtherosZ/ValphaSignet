import { createFileRoute } from "@tanstack/react-router"
import { LandingNavbar } from "@/components/landing/navbar"
import { HeroSection } from "@/components/landing/hero-section"
import { TickerBar } from "@/components/landing/ticker-bar"
import { LogoCloudSection } from "@/components/landing/logo-cloud-section"
import { StatsSection } from "@/components/landing/stats-section"
import { FeaturesSection } from "@/components/landing/features-section"
import { HowItWorksSection } from "@/components/landing/how-it-works-section"
import { MarketPricesSection } from "@/components/landing/market-prices-section"
import { CtaSection } from "@/components/landing/cta-section"
import { LandingFooter } from "@/components/landing/footer-section"

export const Route = createFileRoute("/")({
  component: LandingPage,
})

function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <LandingNavbar />
      <HeroSection />
      <TickerBar />
      <LogoCloudSection />
      <StatsSection />
      <FeaturesSection />
      <HowItWorksSection />
      <MarketPricesSection />
      <CtaSection />
      <LandingFooter />
    </div>
  )
}
