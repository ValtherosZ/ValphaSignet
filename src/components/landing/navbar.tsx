import { useState, useEffect } from "react"
import { Link } from "@tanstack/react-router"
import { motion, AnimatePresence } from "framer-motion"
import { Menu, X } from "lucide-react"
import { Button } from "@/components/ui/button"

export function LandingNavbar() {
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20)
    window.addEventListener("scroll", onScroll)
    return () => window.removeEventListener("scroll", onScroll)
  }, [])

  return (
    <motion.nav
      initial={{ y: -10, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4 }}
      className={`fixed top-0 left-0 right-0 z-50 transition-all duration-300 ${
        scrolled ? "bg-white/95 shadow-sm border-b border-gray-100" : "bg-white/70 backdrop-blur-md"
      }`}
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2">
            <img src="/logo.png" alt="ValphaSignet" className="h-7 w-7 rounded" />
            <span className="text-base font-semibold text-gray-900">ValphaSignet</span>
          </Link>

          <div className="hidden md:flex items-center gap-6">
            <a href="#features" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">Features</a>
            <a href="#prices" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">Prices</a>
            <Link to="/login">
              <span className="text-sm text-gray-500 hover:text-gray-900 transition-colors cursor-pointer">Sign In</span>
            </Link>
            <Link to="/signup">
              <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.97 }}>
                <Button className="bg-emerald-500 hover:bg-emerald-600 text-white text-sm h-9 px-4 rounded-lg shadow-sm shadow-emerald-500/20">
                  Get Started
                </Button>
              </motion.div>
            </Link>
          </div>

          <button
            className="md:hidden text-gray-500 hover:text-gray-900 cursor-pointer"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="md:hidden overflow-hidden border-t border-gray-100"
            >
              <div className="pb-4 space-y-2 pt-4">
                <a href="#features" onClick={() => setMobileOpen(false)} className="block text-sm text-gray-500 py-2 cursor-pointer hover:text-gray-900 transition-colors">Features</a>
                <a href="#prices" onClick={() => setMobileOpen(false)} className="block text-sm text-gray-500 py-2 cursor-pointer hover:text-gray-900 transition-colors">Prices</a>
                <Link to="/login" className="block text-sm text-gray-500 py-2 cursor-pointer hover:text-gray-900 transition-colors">Sign In</Link>
                <Link to="/signup">
                  <Button className="w-full bg-emerald-500 hover:bg-emerald-600 text-white mt-2">Get Started</Button>
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.nav>
  )
}
