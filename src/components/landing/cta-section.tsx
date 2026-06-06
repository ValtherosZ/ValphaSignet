import { Link } from "@tanstack/react-router"
import { motion } from "framer-motion"
import { Button } from "@/components/ui/button"
import { ArrowRight } from "lucide-react"

export function CtaSection() {
  return (
    <motion.section
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, margin: "-60px" }}
      transition={{ duration: 0.5 }}
      className="bg-emerald-600 py-20 md:py-28"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 text-center">
        <h2 className="text-3xl md:text-5xl font-bold text-white tracking-tight mb-4">
          Get started in under a minute
        </h2>
        <p className="text-emerald-100 text-lg max-w-md mx-auto mb-8">
          Sign up, add your positions, and start tracking your portfolio.
        </p>
        <Link to="/signup">
          <Button
            size="lg"
            className="bg-white text-emerald-700 hover:bg-emerald-50 font-semibold text-base px-8 h-12 rounded-lg shadow-lg"
          >
            Create Free Account
            <ArrowRight className="h-4 w-4 ml-1.5" />
          </Button>
        </Link>
        <div className="mt-8 flex items-center justify-center gap-6 text-sm text-emerald-200">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
            Free forever
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
            No credit card
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
            Setup in 30s
          </span>
        </div>
      </div>
    </motion.section>
  )
}
