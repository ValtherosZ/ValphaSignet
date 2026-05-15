import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"

export function CtaSection() {
  return (
    <section className="bg-emerald-600 py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 text-center">
        <h2 className="text-3xl md:text-4xl font-bold text-white mb-4">
          Start Trading Smarter Today
        </h2>
        <p className="text-emerald-100 text-lg max-w-xl mx-auto mb-8">
          Join ValphaSignet and take control of your portfolio with real-time
          tracking, smart alerts, and professional-grade analytics.
        </p>
        <Link to="/signup">
          <Button
            size="lg"
            className="bg-white hover:bg-gray-50 text-emerald-600 font-semibold text-base px-8 h-12 rounded-lg shadow-lg"
          >
            Get Started — It&apos;s Free
          </Button>
        </Link>
      </div>
    </section>
  )
}
