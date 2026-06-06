import { motion } from "framer-motion"
import { UserPlus, Briefcase, BarChart3 } from "lucide-react"

const STEPS = [
  {
    icon: UserPlus,
    title: "Create an account",
    description: "Sign up in seconds with Google, GitHub, or email. No credit card required.",
  },
  {
    icon: Briefcase,
    title: "Add your positions",
    description: "Enter stock symbols and amount invested. We handle the rest — quotes, cost basis, P&L.",
  },
  {
    icon: BarChart3,
    title: "Track & get alerts",
    description: "Watch your portfolio update in real-time. Set alerts and never miss a price move.",
  },
]

const fadeInUp = {
  initial: { opacity: 0, y: 20 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.5 },
}

export function HowItWorksSection() {
  return (
    <section className="bg-gray-50 py-20 md:py-28">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <motion.div {...fadeInUp} className="text-center mb-16">
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 tracking-tight mb-3">
            How it works
          </h2>
          <p className="text-gray-500 text-lg max-w-md mx-auto">
            Up and running in under a minute.
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 relative">
          <div className="hidden md:block absolute top-12 left-[20%] right-[20%] h-[2px] bg-gradient-to-r from-emerald-200 via-emerald-300 to-emerald-200" />

          {STEPS.map((step, i) => (
            <motion.div
              key={step.title}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.1 }}
              className="text-center"
            >
              <div className="relative inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white shadow-md border border-gray-100 mb-5">
                <step.icon className="h-6 w-6 text-emerald-600" />
                <span className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-emerald-600 text-white text-xs font-bold flex items-center justify-center shadow-sm">
                  {i + 1}
                </span>
              </div>
              <h3 className="text-lg font-bold text-gray-900 mb-2">{step.title}</h3>
              <p className="text-sm text-gray-500 leading-relaxed max-w-xs mx-auto">{step.description}</p>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  )
}
